import { Download, Search, X } from "lucide-react";
import { useState } from "react";
import { sort } from "remeda";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import {
  SCORE_TEXT_CLASS,
  SeverityBadge,
  scoreTone,
} from "@/client/features/audit/shared";
import { downloadCsv } from "@/client/features/integrations/OpportunitiesPanels";
import {
  formatBytes,
  formatMs,
} from "@/client/features/lighthouse/issues/format";
import { t, type MessageKey } from "@/shared/i18n";
import type { PagespeedSnapshotDetail } from "@/shared/pagespeed-detail";

type IssueCategory = PagespeedSnapshotDetail["issues"][number]["category"];

const CATEGORY_LABELS: Record<IssueCategory, MessageKey> = {
  performance: "audit.performance",
  accessibility: "audit.accessibility",
  "best-practices": "audit.bestPractices",
  seo: "audit.seo",
};

const COMPARE_SCORES: {
  key: keyof PagespeedSnapshotDetail["scores"];
  label: MessageKey;
}[] = [
  { key: "performance", label: "audit.performance" },
  { key: "accessibility", label: "audit.accessibility" },
  { key: "best-practices", label: "audit.bestPractices" },
  { key: "seo", label: "audit.seo" },
];

function Savings({
  issue,
}: {
  issue: PagespeedSnapshotDetail["issues"][number];
}) {
  const parts = [
    issue.impactMs ? formatMs(issue.impactMs) : null,
    issue.impactBytes ? formatBytes(issue.impactBytes) : null,
  ].filter((part): part is string => part != null);
  if (parts.length === 0) {
    return <span className="text-muted-foreground">—</span>;
  }
  return <span className="tabular-nums">{parts.join(" / ")}</span>;
}

