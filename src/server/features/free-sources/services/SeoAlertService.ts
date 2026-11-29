import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { seoAlertConfigs, seoAlertEvents } from "@/db/schema";
import { getProjectCrawlDiff } from "@/server/features/audit/services/ProjectCrawlDiffService";
import { OwnedSiteSnapshotRepository } from "@/server/features/free-sources/repositories/OwnedSiteSnapshotRepository";
import { SeoFactsRepository } from "@/server/features/free-sources/repositories/SeoFactsRepository";
import { normalizeAndValidateStartUrl } from "@/server/lib/audit/url-policy";
import { AppError } from "@/server/lib/errors";
import { safeErrorMessage } from "@/server/lib/free-sources/redact";
import { publicFetch } from "@/server/lib/public-fetch";

type SeoAlertType = "gsc_click_drop" | "crawl_regression" | "crux_degradation";
type SeoAlertSeverity = "critical" | "warning";

const pagespeedSummarySchema = z.looseObject({
  mobile: z
    .looseObject({
      performanceScore: z.number().nullable().optional(),
    })
    .optional(),
});

export async function validateAlertWebhookUrl(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new AppError("VALIDATION_ERROR", "Webhook URL không được để trống.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError("VALIDATION_ERROR", "Webhook URL không hợp lệ.");
  }
  if (parsed.protocol !== "https:") {
    throw new AppError(
      "VALIDATION_ERROR",
      "Webhook URL bắt buộc sử dụng giao thức HTTPS.",
    );
  }
  return normalizeAndValidateStartUrl(trimmed);
}

export async function getSeoAlertConfig(projectId: string) {
  const [row] = await db
    .select()
    .from(seoAlertConfigs)
    .where(eq(seoAlertConfigs.projectId, projectId))
    .limit(1);

  return (
    row ?? {
      projectId,
      organizationId: "",
      enabled: true,
      webhookUrl: null,
      clickDropThresholdPct: 25,
      alertOnNewCriticalIssues: true,
      alertOnCwvDegradation: true,
      updatedAt: "",
    }
  );
}

export async function saveSeoAlertConfig(input: {
  projectId: string;
  organizationId: string;
  enabled: boolean;
  webhookUrl: string | null;
  clickDropThresholdPct: number;
  alertOnNewCriticalIssues: boolean;
  alertOnCwvDegradation: boolean;
}) {
  const normalizedWebhook =
    input.webhookUrl && input.webhookUrl.trim().length > 0
      ? await validateAlertWebhookUrl(input.webhookUrl)
      : null;

  const now = new Date().toISOString();
  const [row] = await db
    .insert(seoAlertConfigs)
    .values({
      projectId: input.projectId,
      organizationId: input.organizationId,
      enabled: input.enabled,
      webhookUrl: normalizedWebhook,
      clickDropThresholdPct: input.clickDropThresholdPct,
      alertOnNewCriticalIssues: input.alertOnNewCriticalIssues,
      alertOnCwvDegradation: input.alertOnCwvDegradation,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: seoAlertConfigs.projectId,
      set: {
        enabled: input.enabled,
        webhookUrl: normalizedWebhook,
        clickDropThresholdPct: input.clickDropThresholdPct,
        alertOnNewCriticalIssues: input.alertOnNewCriticalIssues,
        alertOnCwvDegradation: input.alertOnCwvDegradation,
        updatedAt: now,
      },
    })
    .returning();

  return row;
}

export async function listSeoAlertEvents(projectId: string, limit = 30) {
  return db
    .select()
    .from(seoAlertEvents)
    .where(eq(seoAlertEvents.projectId, projectId))
    .orderBy(desc(seoAlertEvents.createdAt))
    .limit(limit);
}

export async function acknowledgeSeoAlertEvent(input: {
  projectId: string;
  eventId: string;
}) {
  const now = new Date().toISOString();
  const [row] = await db
    .update(seoAlertEvents)
    .set({ acknowledgedAt: now })
    .where(
      and(
        eq(seoAlertEvents.id, input.eventId),
        eq(seoAlertEvents.projectId, input.projectId),
      ),
    )
    .returning();
  return row ?? null;
}

type CandidateAlert = {
  alertType: SeoAlertType;
  severity: SeoAlertSeverity;
  dedupeKey: string;
  title: string;
  message: string;
};

