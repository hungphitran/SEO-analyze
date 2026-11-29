import { ExternalUrlCell } from "@/client/components/table/url";
import { Badge } from "@/client/components/ui/badge";
import { Skeleton } from "@/client/components/ui/skeleton";
import { downloadCsv } from "@/client/features/integrations/OpportunitiesPanels";
import type { getBingSiteDetailsFn } from "@/serverFunctions/free-sources";
import type { getBingLinkHistoryFn } from "@/serverFunctions/free-sources-analytics";
import { formatUiNumber, t } from "@/shared/i18n";

export type BingConnectedDetails = Extract<
  Awaited<ReturnType<typeof getBingSiteDetailsFn>>,
  { connected: true }
>;

export type BingDetailTab =
  | "queries"
  | "pages"
  | "links"
  | "crawlIssues"
  | "linkHistory";

type BingLinkHistoryData = Awaited<ReturnType<typeof getBingLinkHistoryFn>>;

export function BingDetailsSkeleton() {
  return (
    <div className="space-y-3 animate-in fade-in-0 duration-150">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Skeleton className="h-18 rounded-xl" />
        <Skeleton className="h-18 rounded-xl" />
        <Skeleton className="h-18 rounded-xl" />
        <Skeleton className="h-18 rounded-xl" />
      </div>
      <Skeleton className="h-9 w-full rounded-lg" />
      <div className="space-y-2 rounded-lg border border-border/60 p-3">
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-4/5" />
      </div>
    </div>
  );
}

export function BingKpiStrip({ data }: { data: BingConnectedDetails }) {
  const querySummary = data.queries?.status === "ok" ? data.queries.data : null;
  const pageCount =
    data.pages?.status === "ok" ? data.pages.data.pageCount : null;
  const linksSummary = data.links?.status === "ok" ? data.links.data : null;
  const issueCount =
    data.crawlIssues?.status === "ok" ? data.crawlIssues.data.issueCount : null;

  const ctr =
    querySummary && querySummary.totalImpressions > 0
      ? `${((querySummary.totalClicks / querySummary.totalImpressions) * 100).toFixed(1)}%`
      : "—";

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div className="rounded-xl border border-border/80 bg-card p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm">
        <p className="text-[11px] font-medium text-muted-foreground">
          Clicks / Hiển thị (28d)
        </p>
        <p className="mt-1 text-base font-semibold tabular-nums sm:text-lg">
          {querySummary
            ? `${formatUiNumber(querySummary.totalClicks)} / ${formatUiNumber(querySummary.totalImpressions)}`
            : "—"}
        </p>
        <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
          CTR TB: {ctr}
        </p>
      </div>

      <div className="rounded-xl border border-border/80 bg-card p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm">
        <p className="text-[11px] font-medium text-muted-foreground">
          Trang hàng đầu (28d)
        </p>
        <p className="mt-1 text-base font-semibold tabular-nums sm:text-lg">
          {pageCount == null ? "—" : formatUiNumber(pageCount)}
        </p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          URL có dữ liệu tìm kiếm
        </p>
      </div>

      <div className="rounded-xl border border-border/80 bg-card p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm">
        <p className="text-[11px] font-medium text-muted-foreground">
          Tổng Inbound Links
        </p>
        <p className="mt-1 text-base font-semibold tabular-nums sm:text-lg">
          {linksSummary ? formatUiNumber(linksSummary.totalLinks) : "—"}
        </p>
        <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
          {linksSummary
            ? `${formatUiNumber(linksSummary.links.length)} URL mẫu`
            : "Mẫu liên kết Bing"}
        </p>
      </div>

      <div
        className={`rounded-xl border p-3 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm ${
          issueCount != null && issueCount > 0
            ? "border-warning/40 bg-warning/10 hover:border-warning/60"
            : "border-border/80 bg-card hover:border-primary/30"
        }`}
      >
        <p className="text-[11px] font-medium text-muted-foreground">
          Lỗi Crawl Bing
        </p>
        <p className="mt-1 text-base font-semibold tabular-nums sm:text-lg">
          {issueCount == null ? "—" : formatUiNumber(issueCount)}
        </p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {issueCount === 0
            ? "Không phát hiện lỗi"
            : issueCount != null
              ? "Cần kiểm tra URL lỗi"
              : "Trạng thái thu thập"}
        </p>
      </div>
    </div>
  );
}

export function hasExportableBingRows(
  data: BingConnectedDetails | null,
  activeTab: BingDetailTab,
): boolean {
  if (!data) return false;
  if (activeTab === "queries") {
    return (
      data.queries?.status === "ok" && data.queries.data.queries.length > 0
    );
  }
  if (activeTab === "pages") {
    return data.pages?.status === "ok" && data.pages.data.pages.length > 0;
  }
  if (activeTab === "links") {
    return data.links?.status === "ok" && data.links.data.links.length > 0;
  }
  if (activeTab === "crawlIssues") {
    return (
      data.crawlIssues?.status === "ok" &&
      data.crawlIssues.data.items.length > 0
    );
  }
  return false;
}

