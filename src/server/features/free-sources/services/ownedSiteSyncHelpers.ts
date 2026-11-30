import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { BingWebmasterConnectionRepository } from "@/server/features/free-sources/repositories/BingWebmasterConnectionRepository";
import type { SeoDailyFactInsert } from "@/server/features/free-sources/repositories/SeoFactsRepository";
import { openBingApiKey } from "@/server/features/free-sources/services/BingDetailsService";
import {
  buildFactGrainKey,
  normalizePageUrl,
} from "@/server/features/free-sources/services/OwnedSiteAnalyticsService";
import { Ga4ConnectionRepository } from "@/server/features/ga4/repositories/Ga4ConnectionRepository";
import { Ga4ReportingService } from "@/server/features/ga4/services/Ga4ReportingService";
import { GscService } from "@/server/features/gsc/services/GscService";
import { getBingQueryStats } from "@/server/lib/free-sources/bing";
import { getBingPageStats } from "@/server/lib/free-sources/bing-extended";
import { projectWebsiteUrlFromDomain } from "@/server/lib/free-sources/project-url";

type SyncFactBatch = {
  facts: SeoDailyFactInsert[];
  completeness: "complete" | "partial" | "sampled";
  coverageInfo: string;
};

type SyncCtx = {
  projectId: string;
  organizationId: string;
  runId: string;
  period: { startDate: string; endDate: string };
  prevGscPeriod: { startDate: string; endDate: string } | null;
};

export async function collectGscFacts(ctx: SyncCtx): Promise<SyncFactBatch> {
  const fetchGscWindow = (range: { startDate: string; endDate: string }) =>
    GscService.getPerformance({
      projectId: ctx.projectId,
      dimensions: ["date", "query", "page"],
      startDate: range.startDate,
      endDate: range.endDate,
      rowLimit: 5000,
      startRow: 0,
      type: "web",
      dataState: "final",
    });

  const [currRes, prevRes] = await Promise.all([
    fetchGscWindow(ctx.period),
    ctx.prevGscPeriod
      ? fetchGscWindow(ctx.prevGscPeriod)
      : Promise.resolve(null),
  ]);

  const allRows = [...currRes.rows, ...(prevRes ? prevRes.rows : [])];
  const facts: SeoDailyFactInsert[] = allRows.map((row) => {
    const factDate = row.keys?.[0] ?? ctx.period.endDate;
    const query = row.keys?.[1] ?? null;
    const pageUrl = row.keys?.[2] ?? null;
    const normalizedUrl = pageUrl ? normalizePageUrl(pageUrl) : null;
    return {
      id: crypto.randomUUID(),
      projectId: ctx.projectId,
      organizationId: ctx.organizationId,
      propertyId: currRes.siteUrl,
      source: "gsc",
      factDate,
      grainType: "query_page",
      grainKey: buildFactGrainKey({
        propertyId: currRes.siteUrl,
        factDate,
        grainType: "query_page",
        query,
        normalizedUrl,
      }),
      query,
      pageUrl,
      normalizedUrl,
      country: null,
      device: null,
      clicks: row.clicks,
      impressions: row.impressions,
      ctr: row.ctr ?? null,
      averagePosition: row.position ?? null,
      organicSessions: null,
      keyEvents: null,
      provenance: "GSC Search Analytics API (final, Pacific Time)",
      syncRunId: ctx.runId,
    };
  });

  const isTruncated =
    currRes.rows.length >= 5000 || (prevRes?.rows.length ?? 0) >= 5000;
  const rangeStart = ctx.prevGscPeriod
    ? ctx.prevGscPeriod.startDate
    : ctx.period.startDate;
  return {
    facts,
    completeness: isTruncated ? "partial" : "complete",
    coverageInfo: `GSC ${allRows.length} rows (${rangeStart}..${ctx.period.endDate})`,
  };
}

