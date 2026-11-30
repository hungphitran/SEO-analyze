import { getProjectCrawlDiff } from "@/server/features/audit/services/ProjectCrawlDiffService";
import { DashboardService } from "@/server/features/dashboard/services/DashboardService";
import { KeywordOpportunityRepository } from "@/server/features/free-sources/repositories/KeywordOpportunityRepository";
import { getFreeSourcesStatus } from "@/server/features/free-sources/services/FreeSourcesService";
import { getGeoEvidenceSummary } from "@/server/features/free-sources/services/GeoEvidenceService";
import { getCruxVitals } from "@/server/features/free-sources/services/RealUserSignalsService";
import { readPagespeedSnapshot } from "@/shared/pagespeed-detail";
import { rateCruxMetric } from "@/shared/real-user-signals";
import {
  buildDecliningPages,
  buildStrikingDistanceRows,
  previousPeriod,
  sumSearchTotals,
  toDimensionRows,
} from "@/server/features/gsc/searchPerformanceReport";
import {
  GscNotConnectedError,
  GscService,
  isExpectedGrantFailure,
} from "@/server/features/gsc/services/GscService";
import { resolveDateRange } from "@/server/features/gsc/searchAnalytics";
import { ReportRepository } from "@/server/features/reports/repositories/ReportRepository";
import { ReportService } from "@/server/features/reports/services/ReportService";
import {
  renderSummaryReport,
  type SummaryReportInput,
} from "@/server/features/reports/services/summaryReportHtml";

const SUMMARY_REPORT_CLIENT_LABEL = "OpenSEO (tóm tắt tự động)";
const GSC_ROW_LIMIT = 1000;

/** First-party Search Console numbers, or null when GSC is not usable. */
async function collectGsc(
  projectId: string,
): Promise<SummaryReportInput["gsc"]> {
  const { startDate, endDate } = resolveDateRange({
    dateRange: "last_28_days",
  });
  const prev = previousPeriod(startDate, endDate);
  const get = (
    dimensions: ("date" | "query" | "page")[],
    range: { startDate: string; endDate: string },
    rowLimit: number,
  ) =>
    GscService.getPerformance({
      projectId,
      startDate: range.startDate,
      endDate: range.endDate,
      dimensions,
      rowLimit,
    });
  try {
    const [days, prevDays, queries, pages, prevPages, queryPages] =
      await Promise.all([
        get(["date"], { startDate, endDate }, 200),
        get(["date"], prev, 200),
        get(["query"], { startDate, endDate }, 10),
        get(["page"], { startDate, endDate }, GSC_ROW_LIMIT),
        get(["page"], prev, GSC_ROW_LIMIT),
        get(["query", "page"], { startDate, endDate }, GSC_ROW_LIMIT),
      ]);
    return {
      range: {
        startDate,
        endDate,
        prevStartDate: prev.startDate,
        prevEndDate: prev.endDate,
      },
      totals: sumSearchTotals(days.rows),
      prevTotals: sumSearchTotals(prevDays.rows),
      topQueries: toDimensionRows(queries.rows),
      topPages: toDimensionRows(pages.rows).slice(0, 10),
      striking: buildStrikingDistanceRows(queryPages.rows, 10),
      declining: buildDecliningPages(pages.rows, prevPages.rows, 10),
    };
  } catch (error) {
    if (
      error instanceof GscNotConnectedError ||
      isExpectedGrantFailure(error)
    ) {
      return null;
    }
    throw error;
  }
}

function toPsiReportRow(
  d: NonNullable<ReturnType<typeof readPagespeedSnapshot>>["mobile"],
) {
  return d
    ? {
        performance: d.scores.performance,
        accessibility: d.scores.accessibility,
        bestPractices: d.scores["best-practices"],
        seo: d.scores.seo,
        lcp: d.metrics.largestContentfulPaint.displayValue,
        cls: d.metrics.cumulativeLayoutShift.displayValue,
      }
    : null;
}

/**
 * Build and save the AI-free summary report for a project. Regenerating on the
 * same day updates that day's report instead of tripping the unique-title rule.
 */
