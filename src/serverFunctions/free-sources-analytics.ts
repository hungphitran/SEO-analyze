import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOrgPermission } from "@/server/auth/org-gate";
import { getProjectCrawlDiff } from "@/server/features/audit/services/ProjectCrawlDiffService";
import { getBingLinkSampleHistory } from "@/server/features/free-sources/services/BingLinkSnapshotService";
import { KeywordOpportunityRepository } from "@/server/features/free-sources/repositories/KeywordOpportunityRepository";
import { SeoFactsRepository } from "@/server/features/free-sources/repositories/SeoFactsRepository";
import {
  commitGeoCsvImport,
  getGeoEvidenceSummary,
  previewGeoCsvImport,
  rollbackGeoImportBatch,
} from "@/server/features/free-sources/services/GeoEvidenceService";
import { refreshKeywordOpportunitiesFromFacts } from "@/server/features/free-sources/services/refreshKeywordOpportunities";
import { syncAllConnectedOwnedSources } from "@/server/features/free-sources/services/syncAllOwnedSources";
import {
  acknowledgeSeoAlertEvent,
  evaluateProjectAlerts,
  getSeoAlertConfig,
  listSeoAlertEvents,
  saveSeoAlertConfig,
} from "@/server/features/free-sources/services/SeoAlertService";
import { getSerpCompetitorGap } from "@/server/features/free-sources/services/SerpCompetitorGapService";
import { requireProjectContext } from "@/serverFunctions/middleware";

const projectOnlySchema = z.object({
  projectId: z.string().min(1),
});

const listOpportunitiesSchema = z.object({
  projectId: z.string().min(1),
  status: z.enum(["new", "in_progress", "resolved", "ignored"]).optional(),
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
  limit: z.number().int().min(1).max(200).optional(),
});

const updateOpportunitySchema = z.object({
  projectId: z.string().min(1),
  opportunityId: z.string().min(1),
  status: z.enum(["new", "in_progress", "resolved", "ignored"]),
  note: z.string().max(1000).nullable().optional(),
});

const geoMappingSchema = z
  .object({
    dateColumn: z.string().min(1),
    metricColumn: z.string().min(1),
    pageColumn: z.string().optional(),
    queryColumn: z.string().optional(),
    countryColumn: z.string().optional(),
    deviceColumn: z.string().optional(),
  })
  .optional();

const previewGeoCsvSchema = z.object({
  projectId: z.string().min(1),
  source: z.enum(["bing_ai_csv", "google_genai_csv"]),
  csvText: z.string().min(1),
  mapping: geoMappingSchema,
});

const commitGeoCsvSchema = z.object({
  projectId: z.string().min(1),
  source: z.enum(["bing_ai_csv", "google_genai_csv"]),
  reportType: z.string().min(1).max(100),
  filename: z.string().min(1).max(255),
  csvText: z.string().min(1),
  allowOutOfScope: z.boolean().optional(),
  mapping: geoMappingSchema,
});

const rollbackGeoSchema = z.object({
  projectId: z.string().min(1),
  batchId: z.string().min(1),
});

export const refreshKeywordOpportunitiesFn = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectOnlySchema)
  .handler(async ({ context }) =>
    refreshKeywordOpportunitiesFromFacts({
      projectId: context.projectId,
      organizationId: context.organizationId,
    }),
  );

export const listKeywordOpportunitiesFn = createServerFn({ method: "GET" })
  .middleware(requireProjectContext)
  .validator(listOpportunitiesSchema)
  .handler(async ({ data, context }) =>
    KeywordOpportunityRepository.list({
      projectId: context.projectId,
      status: data.status,
      rule: data.rule,
      limit: data.limit,
    }),
  );

export const updateOpportunityActionFn = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(updateOpportunitySchema)
  .handler(async ({ data, context }) =>
    KeywordOpportunityRepository.updateAction({
      projectId: context.projectId,
      opportunityId: data.opportunityId,
      status: data.status,
      note: data.note,
      ownerUserId: context.userId,
    }),
  );

export const listKeywordClustersFn = createServerFn({ method: "GET" })
  .middleware(requireProjectContext)
  .validator(projectOnlySchema)
  .handler(async ({ context }) =>
    KeywordOpportunityRepository.listClusters(context.projectId),
  );

export const previewGeoCsvFn = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(previewGeoCsvSchema)
  .handler(async ({ data, context }) => {
    requireOrgPermission(context, { integration: ["manage"] });
    return previewGeoCsvImport({
      source: data.source,
      csvText: data.csvText,
      projectDomain: context.project.domain ?? "",
      mapping: data.mapping,
    });
  });

