import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/client/components/ui/button";
import {
  ClustersPanel,
  downloadCsv,
  OpportunitiesTableCard,
  RULE_LABELS,
  SerpCompetitorGapPanel,
  STATUS_LABELS,
  UnacknowledgedAlertsBanner,
  type StatusValue,
} from "@/client/features/integrations/OpportunitiesPanels";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import {
  acknowledgeSeoAlertFn,
  getLatestSyncRunsFn,
  getSerpCompetitorGapFn,
  listKeywordClustersFn,
  listKeywordOpportunitiesFn,
  listSeoAlertEventsFn,
  refreshKeywordOpportunitiesFn,
  syncAllOwnedSiteFactsFn,
  updateOpportunityActionFn,
} from "@/serverFunctions/free-sources-analytics";

export const Route = createFileRoute("/_app/p/$projectId/opportunities")({
  component: KeywordOpportunitiesRoute,
});

type RuleValue =
  | "ctr_opportunity"
  | "near_top"
  | "decaying"
  | "growing"
  | "cannibalization"
  | "content_gap";

function parseRule(val: string): RuleValue | undefined {
  if (
    val === "ctr_opportunity" ||
    val === "near_top" ||
    val === "decaying" ||
    val === "growing" ||
    val === "cannibalization" ||
    val === "content_gap"
  ) {
    return val;
  }
  return undefined;
}

function parseStatusFilter(val: string): StatusValue | undefined {
  if (
    val === "new" ||
    val === "in_progress" ||
    val === "resolved" ||
    val === "ignored"
  ) {
    return val;
  }
  return undefined;
}

