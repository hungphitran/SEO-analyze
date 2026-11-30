import { cn } from "cn";
import { ArrowLeftRight, Monitor, Smartphone } from "lucide-react";
import { useState } from "react";
import { ExternalUrlCell } from "@/client/components/table/url";
import { Button } from "@/client/components/ui/button";
import { SCORE_TEXT_CLASS, scoreTone } from "@/client/features/audit/shared";
import {
  PagespeedCompareView,
  PagespeedIssuesSection,
} from "@/client/features/integrations/PagespeedIssuesSection";
import { PagespeedFieldDataView } from "@/client/features/pagespeed/PagespeedFieldDataView";
import { t, type MessageKey } from "@/shared/i18n";
import {
  readPagespeedSnapshot,
  type PagespeedSnapshotDetail,
} from "@/shared/pagespeed-detail";

type StrategyView = "mobile" | "desktop" | "compare";

const SCORE_LABELS: {
  key: keyof PagespeedSnapshotDetail["scores"];
  label: MessageKey;
}[] = [
  { key: "performance", label: "audit.performance" },
  { key: "accessibility", label: "audit.accessibility" },
  { key: "best-practices", label: "audit.bestPractices" },
  { key: "seo", label: "audit.seo" },
];

const GAUGE_RADIUS = 24;
const GAUGE_CIRCUMFERENCE = 2 * Math.PI * GAUGE_RADIUS;

function strokeClassForScore(score: number | null): string {
  const tone = scoreTone(score);
  if (tone === "success") return "stroke-emerald-500";
  if (tone === "warning") return "stroke-amber-500";
  if (tone === "destructive") return "stroke-destructive";
  return "stroke-muted-foreground/30";
}

function ScoreGaugeTile({
  label,
  score,
}: {
  label: string;
  score: number | null;
}) {
  const tone = scoreTone(score);
  const clamped = score == null ? 0 : Math.max(0, Math.min(100, score));
  const dashOffset =
    GAUGE_CIRCUMFERENCE - (clamped / 100) * GAUGE_CIRCUMFERENCE;

  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border/80 bg-card px-3 py-3 text-center transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm">
      <div className="relative grid size-16 place-items-center">
        <svg
          viewBox="0 0 60 60"
          className="size-16 -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx="30"
            cy="30"
            r={GAUGE_RADIUS}
            fill="none"
            strokeWidth="4.5"
            className="stroke-muted"
          />
          <circle
            cx="30"
            cy="30"
            r={GAUGE_RADIUS}
            fill="none"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={GAUGE_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            className={cn(
              "transition-all duration-700 ease-out",
              strokeClassForScore(score),
            )}
          />
        </svg>
        <span
          className={cn(
            "absolute text-lg font-bold tabular-nums",
            tone ? SCORE_TEXT_CLASS[tone] : "text-muted-foreground",
          )}
        >
          {score ?? "—"}
        </span>
      </div>
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
    </div>
  );
}

function metricRows(metrics: PagespeedSnapshotDetail["metrics"]) {
  return [
    ["FCP", metrics.firstContentfulPaint],
    ["LCP", metrics.largestContentfulPaint],
    ["TBT", metrics.totalBlockingTime],
    ["CLS", metrics.cumulativeLayoutShift],
    ["SI", metrics.speedIndex],
    ["TTI", metrics.timeToInteractive],
    ["INP", metrics.interactionToNextPaint],
    ["TTFB", metrics.serverResponseTime],
  ] as const;
}

function StrategyDetail({
  detail,
  strategy,
}: {
  detail: PagespeedSnapshotDetail;
  strategy: "mobile" | "desktop";
}) {
  const metrics = metricRows(detail.metrics).filter(
    ([, metric]) => metric.displayValue != null,
  );
  return (
    <div className="space-y-4 animate-in fade-in-0 duration-200">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {SCORE_LABELS.map(({ key, label }) => (
          <ScoreGaugeTile
            key={key}
            label={t(label)}
            score={detail.scores[key]}
          />
        ))}
      </div>

      <section className="space-y-2">
        <h4 className="text-sm font-medium">{t("psi.labTitle")}</h4>
        {metrics.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("psi.labNone")}</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {metrics.map(([label, metric]) => (
              <div
                key={label}
                className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/25 px-3 py-2"
              >
                <span className="text-xs font-medium text-muted-foreground">
                  {label}
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {metric.displayValue}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <PagespeedFieldDataView data={detail.fieldData} />

      <section className="space-y-2">
        <h4 className="text-sm font-medium">{t("psi.issuesTitle")}</h4>
        <PagespeedIssuesSection detail={detail} strategy={strategy} />
      </section>

      <p className="text-xs text-muted-foreground">
        {detail.lighthouseVersion
          ? t("psi.lighthouseVersion", { version: detail.lighthouseVersion })
          : null}
        {detail.fetchedAt
          ? ` · ${t("psi.fetchedAt", {
              time: new Date(detail.fetchedAt).toLocaleString("vi-VN"),
            })}`
          : null}
      </p>
    </div>
  );
}

/**
 * PageSpeed Insights result kept in the latest snapshot: both strategies,
 * with animated score gauges, comparison table, lab metrics, real-user data,
 * and filterable failed audits.
 */
export function PagespeedPanel({ summary }: { summary: unknown }) {
  const [strategy, setStrategy] = useState<StrategyView>("mobile");
  const view = readPagespeedSnapshot(summary);
  if (!view) return null;

  const detail =
    strategy === "desktop"
      ? view.desktop
      : strategy === "mobile"
        ? view.mobile
        : null;
  const error =
    strategy === "desktop"
      ? view.desktopError
      : strategy === "mobile"
        ? view.mobileError
        : null;

  return (
    <section className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h3 className="font-medium">{t("psi.title")}</h3>
          {view.url ? (
            <div className="text-xs text-muted-foreground">
              <ExternalUrlCell value={view.url} label={view.url} />
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1">
          <Button
            type="button"
            size="sm"
            variant={strategy === "mobile" ? "secondary" : "outline"}
            aria-pressed={strategy === "mobile"}
            onClick={() => setStrategy("mobile")}
          >
            <Smartphone className="size-3.5" />
            {t("common.mobile")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={strategy === "desktop" ? "secondary" : "outline"}
            aria-pressed={strategy === "desktop"}
            onClick={() => setStrategy("desktop")}
          >
            <Monitor className="size-3.5" />
            {t("common.desktop")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={strategy === "compare" ? "secondary" : "outline"}
            aria-pressed={strategy === "compare"}
            disabled={!view.mobile && !view.desktop}
            onClick={() => setStrategy("compare")}
          >
            <ArrowLeftRight className="size-3.5" />
            So sánh
          </Button>
        </div>
      </div>

      {strategy === "compare" ? (
        <PagespeedCompareView mobile={view.mobile} desktop={view.desktop} />
      ) : detail ? (
        <StrategyDetail detail={detail} strategy={strategy} />
      ) : error ? (
        <p className="text-sm text-destructive">
          {t("psi.strategyError", { message: error })}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t("psi.strategyMissing")}
        </p>
      )}
      {view.legacy ? (
        <p className="text-xs text-muted-foreground">{t("psi.legacy")}</p>
      ) : null}
    </section>
  );
}
