import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getProjectForOrganizationMock,
  getBingSiteDetailsMock,
  getBingLinkSampleHistoryMock,
  getFreeSourcesStatusMock,
  getCruxVitalsMock,
  getSerpCompetitorGapMock,
} = vi.hoisted(() => ({
  getProjectForOrganizationMock: vi.fn(),
  getBingSiteDetailsMock: vi.fn(),
  getBingLinkSampleHistoryMock: vi.fn(),
  getFreeSourcesStatusMock: vi.fn(),
  getCruxVitalsMock: vi.fn(),
  getSerpCompetitorGapMock: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({
  env: {},
  waitUntil: vi.fn(),
  DurableObject: class {
    readonly ctx = null;
  },
}));

vi.mock("@/server/features/activation/mcpActivation", () => ({
  recordExternalMcpToolCall: vi.fn(),
}));

vi.mock("@/server/lib/self-host-telemetry", () => ({
  incrementSelfHostMcpToolCallCount: vi.fn(async () => {}),
}));

vi.mock("@/server/features/projects/services/ProjectService", () => ({
  ProjectService: {
    getProjectForOrganization: getProjectForOrganizationMock,
  },
}));

vi.mock("@/server/features/free-sources/services/BingDetailsService", () => ({
  getBingSiteDetails: getBingSiteDetailsMock,
}));

vi.mock(
  "@/server/features/free-sources/services/BingLinkSnapshotService",
  () => ({
    getBingLinkSampleHistory: getBingLinkSampleHistoryMock,
  }),
);

vi.mock("@/server/features/free-sources/services/FreeSourcesService", () => ({
  getFreeSourcesStatus: getFreeSourcesStatusMock,
}));

vi.mock(
  "@/server/features/free-sources/services/RealUserSignalsService",
  () => ({
    getCruxVitals: getCruxVitalsMock,
  }),
);

vi.mock(
  "@/server/features/free-sources/services/SerpCompetitorGapService",
  () => ({
    getSerpCompetitorGap: getSerpCompetitorGapMock,
  }),
);

import { createWorkersOAuthMcpProps } from "@/server/mcp/context";
import { PAID_ONLY_MCP_TOOL_NAMES } from "@/server/mcp/paid-only-tools";
import { createOpenSeoMcpServer } from "@/server/mcp/server";

describe("MCP free-sources mode tool filtering", () => {
  beforeEach(() => {
    getProjectForOrganizationMock.mockResolvedValue({
      id: "proj_1",
      organizationId: "org_test",
      name: "Example",
      domain: "example.com",
    });
    getBingSiteDetailsMock.mockResolvedValue({ connected: false });
    getBingLinkSampleHistoryMock.mockResolvedValue({
      latestBatchKey: null,
      previousBatchKey: null,
      scopeNote: "test",
      discovered: [],
      lost: [],
      unchangedCount: 0,
    });
    getCruxVitalsMock.mockResolvedValue({ state: "disabled" });
    getSerpCompetitorGapMock.mockResolvedValue({
      competitors: [],
      contentGapCandidates: [],
    });
    getFreeSourcesStatusMock.mockResolvedValue({
      freeSourcesOnly: true,
      limitations: "",
      googleSearchConsole: {
        configured: false,
        connected: false,
        siteUrl: null,
      },
      pagespeed: { configured: true },
      crux: { configured: false },
      openPageRank: { configured: false },
      bing: { connected: false, siteUrl: null, canStoreKey: true },
      snapshots: [
        {
          source: "pagespeed",
          label: "PageSpeed Insights",
          status: "ok",
          message:
            "PageSpeed Insights (mobile) scored performance 88 for https://example.com/.",
          fetchedAt: "2026-11-29T12:00:00.000Z",
          summary: {
            url: "https://example.com/",
            mobile: {
              performanceScore: 88,
              accessibilityScore: 95,
              bestPracticesScore: 100,
              seoScore: 92,
            },
          },
        },
      ],
    });
  });

  it("exposes free-sources tools and hides DataForSEO/paid tools when freeSourcesOnly=true", async () => {
    const server = createOpenSeoMcpServer(
      createWorkersOAuthMcpProps({
        userId: "user_test",
        userEmail: "test@example.com",
        organizationId: "org_test",
        baseUrl: "https://open-seo.test",
        clientId: "client_test",
        scopes: ["mcp"],
      }),
      false,
      true,
    );
    const client = new Client({ name: "free-sources-test", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();

    try {
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      const { tools } = await client.listTools();
      const names = new Set(tools.map((t) => t.name));

      for (const expectedFreeTool of [
        "get_source_health",
        "list_keyword_opportunities",
        "get_audit_crawl_diff",
        "get_geo_evidence",
        "get_free_site_signals",
        "get_search_console_performance",
        "run_site_audit",
      ]) {
        expect(names.has(expectedFreeTool)).toBe(true);
      }

      for (const paidTool of PAID_ONLY_MCP_TOOL_NAMES) {
        expect(names.has(paidTool)).toBe(false);
      }
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("includes PageSpeed snapshot scores inside get_free_site_signals", async () => {
    const server = createOpenSeoMcpServer(
      createWorkersOAuthMcpProps({
        userId: "user_test",
        userEmail: "test@example.com",
        organizationId: "org_test",
        role: "owner",
        baseUrl: "https://open-seo.test",
        clientId: "client_test",
        scopes: ["mcp:read", "mcp:write"],
      }),
      false,
      true,
    );
    const client = new Client({ name: "free-sources-test", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();

    try {
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      const result = await client.callTool({
        name: "get_free_site_signals",
        arguments: { projectId: "proj_1" },
      });

      expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        pagespeed: {
          configured: true,
          status: "ok",
          url: "https://example.com/",
          mobileScores: {
            performance: 88,
            accessibility: 95,
            "best-practices": 100,
            seo: 92,
          },
        },
      });
    } finally {
      await client.close();
      await server.close();
    }
  });
});