export function PagespeedIssuesSection({
  detail,
  strategy,
}: {
  detail: PagespeedSnapshotDetail;
  strategy: "mobile" | "desktop";
}) {
  const [categoryFilter, setCategoryFilter] = useState<"all" | IssueCategory>(
    "all",
  );
  const [searchText, setSearchText] = useState("");

  if (detail.issues.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("psi.noIssues")}</p>;
  }

  const ordered = sort(
    detail.issues,
    (a, b) =>
      (b.impactMs ?? 0) - (a.impactMs ?? 0) ||
      (b.impactBytes ?? 0) - (a.impactBytes ?? 0),
  );
  const needle = searchText.trim().toLowerCase();
  const filtered = ordered.filter((issue) => {
    if (categoryFilter !== "all" && issue.category !== categoryFilter) {
      return false;
    }
    if (!needle) return true;
    return (
      issue.title.toLowerCase().includes(needle) ||
      issue.auditKey.toLowerCase().includes(needle)
    );
  });

  const categories: IssueCategory[] = [
    "performance",
    "seo",
    "accessibility",
    "best-practices",
  ];

  const handleExportCsv = () => {
    const dateTag = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `pagespeed-${strategy}-issues-${dateTag}.csv`,
      [
        "Category",
        "Severity",
        "Title",
        "Display Value",
        "Savings (ms)",
        "Savings (bytes)",
      ],
      filtered.map((issue) => [
        issue.category,
        issue.severity,
        issue.title,
        issue.displayValue ?? "",
        issue.impactMs ?? "",
        issue.impactBytes ?? "",
      ]),
    );
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
              categoryFilter === "all"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            }`}
          >
            Tất cả ({ordered.length})
          </button>
          {categories.map((cat) => {
            const count = ordered.filter((i) => i.category === cat).length;
            if (count === 0) return null;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                  categoryFilter === cat
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                }`}
              >
                {t(CATEGORY_LABELS[cat])} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-48">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Lọc lỗi..."
              className="h-8 pr-7 pl-8 text-xs"
            />
            {searchText ? (
              <button
                type="button"
                onClick={() => setSearchText("")}
                aria-label="Xóa bộ lọc lỗi"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
          >
            <Download className="size-3.5" />
            CSV
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">
          Không có mục tối ưu nào khớp với bộ lọc hiện tại.
        </p>
      ) : (
        <ul className="divide-y divide-border/60 rounded-lg border border-border/70">
          {filtered.map((issue) => (
            <li
              key={`${issue.category}-${issue.auditKey}`}
              className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2 transition-colors hover:bg-muted/35"
            >
              <span className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={issue.severity}>
                  {issue.severity}
                </SeverityBadge>
                <span className="font-medium text-foreground">
                  {issue.title}
                </span>
                {issue.displayValue ? (
                  <span className="text-xs text-muted-foreground">
                    {issue.displayValue}
                  </span>
                ) : null}
              </span>
              <span className="flex items-center gap-3 text-xs text-muted-foreground">
                <Badge variant="outline" size="sm">
                  {t(CATEGORY_LABELS[issue.category])}
                </Badge>
                <span title={t("psi.savings")}>
                  <Savings issue={issue} />
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs text-muted-foreground">
        {detail.issueCount > detail.issues.length
          ? t("psi.issuesTruncated", {
              shown: detail.issues.length,
              total: detail.issueCount,
            })
          : t("psi.issuesCount", { total: detail.issueCount })}
      </p>
    </div>
  );
}

function DeltaBadge({
  mobile,
  desktop,
}: {
  mobile: number | null;
  desktop: number | null;
}) {
  if (mobile == null || desktop == null) {
    return <span className="text-muted-foreground">—</span>;
  }
  const diff = mobile - desktop;
  if (diff === 0) {
    return (
      <Badge variant="secondary" size="sm" className="tabular-nums">
        0
      </Badge>
    );
  }
  return (
    <Badge
      variant={diff > 0 ? "success" : "warning"}
      size="sm"
      className="tabular-nums"
    >
      {diff > 0 ? `+${diff}` : diff}
    </Badge>
  );
}

export function PagespeedCompareView({
  mobile,
  desktop,
}: {
  mobile: PagespeedSnapshotDetail | null;
  desktop: PagespeedSnapshotDetail | null;
}) {
  if (!mobile || !desktop) {
    return (
      <p className="py-2 text-sm text-muted-foreground">
        Cần có cả kết quả Di động và Máy tính để so sánh trực tiếp.
      </p>
    );
  }

  const labCompare: Array<{
    label: string;
    m: string | null;
    d: string | null;
  }> = [
    {
      label: "LCP",
      m: mobile.metrics.largestContentfulPaint.displayValue,
      d: desktop.metrics.largestContentfulPaint.displayValue,
    },
    {
      label: "INP",
      m: mobile.metrics.interactionToNextPaint.displayValue,
      d: desktop.metrics.interactionToNextPaint.displayValue,
    },
    {
      label: "CLS",
      m: mobile.metrics.cumulativeLayoutShift.displayValue,
      d: desktop.metrics.cumulativeLayoutShift.displayValue,
    },
    {
      label: "FCP",
      m: mobile.metrics.firstContentfulPaint.displayValue,
      d: desktop.metrics.firstContentfulPaint.displayValue,
    },
    {
      label: "TBT",
      m: mobile.metrics.totalBlockingTime.displayValue,
      d: desktop.metrics.totalBlockingTime.displayValue,
    },
    {
      label: "TTFB",
      m: mobile.metrics.serverResponseTime.displayValue,
      d: desktop.metrics.serverResponseTime.displayValue,
    },
  ];

  return (
    <div className="space-y-4 animate-in fade-in-0 duration-200">
      <div className="overflow-x-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Hạng mục Lighthouse</TableHead>
              <TableHead className="text-right">{t("common.mobile")}</TableHead>
              <TableHead className="text-right">
                {t("common.desktop")}
              </TableHead>
              <TableHead className="text-right">Chênh lệch (M - D)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {COMPARE_SCORES.map(({ key, label }) => {
              const mScore = mobile.scores[key];
              const dScore = desktop.scores[key];
              const mTone = scoreTone(mScore);
              const dTone = scoreTone(dScore);
              return (
                <TableRow key={key}>
                  <TableCell className="font-medium">{t(label)}</TableCell>
                  <TableCell
                    className={`text-right font-semibold tabular-nums ${
                      mTone ? SCORE_TEXT_CLASS[mTone] : ""
                    }`}
                  >
                    {mScore ?? "—"}
                  </TableCell>
                  <TableCell
                    className={`text-right font-semibold tabular-nums ${
                      dTone ? SCORE_TEXT_CLASS[dTone] : ""
                    }`}
                  >
                    {dScore ?? "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <DeltaBadge mobile={mScore} desktop={dScore} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Chỉ số Lab Core Web Vitals</TableHead>
              <TableHead className="text-right">{t("common.mobile")}</TableHead>
              <TableHead className="text-right">
                {t("common.desktop")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {labCompare.map((row) => (
              <TableRow key={row.label}>
                <TableCell className="font-medium">{row.label}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.m ?? "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.d ?? "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
