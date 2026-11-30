const number = new Intl.NumberFormat("vi-VN");
const decimal = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const ROWS = 10;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function table(headers: string[], rows: string[][], numericFrom = 1): string {
  const head = headers
    .map(
      (h, i) =>
        `<th${i >= numericFrom ? ' class="num"' : ""}>${escapeHtml(h)}</th>`,
    )
    .join("");
  const body = rows
    .map(
      (row) =>
        `<tr>${row
          .map(
            (cell, i) =>
              `<td${i >= numericFrom ? ' class="num"' : ""}>${escapeHtml(cell)}</td>`,
          )
          .join("")}</tr>`,
    )
    .join("");
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function section(heading: string, inner: string): string {
  return `<section><h2>${escapeHtml(heading)}</h2>${inner}</section>`;
}

export function opportunitiesSection(
  rows: Array<{
    query: string;
    rule: string;
    score: number | null;
    whySuggested: string;
  }>,
): string {
  const inner = table(
    ["Truy vấn", "Loại cơ hội", "Điểm", "Đề xuất"],
    rows
      .slice(0, ROWS)
      .map((r) => [
        r.query,
        r.rule,
        r.score !== null ? decimal.format(r.score) : "—",
        r.whySuggested,
      ]),
    2,
  );
  return section("Cơ hội từ khóa ưu tiên (Dữ liệu sở hữu)", inner);
}

export function crawlDiffSection(diff: {
  addedCount: number;
  removedCount: number;
  statusRegressionsCount: number;
  noindexChangesCount: number;
  orphanGscUrlsCount: number;
  sampleOrphanUrls: string[];
}): string {
  const summaryTable = table(
    ["Chỉ số thay đổi Crawl", "Số lượng"],
    [
      ["URL mới xuất hiện", number.format(diff.addedCount)],
      ["URL biến mất", number.format(diff.removedCount)],
      [
        "Lỗi trạng thái HTTP mới (4xx/5xx)",
        number.format(diff.statusRegressionsCount),
      ],
      ["URL bị chuyển sang noindex", number.format(diff.noindexChangesCount)],
      [
        "URL GSC thiếu internal link (orphan)",
        number.format(diff.orphanGscUrlsCount),
      ],
    ],
  );
  const orphans =
    diff.sampleOrphanUrls.length === 0
      ? ""
      : `<h3>Mẫu URL mồ côi có lưu lượng GSC</h3>${table(
          ["URL"],
          diff.sampleOrphanUrls.slice(0, ROWS).map((u) => [u]),
          99,
        )}`;
  return section(
    "So sánh thay đổi Crawl & Liên kết nội bộ",
    `${summaryTable}${orphans}`,
  );
}

export function cruxSection(crux: {
  lcpMs: number | null;
  inpMs: number | null;
  cls: number | null;
  overallCategory: string | null;
}): string {
  return section(
    "Core Web Vitals người dùng thực (CrUX p75)",
    table(
      ["Chỉ số", "Giá trị p75"],
      [
        ["Đánh giá tổng quan", crux.overallCategory ?? "—"],
        [
          "LCP (ms)",
          crux.lcpMs !== null ? number.format(Math.round(crux.lcpMs)) : "—",
        ],
        [
          "INP (ms)",
          crux.inpMs !== null ? number.format(Math.round(crux.inpMs)) : "—",
        ],
        ["CLS", crux.cls !== null ? String(crux.cls) : "—"],
      ],
    ),
  );
}

export function pagespeedSection(ps: {
  url: string | null;
  mobile: {
    performance: number | null;
    accessibility: number | null;
    bestPractices: number | null;
    seo: number | null;
    lcp: string | null;
    cls: string | null;
  } | null;
  desktop: {
    performance: number | null;
    accessibility: number | null;
    bestPractices: number | null;
    seo: number | null;
    lcp: string | null;
    cls: string | null;
  } | null;
}): string {
  const score = (val: number | null | undefined) =>
    val != null ? number.format(val) : "—";
  const rows: string[][] = [];
  if (ps.mobile) {
    rows.push([
      "Di động",
      score(ps.mobile.performance),
      score(ps.mobile.accessibility),
      score(ps.mobile.bestPractices),
      score(ps.mobile.seo),
      ps.mobile.lcp ?? "—",
      ps.mobile.cls ?? "—",
    ]);
  }
  if (ps.desktop) {
    rows.push([
      "Máy tính",
      score(ps.desktop.performance),
      score(ps.desktop.accessibility),
      score(ps.desktop.bestPractices),
      score(ps.desktop.seo),
      ps.desktop.lcp ?? "—",
      ps.desktop.cls ?? "—",
    ]);
  }
  const urlLine = ps.url
    ? `<p class="muted">URL kiểm tra: ${escapeHtml(ps.url)}</p>`
    : "";
  return section(
    "PageSpeed Insights (Lighthouse Lab)",
    `${urlLine}${table(
      [
        "Thiết bị",
        "Performance",
        "Accessibility",
        "Best Practices",
        "SEO",
        "LCP",
        "CLS",
      ],
      rows,
      1,
    )}`,
  );
}

export function geoEvidenceSection(geo: {
  bingCitations: number;
  bingCitedPages: number;
  googleGenAiImpressions: number;
  googleGenAiPages: number;
}): string {
  // Strictly separated: never combine Bing AI citations and Google GenAI impressions.
  return section(
    "Bằng chứng hiển thị AI / GEO (Tách biệt theo nguồn)",
    table(
      ["Nguồn", "Chỉ số", "Giá trị", "Số trang"],
      [
        [
          "Bing AI Performance",
          "Citations",
          number.format(geo.bingCitations),
          number.format(geo.bingCitedPages),
        ],
        [
          "Google Search Console GenAI",
          "Impressions",
          number.format(geo.googleGenAiImpressions),
          number.format(geo.googleGenAiPages),
        ],
      ],
      2,
    ),
  );
}
