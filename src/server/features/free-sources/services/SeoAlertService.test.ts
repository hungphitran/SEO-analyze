import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ env: {} }));

import {
  detectGscClickDropAlert,
  validateAlertWebhookUrl,
} from "./SeoAlertService";

describe("SeoAlertService", () => {
  it("rejects non-HTTPS, loopback, and metadata webhook URLs", async () => {
    await expect(
      validateAlertWebhookUrl("http://hooks.slack.com/services/a/b/c"),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    await expect(
      validateAlertWebhookUrl("https://127.0.0.1/hook"),
    ).rejects.toMatchObject({ code: "CRAWL_TARGET_BLOCKED" });

    await expect(
      validateAlertWebhookUrl("https://169.254.169.254/latest/meta-data"),
    ).rejects.toMatchObject({ code: "CRAWL_TARGET_BLOCKED" });
  });

  it("detects 7d vs prior 7d GSC click drops at or above threshold", () => {
    const facts = [
      // Previous 7 days: 100 clicks
      { factDate: "2026-11-01", clicks: 60 },
      { factDate: "2026-11-05", clicks: 40 },
      // Current 7 days: 50 clicks (50% drop)
      { factDate: "2026-11-10", clicks: 30 },
      { factDate: "2026-11-14", clicks: 20 },
    ];

    const alert = detectGscClickDropAlert({ facts, thresholdPct: 25 });
    expect(alert).toMatchObject({
      alertType: "gsc_click_drop",
      severity: "critical",
      dedupeKey: "gsc_click_drop:2026-11-14",
    });

    expect(detectGscClickDropAlert({ facts, thresholdPct: 60 })).toBeNull();
  });
});
