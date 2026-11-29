import { and, desc, eq, inArray } from "drizzle-orm";
import { sort } from "remeda";
import { db } from "@/db";
import {
  openSerpResults,
  openSerpSnapshots,
  rankCheckRuns,
  rankSnapshots,
  rankTrackingConfigs,
} from "@/db/schema";

type SerpCompetitorSummary = {
  domain: string;
  top10Appearances: number;
  keywordsTracked: number;
  shareOfVoicePct: number;
  avgRank: number;
  topUrls: Array<{ url: string; count: number }>;
};

type SerpContentGapCandidate = {
  keyword: string;
  projectPosition: number | null;
  competitorCount: number;
  bestCompetitorDomain: string;
  bestCompetitorRank: number;
  bestCompetitorUrl: string;
  competitors: Array<{ domain: string; rank: number; url: string }>;
};

type SerpCompetitorGapResult = {
  keywordsAnalyzed: number;
  competitors: SerpCompetitorSummary[];
  contentGapCandidates: SerpContentGapCandidate[];
};

function normalizeBareDomain(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
}

function isSameProjectDomain(
  candidateDomain: string,
  projectDomain: string,
): boolean {
  if (!projectDomain) return false;
  return (
    candidateDomain === projectDomain ||
    candidateDomain.endsWith(`.${projectDomain}`)
  );
}

/**
 * Pure aggregator over the latest SERP snapshots per keyword (ranks 1..10).
 * Computes competitor Share of Voice and identifies keywords where the project
 * is outside the top 10 while recurring competitors rank.
 */
