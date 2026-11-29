import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({
  env: {},
  waitUntil: vi.fn(),
  DurableObject: class {
    readonly ctx = null;
  },
}));

import { createWorkersOAuthMcpProps } from "@/server/mcp/context";
import { PAID_ONLY_MCP_TOOL_NAMES } from "@/server/mcp/paid-only-tools";
import { createOpenSeoMcpServer } from "@/server/mcp/server";

describe("MCP free-sources mode tool filtering", () => {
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
});
