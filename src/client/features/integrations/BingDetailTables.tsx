import { useState } from "react";
import { ExternalUrlCell } from "@/client/components/table/url";
import { Badge } from "@/client/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import type { BingConnectedDetails } from "@/client/features/integrations/BingDetailSummary";
import { localizeFreeSourceMessage } from "@/client/features/integrations/freeSourceMessages";
import { formatUiNumber, t } from "@/shared/i18n";

function formatCtr(clicks: number, impressions: number): string {
  if (impressions <= 0) return "—";
  return `${((clicks / impressions) * 100).toFixed(1)}%`;
}

function PositionBadge({ position }: { position: number | null }) {
  if (position == null) {
    return <span className="text-muted-foreground">—</span>;
  }
  const variant =
    position <= 3
      ? "success"
      : position <= 10
        ? "info"
        : position <= 20
          ? "warning"
          : "outline";
  return (
    <Badge variant={variant} size="sm" className="tabular-nums">
      #{position.toFixed(1)}
    </Badge>
  );
}

function HttpCodeBadge({ code }: { code: number | null }) {
  if (code == null) {
    return (
      <Badge variant="outline" size="sm">
        —
      </Badge>
    );
  }
  const variant =
    code >= 500
      ? "destructive"
      : code >= 400
        ? "warning"
        : code >= 300
          ? "info"
          : "success";
  return (
    <Badge variant={variant} size="sm" className="tabular-nums">
      {code}
    </Badge>
  );
}

function ShareBar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      className="h-1.5 w-16 overflow-hidden rounded-full bg-primary/15 sm:w-20"
      aria-hidden="true"
    >
      <div
        className="h-full rounded-full bg-primary transition-all duration-500"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function matchesFilter(text: string, needle: string): boolean {
  return !needle || text.toLowerCase().includes(needle);
}

type RankRow = {
  label: string;
  isUrl: boolean;
  clicks: number;
  impressions: number;
  avgImpressionPosition: number | null;
};

