import { z } from "zod";
import { CardShell } from "@/client/components/CardShell";
import { QueryError } from "@/client/components/QueryState";
import { Button } from "@/client/components/ui/button";
import type {
  getSerpCompetitorGapFn,
  listKeywordClustersFn,
  listKeywordOpportunitiesFn,
  listSeoAlertEventsFn,
} from "@/serverFunctions/free-sources-analytics";

type AlertEvent = Awaited<ReturnType<typeof listSeoAlertEventsFn>>[number];
type SerpGapData = Awaited<ReturnType<typeof getSerpCompetitorGapFn>>;
type ClusterRow = Awaited<ReturnType<typeof listKeywordClustersFn>>[number];
type OpportunityRow = Awaited<
  ReturnType<typeof listKeywordOpportunitiesFn>
>[number];

export const RULE_LABELS: Record<string, string> = {
  ctr_opportunity: "Cơ hội CTR",
  near_top: "Sắp lên top (4–20)",
  decaying: "Đang suy giảm",
  growing: "Đang tăng trưởng",
  cannibalization: "Ứng viên cannibalization",
  content_gap: "Khoảng trống nội dung",
};

export const STATUS_LABELS: Record<string, string> = {
  new: "Mới",
  in_progress: "Đang xử lý",
  resolved: "Đã xử lý",
  ignored: "Bỏ qua",
};

export type StatusValue = "new" | "in_progress" | "resolved" | "ignored";

