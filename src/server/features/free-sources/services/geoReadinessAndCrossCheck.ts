import { sort } from "remeda";
import { AuditRepository } from "@/server/features/audit/repositories/AuditRepository";

type AiReadinessCheck = {
  key:
    | "ai_bots_allowed"
    | "structured_data"
    | "clean_sitemap"
    | "indexable_coverage";
  label: string;
  passed: boolean;
  detail: string;
};

type GroundingCrossCheckResult = {
  aiOnlyQueries: Array<{
    query: string;
    bingCitations: number;
    citedPagesCount: number;
  }>;
  dualSurfaceQueries: Array<{
    query: string;
    bingCitations: number;
    gscClicks: number;
    gscImpressions: number;
  }>;
  gscOnlyTopQueries: Array<{
    query: string;
    gscClicks: number;
    gscImpressions: number;
  }>;
};

/**
 * Pure cross-check between Bing AI Grounding queries and GSC Search queries.
 * Metrics are strictly kept in separate columns (never summed together).
 */
export function buildGroundingQueryCrossCheck(
  bingFacts: Array<{
    queryOrTopic: string | null;
    metricValue: number;
    pageUrl: string | null;
  }>,
  gscFacts: Array<{
    query: string | null;
    clicks: number | null;
    impressions: number | null;
  }>,
): GroundingCrossCheckResult {
  const bingByQuery = new Map<
    string,
    { displayQuery: string; citations: number; pages: Set<string> }
  >();
  for (const row of bingFacts) {
    const raw = row.queryOrTopic?.trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    const existing = bingByQuery.get(key) ?? {
      displayQuery: raw,
      citations: 0,
      pages: new Set<string>(),
    };
    existing.citations += row.metricValue;
    if (row.pageUrl) existing.pages.add(row.pageUrl);
    bingByQuery.set(key, existing);
  }

  const gscByQuery = new Map<
    string,
    { displayQuery: string; clicks: number; impressions: number }
  >();
  for (const row of gscFacts) {
    const raw = row.query?.trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    const existing = gscByQuery.get(key) ?? {
      displayQuery: raw,
      clicks: 0,
      impressions: 0,
    };
    existing.clicks += row.clicks ?? 0;
    existing.impressions += row.impressions ?? 0;
    gscByQuery.set(key, existing);
  }

  const aiOnlyQueries: GroundingCrossCheckResult["aiOnlyQueries"] = [];
  const dualSurfaceQueries: GroundingCrossCheckResult["dualSurfaceQueries"] =
    [];
  const gscOnlyTopQueries: GroundingCrossCheckResult["gscOnlyTopQueries"] = [];

  for (const [key, bing] of bingByQuery.entries()) {
    const gsc = gscByQuery.get(key);
    if (gsc) {
      dualSurfaceQueries.push({
        query: bing.displayQuery,
        bingCitations: bing.citations,
        gscClicks: gsc.clicks,
        gscImpressions: gsc.impressions,
      });
    } else {
      aiOnlyQueries.push({
        query: bing.displayQuery,
        bingCitations: bing.citations,
        citedPagesCount: bing.pages.size,
      });
    }
  }

  for (const [key, gsc] of gscByQuery.entries()) {
    if (!bingByQuery.has(key)) {
      gscOnlyTopQueries.push({
        query: gsc.displayQuery,
        gscClicks: gsc.clicks,
        gscImpressions: gsc.impressions,
      });
    }
  }

  return {
    aiOnlyQueries: sort(
      aiOnlyQueries,
      (a, b) => b.bingCitations - a.bingCitations,
    ).slice(0, 20),
    dualSurfaceQueries: sort(
      dualSurfaceQueries,
      (a, b) => b.bingCitations - a.bingCitations,
    ).slice(0, 20),
    gscOnlyTopQueries: sort(
      gscOnlyTopQueries,
      (a, b) => b.gscImpressions - a.gscImpressions,
    ).slice(0, 20),
  };
}

export async function computeAiReadinessFromLatestAudit(
  projectId: string,
): Promise<
  | {
      available: false;
      auditId: null;
      auditedAt: null;
      checks: AiReadinessCheck[];
    }
  | {
      available: true;
      auditId: string;
      auditedAt: string;
      checks: AiReadinessCheck[];
    }
> {
  const audits = await AuditRepository.getAuditsByProject(projectId);
  const completedAudit = audits.find((a) => a.status === "completed");
  if (!completedAudit) {
    return {
      available: false,
      auditId: null,
      auditedAt: null,
      checks: [],
    };
  }

  const [issues, pages] = await Promise.all([
    AuditRepository.getIssuesForAudit(completedAudit.id, {}),
    AuditRepository.getPagesForAudit(completedAudit.id),
  ]);

  const aiBotBlockedCount = issues.filter(
    (i) => i.issueType === "ai-search-bot-blocked",
  ).length;
  const incompleteSchemaCount = issues.filter(
    (i) => i.issueType === "incomplete-schema",
  ).length;
  const sitemapBadCount = issues.filter(
    (i) => i.issueType === "sitemap-non-indexable",
  ).length;

  const okPages = pages.filter((p) => p.statusCode === 200);
  const indexableOkPages = okPages.filter((p) => p.isIndexable);
  const indexablePct =
    okPages.length > 0
      ? Math.round((indexableOkPages.length / okPages.length) * 100)
      : 0;

  const checks: AiReadinessCheck[] = [
    {
      key: "ai_bots_allowed",
      label: "Cho phép bot tìm kiếm AI trong robots.txt",
      passed: aiBotBlockedCount === 0,
      detail:
        aiBotBlockedCount === 0
          ? "Không phát hiện chặn OAI-SearchBot / Claude-SearchBot / PerplexityBot."
          : `Phát hiện ${aiBotBlockedCount} cảnh báo chặn bot tìm kiếm AI.`,
    },
    {
      key: "structured_data",
      label: "Dữ liệu có cấu trúc JSON-LD đầy đủ",
      passed: incompleteSchemaCount === 0,
      detail:
        incompleteSchemaCount === 0
          ? "Không phát hiện thiếu trường khuyến nghị trên các trang đã kiểm tra."
          : `${incompleteSchemaCount} trang thiếu trường khuyến nghị trong JSON-LD.`,
    },
    {
      key: "clean_sitemap",
      label: "Sitemap XML sạch, chỉ chứa URL indexable",
      passed: sitemapBadCount === 0,
      detail:
        sitemapBadCount === 0
          ? "Không phát hiện URL lỗi/chuyển hướng/noindex trong sitemap."
          : `${sitemapBadCount} URL trong sitemap không trả 200 indexable.`,
    },
    {
      key: "indexable_coverage",
      label: "Tỷ lệ trang 200 OK cho phép lập chỉ mục >= 80%",
      passed: okPages.length > 0 && indexablePct >= 80,
      detail:
        okPages.length > 0
          ? `${indexableOkPages.length}/${okPages.length} trang 200 OK (${indexablePct}%) indexable.`
          : "Chưa có trang 200 OK trong lần crawl này.",
    },
  ];

  return {
    available: true,
    auditId: completedAudit.id,
    auditedAt: completedAudit.startedAt,
    checks,
  };
}