function toRankCsvRows(
  rows: Array<{
    label: string;
    clicks: number;
    impressions: number;
    avgImpressionPosition: number | null;
  }>,
) {
  return rows.map((row) => [
    row.label,
    row.clicks,
    row.impressions,
    row.impressions > 0
      ? Number(((row.clicks / row.impressions) * 100).toFixed(2))
      : "",
    row.avgImpressionPosition == null
      ? ""
      : Number(row.avgImpressionPosition.toFixed(1)),
  ]);
}

export function exportBingTabCsv(
  data: BingConnectedDetails,
  activeTab: BingDetailTab,
) {
  const dateTag = new Date().toISOString().slice(0, 10);

  if (activeTab === "queries" && data.queries?.status === "ok") {
    downloadCsv(
      `bing-queries-${dateTag}.csv`,
      ["Query", "Clicks", "Impressions", "CTR (%)", "Avg Position"],
      toRankCsvRows(
        data.queries.data.queries.map((q) => ({ ...q, label: q.query })),
      ),
    );
    return;
  }
  if (activeTab === "pages" && data.pages?.status === "ok") {
    downloadCsv(
      `bing-pages-${dateTag}.csv`,
      ["URL", "Clicks", "Impressions", "CTR (%)", "Avg Position"],
      toRankCsvRows(data.pages.data.pages.map((p) => ({ ...p, label: p.url }))),
    );
    return;
  }
  if (activeTab === "links" && data.links?.status === "ok") {
    downloadCsv(
      `bing-inbound-links-${dateTag}.csv`,
      ["Target URL", "Inbound Links"],
      data.links.data.links.map((row) => [row.url, row.count]),
    );
    return;
  }
  if (activeTab === "crawlIssues" && data.crawlIssues?.status === "ok") {
    downloadCsv(
      `bing-crawl-issues-${dateTag}.csv`,
      ["URL", "HTTP Code", "Issues", "InLinks"],
      data.crawlIssues.data.items.map((row) => [
        row.url,
        row.httpCode ?? "",
        row.issues,
        row.inLinks,
      ]),
    );
  }
}

export function BingLinkHistorySection({
  data,
  isPending,
  isError,
}: {
  data: BingLinkHistoryData | undefined;
  isPending: boolean;
  isError: boolean;
}) {
  if (isPending) {
    return (
      <p className="py-2 text-sm text-muted-foreground">
        {t("common.loading")}
      </p>
    );
  }
  if (isError) {
    return (
      <p className="py-2 text-sm text-destructive">
        Không thể tải lịch sử mẫu liên kết Bing.
      </p>
    );
  }
  if (!data || data.latestBatchKey === null) {
    return (
      <p className="py-2 text-sm text-muted-foreground">
        Chưa có bản ghi mẫu liên kết Bing nào được lưu.
      </p>
    );
  }

  return (
    <div className="space-y-3 py-1 text-xs">
      <p className="text-muted-foreground">{data.scopeNote}</p>
      {data.previousBatchKey === null ? (
        <p className="text-muted-foreground">
          Đây là mẫu liên kết đầu tiên được ghi nhận. Hãy làm mới lại sau để so
          sánh liên kết mới hoặc bị mất giữa các lần lấy mẫu.
        </p>
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5">
          <div className="text-[11px] text-muted-foreground">Mới phát hiện</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
            +{formatUiNumber(data.discovered.length)}
          </div>
        </div>
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5">
          <div className="text-[11px] text-muted-foreground">
            Không còn trong mẫu
          </div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-destructive">
            -{formatUiNumber(data.lost.length)}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-muted/40 p-2.5">
          <div className="text-[11px] text-muted-foreground">Giữ nguyên</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-foreground">
            {formatUiNumber(data.unchangedCount)}
          </div>
        </div>
      </div>

      {data.discovered.length > 0 ? (
        <div className="space-y-1.5">
          <p className="font-medium text-foreground">Liên kết mới trong mẫu:</p>
          <div className="divide-y divide-border/60 rounded-lg border border-border/70">
            {data.discovered.slice(0, 20).map((row) => (
              <div
                key={`${row.referringDomain}-${row.targetUrl}-${row.anchorText ?? ""}`}
                className="flex items-center justify-between gap-2 px-3 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <ExternalUrlCell
                    value={row.targetUrl}
                    label={row.targetUrl}
                  />
                </div>
                <Badge variant="success" size="sm" className="tabular-nums">
                  {formatUiNumber(row.linkCount)} inbound
                </Badge>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {data.lost.length > 0 ? (
        <div className="space-y-1.5">
          <p className="font-medium text-foreground">
            Liên kết không còn trong mẫu mới:
          </p>
          <div className="divide-y divide-border/60 rounded-lg border border-border/70">
            {data.lost.slice(0, 20).map((row) => (
              <div
                key={`${row.referringDomain}-${row.targetUrl}-${row.anchorText ?? ""}`}
                className="flex items-center justify-between gap-2 px-3 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <ExternalUrlCell
                    value={row.targetUrl}
                    label={row.targetUrl}
                  />
                </div>
                <Badge variant="destructive" size="sm" className="tabular-nums">
                  {formatUiNumber(row.linkCount)} inbound
                </Badge>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
