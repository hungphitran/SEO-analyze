import { AuditRepository } from "@/server/features/audit/repositories/AuditRepository";
import {
  KeywordOpportunityRepository,
  type KeywordOpportunityInsert,
} from "@/server/features/free-sources/repositories/KeywordOpportunityRepository";
import { SeoFactsRepository } from "@/server/features/free-sources/repositories/SeoFactsRepository";
import { clusterQueriesByRules } from "@/server/features/free-sources/services/KeywordClusteringService";
import {
  detectKeywordOpportunities,
  OPPORTUNITY_SCORE_VERSION,
  type QueryObservation,
} from "@/server/features/free-sources/services/KeywordOpportunityService";
import { normalizePageUrl } from "@/server/features/free-sources/services/OwnedSiteAnalyticsService";
import { getSerpCompetitorGap } from "@/server/features/free-sources/services/SerpCompetitorGapService";
import { ProjectRepository } from "@/server/features/projects/repositories/ProjectRepository";

async function loadSlowPageCwvNotes(
  projectId: string,
): Promise<Map<string, string>> {
  const slowUrls = new Map<string, string>();
  const audits = await AuditRepository.getAuditsByProject(projectId);
  const completedAudit = audits.find((a) => a.status === "completed");
  if (!completedAudit) return slowUrls;

  const results = await AuditRepository.getAuditResultsForProject(
    completedAudit.id,
    projectId,
  );
  const pageUrlById = new Map<string, string>();
  for (const page of results.pages) {
    const norm = normalizePageUrl(page.url);
    if (norm) pageUrlById.set(page.id, norm);
  }

  for (const lh of results.lighthouse) {
    if (lh.strategy !== "mobile") continue;
    const normUrl = pageUrlById.get(lh.pageId);
    if (!normUrl) continue;
    const reasons: string[] = [];
    if (lh.performanceScore !== null && lh.performanceScore < 50) {
      reasons.push(`PSI Mobile ${lh.performanceScore}`);
    }
    if (lh.lcpMs !== null && lh.lcpMs > 4000) {
      reasons.push(`LCP ${(lh.lcpMs / 1000).toFixed(1)}s`);
    }
    if (lh.cls !== null && lh.cls > 0.25) {
      reasons.push(`CLS ${lh.cls.toFixed(2)}`);
    }
    if (reasons.length > 0) {
      slowUrls.set(normUrl, reasons.join(", "));
    }
  }
  return slowUrls;
}

