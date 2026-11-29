import { BingWebmasterConnectionRepository } from "@/server/features/free-sources/repositories/BingWebmasterConnectionRepository";
import { captureBingLinkSnapshotForProject } from "@/server/features/free-sources/services/BingDetailsService";
import { syncOwnedSiteFacts } from "@/server/features/free-sources/services/OwnedSiteAnalyticsService";
import { Ga4ConnectionRepository } from "@/server/features/ga4/repositories/Ga4ConnectionRepository";
import { GscConnectionRepository } from "@/server/features/gsc/repositories/GscConnectionRepository";
import { safeErrorMessage } from "@/server/lib/free-sources/redact";

export async function syncAllConnectedOwnedSources(input: {
  projectId: string;
  organizationId: string;
}) {
  const [gscConn, bingConn, ga4Conn] = await Promise.all([
    GscConnectionRepository.getByProjectId(input.projectId),
    BingWebmasterConnectionRepository.getByProjectId(input.projectId),
    Ga4ConnectionRepository.getByProjectId(input.projectId),
  ]);

  const targets: Array<{
    source: "gsc" | "bing_webmaster" | "ga4";
    connected: boolean;
  }> = [
    { source: "gsc", connected: Boolean(gscConn) },
    { source: "bing_webmaster", connected: Boolean(bingConn) },
    { source: "ga4", connected: Boolean(ga4Conn) },
  ];

  const settled = await Promise.all(
    targets.map(async (target) => {
      if (!target.connected) {
        return {
          source: target.source,
          connected: false,
          ok: true,
          rowCount: 0,
          errorMessage: null as string | null,
        };
      }
      try {
        const run = await syncOwnedSiteFacts({
          projectId: input.projectId,
          organizationId: input.organizationId,
          source: target.source,
        });
        if (target.source === "bing_webmaster") {
          await captureBingLinkSnapshotForProject(input.projectId).catch(
            () => null,
          );
        }
        return {
          source: target.source,
          connected: true,
          ok: true,
          rowCount: run?.rowCount ?? 0,
          errorMessage: null as string | null,
        };
      } catch (error) {
        return {
          source: target.source,
          connected: true,
          ok: false,
          rowCount: 0,
          errorMessage: safeErrorMessage(error),
        };
      }
    }),
  );

  return {
    syncedAt: new Date().toISOString(),
    sources: settled,
  };
}
