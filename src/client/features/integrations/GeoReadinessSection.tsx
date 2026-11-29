import { useState } from "react";
import { CardShell } from "@/client/components/CardShell";
import { Button } from "@/client/components/ui/button";
import type { getGeoEvidenceFn } from "@/serverFunctions/free-sources-analytics";

type GeoSummary = Awaited<ReturnType<typeof getGeoEvidenceFn>>;

export function GeoReadinessSection({
  summary,
}: {
  summary: GeoSummary | undefined;
}) {
  const [crossTab, setCrossTab] = useState<"ai_only" | "dual" | "gsc_only">(
    "ai_only",
  );

  return (
    <>
      <CardShell title="AI Crawler & Schema Readiness (Từ Site Audit gần nhất)">
        {!summary ? (
          <p className="text-sm text-muted-foreground">Đang tải...</p>
        ) : !summary.aiReadiness.available ? (
          <p className="text-sm text-muted-foreground">
            Chưa có bản Site Audit hoàn tất. Hãy chạy Site Audit để kiểm tra
            robots.txt AI bots, JSON-LD schema và sitemap.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {summary.aiReadiness.checks.map((check) => (
              <div
                key={check.key}
                className="flex items-start justify-between gap-3 rounded-md border p-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="font-medium text-sm">{check.label}</div>
                  <div className="text-muted-foreground">{check.detail}</div>
                </div>
                <span
                  className={
                    check.passed
                      ? "shrink-0 rounded bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300"
                      : "shrink-0 rounded bg-amber-500/15 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-300"
                  }
                >
                  {check.passed ? "Đạt" : "Cần kiểm tra"}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardShell>

      <CardShell
        title="Đối chiếu Bing Grounding Queries × Google Search Console"
        action={
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={crossTab === "ai_only" ? "default" : "ghost"}
              onClick={() => setCrossTab("ai_only")}
            >
              Chỉ AI ({summary?.groundingCrossCheck.aiOnlyQueries.length ?? 0})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={crossTab === "dual" ? "default" : "ghost"}
              onClick={() => setCrossTab("dual")}
            >
              Cả AI &amp; GSC (
              {summary?.groundingCrossCheck.dualSurfaceQueries.length ?? 0})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={crossTab === "gsc_only" ? "default" : "ghost"}
              onClick={() => setCrossTab("gsc_only")}
            >
              Top GSC chưa có AI (
              {summary?.groundingCrossCheck.gscOnlyTopQueries.length ?? 0})
            </Button>
          </div>
        }
      >
        {!summary ? (
          <p className="text-sm text-muted-foreground">Đang tải...</p>
        ) : crossTab === "ai_only" ? (
          summary.groundingCrossCheck.aiOnlyQueries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Chưa có truy vấn Grounding chỉ xuất hiện trên Bing AI.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="py-2 pr-3">Grounding Query</th>
                    <th className="py-2 pr-3">Bing AI Citations</th>
                    <th className="py-2">Số trang trích dẫn</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.groundingCrossCheck.aiOnlyQueries.map((row) => (
                    <tr key={row.query} className="border-b">
                      <td className="py-2 pr-3 font-medium">{row.query}</td>
                      <td className="py-2 pr-3 font-mono">
                        {row.bingCitations}
                      </td>
                      <td className="py-2 font-mono">{row.citedPagesCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : crossTab === "dual" ? (
          summary.groundingCrossCheck.dualSurfaceQueries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Chưa có truy vấn trùng khớp giữa Bing AI CSV và GSC daily facts.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="py-2 pr-3">Truy vấn</th>
                    <th className="py-2 pr-3">Bing AI Citations</th>
                    <th className="py-2 pr-3">GSC Impressions</th>
                    <th className="py-2">GSC Clicks</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.groundingCrossCheck.dualSurfaceQueries.map((row) => (
                    <tr key={row.query} className="border-b">
                      <td className="py-2 pr-3 font-medium">{row.query}</td>
                      <td className="py-2 pr-3 font-mono">
                        {row.bingCitations}
                      </td>
                      <td className="py-2 pr-3 font-mono">
                        {row.gscImpressions}
                      </td>
                      <td className="py-2 font-mono">{row.gscClicks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : summary.groundingCrossCheck.gscOnlyTopQueries.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Chưa có dữ liệu GSC daily facts. Hãy đồng bộ tại trang Cơ hội từ
            khóa.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-2 pr-3">Truy vấn GSC</th>
                  <th className="py-2 pr-3">GSC Impressions</th>
                  <th className="py-2">GSC Clicks</th>
                </tr>
              </thead>
              <tbody>
                {summary.groundingCrossCheck.gscOnlyTopQueries.map((row) => (
                  <tr key={row.query} className="border-b">
                    <td className="py-2 pr-3 font-medium">{row.query}</td>
                    <td className="py-2 pr-3 font-mono">
                      {row.gscImpressions}
                    </td>
                    <td className="py-2 font-mono">{row.gscClicks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardShell>
    </>
  );
}