export async function collectBingFacts(ctx: SyncCtx): Promise<SyncFactBatch> {
  const conn = await BingWebmasterConnectionRepository.getByProjectId(
    ctx.projectId,
  );
  if (!conn) {
    throw new Error("Bing Webmaster is not connected for this project.");
  }
  const opened = await openBingApiKey(conn.encryptedApiKey);
  if (!opened.ok) {
    throw new Error(opened.message);
  }
  const sinceMs = Date.parse(ctx.period.startDate);
  const querySummary = await getBingQueryStats({
    apiKey: opened.apiKey,
    siteUrl: conn.siteUrl,
    sinceMs,
    limit: 200,
  });
  const pageSummary = await getBingPageStats({
    apiKey: opened.apiKey,
    siteUrl: conn.siteUrl,
    sinceMs,
    limit: 200,
  }).catch(() => null);

  const facts: SeoDailyFactInsert[] = [];
  for (const row of querySummary.queries) {
    facts.push({
      id: crypto.randomUUID(),
      projectId: ctx.projectId,
      organizationId: ctx.organizationId,
      propertyId: conn.siteUrl,
      source: "bing_webmaster",
      factDate: ctx.period.endDate,
      grainType: "query",
      grainKey: buildFactGrainKey({
        propertyId: conn.siteUrl,
        factDate: ctx.period.endDate,
        grainType: "query",
        query: row.query,
      }),
      query: row.query,
      pageUrl: null,
      normalizedUrl: null,
      country: null,
      device: null,
      clicks: row.clicks,
      impressions: row.impressions,
      ctr: row.impressions > 0 ? row.clicks / row.impressions : null,
      averagePosition: row.avgImpressionPosition ?? null,
      organicSessions: null,
      keyEvents: null,
      provenance: "Bing Webmaster JSON API (GetQueryStats)",
      syncRunId: ctx.runId,
    });
  }
  for (const page of pageSummary?.pages ?? []) {
    const normalizedUrl = normalizePageUrl(page.url, conn.siteUrl);
    facts.push({
      id: crypto.randomUUID(),
      projectId: ctx.projectId,
      organizationId: ctx.organizationId,
      propertyId: conn.siteUrl,
      source: "bing_webmaster",
      factDate: ctx.period.endDate,
      grainType: "page",
      grainKey: buildFactGrainKey({
        propertyId: conn.siteUrl,
        factDate: ctx.period.endDate,
        grainType: "page",
        normalizedUrl: normalizedUrl ?? page.url,
      }),
      query: null,
      pageUrl: page.url,
      normalizedUrl,
      country: null,
      device: null,
      clicks: page.clicks,
      impressions: page.impressions,
      ctr: page.impressions > 0 ? page.clicks / page.impressions : null,
      averagePosition: page.avgImpressionPosition ?? null,
      organicSessions: null,
      keyEvents: null,
      provenance: "Bing Webmaster JSON API (GetPageStats)",
      syncRunId: ctx.runId,
    });
  }

  return {
    facts,
    completeness: "partial",
    coverageInfo: `Bing ${querySummary.queries.length} queries, ${pageSummary?.pages.length ?? 0} pages`,
  };
}

export async function collectGa4Facts(ctx: SyncCtx): Promise<SyncFactBatch> {
  const [conn, projectRow] = await Promise.all([
    Ga4ConnectionRepository.getByProjectId(ctx.projectId),
    db
      .select({ domain: projects.domain })
      .from(projects)
      .where(eq(projects.id, ctx.projectId))
      .limit(1)
      .then((rows) => rows[0] ?? null),
  ]);
  if (!conn) {
    throw new Error("GA4 is not connected for this project.");
  }
  const baseOrigin = projectWebsiteUrlFromDomain(projectRow?.domain);
  const report = await Ga4ReportingService.runReport({
    projectId: ctx.projectId,
    kind: "landing_pages",
    startDate: ctx.period.startDate,
    endDate: ctx.period.endDate,
    limit: 500,
    offset: 0,
    channel: "organic_search",
  });

  const facts: SeoDailyFactInsert[] = report.rows.map((row) => {
    const pageUrl =
      typeof row.landingPagePlusQueryString === "string"
        ? row.landingPagePlusQueryString
        : null;
    const normalizedUrl = pageUrl
      ? normalizePageUrl(pageUrl, baseOrigin)
      : null;
    const sessions = typeof row.sessions === "number" ? row.sessions : null;
    const keyEvents = typeof row.keyEvents === "number" ? row.keyEvents : null;
    return {
      id: crypto.randomUUID(),
      projectId: ctx.projectId,
      organizationId: ctx.organizationId,
      propertyId: conn.propertyId,
      source: "ga4",
      factDate: ctx.period.endDate,
      grainType: "page",
      grainKey: buildFactGrainKey({
        propertyId: conn.propertyId,
        factDate: ctx.period.endDate,
        grainType: "page",
        normalizedUrl: normalizedUrl ?? pageUrl,
      }),
      query: null,
      pageUrl,
      normalizedUrl,
      country: null,
      device: null,
      clicks: null,
      impressions: null,
      ctr: null,
      averagePosition: null,
      organicSessions: sessions,
      keyEvents,
      provenance: "GA4 Data API (Organic Search landing pages)",
      syncRunId: ctx.runId,
    };
  });

  return {
    facts,
    completeness: "partial",
    coverageInfo: `GA4 ${report.rows.length} organic landing pages`,
  };
}