function KeywordOpportunitiesRoute() {
  const { projectId } = Route.useParams();
  const queryClient = useQueryClient();
  const [ruleFilter, setRuleFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [activeTab, setActiveTab] = useState<
    "opportunities" | "clusters" | "serp_gap"
  >("opportunities");

  const oppQuery = useQuery({
    queryKey: ["keyword-opportunities", projectId, ruleFilter, statusFilter],
    queryFn: () => {
      const rule = parseRule(ruleFilter);
      const status = parseStatusFilter(statusFilter);
      return listKeywordOpportunitiesFn({
        data: {
          projectId,
          ...(rule ? { rule } : {}),
          ...(status ? { status } : {}),
          limit: 100,
        },
      });
    },
  });

  const clustersQuery = useQuery({
    queryKey: ["keyword-clusters", projectId],
    queryFn: () => listKeywordClustersFn({ data: { projectId } }),
  });

  const syncRunsQuery = useQuery({
    queryKey: ["latest-sync-runs", projectId],
    queryFn: () => getLatestSyncRunsFn({ data: { projectId } }),
  });

  const serpGapQuery = useQuery({
    queryKey: ["serp-competitor-gap", projectId],
    queryFn: () => getSerpCompetitorGapFn({ data: { projectId } }),
  });

  const alertsQuery = useQuery({
    queryKey: ["seo-alert-events", projectId],
    queryFn: () => listSeoAlertEventsFn({ data: { projectId } }),
  });

  const syncAllMutation = useMutation({
    mutationFn: () => syncAllOwnedSiteFactsFn({ data: { projectId } }),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({
        queryKey: ["latest-sync-runs", projectId],
      });
      const okSources = res.sources.filter((s) => s.connected && s.ok);
      const totalRows = okSources.reduce((sum, s) => sum + s.rowCount, 0);
      const failedSources = res.sources.filter((s) => s.connected && !s.ok);
      if (failedSources.length > 0) {
        toast.warning(
          `Đã đồng bộ ${totalRows} dòng (${okSources.length} nguồn OK, ${failedSources.length} nguồn lỗi).`,
        );
      } else {
        toast.success(
          `Đã đồng bộ ${totalRows} dòng từ ${okSources.length} nguồn kết nối.`,
        );
      }
    },
    onError: (err) => toast.error(getStandardErrorMessage(err)),
  });

  const ackAlertMutation = useMutation({
    mutationFn: (eventId: string) =>
      acknowledgeSeoAlertFn({ data: { projectId, eventId } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["seo-alert-events", projectId],
      });
    },
    onError: (err) => toast.error(getStandardErrorMessage(err)),
  });

  const refreshOppMutation = useMutation({
    mutationFn: () => refreshKeywordOpportunitiesFn({ data: { projectId } }),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["keyword-opportunities", projectId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["keyword-clusters", projectId],
        }),
      ]);
      toast.success(
        `Đã phát hiện ${res.opportunitiesCount} cơ hội và ${res.clustersCount} cụm từ khóa.`,
      );
    },
    onError: (err) => toast.error(getStandardErrorMessage(err)),
  });

  const updateActionMutation = useMutation({
    mutationFn: (input: { opportunityId: string; status: StatusValue }) =>
      updateOpportunityActionFn({
        data: {
          projectId,
          opportunityId: input.opportunityId,
          status: input.status,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["keyword-opportunities", projectId],
      });
      toast.success("Đã cập nhật trạng thái backlog.");
    },
    onError: (err) => toast.error(getStandardErrorMessage(err)),
  });

  const unacknowledgedAlerts = (alertsQuery.data ?? []).filter(
    (a) => !a.acknowledgedAt,
  );

  const handleExportCsv = () => {
    if (activeTab === "opportunities" && oppQuery.data) {
      downloadCsv(
        `opportunities-${projectId}.csv`,
        ["Query", "Target URL", "Rule", "Score", "Status", "Reason"],
        oppQuery.data.map((r) => [
          r.query,
          r.targetUrl ?? "",
          RULE_LABELS[r.rule] ?? r.rule,
          r.score ?? "",
          STATUS_LABELS[r.status] ?? r.status,
          r.whySuggested,
        ]),
      );
    } else if (activeTab === "clusters" && clustersQuery.data) {
      downloadCsv(
        `clusters-${projectId}.csv`,
        ["Cluster", "Intent", "Keywords Count", "Members"],
        clustersQuery.data.map((c) => [
          c.name,
          c.intent,
          c.evidenceCount,
          c.members.map((m) => m.query).join("; "),
        ]),
      );
    }
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <UnacknowledgedAlertsBanner
        alerts={unacknowledgedAlerts}
        onAcknowledge={(eventId) => ackAlertMutation.mutate(eventId)}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            Cơ hội từ khóa (Dữ liệu sở hữu)
          </h1>
          <p className="text-sm text-muted-foreground">
            Phát hiện cơ hội từ dữ liệu GSC, Bing, GA4, CWV &amp; SERP thực của
            website. Không tạo search volume, KD hay CPC giả.
          </p>
          {syncRunsQuery.data && (
            <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
              {(["gsc", "bing_webmaster", "ga4"] as const).map((src) => {
                const run = syncRunsQuery.data[src];
                const label =
                  src === "gsc"
                    ? "GSC"
                    : src === "bing_webmaster"
                      ? "Bing"
                      : "GA4";
                return (
                  <span key={src} className="rounded border px-1.5 py-0.5">
                    {label}:{" "}
                    {run?.completedAt
                      ? `${run.rowCount} dòng (${run.completedAt.slice(0, 10)})`
                      : "Chưa đồng bộ"}
                  </span>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => syncAllMutation.mutate()}
            disabled={syncAllMutation.isPending}
          >
            {syncAllMutation.isPending
              ? "Đang đồng bộ..."
              : "Đồng bộ tất cả nguồn"}
          </Button>
          {(activeTab === "opportunities" || activeTab === "clusters") && (
            <Button
              type="button"
              variant="outline"
              onClick={handleExportCsv}
              disabled={
                activeTab === "opportunities"
                  ? !oppQuery.data?.length
                  : !clustersQuery.data?.length
              }
            >
              Xuất CSV
            </Button>
          )}
          <Button
            type="button"
            onClick={() => refreshOppMutation.mutate()}
            disabled={refreshOppMutation.isPending}
          >
            {refreshOppMutation.isPending
              ? "Đang phân tích..."
              : "Phân tích cơ hội"}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b pb-2">
        <Button
          type="button"
          variant={activeTab === "opportunities" ? "default" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("opportunities")}
        >
          Danh sách cơ hội ({oppQuery.data?.length ?? 0})
        </Button>
        <Button
          type="button"
          variant={activeTab === "clusters" ? "default" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("clusters")}
        >
          Nhóm từ khóa & Ý định ({clustersQuery.data?.length ?? 0})
        </Button>
        <Button
          type="button"
          variant={activeTab === "serp_gap" ? "default" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("serp_gap")}
        >
          Đối thủ SERP &amp; Content Gap (
          {serpGapQuery.data?.contentGapCandidates.length ?? 0})
        </Button>
      </div>

      {activeTab === "opportunities" ? (
        <OpportunitiesTableCard
          data={oppQuery.data}
          isError={oppQuery.isError}
          error={oppQuery.error}
          ruleFilter={ruleFilter}
          statusFilter={statusFilter}
          onRuleFilterChange={setRuleFilter}
          onStatusFilterChange={setStatusFilter}
          onStatusUpdate={(opportunityId, status) =>
            updateActionMutation.mutate({ opportunityId, status })
          }
        />
      ) : activeTab === "clusters" ? (
        <ClustersPanel
          data={clustersQuery.data}
          isError={clustersQuery.isError}
          error={clustersQuery.error}
        />
      ) : (
        <SerpCompetitorGapPanel
          data={serpGapQuery.data}
          isError={serpGapQuery.isError}
          error={serpGapQuery.error}
        />
      )}
    </div>
  );
}