function BingRankStatsTable({
  rows,
  labelHeader,
  emptyMessage,
  filter,
}: {
  rows: RankRow[];
  labelHeader: string;
  emptyMessage: string;
  filter: string;
}) {
  if (rows.length === 0) {
    return <p className="py-3 text-sm text-muted-foreground">{emptyMessage}</p>;
  }
  const needle = filter.trim().toLowerCase();
  const filtered = rows.filter((row) => matchesFilter(row.label, needle));
  if (filtered.length === 0) {
    return (
      <p className="py-3 text-sm text-muted-foreground">
        Không có kết quả khớp với &ldquo;{filter}&rdquo;.
      </p>
    );
  }
  const maxImpressions = Math.max(...rows.map((row) => row.impressions), 1);

  return (
    <div className="overflow-x-auto rounded-lg border border-border/70">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{labelHeader}</TableHead>
            <TableHead className="text-right">
              {t("gscInsights.colClicks")}
            </TableHead>
            <TableHead className="text-right">
              {t("gscInsights.colImpressions")}
            </TableHead>
            <TableHead className="text-right">CTR</TableHead>
            <TableHead className="text-right">
              {t("gscInsights.colPosition")}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.map((row) => (
            <TableRow
              key={row.label}
              className="transition-colors hover:bg-muted/40"
            >
              <TableCell className="max-w-xs space-y-1">
                {row.isUrl ? (
                  <ExternalUrlCell value={row.label} label={row.label} />
                ) : (
                  <span className="block truncate font-medium text-foreground">
                    {row.label}
                  </span>
                )}
                <ShareBar value={row.impressions} max={maxImpressions} />
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">
                {formatUiNumber(row.clicks)}
              </TableCell>
              <TableCell className="text-right tabular-nums text-muted-foreground">
                {formatUiNumber(row.impressions)}
              </TableCell>
              <TableCell className="text-right tabular-nums text-muted-foreground">
                {formatCtr(row.clicks, row.impressions)}
              </TableCell>
              <TableCell className="text-right">
                <PositionBadge position={row.avgImpressionPosition} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function BingSearchStatsSection({
  kind,
  data,
  filter,
}: {
  kind: "queries" | "pages";
  data: BingConnectedDetails;
  filter: string;
}) {
  const section = kind === "queries" ? data.queries : data.pages;
  if (!section) return null;
  if (section.status === "error") {
    return (
      <p className="py-2 text-sm text-muted-foreground">
        {localizeFreeSourceMessage(section.message)}
      </p>
    );
  }
  const rows: RankRow[] =
    kind === "queries" && data.queries?.status === "ok"
      ? data.queries.data.queries.map((q) => ({
          label: q.query,
          isUrl: false,
          clicks: q.clicks,
          impressions: q.impressions,
          avgImpressionPosition: q.avgImpressionPosition,
        }))
      : data.pages?.status === "ok"
        ? data.pages.data.pages.map((p) => ({
            label: p.url,
            isUrl: true,
            clicks: p.clicks,
            impressions: p.impressions,
            avgImpressionPosition: p.avgImpressionPosition,
          }))
        : [];
  return (
    <BingRankStatsTable
      rows={rows}
      labelHeader={kind === "queries" ? "Truy vấn" : t("gscInsights.colPage")}
      emptyMessage={
        kind === "queries"
          ? "Chưa có dữ liệu truy vấn Bing trong 28 ngày qua."
          : t("bing.pagesEmpty")
      }
      filter={filter}
    />
  );
}

export function BingLinksTable({
  section,
  filter,
}: {
  section: BingConnectedDetails["links"];
  filter: string;
}) {
  if (!section) return null;
  if (section.status === "error") {
    return (
      <p className="py-2 text-sm text-muted-foreground">
        {localizeFreeSourceMessage(section.message)}
      </p>
    );
  }
  const rows = section.data.links;
  if (rows.length === 0) {
    return (
      <p className="py-3 text-sm text-muted-foreground">
        {t("bing.linksEmpty")}
      </p>
    );
  }
  const needle = filter.trim().toLowerCase();
  const filtered = rows.filter((row) => matchesFilter(row.url, needle));
  if (filtered.length === 0) {
    return (
      <p className="py-3 text-sm text-muted-foreground">
        Không có liên kết nào khớp với &ldquo;{filter}&rdquo;.
      </p>
    );
  }
  const maxCount = Math.max(...rows.map((row) => row.count), 1);

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {t("bing.linksTotal", {
          total: formatUiNumber(section.data.totalLinks),
        })}
      </p>
      <div className="overflow-x-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("bing.colTargetUrl")}</TableHead>
              <TableHead className="hidden sm:table-cell">Tỷ trọng</TableHead>
              <TableHead className="text-right">
                {t("bing.colInboundLinks")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((row) => (
              <TableRow
                key={row.url}
                className="transition-colors hover:bg-muted/40"
              >
                <TableCell className="max-w-sm">
                  <ExternalUrlCell value={row.url} label={row.url} />
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  <ShareBar value={row.count} max={maxCount} />
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatUiNumber(row.count)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export function BingCrawlIssuesTable({
  section,
  filter,
}: {
  section: BingConnectedDetails["crawlIssues"];
  filter: string;
}) {
  const [bucket, setBucket] = useState<"all" | "4xx" | "5xx">("all");

  if (!section) return null;
  if (section.status === "error") {
    return (
      <p className="py-2 text-sm text-muted-foreground">
        {localizeFreeSourceMessage(section.message)}
      </p>
    );
  }
  const rows = section.data.items;
  if (rows.length === 0) {
    return (
      <p className="py-3 text-sm text-muted-foreground">
        {t("bing.crawlIssuesEmpty")}
      </p>
    );
  }

  const needle = filter.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    const bucketMatch =
      bucket === "all" ||
      (bucket === "4xx" &&
        row.httpCode != null &&
        row.httpCode >= 400 &&
        row.httpCode < 500) ||
      (bucket === "5xx" && row.httpCode != null && row.httpCode >= 500);
    if (!bucketMatch) return false;
    return matchesFilter(row.url, needle) || matchesFilter(row.issues, needle);
  });

  const bucketOptions: Array<{ id: "all" | "4xx" | "5xx"; label: string }> = [
    { id: "all", label: `Tất cả (${rows.length})` },
    {
      id: "4xx",
      label: `4xx (${rows.filter((r) => r.httpCode != null && r.httpCode >= 400 && r.httpCode < 500).length})`,
    },
    {
      id: "5xx",
      label: `5xx (${rows.filter((r) => r.httpCode != null && r.httpCode >= 500).length})`,
    },
  ];

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-1.5">
        {bucketOptions.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setBucket(option.id)}
            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
              bucket === option.id
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">
          Không có lỗi crawl khớp bộ lọc hiện tại.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/70">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>URL</TableHead>
                <TableHead className="text-right">HTTP</TableHead>
                <TableHead>{t("common.issues")}</TableHead>
                <TableHead className="text-right">
                  {t("bing.colInLinks")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow
                  key={`${row.url}-${row.issues}`}
                  className="transition-colors hover:bg-muted/40"
                >
                  <TableCell className="max-w-xs">
                    <ExternalUrlCell value={row.url} label={row.url} />
                  </TableCell>
                  <TableCell className="text-right">
                    <HttpCodeBadge code={row.httpCode} />
                  </TableCell>
                  <TableCell className="text-xs sm:text-sm">
                    {row.issues}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatUiNumber(row.inLinks)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
