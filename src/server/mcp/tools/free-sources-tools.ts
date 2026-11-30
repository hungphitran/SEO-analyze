import { z } from "zod";
import { getProjectCrawlDiff } from "@/server/features/audit/services/ProjectCrawlDiffService";
import { KeywordOpportunityRepository } from "@/server/features/free-sources/repositories/KeywordOpportunityRepository";
import { getBingSiteDetails } from "@/server/features/free-sources/services/BingDetailsService";
import { getBingLinkSampleHistory } from "@/server/features/free-sources/services/BingLinkSnapshotService";
import { getFreeSourcesStatus } from "@/server/features/free-sources/services/FreeSourcesService";
import { getGeoEvidenceSummary } from "@/server/features/free-sources/services/GeoEvidenceService";
import { getCruxVitals } from "@/server/features/free-sources/services/RealUserSignalsService";
import { getSerpCompetitorGap } from "@/server/features/free-sources/services/SerpCompetitorGapService";
import { getSourceHealth } from "@/server/features/free-sources/services/SourceHealthService";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import {
  looseObjectOutputSchema,
  optionalMetaOutputSchema,
} from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { projectIdSchema } from "@/server/mcp/schemas";
import { formatMcpTable } from "@/server/mcp/table";
import { readPagespeedSnapshot } from "@/shared/pagespeed-detail";

const projectOnlyInput = {
  projectId: projectIdSchema,
};

const opportunitiesInput = {
  projectId: projectIdSchema,
  rule: z
    .enum([
      "ctr_opportunity",
      "near_top",
      "decaying",
      "growing",
      "cannibalization",
      "content_gap",
    ])
    .optional(),
  status: z.enum(["new", "in_progress", "resolved", "ignored"]).optional(),
  limit: z.number().int().min(1).max(200).optional(),
  includeClusters: z.boolean().optional(),
};

const crawlDiffInput = {
  projectId: projectIdSchema,
  currentAuditId: z.string().optional(),
  previousAuditId: z.string().optional(),
};

type ProjectOnlyArgs = z.infer<z.ZodObject<typeof projectOnlyInput>>;
type OpportunitiesArgs = z.infer<z.ZodObject<typeof opportunitiesInput>>;
type CrawlDiffArgs = z.infer<z.ZodObject<typeof crawlDiffInput>>;

