import { BingWebmasterConnectionRepository } from "@/server/features/free-sources/repositories/BingWebmasterConnectionRepository";
import { recordBingLinkSnapshot } from "@/server/features/free-sources/services/BingLinkSnapshotService";
import { AppError } from "@/server/lib/errors";
import {
  bingRefreshMessage,
  getBingQueryStats,
  type BingQuerySummary,
} from "@/server/lib/free-sources/bing";
import {
  getBingCrawlIssues,
  getBingLinkCounts,
  getBingPageStats,
  type BingCrawlIssuesSummary,
  type BingLinkCountsSummary,
  type BingPageSummary,
} from "@/server/lib/free-sources/bing-extended";
import { openSecret } from "@/server/lib/free-sources/secret-box";

const QUERY_LIMIT = 25;
const TWENTY_EIGHT_DAYS_MS = 28 * 24 * 60 * 60 * 1000;

export async function openBingApiKey(
  encryptedApiKey: string,
): Promise<{ ok: true; apiKey: string } | { ok: false; message: string }> {
  try {
    return { ok: true, apiKey: await openSecret(encryptedApiKey) };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AppError && error.code === "AUTH_CONFIG_MISSING"
          ? error.message
          : "The stored Bing Webmaster key could not be decrypted. Disconnect and save the key again after checking BETTER_AUTH_SECRET.",
    };
  }
}

type BingSectionResult<T> =
  | { status: "ok"; data: T }
  | { status: "error"; message: string };

export async function getBingSiteDetails(input: { projectId: string }): Promise<
  | { connected: false }
  | {
      connected: true;
      siteUrl: string;
      error: string | null;
      queries: BingSectionResult<BingQuerySummary> | null;
      pages: BingSectionResult<BingPageSummary> | null;
      links: BingSectionResult<BingLinkCountsSummary> | null;
      crawlIssues: BingSectionResult<BingCrawlIssuesSummary> | null;
    }
> {
  const connection = await BingWebmasterConnectionRepository.getByProjectId(
    input.projectId,
  );
  if (!connection) return { connected: false };

  const opened = await openBingApiKey(connection.encryptedApiKey);
  if (!opened.ok) {
    return {
      connected: true,
      siteUrl: connection.siteUrl,
      error: opened.message,
      queries: null,
      pages: null,
      links: null,
      crawlIssues: null,
    };
  }

  const { apiKey } = opened;
  const sinceMs = Date.now() - TWENTY_EIGHT_DAYS_MS;
  const settle = async <T>(
    fn: () => Promise<T>,
  ): Promise<BingSectionResult<T>> => {
    try {
      return { status: "ok", data: await fn() };
    } catch (error) {
      return {
        status: "error",
        message: bingRefreshMessage(error, apiKey),
      };
    }
  };

  // Run sequentially to avoid triggering Bing's shared-IP throttling on bursts.
  const queries = await settle(() =>
    getBingQueryStats({
      apiKey,
      siteUrl: connection.siteUrl,
      sinceMs,
      limit: QUERY_LIMIT,
    }),
  );
  const pages = await settle(() =>
    getBingPageStats({
      apiKey,
      siteUrl: connection.siteUrl,
      sinceMs,
      limit: QUERY_LIMIT,
    }),
  );
  const links = await settle(() =>
    getBingLinkCounts({
      apiKey,
      siteUrl: connection.siteUrl,
      limit: QUERY_LIMIT,
    }),
  );
  if (links.status === "ok" && links.data.links.length > 0) {
    await recordBingLinkSnapshot({
      projectId: input.projectId,
      organizationId: connection.organizationId,
      rows: links.data.links.map((item) => ({
        targetUrl: item.url,
        referringDomain: connection.siteUrl,
        referringUrl: null,
        anchorText: null,
        linkCount: item.count,
      })),
    }).catch(() => null);
  }
  const crawlIssues = await settle(() =>
    getBingCrawlIssues({
      apiKey,
      siteUrl: connection.siteUrl,
      limit: QUERY_LIMIT,
    }),
  );

  return {
    connected: true,
    siteUrl: connection.siteUrl,
    error: null,
    queries,
    pages,
    links,
    crawlIssues,
  };
}

/** Captures a single Bing Webmaster backlink sample snapshot for diffing over time. */
export async function captureBingLinkSnapshotForProject(projectId: string) {
  const connection =
    await BingWebmasterConnectionRepository.getByProjectId(projectId);
  if (!connection) return null;
  const opened = await openBingApiKey(connection.encryptedApiKey);
  if (!opened.ok) return null;
  const links = await getBingLinkCounts({
    apiKey: opened.apiKey,
    siteUrl: connection.siteUrl,
    limit: QUERY_LIMIT,
  });
  if (links.links.length === 0) return null;
  return recordBingLinkSnapshot({
    projectId,
    organizationId: connection.organizationId,
    rows: links.links.map((item) => ({
      targetUrl: item.url,
      referringDomain: connection.siteUrl,
      referringUrl: null,
      anchorText: null,
      linkCount: item.count,
    })),
  });
}
