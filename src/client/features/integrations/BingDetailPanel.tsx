import { useQuery } from "@tanstack/react-query";
import { Download, RefreshCw, Search, X } from "lucide-react";
import { useState } from "react";
import { QueryError } from "@/client/components/QueryState";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/client/components/ui/tabs";
import {
  BingDetailsSkeleton,
  BingKpiStrip,
  BingLinkHistorySection,
  exportBingTabCsv,
  hasExportableBingRows,
  type BingConnectedDetails,
  type BingDetailTab,
} from "@/client/features/integrations/BingDetailSummary";
import {
  BingCrawlIssuesTable,
  BingLinksTable,
  BingSearchStatsSection,
} from "@/client/features/integrations/BingDetailTables";
import { localizeFreeSourceMessage } from "@/client/features/integrations/freeSourceMessages";
import { getBingSiteDetailsFn } from "@/serverFunctions/free-sources";
import { getBingLinkHistoryFn } from "@/serverFunctions/free-sources-analytics";
import { t } from "@/shared/i18n";

function isDetailTab(value: string): value is BingDetailTab {
  return (
    value === "queries" ||
    value === "pages" ||
    value === "links" ||
    value === "crawlIssues" ||
    value === "linkHistory"
  );
}

function CountBadge({
  count,
  variant = "secondary",
}: {
  count: number | null;
  variant?: "secondary" | "warning";
}) {
  if (count == null) return null;
  return (
    <Badge variant={variant} size="sm" className="tabular-nums">
      {count}
    </Badge>
  );
}

