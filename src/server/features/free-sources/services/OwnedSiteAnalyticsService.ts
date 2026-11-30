import { SeoFactsRepository } from "@/server/features/free-sources/repositories/SeoFactsRepository";
import {
  collectBingFacts,
  collectGa4Facts,
  collectGscFacts,
} from "@/server/features/free-sources/services/ownedSiteSyncHelpers";
import { safeErrorMessage } from "@/server/lib/free-sources/redact";

export function normalizePageUrl(
  rawUrl: string,
  baseOrigin?: string | null,
): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === "(not set)") return null;
  try {
    let parsed: URL;
    if (trimmed.startsWith("/")) {
      if (!baseOrigin) {
        const [pathname, query] = trimmed.split("?", 2);
        const cleanPath =
          pathname.length > 1 ? pathname.replace(/\/+$/, "") : "/";
        return query !== undefined ? `${cleanPath}?${query}` : cleanPath;
      }
      parsed = new URL(trimmed, baseOrigin);
    } else {
      parsed = new URL(
        trimmed.includes("://") ? trimmed : `https://${trimmed}`,
      );
    }
    let host = parsed.hostname.toLowerCase();
    const isDefaultPort =
      (parsed.protocol === "http:" && parsed.port === "80") ||
      (parsed.protocol === "https:" && parsed.port === "443");
    if (parsed.port && !isDefaultPort) host += `:${parsed.port}`;
    let path = parsed.pathname || "/";
    if (path.length > 1) path = path.replace(/\/+$/, "");
    return `${parsed.protocol}//${host}${path}${parsed.search}`;
  } catch {
    return null;
  }
}

export function buildFactGrainKey(parts: {
  propertyId: string;
  factDate: string;
  grainType: "site" | "page" | "query" | "query_page";
  query?: string | null;
  normalizedUrl?: string | null;
  country?: string | null;
  device?: string | null;
}): string {
  return [
    parts.propertyId,
    parts.factDate,
    parts.grainType,
    parts.query ?? "",
    parts.normalizedUrl ?? "",
    parts.country ?? "",
    parts.device ?? "",
  ].join("|");
}

type AggregatedSeoMetrics = {
  clicks: number | null;
  impressions: number | null;
  ctr: number | null;
  averagePosition: number | null;
  organicSessions: number | null;
  keyEvents: number | null;
};

/**
 * Aggregates facts of the SAME source and grain without inventing zeros for
 * missing observations or averaging averages when impression weights are absent.
 */
export function aggregateSameGrainFacts(
  rows: Array<{
    clicks: number | null;
    impressions: number | null;
    averagePosition: number | null;
    organicSessions: number | null;
    keyEvents: number | null;
  }>,
): AggregatedSeoMetrics {
  if (rows.length === 0) {
    return {
      clicks: null,
      impressions: null,
      ctr: null,
      averagePosition: null,
      organicSessions: null,
      keyEvents: null,
    };
  }

  let clicksSum = 0;
  let hasClicks = false;
  let impressionsSum = 0;
  let hasImpressions = false;
  let weightedPosSum = 0;
  let weightedPosImpr = 0;
  let sessionsSum = 0;
  let hasSessions = false;
  let keyEventsSum = 0;
  let hasKeyEvents = false;

  for (const row of rows) {
    if (row.clicks !== null) {
      clicksSum += row.clicks;
      hasClicks = true;
    }
    if (row.impressions !== null) {
      impressionsSum += row.impressions;
      hasImpressions = true;
      if (row.averagePosition !== null && row.impressions > 0) {
        weightedPosSum += row.averagePosition * row.impressions;
        weightedPosImpr += row.impressions;
      }
    }
    if (row.organicSessions !== null) {
      sessionsSum += row.organicSessions;
      hasSessions = true;
    }
    if (row.keyEvents !== null) {
      keyEventsSum += row.keyEvents;
      hasKeyEvents = true;
    }
  }

  const clicks = hasClicks ? clicksSum : null;
  const impressions = hasImpressions ? impressionsSum : null;
  const ctr =
    clicks !== null && impressions !== null && impressions > 0
      ? clicks / impressions
      : null;
  const averagePosition =
    weightedPosImpr > 0 ? weightedPosSum / weightedPosImpr : null;

  return {
    clicks,
    impressions,
    ctr,
    averagePosition,
    organicSessions: hasSessions ? sessionsSum : null,
    keyEvents: hasKeyEvents ? keyEventsSum : null,
  };
}

function defaultPeriodDates(): { startDate: string; endDate: string } {
  const end = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  const start = new Date(end.getTime() - 27 * 24 * 60 * 60 * 1000);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

function previousWindowDates(current: { startDate: string; endDate: string }): {
  startDate: string;
  endDate: string;
} {
  const startMs = Date.parse(current.startDate);
  const prevEnd = new Date(startMs - 24 * 60 * 60 * 1000);
  const prevStart = new Date(prevEnd.getTime() - 27 * 24 * 60 * 60 * 1000);
  return {
    startDate: prevStart.toISOString().slice(0, 10),
    endDate: prevEnd.toISOString().slice(0, 10),
  };
}

export async function syncOwnedSiteFacts(input: {
  projectId: string;
  organizationId: string;
  source: "gsc" | "bing_webmaster" | "ga4";
  startDate?: string;
  endDate?: string;
}) {
  const hasExplicitRange = Boolean(input.startDate && input.endDate);
  const period = hasExplicitRange
    ? { startDate: input.startDate!, endDate: input.endDate! }
    : defaultPeriodDates();
  const prevGscPeriod =
    !hasExplicitRange && input.source === "gsc"
      ? previousWindowDates(period)
      : null;

  const runId = crypto.randomUUID();
  await SeoFactsRepository.createSyncRun({
    id: runId,
    projectId: input.projectId,
    organizationId: input.organizationId,
    source: input.source,
    periodStart: prevGscPeriod ? prevGscPeriod.startDate : period.startDate,
    periodEnd: period.endDate,
  });

  const ctx = {
    projectId: input.projectId,
    organizationId: input.organizationId,
    runId,
    period,
    prevGscPeriod,
  };

  try {
    const batch =
      input.source === "gsc"
        ? await collectGscFacts(ctx)
        : input.source === "bing_webmaster"
          ? await collectBingFacts(ctx)
          : await collectGa4Facts(ctx);

    const rowCount = await SeoFactsRepository.upsertDailyFacts(batch.facts);
    return await SeoFactsRepository.completeSyncRun({
      id: runId,
      projectId: input.projectId,
      rowCount,
      completeness: batch.completeness,
      coverageInfo: batch.coverageInfo,
    });
  } catch (error) {
    await SeoFactsRepository.failSyncRun({
      id: runId,
      projectId: input.projectId,
      errorCode: "SYNC_FAILED",
      errorMessage: safeErrorMessage(error),
    });
    throw error;
  }
}