export async function refreshKeywordOpportunitiesFromFacts(input: {
  projectId: string;
  organizationId: string;
  periodLabel?: string;
}) {
  const [project, gscFacts, bingFacts, slowCwvNotes] = await Promise.all([
    ProjectRepository.getProjectById(input.projectId),
    SeoFactsRepository.listDailyFacts({
      projectId: input.projectId,
      source: "gsc",
      limit: 10000,
    }),
    SeoFactsRepository.listDailyFacts({
      projectId: input.projectId,
      source: "bing_webmaster",
      limit: 1000,
    }),
    loadSlowPageCwvNotes(input.projectId),
  ]);

  let maxFactDate = "";
  for (const row of gscFacts) {
    if (row.factDate > maxFactDate) maxFactDate = row.factDate;
  }
  const anchorMs = maxFactDate
    ? Date.parse(maxFactDate)
    : Date.now() - 2 * 24 * 60 * 60 * 1000;
  const cutoff28d = new Date(anchorMs - 27 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  type BucketAgg = {
    query: string;
    targetUrl: string | null;
    clicks: number;
    impressions: number;
    posWeighted: number;
  };
  const currentByQueryUrl = new Map<string, BucketAgg>();
  const previousByQueryUrl = new Map<string, BucketAgg>();
  const gscQueriesLower = new Set<string>();

  for (const row of gscFacts) {
    if (!row.query) continue;
    gscQueriesLower.add(row.query.trim().toLowerCase());
    const key = `${row.query}|${row.pageUrl ?? ""}`;
    const targetMap =
      row.factDate >= cutoff28d ? currentByQueryUrl : previousByQueryUrl;
    const existing = targetMap.get(key) ?? {
      query: row.query,
      targetUrl: row.pageUrl ?? null,
      clicks: 0,
      impressions: 0,
      posWeighted: 0,
    };
    const clicks = row.clicks ?? 0;
    const impressions = row.impressions ?? 0;
    existing.clicks += clicks;
    existing.impressions += impressions;
    if (row.averagePosition !== null && impressions > 0) {
      existing.posWeighted += row.averagePosition * impressions;
    }
    targetMap.set(key, existing);
  }

  const observations: QueryObservation[] = [];
  for (const [key, item] of currentByQueryUrl.entries()) {
    if (item.impressions <= 0) continue;
    const prev = previousByQueryUrl.get(key);
    const normUrl = item.targetUrl ? normalizePageUrl(item.targetUrl) : null;
    const cwvNote = normUrl ? (slowCwvNotes.get(normUrl) ?? null) : null;
    observations.push({
      query: item.query,
      targetUrl: item.targetUrl,
      clicks: item.clicks,
      impressions: item.impressions,
      ctr: item.clicks / item.impressions,
      averagePosition: item.posWeighted / item.impressions,
      previousClicks: prev ? prev.clicks : null,
      previousImpressions: prev ? prev.impressions : null,
      cwvBottleneck: Boolean(cwvNote),
      cwvNote,
      source: "gsc",
    });
  }

  const clusterInputs: Array<{ query: string; source: string }> =
    observations.map((o) => ({ query: o.query, source: "gsc" }));
  for (const row of bingFacts) {
    if (!row.query) continue;
    clusterInputs.push({ query: row.query, source: "bing_webmaster" });
    const qLower = row.query.trim().toLowerCase();
    if (gscQueriesLower.has(qLower)) continue;
    const impressions = row.impressions ?? 0;
    const clicks = row.clicks ?? 0;
    if (impressions < 20 || row.averagePosition === null) continue;
    observations.push({
      query: row.query,
      targetUrl: null,
      clicks,
      impressions,
      ctr: impressions > 0 ? clicks / impressions : 0,
      averagePosition: row.averagePosition,
      source: "bing_webmaster",
    });
  }

  const detected = detectKeywordOpportunities(observations);
  const inserts: KeywordOpportunityInsert[] = detected
    .slice(0, 200)
    .map((d) => ({
      id: crypto.randomUUID(),
      projectId: input.projectId,
      organizationId: input.organizationId,
      dedupeKey: d.dedupeKey,
      query: d.query,
      targetUrl: d.targetUrl,
      rule: d.rule,
      score: d.score,
      scoreVersion: d.scoreVersion,
      partialScore: d.partialScore,
      confidence: d.confidence,
      evidencePeriod: input.periodLabel ?? "last_28_days",
      evidenceJson: JSON.stringify(d.evidence),
      whySuggested: d.whySuggested,
    }));

  const serpGap = await getSerpCompetitorGap({
    projectId: input.projectId,
    projectDomain: project?.domain ?? null,
  });
  for (const gap of serpGap.contentGapCandidates.slice(0, 50)) {
    inserts.push({
      id: crypto.randomUUID(),
      projectId: input.projectId,
      organizationId: input.organizationId,
      dedupeKey: `content_gap|${gap.keyword}||${OPPORTUNITY_SCORE_VERSION}`,
      query: gap.keyword,
      targetUrl: null,
      rule: "content_gap",
      score: Math.min(95, 50 + gap.competitorCount * 8),
      scoreVersion: OPPORTUNITY_SCORE_VERSION,
      partialScore: true,
      confidence: gap.competitorCount >= 2 ? "high" : "medium",
      evidencePeriod: "latest_serp_snapshot",
      evidenceJson: JSON.stringify(gap),
      whySuggested: `Website chưa vào top 10 (${gap.projectPosition !== null ? `#${gap.projectPosition}` : "chưa xếp hạng"}), trong khi ${gap.competitorCount} đối thủ đang ở top 10 (cao nhất: ${gap.bestCompetitorDomain} #${gap.bestCompetitorRank}).`,
    });
  }

  await KeywordOpportunityRepository.upsertMany(inserts);

  const clusters = clusterQueriesByRules(clusterInputs).slice(0, 100);
  await KeywordOpportunityRepository.replaceClusters({
    projectId: input.projectId,
    organizationId: input.organizationId,
    clusters,
  });

  return {
    opportunitiesCount: inserts.length,
    clustersCount: clusters.length,
  };
}