/** Pure detector for GSC 7d vs previous 7d click drop. */
export function detectGscClickDropAlert(input: {
  facts: Array<{ factDate: string; clicks: number | null }>;
  thresholdPct: number;
}): CandidateAlert | null {
  if (input.facts.length === 0) return null;
  let maxDate = "";
  for (const f of input.facts) {
    if (f.factDate > maxDate) maxDate = f.factDate;
  }
  if (!maxDate) return null;

  const anchorMs = Date.parse(maxDate);
  const currStart = new Date(anchorMs - 6 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const prevStart = new Date(anchorMs - 13 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  let currClicks = 0;
  let prevClicks = 0;
  for (const f of input.facts) {
    const c = f.clicks ?? 0;
    if (f.factDate >= currStart && f.factDate <= maxDate) {
      currClicks += c;
    } else if (f.factDate >= prevStart && f.factDate < currStart) {
      prevClicks += c;
    }
  }

  if (prevClicks < 20) return null;
  const dropPct = Math.round(((prevClicks - currClicks) / prevClicks) * 100);
  if (dropPct < input.thresholdPct) return null;

  return {
    alertType: "gsc_click_drop",
    severity: dropPct >= 40 ? "critical" : "warning",
    dedupeKey: `gsc_click_drop:${maxDate}`,
    title: `Lượt nhấp GSC giảm ${dropPct}% (7 ngày gần nhất)`,
    message: `Tổng clicks 7 ngày (${currStart}..${maxDate}) đạt ${currClicks}, giảm ${dropPct}% so với 7 ngày trước đó (${prevClicks}).`,
  };
}

function isoWeekKey(date: Date): string {
  const startOfYear = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const days = Math.floor(
    (date.getTime() - startOfYear.getTime()) / 86_400_000,
  );
  const week = Math.ceil((days + startOfYear.getUTCDay() + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

async function deliverWebhook(input: {
  webhookUrl: string;
  event: typeof seoAlertEvents.$inferSelect;
}) {
  try {
    const safeUrl = await validateAlertWebhookUrl(input.webhookUrl);
    const res = await publicFetch(safeUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectId: input.event.projectId,
        alertType: input.event.alertType,
        severity: input.event.severity,
        title: input.event.title,
        message: input.event.message,
        createdAt: input.event.createdAt,
      }),
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      throw new Error(`Webhook HTTP ${res.status}`);
    }
    await db
      .update(seoAlertEvents)
      .set({
        webhookDeliveredAt: new Date().toISOString(),
        webhookError: null,
      })
      .where(eq(seoAlertEvents.id, input.event.id));
  } catch (error) {
    await db
      .update(seoAlertEvents)
      .set({ webhookError: safeErrorMessage(error) })
      .where(eq(seoAlertEvents.id, input.event.id));
  }
}

export async function evaluateProjectAlerts(input: {
  projectId: string;
  organizationId: string;
}) {
  const config = await getSeoAlertConfig(input.projectId);
  if (!config.enabled) {
    return {
      triggeredCount: 0,
      events: [] as (typeof seoAlertEvents.$inferSelect)[],
    };
  }

  const candidates: CandidateAlert[] = [];

  const [gscFacts, crawlDiff, snapshots] = await Promise.all([
    SeoFactsRepository.listDailyFacts({
      projectId: input.projectId,
      source: "gsc",
      limit: 5000,
    }),
    config.alertOnNewCriticalIssues
      ? getProjectCrawlDiff({ projectId: input.projectId })
      : Promise.resolve(null),
    config.alertOnCwvDegradation
      ? OwnedSiteSnapshotRepository.listByProjectId(input.projectId)
      : Promise.resolve([]),
  ]);

  const gscDrop = detectGscClickDropAlert({
    facts: gscFacts,
    thresholdPct: config.clickDropThresholdPct,
  });
  if (gscDrop) candidates.push(gscDrop);

  if (crawlDiff && crawlDiff.available) {
    const criticalStatusCount = crawlDiff.diff.changes.filter(
      (c) => c.changeType === "status_changed" && c.severity === "critical",
    ).length;
    const noindexCount = crawlDiff.diff.changes.filter(
      (c) => c.changeType === "noindex_appeared",
    ).length;
    const gscOrphanCount = crawlDiff.diff.orphanCandidates.filter(
      (o) => o.source === "gsc",
    ).length;

    if (criticalStatusCount > 0 || noindexCount > 0 || gscOrphanCount >= 5) {
      candidates.push({
        alertType: "crawl_regression",
        severity:
          criticalStatusCount > 0 || noindexCount > 0 ? "critical" : "warning",
        dedupeKey: `crawl_regression:${crawlDiff.currentAuditId}:${crawlDiff.previousAuditId}`,
        title: "Phát hiện thay đổi kỹ thuật nghiêm trọng khi crawl",
        message: `${criticalStatusCount} URL lỗi 4xx/5xx mới, ${noindexCount} URL bị chuyển sang noindex, ${gscOrphanCount} URL có traffic GSC bị mồ côi internal link.`,
      });
    }
  }

  const psSnap = snapshots.find(
    (s) => s.source === "pagespeed" && s.status === "ok",
  );
  if (config.alertOnCwvDegradation && psSnap?.summaryJson) {
    try {
      const parsed = pagespeedSummarySchema.safeParse(
        JSON.parse(psSnap.summaryJson),
      );
      const mobileScore = parsed.success
        ? parsed.data.mobile?.performanceScore
        : null;
      if (typeof mobileScore === "number" && mobileScore < 50) {
        candidates.push({
          alertType: "crux_degradation",
          severity: "warning",
          dedupeKey: `cwv_degradation:${isoWeekKey(new Date())}`,
          title: `Điểm hiệu năng Mobile thấp (${mobileScore}/100)`,
          message: `Snapshot PageSpeed Insights gần nhất ghi nhận Mobile Performance ${mobileScore}/100 (< 50), có nguy cơ ảnh hưởng thứ hạng.`,
        });
      }
    } catch {
      // Ignore malformed summaryJson.
    }
  }

  const inserted: (typeof seoAlertEvents.$inferSelect)[] = [];
  const now = new Date().toISOString();
  for (const c of candidates) {
    const rows = await db
      .insert(seoAlertEvents)
      .values({
        id: crypto.randomUUID(),
        projectId: input.projectId,
        organizationId: input.organizationId,
        alertType: c.alertType,
        severity: c.severity,
        dedupeKey: c.dedupeKey,
        title: c.title,
        message: c.message,
        createdAt: now,
      })
      .onConflictDoNothing({
        target: [seoAlertEvents.projectId, seoAlertEvents.dedupeKey],
      })
      .returning();

    if (rows[0]) {
      inserted.push(rows[0]);
      if (config.webhookUrl) {
        await deliverWebhook({ webhookUrl: config.webhookUrl, event: rows[0] });
      }
    }
  }

  return { triggeredCount: inserted.length, events: inserted };
}
