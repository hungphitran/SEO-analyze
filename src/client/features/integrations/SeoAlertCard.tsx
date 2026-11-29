import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CardShell } from "@/client/components/CardShell";
import { QueryError } from "@/client/components/QueryState";
import { Button } from "@/client/components/ui/button";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import {
  acknowledgeSeoAlertFn,
  evaluateSeoAlertsNowFn,
  getSeoAlertConfigFn,
  listSeoAlertEventsFn,
  saveSeoAlertConfigFn,
} from "@/serverFunctions/free-sources-analytics";

export function SeoAlertCard({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(true);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [clickDropPct, setClickDropPct] = useState(25);
  const [alertOnCrawl, setAlertOnCrawl] = useState(true);
  const [alertOnCwv, setAlertOnCwv] = useState(true);

  const configQuery = useQuery({
    queryKey: ["seo-alert-config", projectId],
    queryFn: () => getSeoAlertConfigFn({ data: { projectId } }),
  });

  const eventsQuery = useQuery({
    queryKey: ["seo-alert-events", projectId],
    queryFn: () => listSeoAlertEventsFn({ data: { projectId } }),
  });

  useEffect(() => {
    if (!configQuery.data) return;
    setEnabled(configQuery.data.enabled);
    setWebhookUrl(configQuery.data.webhookUrl ?? "");
    setClickDropPct(configQuery.data.clickDropThresholdPct);
    setAlertOnCrawl(configQuery.data.alertOnNewCriticalIssues);
    setAlertOnCwv(configQuery.data.alertOnCwvDegradation);
  }, [configQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      saveSeoAlertConfigFn({
        data: {
          projectId,
          enabled,
          webhookUrl: webhookUrl.trim() || null,
          clickDropThresholdPct: clickDropPct,
          alertOnNewCriticalIssues: alertOnCrawl,
          alertOnCwvDegradation: alertOnCwv,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["seo-alert-config", projectId],
      });
      toast.success("Đã lưu cấu hình cảnh báo SEO.");
    },
    onError: (err) => toast.error(getStandardErrorMessage(err)),
  });

  const evaluateMutation = useMutation({
    mutationFn: () => evaluateSeoAlertsNowFn({ data: { projectId } }),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({
        queryKey: ["seo-alert-events", projectId],
      });
      toast.success(
        res.triggeredCount > 0
          ? `Đã phát hiện ${res.triggeredCount} cảnh báo mới.`
          : "Không phát hiện bất thường mới.",
      );
    },
    onError: (err) => toast.error(getStandardErrorMessage(err)),
  });

  const ackMutation = useMutation({
    mutationFn: (eventId: string) =>
      acknowledgeSeoAlertFn({ data: { projectId, eventId } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["seo-alert-events", projectId],
      });
    },
    onError: (err) => toast.error(getStandardErrorMessage(err)),
  });

  return (
    <CardShell
      title="Cảnh báo SEO chủ động (GSC / Crawl Diff / Core Web Vitals)"
      action={
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={evaluateMutation.isPending}
          onClick={() => evaluateMutation.mutate()}
        >
          {evaluateMutation.isPending ? "Đang kiểm tra..." : "Kiểm tra ngay"}
        </Button>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-xs text-muted-foreground">
          Tự động kiểm tra hàng ngày sau khi đồng bộ dữ liệu miễn phí. Webhook
          bắt buộc dùng HTTPS và qua bộ lọc chống SSRF.
        </p>

        {configQuery.isError ? (
          <QueryError
            error={configQuery.error}
            fallback="Không thể tải cấu hình cảnh báo SEO."
          />
        ) : (
          <div className="space-y-3 rounded-md border p-3 text-xs">
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              <span>Bật cảnh báo tự động cho dự án này</span>
            </label>

            <div className="grid gap-3 md:grid-cols-2">
              <label className="space-y-1">
                <span className="block text-muted-foreground">
                  Ngưỡng giảm clicks GSC 7 ngày (%)
                </span>
                <input
                  type="number"
                  min={5}
                  max={90}
                  value={clickDropPct}
                  onChange={(e) =>
                    setClickDropPct(Number(e.target.value) || 25)
                  }
                  className="w-full rounded-md border bg-background px-2.5 py-1.5"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-muted-foreground">
                  Webhook URL (HTTPS, tùy chọn — Slack/Discord)
                </span>
                <input
                  type="url"
                  placeholder="https://hooks.slack.com/services/..."
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  className="w-full rounded-md border bg-background px-2.5 py-1.5"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={alertOnCrawl}
                  onChange={(e) => setAlertOnCrawl(e.target.checked)}
                />
                <span>Cảnh báo lỗi Crawl mới (4xx/5xx, noindex, orphan)</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={alertOnCwv}
                  onChange={(e) => setAlertOnCwv(e.target.checked)}
                />
                <span>Cảnh báo tụt hiệu năng Mobile (&lt; 50)</span>
              </label>
            </div>

            <div>
              <Button
                type="button"
                size="sm"
                disabled={saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
              >
                {saveMutation.isPending ? "Đang lưu..." : "Lưu cấu hình"}
              </Button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Cảnh báo gần đây
          </h3>
          {eventsQuery.isError ? (
            <QueryError
              error={eventsQuery.error}
              fallback="Không thể tải danh sách cảnh báo."
            />
          ) : !eventsQuery.data || eventsQuery.data.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Chưa có cảnh báo nào được ghi nhận.
            </p>
          ) : (
            <div className="space-y-2">
              {eventsQuery.data.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-2.5 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          ev.severity === "critical"
                            ? "rounded bg-destructive/15 px-1.5 py-0.5 font-medium text-destructive"
                            : "rounded bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-700 dark:text-amber-300"
                        }
                      >
                        {ev.severity === "critical"
                          ? "Nghiêm trọng"
                          : "Cảnh báo"}
                      </span>
                      <span className="font-medium">{ev.title}</span>
                    </div>
                    <p className="text-muted-foreground">{ev.message}</p>
                    <div className="text-[11px] text-muted-foreground">
                      {ev.createdAt.slice(0, 16).replace("T", " ")}
                      {ev.webhookDeliveredAt && " • Webhook đã gửi"}
                      {ev.webhookError && ` • Lỗi webhook: ${ev.webhookError}`}
                    </div>
                  </div>
                  {!ev.acknowledgedAt ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={ackMutation.isPending}
                      onClick={() => ackMutation.mutate(ev.id)}
                    >
                      Đã xem
                    </Button>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">
                      Đã xác nhận
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </CardShell>
  );
}
