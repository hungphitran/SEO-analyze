import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ env: {} }));

import { analyzeSerpCompetitorOverlap } from "./SerpCompetitorGapService";

describe("SerpCompetitorGapService", () => {
  it("computes competitor Share of Voice and extracts content_gap excluding project domain", () => {
    const result = analyzeSerpCompetitorOverlap({
      projectDomain: "www.mybrand.com",
      snapshots: [
        {
          keyword: "best crm software",
          projectPosition: null,
          results: [
            {
              organicRank: 1,
              url: "https://competitor-a.com/crm",
              hostname: "competitor-a.com",
              registrableDomain: "competitor-a.com",
            },
            {
              organicRank: 2,
              url: "https://competitor-b.com/top-crm",
              hostname: "competitor-b.com",
              registrableDomain: "competitor-b.com",
            },
          ],
        },
        {
          keyword: "crm pricing",
          projectPosition: 3,
          results: [
            {
              organicRank: 1,
              url: "https://competitor-a.com/pricing",
              hostname: "competitor-a.com",
              registrableDomain: "competitor-a.com",
            },
            {
              organicRank: 3,
              url: "https://blog.mybrand.com/pricing",
              hostname: "blog.mybrand.com",
              registrableDomain: "mybrand.com",
            },
          ],
        },
      ],
    });

    expect(result.keywordsAnalyzed).toBe(2);
    expect(result.competitors.map((c) => c.domain)).toEqual([
      "competitor-a.com",
      "competitor-b.com",
    ]);
    expect(result.competitors[0]).toMatchObject({
      domain: "competitor-a.com",
      top10Appearances: 2,
      keywordsTracked: 2,
      shareOfVoicePct: 10,
      avgRank: 1,
    });
    expect(result.contentGapCandidates).toHaveLength(1);
    expect(result.contentGapCandidates[0]).toMatchObject({
      keyword: "best crm software",
      competitorCount: 2,
      bestCompetitorDomain: "competitor-a.com",
      bestCompetitorRank: 1,
    });
  });
});