export async function createSummaryReport(input: {
  projectId: string;
  organizationId: string;
  userId: string;
  projectName: string;
  domain: string | null;
}): Promise<{ reportId: string; title: string; created: boolean }> {
  const [
    gsc,
    overview,
    opportunities,
    crawlDiffRes,
    cruxRes,
    freeStatus,
    geoRes,
  ] = await Promise.all([
    collectGsc(input.projectId),
    DashboardService.getOverview({
      projectId: input.projectId,
      domain: input.domain,
    }),
    KeywordOpportunityRepository.list({
      projectId: input.projectId,
      limit: 10,
    }).catch(() => []),
    getProjectCrawlDiff({ projectId: input.projectId }).catch(() => null),
    getCruxVitals({ domain: input.domain }).catch(() => null),
    getFreeSourcesStatus({ projectId: input.projectId }).catch(() => null),
    getGeoEvidenceSummary(input.projectId).catch(() => null),
  ]);

  const crawlDiff: SummaryReportInput["crawlDiff"] =
    crawlDiffRes && crawlDiffRes.available
      ? {
          addedCount: crawlDiffRes.diff.changes.filter(
            (c) => c.changeType === "new_url",
          ).length,
          removedCount: crawlDiffRes.diff.changes.filter(
            (c) => c.changeType === "removed_url",
          ).length,
          statusRegressionsCount: crawlDiffRes.diff.changes.filter(
            (c) =>
              c.changeType === "status_changed" && c.severity === "critical",
          ).length,
          noindexChangesCount: crawlDiffRes.diff.changes.filter(
            (c) => c.changeType === "noindex_appeared",
          ).length,
          orphanGscUrlsCount: crawlDiffRes.diff.orphanCandidates.filter(
            (o) => o.source === "gsc",
          ).length,
          sampleOrphanUrls: crawlDiffRes.diff.orphanCandidates
            .filter((o) => o.source === "gsc")
            .slice(0, 10)
            .map((o) => o.url),
        }
      : null;

  let crux: SummaryReportInput["crux"] = null;
  if (cruxRes && cruxRes.state === "ready" && cruxRes.origin.status === "ok") {
    const metrics = cruxRes.origin.record.metrics;
    const lcpMs = metrics.lcp?.p75 ?? null;
    const inpMs = metrics.inp?.p75 ?? null;
    const cls = metrics.cls?.p75 ?? null;
    const ratings = [
      rateCruxMetric("lcp", lcpMs),
      rateCruxMetric("inp", inpMs),
      rateCruxMetric("cls", cls),
    ].filter((r): r is NonNullable<typeof r> => r !== null);
    const overallCategory = ratings.includes("poor")
      ? "Poor"
      : ratings.includes("needs-improvement")
        ? "Needs Improvement"
        : ratings.length > 0
          ? "Good"
          : null;
    crux = { lcpMs, inpMs, cls, overallCategory };
  }

  const geoEvidence: SummaryReportInput["geoEvidence"] =
    geoRes && (geoRes.bingAi.rowCount > 0 || geoRes.googleGenAi.rowCount > 0)
      ? {
          bingCitations: geoRes.bingAi.totalCitations,
          bingCitedPages: geoRes.bingAi.distinctCitedPages,
          googleGenAiImpressions: geoRes.googleGenAi.totalImpressions,
          googleGenAiPages: geoRes.googleGenAi.distinctPages,
        }
      : null;

  const psiSnap = freeStatus?.snapshots.find((s) => s.source === "pagespeed");
  const psiParsed = psiSnap?.summary
    ? readPagespeedSnapshot(psiSnap.summary)
    : null;
  const pagespeed: SummaryReportInput["pagespeed"] =
    psiParsed && (psiParsed.mobile || psiParsed.desktop)
      ? {
          url: psiParsed.url,
          mobile: toPsiReportRow(psiParsed.mobile),
          desktop: toPsiReportRow(psiParsed.desktop),
        }
      : null;

  const report = renderSummaryReport({
    projectName: input.projectName,
    domain: input.domain,
    generatedAt: new Date().toISOString(),
    gsc,
    audit: overview.audit,
    opportunities: opportunities.map((o) => ({
      query: o.query,
      rule: o.rule,
      score: o.score,
      whySuggested: o.whySuggested,
    })),
    crawlDiff,
    crux,
    pagespeed,
    geoEvidence,
  });
  const existing = await ReportRepository.findReportByTitle(
    input.projectId,
    report.title,
  );
  const saved = await ReportService.saveReport({
    projectId: input.projectId,
    organizationId: input.organizationId,
    reportId: existing?.id,
    title: report.title,
    summary: report.summary,
    html: report.html,
    skill: "summary-no-ai",
    createdBy: SUMMARY_REPORT_CLIENT_LABEL,
    createdByUserId: input.userId,
  });
  return {
    reportId: saved.reportId,
    title: saved.title,
    created: saved.created,
  };
}
