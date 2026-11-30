import { Ga4ConnectionRepository } from "@/server/features/ga4/repositories/Ga4ConnectionRepository";
import { SeoFactsRepository } from "@/server/features/free-sources/repositories/SeoFactsRepository";
import { getFreeSourcesStatus } from "@/server/features/free-sources/services/FreeSourcesService";
import { getBlockedProviderCallsStats } from "@/server/lib/provider-access";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";
import type { DataState } from "@/shared/evidence-envelope";
import type {
  FreeSourceSnapshotView,
  FreeSourcesStatus,
  ProjectSourceHealthReport,
  SourceFreshness,
  SourceHealthEntry,
} from "@/shared/free-sources-mode";

const STALE_THRESHOLD_MS = 48 * 60 * 60 * 1000;

type LatestSyncRun = {
  state: string;
  completedAt: string | null;
  errorMessage: string | null;
} | null;

function computeFreshness(
  fetchedAt: string | null | undefined,
  nowMs: number,
): SourceFreshness {
  if (!fetchedAt) return "unknown";
  const parsed = Date.parse(fetchedAt);
  if (!Number.isFinite(parsed)) return "unknown";
  return nowMs - parsed > STALE_THRESHOLD_MS ? "stale" : "fresh";
}

function newestIso(a: string | null, b: string | null): string | null {
  const ta = a ? Date.parse(a) : Number.NaN;
  const tb = b ? Date.parse(b) : Number.NaN;
  if (!Number.isFinite(ta)) return Number.isFinite(tb) ? b : null;
  if (!Number.isFinite(tb)) return a;
  return ta >= tb ? a : b;
}

function resolveCombinedHealth(input: {
  configured: boolean;
  connected: boolean;
  snap?: FreeSourceSnapshotView;
  syncRun?: LatestSyncRun;
  nowMs: number;
}): {
  state: DataState;
  freshness: SourceFreshness;
  lastSuccessAt: string | null;
  lastError: string | null;
} {
  if (!input.configured || !input.connected) {
    return {
      state: "not_configured",
      freshness: "unknown",
      lastSuccessAt: null,
      lastError: null,
    };
  }
  const snapOkAt = input.snap?.status === "ok" ? input.snap.fetchedAt : null;
  const runOkAt =
    input.syncRun?.state === "completed" ? input.syncRun.completedAt : null;
  const lastSuccessAt = newestIso(snapOkAt, runOkAt);
  const lastError =
    input.syncRun?.state === "failed"
      ? input.syncRun.errorMessage
      : input.snap?.status === "error"
        ? input.snap.message
        : null;
  const freshness = computeFreshness(lastSuccessAt, input.nowMs);
  const state: DataState = lastSuccessAt
    ? freshness === "stale"
      ? "stale"
      : "ok"
    : lastError
      ? "provider_error"
      : "insufficient_data";
  return { state, freshness, lastSuccessAt, lastError };
}

function buildGscHealth(
  status: FreeSourcesStatus,
  snap: FreeSourceSnapshotView | undefined,
  syncRun: LatestSyncRun,
  nowMs: number,
): SourceHealthEntry {
  const { state, freshness, lastSuccessAt, lastError } = resolveCombinedHealth({
    configured: status.googleSearchConsole.configured,
    connected: status.googleSearchConsole.connected,
    snap,
    syncRun,
    nowMs,
  });
  let nextSafeAction = "Sẵn sàng.";
  if (!status.googleSearchConsole.configured) {
    nextSafeAction =
      "Cấu hình GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET trên máy chủ.";
  } else if (!status.googleSearchConsole.connected) {
    nextSafeAction = "Kết nối và chọn property đã xác minh.";
  } else if (state === "stale" || state === "insufficient_data") {
    nextSafeAction = "Chạy đồng bộ để cập nhật dữ liệu 28 ngày gần nhất.";
  }
  return {
    source: "gsc",
    label: "Google Search Console",
    configured: status.googleSearchConsole.configured,
    verified: status.googleSearchConsole.connected,
    state,
    lastSuccessAt,
    freshness,
    coverage: status.googleSearchConsole.siteUrl ?? "Chưa chọn property",
    quotaSummary: "Hạn mức miễn phí theo Google Cloud OAuth",
    lastError,
    nextSafeAction,
  };
}