function parseStatus(val: string): StatusValue | undefined {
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

const cwvEvidenceSchema = z.looseObject({
  cwvBottleneck: z.boolean().optional(),
  cwvNote: z.string().nullable().optional(),
});

function toCsvCell(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
) {
  const csv = [
    headers.map((h) => toCsvCell(h)).join(","),
    ...rows.map((r) => r.map((c) => toCsvCell(c)).join(",")),
  ].join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function parseCwvBadge(evidenceJson: string): string | null {
  try {
    const parsed = cwvEvidenceSchema.safeParse(JSON.parse(evidenceJson));
    if (!parsed.success || !parsed.data.cwvBottleneck) return null;
    return parsed.data.cwvNote
      ? `CWV Bottleneck (${parsed.data.cwvNote})`
      : "CWV Bottleneck";
  } catch {
    return null;
  }
}

export function UnacknowledgedAlertsBanner({
  alerts,
  onAcknowledge,
}: {
  alerts: AlertEvent[];
  onAcknowledge: (eventId: string) => void;
}) {
  if (alerts.length === 0) return null;
  return (
    <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
      <div className="font-semibold text-amber-800 dark:text-amber-300">
        Cảnh báo SEO mới ({alerts.length})
      </div>
      {alerts.slice(0, 3).map((ev) => (
        <div
          key={ev.id}
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <div>
            <span className="font-medium">{ev.title}:</span>{" "}
            <span className="text-muted-foreground">{ev.message}</span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onAcknowledge(ev.id)}
          >
            Đã xem
          </Button>
        </div>
      ))}
    </div>
  );
}

export function SerpCompetitorGapPanel({
  data,
  isError,
  error,
}: {
  data: SerpGapData | undefined;
  isError: boolean;
  error: unknown;
}) {
  return (
    <div className="space-y-4">
      <CardShell title="Đối thủ nổi bật trong Top 10 SERP (Từ Rank Tracking)">
        {isError ? (
          <QueryError
            error={error}
            fallback="Không thể tải dữ liệu đối thủ SERP."
          />
        ) : !data || data.competitors.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Chưa có snapshot SERP (OpenSERP/SerpApi). Hãy chạy kiểm tra thứ hạng
            để thu thập top 10 đối thủ.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-2 pr-3">Domain đối thủ</th>
                  <th className="py-2 pr-3">Lượt xuất hiện Top 10</th>
                  <th className="py-2 pr-3">Từ khóa phủ</th>
                  <th className="py-2 pr-3">Share of Voice</th>
                  <th className="py-2">Hạng TB</th>
                </tr>
              </thead>
              <tbody>
                {data.competitors.map((comp) => (
                  <tr key={comp.domain} className="border-b">
                    <td className="py-2 pr-3 font-medium">{comp.domain}</td>
                    <td className="py-2 pr-3 font-mono">
                      {comp.top10Appearances}
                    </td>
                    <td className="py-2 pr-3 font-mono">
                      {comp.keywordsTracked}
                    </td>
                    <td className="py-2 pr-3 font-mono">
                      {comp.shareOfVoicePct}%
                    </td>
                    <td className="py-2 font-mono">{comp.avgRank}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardShell>

      <CardShell title="Từ khóa Content Gap (Website chưa vào Top 10)">
        {!data || data.contentGapCandidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Chưa phát hiện khoảng trống nội dung từ dữ liệu SERP hiện có.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-2 pr-3">Từ khóa</th>
                  <th className="py-2 pr-3">Vị trí của bạn</th>
                  <th className="py-2 pr-3">Số đối thủ Top 10</th>
                  <th className="py-2">Đối thủ dẫn đầu</th>
                </tr>
              </thead>
              <tbody>
                {data.contentGapCandidates.map((gap) => (
                  <tr key={gap.keyword} className="border-b">
                    <td className="py-2 pr-3 font-medium">{gap.keyword}</td>
                    <td className="py-2 pr-3 font-mono">
                      {gap.projectPosition !== null
                        ? `#${gap.projectPosition}`
                        : "Ngoài top"}
                    </td>
                    <td className="py-2 pr-3 font-mono">
                      {gap.competitorCount}
                    </td>
                    <td className="py-2">
                      {gap.bestCompetitorDomain} (#{gap.bestCompetitorRank})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardShell>
    </div>
  );
}

export function ClustersPanel({
  data,
  isError,
  error,
}: {
  data: ClusterRow[] | undefined;
  isError: boolean;
  error: unknown;
}) {
  return (
    <CardShell title="Nhóm từ khóa theo quy tắc (Không dùng AI trả phí)">
      {isError ? (
        <QueryError error={error} fallback="Không thể tải nhóm từ khóa." />
      ) : !data || data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Chưa có cụm từ khóa nào. Nhấn &ldquo;Phân tích cơ hội&rdquo; để tạo
          cụm từ dữ liệu GSC.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((cluster) => (
            <div
              key={cluster.id}
              className="rounded-lg border p-3 text-sm space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{cluster.name}</span>
                <span className="rounded bg-muted px-2 py-0.5 text-xs">
                  {cluster.intent} • {cluster.evidenceCount} từ khóa
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {cluster.members.slice(0, 8).map((m) => (
                  <span
                    key={m.query}
                    className="rounded border px-1.5 py-0.5 text-xs text-muted-foreground"
                  >
                    {m.query}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </CardShell>
  );
}

export function OpportunitiesTableCard({
  data,
  isError,
  error,
  ruleFilter,
  statusFilter,
  onRuleFilterChange,
  onStatusFilterChange,
  onStatusUpdate,
}: {
  data: OpportunityRow[] | undefined;
  isError: boolean;
  error: unknown;
  ruleFilter: string;
  statusFilter: string;
  onRuleFilterChange: (val: string) => void;
  onStatusFilterChange: (val: string) => void;
  onStatusUpdate: (opportunityId: string, status: StatusValue) => void;
}) {
  return (
    <CardShell
      title="Action Backlog & Chấm điểm minh bạch (v1.0)"
      action={
        <div className="flex flex-wrap gap-2">
          <select
            className="rounded-md border bg-background px-2 py-1 text-xs"
            value={ruleFilter}
            onChange={(e) => onRuleFilterChange(e.target.value)}
            aria-label="Lọc theo loại cơ hội"
          >
            <option value="">Tất cả quy tắc</option>
            {Object.entries(RULE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            className="rounded-md border bg-background px-2 py-1 text-xs"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            aria-label="Lọc theo trạng thái"
          >
            <option value="">Tất cả trạng thái</option>
            {Object.entries(STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      }
    >
      {isError ? (
        <QueryError
          error={error}
          fallback="Không thể tải danh sách cơ hội từ khóa."
        />
      ) : !data ? (
        <p className="text-sm text-muted-foreground">Đang tải...</p>
      ) : data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Chưa có cơ hội nào. Hãy đồng bộ GSC và nhấn &ldquo;Phân tích cơ
          hội&rdquo;.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="py-2 pr-3">Truy vấn</th>
                <th className="py-2 pr-3">Loại</th>
                <th className="py-2 pr-3">Điểm</th>
                <th className="py-2 pr-3">Lý do &amp; Bằng chứng</th>
                <th className="py-2">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.id} className="border-b align-top">
                  <td className="py-2.5 pr-3 font-medium">
                    <div>{row.query}</div>
                    {row.targetUrl && (
                      <div className="text-xs text-muted-foreground break-all">
                        {row.targetUrl}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-xs">
                    <div>{RULE_LABELS[row.rule] ?? row.rule}</div>
                    {parseCwvBadge(row.evidenceJson) && (
                      <span className="mt-1 inline-block rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                        {parseCwvBadge(row.evidenceJson)}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-xs">
                    {row.score !== null ? row.score.toFixed(1) : "—"}
                    {row.partialScore ? " (partial)" : ""}
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-muted-foreground max-w-md">
                    {row.whySuggested}
                  </td>
                  <td className="py-2.5">
                    <select
                      className="rounded-md border bg-background px-2 py-1 text-xs"
                      value={row.status}
                      aria-label={`Trạng thái cho ${row.query}`}
                      onChange={(e) => {
                        const nextStatus = parseStatus(e.target.value);
                        if (nextStatus) {
                          onStatusUpdate(row.id, nextStatus);
                        }
                      }}
                    >
                      {Object.entries(STATUS_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </CardShell>
  );
}