export const commitGeoCsvFn = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(commitGeoCsvSchema)
  .handler(async ({ data, context }) => {
    requireOrgPermission(context, { integration: ["manage"] });
    return commitGeoCsvImport({
      projectId: context.projectId,
      organizationId: context.organizationId,
      userId: context.userId,
      source: data.source,
      reportType: data.reportType,
      filename: data.filename,
      csvText: data.csvText,
      projectDomain: context.project.domain ?? "",
      allowOutOfScope: data.allowOutOfScope,
      mapping: data.mapping,
    });
  });

export const rollbackGeoBatchFn = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(rollbackGeoSchema)
  .handler(async ({ data, context }) => {
    requireOrgPermission(context, { integration: ["manage"] });
    return rollbackGeoImportBatch({
      projectId: context.projectId,
      batchId: data.batchId,
    });
  });

export const getGeoEvidenceFn = createServerFn({ method: "GET" })
  .middleware(requireProjectContext)
  .validator(projectOnlySchema)
  .handler(async ({ context }) => getGeoEvidenceSummary(context.projectId));

const crawlDiffSchema = z.object({
  projectId: z.string().min(1),
  currentAuditId: z.string().min(1),
  previousAuditId: z.string().min(1).optional(),
});

export const getAuditCrawlDiffFn = createServerFn({ method: "GET" })
  .middleware(requireProjectContext)
  .validator(crawlDiffSchema)
  .handler(async ({ data, context }) =>
    getProjectCrawlDiff({
      projectId: context.projectId,
      currentAuditId: data.currentAuditId,
      previousAuditId: data.previousAuditId,
    }),
  );

export const getBingLinkHistoryFn = createServerFn({ method: "GET" })
  .middleware(requireProjectContext)
  .validator(projectOnlySchema)
  .handler(async ({ context }) => getBingLinkSampleHistory(context.projectId));

export const syncAllOwnedSiteFactsFn = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectOnlySchema)
  .handler(async ({ context }) => {
    requireOrgPermission(context, { integration: ["manage"] });
    return syncAllConnectedOwnedSources({
      projectId: context.projectId,
      organizationId: context.organizationId,
    });
  });

export const getLatestSyncRunsFn = createServerFn({ method: "GET" })
  .middleware(requireProjectContext)
  .validator(projectOnlySchema)
  .handler(async ({ context }) =>
    SeoFactsRepository.listLatestSyncRunsByProject(context.projectId),
  );

export const getSerpCompetitorGapFn = createServerFn({ method: "GET" })
  .middleware(requireProjectContext)
  .validator(projectOnlySchema)
  .handler(async ({ context }) =>
    getSerpCompetitorGap({
      projectId: context.projectId,
      projectDomain: context.project.domain ?? null,
    }),
  );

const saveAlertConfigSchema = z.object({
  projectId: z.string().min(1),
  enabled: z.boolean(),
  webhookUrl: z.string().max(1000).nullable(),
  clickDropThresholdPct: z.number().int().min(5).max(90),
  alertOnNewCriticalIssues: z.boolean(),
  alertOnCwvDegradation: z.boolean(),
});

const acknowledgeAlertSchema = z.object({
  projectId: z.string().min(1),
  eventId: z.string().min(1),
});

export const getSeoAlertConfigFn = createServerFn({ method: "GET" })
  .middleware(requireProjectContext)
  .validator(projectOnlySchema)
  .handler(async ({ context }) => getSeoAlertConfig(context.projectId));

export const saveSeoAlertConfigFn = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(saveAlertConfigSchema)
  .handler(async ({ data, context }) => {
    requireOrgPermission(context, { integration: ["manage"] });
    return saveSeoAlertConfig({
      projectId: context.projectId,
      organizationId: context.organizationId,
      enabled: data.enabled,
      webhookUrl: data.webhookUrl,
      clickDropThresholdPct: data.clickDropThresholdPct,
      alertOnNewCriticalIssues: data.alertOnNewCriticalIssues,
      alertOnCwvDegradation: data.alertOnCwvDegradation,
    });
  });

export const listSeoAlertEventsFn = createServerFn({ method: "GET" })
  .middleware(requireProjectContext)
  .validator(projectOnlySchema)
  .handler(async ({ context }) => listSeoAlertEvents(context.projectId));

export const evaluateSeoAlertsNowFn = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectOnlySchema)
  .handler(async ({ context }) => {
    requireOrgPermission(context, { integration: ["manage"] });
    return evaluateProjectAlerts({
      projectId: context.projectId,
      organizationId: context.organizationId,
    });
  });

export const acknowledgeSeoAlertFn = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(acknowledgeAlertSchema)
  .handler(async ({ data, context }) =>
    acknowledgeSeoAlertEvent({
      projectId: context.projectId,
      eventId: data.eventId,
    }),
  );