export const getSourceHealthTool = {
  name: "get_source_health",
  config: {
    title: "Get free source health",
    description:
      "Check connection, freshness, quota status, and blocked paid-provider calls for all free owned-site SEO sources (GSC, Bing Webmaster, GA4, PageSpeed, CrUX, OpenSERP, Open PageRank).",
    inputSchema: projectOnlyInput,
    outputSchema: z.looseObject({
      projectId: z.string(),
      checkedAt: z.string(),
      freeSourcesOnly: z.boolean(),
      blockedProviderCallsTotal: z.number(),
      sources: z.array(looseObjectOutputSchema),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (_args: ProjectOnlyArgs, context) => {
    const health = await getSourceHealth({ projectId: context.project.id });
    const table = formatMcpTable(health.sources, [
      { header: "source", value: (s) => s.source },
      { header: "state", value: (s) => s.state },
      { header: "freshness", value: (s) => s.freshness },
      { header: "coverage", value: (s) => s.coverage },
      { header: "nextAction", value: (s) => s.nextSafeAction },
    ]);
    return mcpResponse({
      text: `Free Source Health (freeSourcesOnly=${health.freeSourcesOnly}, blockedPaidCalls=${health.blockedProviderCallsTotal}):\n\n${table}`,
      meta: buildProjectMeta(context, context.project.id),
      structuredContent: health,
    });
  }),
};

export const listKeywordOpportunitiesTool = {
  name: "list_keyword_opportunities",
  config: {
    title: "List keyword opportunities",
    description:
      "List owned-site keyword opportunities (CTR gaps, near-top 4-20, decaying, growing, cannibalization, SERP content gaps) and optional rule-based intent clusters. Uses GSC, Bing, audit CWV, and OpenSERP/SerpApi data with no invented volume or KD.",
    inputSchema: opportunitiesInput,
    outputSchema: z.looseObject({
      opportunities: z.array(looseObjectOutputSchema),
      clusters: z.array(looseObjectOutputSchema).optional(),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (args: OpportunitiesArgs, context) => {
    const opportunities = await KeywordOpportunityRepository.list({
      projectId: context.project.id,
      rule: args.rule,
      status: args.status,
      limit: args.limit ?? 50,
    });
    const clusters = args.includeClusters
      ? await KeywordOpportunityRepository.listClusters(context.project.id)
      : undefined;

    const table = formatMcpTable(opportunities.slice(0, 25), [
      { header: "query", value: (r) => r.query },
      { header: "rule", value: (r) => r.rule },
      { header: "score", value: (r) => r.score ?? "—" },
      { header: "status", value: (r) => r.status },
      { header: "reason", value: (r) => r.whySuggested },
    ]);

    return mcpResponse({
      text: `Keyword opportunities (${opportunities.length}):\n\n${table}`,
      meta: buildProjectMeta(context, context.project.id),
      structuredContent: {
        opportunities,
        ...(clusters ? { clusters } : {}),
      },
    });
  }),
};

export const getAuditCrawlDiffTool = {
  name: "get_audit_crawl_diff",
  config: {
    title: "Get audit crawl diff",
    description:
      "Compare two site audits (defaults to the two latest completed audits) to surface HTTP status regressions, new noindex directives, canonical/redirect changes, and sitemap/GSC orphan URLs.",
    inputSchema: crawlDiffInput,
    outputSchema: z.looseObject({
      available: z.boolean(),
      reason: z.string().optional(),
      currentAuditId: z.string().optional(),
      previousAuditId: z.string().optional(),
      diff: looseObjectOutputSchema.optional(),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (args: CrawlDiffArgs, context) => {
    const result = await getProjectCrawlDiff({
      projectId: context.project.id,
      currentAuditId: args.currentAuditId,
      previousAuditId: args.previousAuditId,
    });
    if (!result.available) {
      return mcpResponse({
        text: result.reason,
        meta: buildProjectMeta(context, context.project.id),
        structuredContent: result,
      });
    }
    const { diff } = result;
    return mcpResponse({
      text: `Crawl diff (${result.previousAuditId} -> ${result.currentAuditId}): ${diff.changes.length} changes, ${diff.orphanCandidates.length} orphan candidates, ${diff.coverageOverlapCount} overlapping URLs.`,
      meta: buildProjectMeta(context, context.project.id),
      structuredContent: result,
    });
  }),
};

export const getGeoEvidenceTool = {
  name: "get_geo_evidence",
  config: {
    title: "Get GEO / AI visibility evidence",
    description:
      "Return official first-party GEO evidence (Bing AI Performance citations vs Google Generative AI impressions kept strictly separate), AI crawler/schema readiness checks from the latest audit, and Bing Grounding x GSC query cross-check.",
    inputSchema: projectOnlyInput,
    outputSchema: z.looseObject({
      projectId: z.string(),
      bingAi: looseObjectOutputSchema,
      googleGenAi: looseObjectOutputSchema,
      aiReadiness: looseObjectOutputSchema,
      groundingCrossCheck: looseObjectOutputSchema,
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (_args: ProjectOnlyArgs, context) => {
    const summary = await getGeoEvidenceSummary(context.project.id);
    return mcpResponse({
      text: `GEO Evidence: Bing AI Citations=${summary.bingAi.totalCitations} (${summary.bingAi.distinctCitedPages} pages); Google GenAI Impressions=${summary.googleGenAi.totalImpressions} (${summary.googleGenAi.distinctPages} pages); AI Readiness available=${summary.aiReadiness.available}.`,
      meta: buildProjectMeta(context, context.project.id),
      structuredContent: summary,
    });
  }),
};

export const getFreeSiteSignalsTool = {
  name: "get_free_site_signals",
  config: {
    title: "Get free site signals",
    description:
      "Aggregate free owned-site signals: Bing Webmaster pages/links/crawl issues + link sample history, PageSpeed Insights Lighthouse snapshot, CrUX real-user Core Web Vitals, and SERP competitor overlap & content gaps from tracked keywords.",
    inputSchema: projectOnlyInput,
    outputSchema: z.looseObject({
      bing: looseObjectOutputSchema,
      bingLinkHistory: looseObjectOutputSchema,
      pagespeed: looseObjectOutputSchema,
      crux: looseObjectOutputSchema,
      serpCompetitorGap: looseObjectOutputSchema,
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (_args: ProjectOnlyArgs, context) => {
    const [bing, bingLinkHistory, freeSourcesStatus, crux, serpCompetitorGap] =
      await Promise.all([
        getBingSiteDetails({ projectId: context.project.id }),
        getBingLinkSampleHistory(context.project.id),
        getFreeSourcesStatus({ projectId: context.project.id }),
        getCruxVitals({ domain: context.project.domain }).catch((err) => ({
          state: "error" as const,
          message: err instanceof Error ? err.message : String(err),
        })),
        getSerpCompetitorGap({
          projectId: context.project.id,
          projectDomain: context.project.domain ?? null,
        }),
      ]);

    const pagespeedSnapshot = freeSourcesStatus.snapshots.find(
      (s) => s.source === "pagespeed",
    );
    const pagespeedDetail = pagespeedSnapshot?.summary
      ? readPagespeedSnapshot(pagespeedSnapshot.summary)
      : null;
    const pagespeed = {
      configured: freeSourcesStatus.pagespeed.configured,
      status: pagespeedSnapshot?.status ?? "not_run",
      fetchedAt: pagespeedSnapshot?.fetchedAt ?? null,
      message: pagespeedSnapshot?.message ?? null,
      url: pagespeedDetail?.url ?? null,
      mobileScores: pagespeedDetail?.mobile?.scores ?? null,
      desktopScores: pagespeedDetail?.desktop?.scores ?? null,
    };

    return mcpResponse({
      text: `Free site signals: Bing connected=${bing.connected}, PageSpeed status=${pagespeed.status}, CrUX state=${crux.state}, SERP competitors=${serpCompetitorGap.competitors.length}, Content gaps=${serpCompetitorGap.contentGapCandidates.length}.`,
      meta: buildProjectMeta(context, context.project.id),
      structuredContent: {
        bing,
        bingLinkHistory,
        pagespeed,
        crux,
        serpCompetitorGap,
      },
    });
  }),
};