function buildBingHealth(
  status: FreeSourcesStatus,
  snap: FreeSourceSnapshotView | undefined,
  syncRun: LatestSyncRun,
  nowMs: number,
): SourceHealthEntry {
  const { state, freshness, lastSuccessAt, lastError } = resolveCombinedHealth({
    configured: status.bing.canStoreKey,
    connected: status.bing.connected,
    snap,
    syncRun,
    nowMs,
  });
  let nextSafeAction = "Sẵn sàng.";
  if (!status.bing.canStoreKey) {
    nextSafeAction = "Đặt BETTER_AUTH_SECRET (>= 32 ký tự) để mã hóa API key.";
  } else if (!status.bing.connected) {
    nextSafeAction =
      "Nhập API key và chọn site đã xác minh trong Bing Webmaster.";
  } else if (state === "stale" || state === "insufficient_data") {
    nextSafeAction = "Đồng bộ lại dữ liệu Bing Webmaster.";
  }
  return {
    source: "bing_webmaster",
    label: "Bing Webmaster",
    configured: status.bing.canStoreKey,
    verified: status.bing.connected,
    state,
    lastSuccessAt,
    freshness,
    coverage: status.bing.siteUrl ?? "Chưa chọn site",
    quotaSummary: "Theo API key của tài khoản Bing Webmaster",
    lastError,
    nextSafeAction,
  };
}

function buildPagespeedHealth(
  status: FreeSourcesStatus,
  snap: FreeSourceSnapshotView | undefined,
  nowMs: number,
): SourceHealthEntry {
  const { state, freshness, lastSuccessAt, lastError } = resolveCombinedHealth({
    configured: status.pagespeed.configured,
    connected: status.pagespeed.configured,
    snap,
    nowMs,
  });
  return {
    source: "pagespeed",
    label: "PageSpeed Insights",
    configured: status.pagespeed.configured,
    verified: status.pagespeed.configured,
    state,
    lastSuccessAt,
    freshness,
    coverage: "Lab Lighthouse (origin/URL khi chạy)",
    quotaSummary: "PAGESPEED_API_KEY (không chạy cron tự động)",
    lastError,
    nextSafeAction: status.pagespeed.configured
      ? "Sẵn sàng cho kiểm tra Lighthouse miễn phí."
      : "Thiết lập PAGESPEED_API_KEY trên máy chủ.",
  };
}