function BingDetailsTabs(props: {
  data: BingConnectedDetails;
  activeTab: BingDetailTab;
  onTabChange: (tab: BingDetailTab) => void;
  searchFilter: string;
  onSearchChange: (value: string) => void;
  linkHistory: ReturnType<
    typeof useQuery<Awaited<ReturnType<typeof getBingLinkHistoryFn>>>
  >;
}) {
  const { data, activeTab, searchFilter } = props;
  const queryCount =
    data.queries?.status === "ok" ? data.queries.data.queryCount : null;
  const pageCount =
    data.pages?.status === "ok" ? data.pages.data.pageCount : null;
  const linkCount =
    data.links?.status === "ok" ? data.links.data.links.length : null;
  const issueCount =
    data.crawlIssues?.status === "ok" ? data.crawlIssues.data.issueCount : null;

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value: unknown) => {
        if (typeof value === "string" && isDetailTab(value)) {
          props.onTabChange(value);
        }
      }}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <TabsList className="flex-wrap">
          <TabsTrigger value="queries" className="gap-1.5">
            Truy vấn <CountBadge count={queryCount} />
          </TabsTrigger>
          <TabsTrigger value="pages" className="gap-1.5">
            {t("bing.tabPages")} <CountBadge count={pageCount} />
          </TabsTrigger>
          <TabsTrigger value="links" className="gap-1.5">
            {t("bing.tabLinks")} <CountBadge count={linkCount} />
          </TabsTrigger>
          <TabsTrigger value="crawlIssues" className="gap-1.5">
            {t("bing.tabCrawlIssues")}{" "}
            <CountBadge
              count={issueCount}
              variant={issueCount && issueCount > 0 ? "warning" : "secondary"}
            />
          </TabsTrigger>
          <TabsTrigger value="linkHistory">Lịch sử mẫu</TabsTrigger>
        </TabsList>

        {activeTab !== "linkHistory" ? (
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchFilter}
              onChange={(event) => props.onSearchChange(event.target.value)}
              placeholder="Lọc nhanh URL / truy vấn..."
              className="h-8 pr-7 pl-8 text-xs"
            />
            {searchFilter ? (
              <button
                type="button"
                onClick={() => props.onSearchChange("")}
                aria-label="Xóa bộ lọc"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <TabsContent value="queries" className="pt-2">
        <BingSearchStatsSection
          kind="queries"
          data={data}
          filter={searchFilter}
        />
      </TabsContent>
      <TabsContent value="pages" className="pt-2">
        <BingSearchStatsSection
          kind="pages"
          data={data}
          filter={searchFilter}
        />
      </TabsContent>
      <TabsContent value="links" className="pt-2">
        <BingLinksTable section={data.links} filter={searchFilter} />
      </TabsContent>
      <TabsContent value="crawlIssues" className="pt-2">
        <BingCrawlIssuesTable
          section={data.crawlIssues}
          filter={searchFilter}
        />
      </TabsContent>
      <TabsContent value="linkHistory" className="pt-2">
        <BingLinkHistorySection
          data={props.linkHistory.data}
          isPending={props.linkHistory.isPending}
          isError={props.linkHistory.isError}
        />
      </TabsContent>
    </Tabs>
  );
}

/**
 * Extended Bing Webmaster details (Top Queries, Top Pages, Inbound Links,
 * Crawl Issues & Link Sample History). Loaded on demand via button click so
 * opening Integrations never triggers unnecessary Bing API calls against
 * shared-IP rate limits.
 */
export function BingDetailPanel({ projectId }: { projectId: string }) {
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<BingDetailTab>("queries");
  const [searchFilter, setSearchFilter] = useState("");

  const query = useQuery({
    queryKey: ["bing-site-details", projectId],
    queryFn: () => getBingSiteDetailsFn({ data: { projectId } }),
    enabled: loaded,
    staleTime: 10 * 60_000,
  });

  const linkHistoryQuery = useQuery({
    queryKey: ["bing-link-history", projectId, query.dataUpdatedAt],
    queryFn: () => getBingLinkHistoryFn({ data: { projectId } }),
    enabled: loaded && query.isSuccess,
  });

  const data = query.data;
  const connectedData = data?.connected && !data.error ? data : null;
  const canExportCsv = hasExportableBingRows(connectedData, activeTab);

  return (
    <div className="space-y-3 border-t border-border pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium">{t("bing.detailsTitle")}</p>
          {loaded && query.dataUpdatedAt > 0 ? (
            <Badge variant="outline" size="sm" className="tabular-nums">
              Cập nhật{" "}
              {new Date(query.dataUpdatedAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })}
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExportCsv && connectedData ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => exportBingTabCsv(connectedData, activeTab)}
            >
              <Download className="size-3.5" />
              Xuất CSV
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={query.isFetching}
            onClick={() => {
              if (!loaded) setLoaded(true);
              else void query.refetch();
            }}
          >
            <RefreshCw
              className={`size-3.5 ${query.isFetching ? "animate-spin" : ""}`}
            />
            {query.isFetching
              ? t("common.loading")
              : loaded
                ? t("bing.detailsRefresh")
                : t("bing.detailsLoad")}
          </Button>
        </div>
      </div>

      {!loaded ? (
        <p className="text-xs text-muted-foreground">
          Nhấn &ldquo;{t("bing.detailsLoad")}&rdquo; để xem truy vấn tìm kiếm
          (28d), trang hàng đầu, liên kết đến và lỗi crawl theo yêu cầu.
        </p>
      ) : query.isPending ? (
        <BingDetailsSkeleton />
      ) : query.isError ? (
        <QueryError
          error={query.error}
          fallback={t("bing.detailsFailed")}
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
          variant="inline"
        />
      ) : !data || !data.connected ? null : data.error ? (
        <p className="text-sm text-destructive">
          {localizeFreeSourceMessage(data.error)}
        </p>
      ) : (
        <div className="space-y-4 animate-in fade-in-0 slide-in-from-bottom-1 duration-200">
          <BingKpiStrip data={data} />
          <BingDetailsTabs
            data={data}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            searchFilter={searchFilter}
            onSearchChange={setSearchFilter}
            linkHistory={linkHistoryQuery}
          />
        </div>
      )}
    </div>
  );
}