export function analyzeSerpCompetitorOverlap(input: {
  projectDomain: string | null;
  snapshots: Array<{
    keyword: string;
    projectPosition: number | null;
    results: Array<{
      organicRank: number;
      url: string;
      hostname: string;
      registrableDomain: string | null;
    }>;
  }>;
}): SerpCompetitorGapResult {
  const projectHost = normalizeBareDomain(input.projectDomain);
  const keywordsAnalyzed = input.snapshots.length;
  if (keywordsAnalyzed === 0) {
    return {
      keywordsAnalyzed: 0,
      competitors: [],
      contentGapCandidates: [],
    };
  }

  const domainAgg = new Map<
    string,
    {
      top10Appearances: number;
      rankSum: number;
      keywords: Set<string>;
      urlCounts: Map<string, number>;
    }
  >();
  const contentGapCandidates: SerpContentGapCandidate[] = [];

  for (const snap of input.snapshots) {
    const top10 = snap.results.filter(
      (r) => r.organicRank >= 1 && r.organicRank <= 10,
    );
    const keywordCompetitors: Array<{
      domain: string;
      rank: number;
      url: string;
    }> = [];
    const seenCompetitorForKw = new Set<string>();

    for (const r of top10) {
      const domain = normalizeBareDomain(r.registrableDomain || r.hostname);
      if (!domain || isSameProjectDomain(domain, projectHost)) continue;

      const entry = domainAgg.get(domain) ?? {
        top10Appearances: 0,
        rankSum: 0,
        keywords: new Set<string>(),
        urlCounts: new Map<string, number>(),
      };
      entry.top10Appearances += 1;
      entry.rankSum += r.organicRank;
      entry.keywords.add(snap.keyword);
      entry.urlCounts.set(r.url, (entry.urlCounts.get(r.url) ?? 0) + 1);
      domainAgg.set(domain, entry);

      if (!seenCompetitorForKw.has(domain)) {
        seenCompetitorForKw.add(domain);
        keywordCompetitors.push({
          domain,
          rank: r.organicRank,
          url: r.url,
        });
      }
    }

    const projectOutsideTop10 =
      snap.projectPosition === null || snap.projectPosition > 10;
    if (projectOutsideTop10 && keywordCompetitors.length > 0) {
      const sortedCompetitors = sort(
        keywordCompetitors,
        (a, b) => a.rank - b.rank,
      );
      const best = sortedCompetitors[0];
      contentGapCandidates.push({
        keyword: snap.keyword,
        projectPosition: snap.projectPosition,
        competitorCount: sortedCompetitors.length,
        bestCompetitorDomain: best.domain,
        bestCompetitorRank: best.rank,
        bestCompetitorUrl: best.url,
        competitors: sortedCompetitors.slice(0, 5),
      });
    }
  }

  const totalSlots = keywordsAnalyzed * 10;
  const competitors: SerpCompetitorSummary[] = sort(
    Array.from(domainAgg.entries()).map(([domain, agg]) => ({
      domain,
      top10Appearances: agg.top10Appearances,
      keywordsTracked: agg.keywords.size,
      shareOfVoicePct:
        Math.round((agg.top10Appearances / totalSlots) * 1000) / 10,
      avgRank: Math.round((agg.rankSum / agg.top10Appearances) * 10) / 10,
      topUrls: sort(Array.from(agg.urlCounts.entries()), (a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([url, count]) => ({ url, count })),
    })),
    (a, b) => b.top10Appearances - a.top10Appearances,
  ).slice(0, 30);

  const sortedGaps = sort(
    contentGapCandidates,
    (a, b) =>
      b.competitorCount - a.competitorCount ||
      a.bestCompetitorRank - b.bestCompetitorRank,
  ).slice(0, 50);

  return {
    keywordsAnalyzed,
    competitors,
    contentGapCandidates: sortedGaps,
  };
}

export async function getSerpCompetitorGap(input: {
  projectId: string;
  projectDomain: string | null;
}): Promise<SerpCompetitorGapResult> {
  const configs = await db
    .select({ id: rankTrackingConfigs.id })
    .from(rankTrackingConfigs)
    .where(eq(rankTrackingConfigs.projectId, input.projectId));

  if (configs.length === 0) {
    return { keywordsAnalyzed: 0, competitors: [], contentGapCandidates: [] };
  }

  const runs = await db
    .select({
      id: rankCheckRuns.id,
      configId: rankCheckRuns.configId,
      startedAt: rankCheckRuns.startedAt,
    })
    .from(rankCheckRuns)
    .where(
      and(
        eq(rankCheckRuns.projectId, input.projectId),
        eq(rankCheckRuns.status, "completed"),
      ),
    )
    .orderBy(desc(rankCheckRuns.startedAt))
    .limit(20);

  const latestRunIds: string[] = [];
  const seenConfig = new Set<string>();
  for (const run of runs) {
    if (!seenConfig.has(run.configId)) {
      seenConfig.add(run.configId);
      latestRunIds.push(run.id);
    }
  }

  if (latestRunIds.length === 0) {
    return { keywordsAnalyzed: 0, competitors: [], contentGapCandidates: [] };
  }

  const [serpSnaps, rankSnaps] = await Promise.all([
    db
      .select()
      .from(openSerpSnapshots)
      .where(
        and(
          inArray(openSerpSnapshots.runId, latestRunIds),
          eq(openSerpSnapshots.status, "success"),
        ),
      ),
    db
      .select({
        runId: rankSnapshots.runId,
        keyword: rankSnapshots.keyword,
        position: rankSnapshots.position,
      })
      .from(rankSnapshots)
      .where(inArray(rankSnapshots.runId, latestRunIds)),
  ]);

  if (serpSnaps.length === 0) {
    return { keywordsAnalyzed: 0, competitors: [], contentGapCandidates: [] };
  }

  const posByRunKw = new Map<string, number | null>();
  for (const r of rankSnaps) {
    const key = `${r.runId}|${r.keyword.toLowerCase()}`;
    const prev = posByRunKw.get(key);
    if (
      prev === undefined ||
      prev === null ||
      (r.position !== null && r.position < prev)
    ) {
      posByRunKw.set(key, r.position);
    }
  }

  const snapshotIds = serpSnaps.map((s) => s.id);
  const resultRows = await db
    .select({
      snapshotId: openSerpResults.snapshotId,
      organicRank: openSerpResults.organicRank,
      url: openSerpResults.url,
      hostname: openSerpResults.hostname,
      registrableDomain: openSerpResults.registrableDomain,
    })
    .from(openSerpResults)
    .where(inArray(openSerpResults.snapshotId, snapshotIds));

  const resultsBySnap = new Map<string, typeof resultRows>();
  for (const row of resultRows) {
    const list = resultsBySnap.get(row.snapshotId) ?? [];
    list.push(row);
    resultsBySnap.set(row.snapshotId, list);
  }

  const byKeyword = new Map<
    string,
    {
      keyword: string;
      projectPosition: number | null;
      results: typeof resultRows;
    }
  >();
  for (const snap of serpSnaps) {
    const kwLower = snap.keyword.toLowerCase();
    if (byKeyword.has(kwLower)) continue;
    byKeyword.set(kwLower, {
      keyword: snap.keyword,
      projectPosition: posByRunKw.get(`${snap.runId}|${kwLower}`) ?? null,
      results: resultsBySnap.get(snap.id) ?? [],
    });
  }

  return analyzeSerpCompetitorOverlap({
    projectDomain: input.projectDomain,
    snapshots: Array.from(byKeyword.values()),
  });
}