export async function getSourceHealth(input: {
  projectId: string;
}): Promise<ProjectSourceHealthReport> {
  const now = new Date();
  const nowMs = now.getTime();
  const [
    status,
    ga4,
    syncRuns,
    serpProvider,
    openSerpEnabled,
    openSerpUrl,
    openSerpMax,
    serpApiKey,
    serpApiMax,
  ] = await Promise.all([
    getFreeSourcesStatus(input),
    Ga4ConnectionRepository.getByProjectId(input.projectId),
    SeoFactsRepository.listLatestSyncRunsByProject(input.projectId),
    getOptionalEnvValue("SERP_PROVIDER"),
    getOptionalEnvValue("OPENSERP_ENABLED"),
    getOptionalEnvValue("OPENSERP_URL"),
    getOptionalEnvValue("OPENSERP_MAX_KEYWORDS_PER_DAY"),
    getOptionalEnvValue("SERPAPI_API_KEY"),
    getOptionalEnvValue("SERPAPI_MAX_KEYWORDS_PER_DAY"),
  ]);

  const snapshotBySource = new Map(
    status.snapshots.map((item) => [item.source, item] as const),
  );
  const ga4Health = resolveCombinedHealth({
    configured: status.googleSearchConsole.configured,
    connected: Boolean(ga4),
    syncRun: syncRuns.ga4,
    nowMs,
  });

  const providerMode = serpProvider?.trim().toLowerCase() ?? "";
  const openSerpConfigured =
    providerMode === "openserp" &&
    openSerpEnabled?.trim().toLowerCase() === "true" &&
    Boolean(openSerpUrl?.trim());
  const serpApiConfigured =
    providerMode === "serpapi" && Boolean(serpApiKey?.trim());

  const sources: SourceHealthEntry[] = [
    buildGscHealth(status, snapshotBySource.get("gsc"), syncRuns.gsc, nowMs),
    buildBingHealth(
      status,
      snapshotBySource.get("bing"),
      syncRuns.bing_webmaster,
      nowMs,
    ),
    {
      source: "ga4",
      label: "Google Analytics 4",
      configured: status.googleSearchConsole.configured,
      verified: Boolean(ga4),
      state: ga4Health.state,
      lastSuccessAt: ga4Health.lastSuccessAt,
      freshness: ga4Health.freshness,
      coverage: ga4?.propertyDisplayName ?? "Chưa gắn property GA4",
      quotaSummary: "GA4 Data API miễn phí theo quota property",
      lastError: ga4Health.lastError,
      nextSafeAction: !ga4
        ? "Kết nối GA4 property để đối chiếu chuyển đổi theo trang."
        : ga4Health.state === "stale" || ga4Health.state === "insufficient_data"
          ? "Chạy đồng bộ để cập nhật organic sessions & key events từ GA4."
          : "Sẵn sàng đối chiếu organic sessions & key events.",
    },
    buildPagespeedHealth(status, snapshotBySource.get("pagespeed"), nowMs),
    {
      source: "crux",
      label: "Chrome UX Report (CrUX)",
      configured: status.crux.configured,
      verified: status.crux.configured,
      state: status.crux.configured ? "ok" : "not_configured",
      lastSuccessAt: null,
      freshness: "unknown",
      coverage: "Dữ liệu thực p75 (tối đa 40 tuần lịch sử, cache R2 12h)",
      quotaSummary: "150 requests/phút miễn phí",
      lastError: null,
      nextSafeAction: status.crux.configured
        ? "Sẵn sàng (404 nghĩa là site chưa đủ lưu lượng Chrome thực)."
        : "Đặt CRUX_API_KEY hoặc bật CrUX trên PAGESPEED_API_KEY.",
    },
    {
      source: "serpapi",
      label: "SerpApi (Google SERP)",
      configured: serpApiConfigured,
      verified: serpApiConfigured,
      state: serpApiConfigured ? "ok" : "not_configured",
      lastSuccessAt: null,
      freshness: "unknown",
      coverage: "Google Organic SERP (cache 6h, depth 10/trang)",
      quotaSummary: `${serpApiMax?.trim() || "8"} uncached requests/dự án/ngày UTC`,
      lastError: null,
      nextSafeAction: serpApiConfigured
        ? "Sẵn sàng kiểm tra SERP trực tiếp từ Workers."
        : "Đặt SERP_PROVIDER=serpapi và SERPAPI_API_KEY nếu không tự host OpenSERP.",
    },
    {
      source: "openserp",
      label: "OpenSERP (Self-hosted SERP)",
      configured: openSerpConfigured,
      verified: openSerpConfigured,
      state: openSerpConfigured ? "ok" : "not_configured",
      lastSuccessAt: null,
      freshness: "unknown",
      coverage: "Top-N SERP quan sát được (region hint, không theo thành phố)",
      quotaSummary: `${openSerpMax?.trim() || "20"} uncached requests/dự án/ngày UTC`,
      lastError: null,
      nextSafeAction: openSerpConfigured
        ? "Sẵn sàng theo dõi thứ hạng trong hạn mức ngày."
        : "Cấu hình SERP_PROVIDER=openserp, OPENSERP_ENABLED=true và OPENSERP_URL nội bộ.",
    },
    {
      source: "open_pagerank",
      label: "Open PageRank",
      configured: status.openPageRank.configured,
      verified: status.openPageRank.configured,
      state: status.openPageRank.configured ? "ok" : "not_configured",
      lastSuccessAt: null,
      freshness: "unknown",
      coverage: "Domain authority 0–10 (tùy chọn, cache 24h)",
      quotaSummary:
        "30.000 domains/tháng, 60 RPM (ràng buộc IPv4 với key free)",
      lastError: null,
      nextSafeAction: status.openPageRank.configured
        ? "Sẵn sàng (có thể gặp 403 trên Workers nếu key khóa IP)."
        : "Tùy chọn: đặt OPEN_PAGERANK_API_KEY nếu chạy từ IP cố định.",
    },
  ];

  const blockedStats = getBlockedProviderCallsStats();

  return {
    projectId: input.projectId,
    checkedAt: now.toISOString(),
    freeSourcesOnly: status.freeSourcesOnly,
    blockedProviderCallsTotal: blockedStats.blocked_provider_calls_total,
    sources,
  };
}
