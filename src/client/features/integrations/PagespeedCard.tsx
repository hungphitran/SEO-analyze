import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Gauge, Play, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { CardShell } from "@/client/components/CardShell";
import { QueryError } from "@/client/components/QueryState";
import { SafeExternalLink } from "@/client/components/SafeExternalLink";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Skeleton } from "@/client/components/ui/skeleton";
import { PagespeedPanel } from "@/client/features/integrations/PagespeedPanel";
import { localizeFreeSourceMessage } from "@/client/features/integrations/freeSourceMessages";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import {
  getFreeSourcesStatusFn,
  runPagespeedCheckFn,
} from "@/serverFunctions/free-sources";
import type { FreeSourcesStatus } from "@/shared/free-sources-mode";
import { t } from "@/shared/i18n";

function PagespeedRunningSkeleton() {
  return (
    <div className="space-y-4 border-t border-border pt-4 animate-in fade-in-0 duration-150">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <RefreshCw className="size-3.5 animate-spin text-primary" />
        <span>
          Đang đo Lighthouse Di động &amp; Máy tính qua Google PageSpeed
          Insights...
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Skeleton className="h-26 rounded-xl" />
        <Skeleton className="h-26 rounded-xl" />
        <Skeleton className="h-26 rounded-xl" />
        <Skeleton className="h-26 rounded-xl" />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Skeleton className="h-10 rounded-lg" />
        <Skeleton className="h-10 rounded-lg" />
        <Skeleton className="h-10 rounded-lg" />
        <Skeleton className="h-10 rounded-lg" />
      </div>
    </div>
  );
}

/**
 * Dedicated PageSpeed Insights card allowing on-demand Lighthouse lab checks
 * for either the project's homepage or any custom URL, displaying animated score
 * gauges, lab metrics, field data, and filterable optimization audits.
 */
export function PagespeedCard({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["free-sources-status", projectId];
  const [targetUrl, setTargetUrl] = useState("");

  const statusQuery = useQuery({
    queryKey,
    queryFn: async (): Promise<FreeSourcesStatus> =>
      getFreeSourcesStatusFn({ data: { projectId } }),
  });

  const runCheck = useMutation({
    mutationFn: () =>
      runPagespeedCheckFn({
        data: {
          projectId,
          url: targetUrl.trim() ? targetUrl.trim() : undefined,
        },
      }),
    onSuccess: async (snapshot) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({
          queryKey: ["source-health", projectId],
        }),
      ]);
      if (snapshot.status === "ok") {
        toast.success("Đã cập nhật kết quả PageSpeed Insights.");
      } else {
        toast.warning(localizeFreeSourceMessage(snapshot.message));
      }
    },
    onError: (error: Error) => toast.error(getStandardErrorMessage(error)),
  });

  const status = statusQuery.data;
  const pagespeedSnapshot = status?.snapshots.find(
    (snapshot) => snapshot.source === "pagespeed",
  );

  const statusBadge = !status ? null : status.pagespeed.configured ? (
    <Badge variant="success" className="gap-1.5">
      <span className="relative flex size-2" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
      </span>
      Đã cấu hình API
    </Badge>
  ) : (
    <Badge variant="outline">Chưa cấu hình</Badge>
  );

  return (
    <CardShell
      title="PageSpeed Insights (Lighthouse Lab)"
      icon={<Gauge className="size-4 text-sky-600 dark:text-sky-400" />}
      action={statusBadge}
    >
      {statusQuery.isError ? (
        <QueryError
          error={statusQuery.error}
          fallback={t("freeSources.couldNotLoad")}
          onRetry={() => void statusQuery.refetch()}
          isRetrying={statusQuery.isFetching}
          variant="inline"
        />
      ) : !status ? (
        <div className="space-y-3">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            Đo điểm Lighthouse (Performance, Accessibility, Best Practices, SEO)
            và Core Web Vitals thực tế từ Google cho trang chủ dự án hoặc bất kỳ
            URL nào theo yêu cầu.
          </p>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              value={targetUrl}
              onChange={(event) => setTargetUrl(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  status.pagespeed.configured &&
                  !runCheck.isPending
                ) {
                  event.preventDefault();
                  runCheck.mutate();
                }
              }}
              placeholder="Để trống để đo trang chủ dự án, hoặc nhập URL bất kỳ (vd: https://...)"
              className="flex-1 text-xs sm:text-sm"
              disabled={!status.pagespeed.configured || runCheck.isPending}
            />
            <Button
              type="button"
              onClick={() => runCheck.mutate()}
              disabled={!status.pagespeed.configured || runCheck.isPending}
            >
              {runCheck.isPending ? (
                <RefreshCw className="size-3.5 animate-spin" />
              ) : (
                <Play className="size-3.5" />
              )}
              {runCheck.isPending ? "Đang đo..." : "Kiểm tra PageSpeed"}
            </Button>
          </div>

          {!status.pagespeed.configured ? (
            <p className="text-xs text-muted-foreground">
              {t("freeSources.psiNotConfigured")}{" "}
              <SafeExternalLink
                url="https://developers.google.com/speed/docs/insights/v5/get-started"
                label={t("freeSources.googleDocs")}
                className="underline underline-offset-2"
              />
            </p>
          ) : null}

          {pagespeedSnapshot && !runCheck.isPending ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/25 px-3 py-2 text-xs">
              <span className="text-muted-foreground">
                {localizeFreeSourceMessage(pagespeedSnapshot.message)}
              </span>
              <Badge
                variant={
                  pagespeedSnapshot.status === "ok"
                    ? "success"
                    : pagespeedSnapshot.status === "skipped"
                      ? "secondary"
                      : "destructive"
                }
                size="sm"
              >
                {pagespeedSnapshot.status === "ok"
                  ? t("freeSources.statusUpdated")
                  : pagespeedSnapshot.status === "skipped"
                    ? t("freeSources.statusSkipped")
                    : t("freeSources.statusError")}
              </Badge>
            </div>
          ) : null}

          {runCheck.isPending ? (
            <PagespeedRunningSkeleton />
          ) : pagespeedSnapshot?.summary ? (
            <PagespeedPanel summary={pagespeedSnapshot.summary} />
          ) : status.pagespeed.configured ? (
            <p className="text-xs text-muted-foreground">
              Chưa có kết quả PageSpeed gần đây. Nhấn &ldquo;Kiểm tra
              PageSpeed&rdquo; để chạy đo Di động &amp; Máy tính khi cần (không
              tự gọi qua cron để tiết kiệm quota).
            </p>
          ) : null}
        </div>
      )}
    </CardShell>
  );
}
