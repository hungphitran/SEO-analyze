import { isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  bingWebmasterConnections,
  ga4Connections,
  gscConnections,
  projects,
} from "@/db/schema";
import { refreshKeywordOpportunitiesFromFacts } from "@/server/features/free-sources/services/refreshKeywordOpportunities";
import { evaluateProjectAlerts } from "@/server/features/free-sources/services/SeoAlertService";
import { syncAllConnectedOwnedSources } from "@/server/features/free-sources/services/syncAllOwnedSources";

const MAX_PROJECTS_PER_CRON_RUN = 10;

/**
 * Daily background sync for owned-site analytics (GSC 28d+prev28d, Bing, GA4),
 * keyword opportunity refresh, and proactive SEO alert evaluation.
 */
export async function runScheduledFreeSourcesSync() {
  const [gscRows, bingRows, ga4Rows, activeProjects] = await Promise.all([
    db.select({ projectId: gscConnections.projectId }).from(gscConnections),
    db
      .select({ projectId: bingWebmasterConnections.projectId })
      .from(bingWebmasterConnections),
    db.select({ projectId: ga4Connections.projectId }).from(ga4Connections),
    db
      .select({
        id: projects.id,
        organizationId: projects.organizationId,
      })
      .from(projects)
      .where(isNull(projects.archivedAt)),
  ]);

  const connectedProjectIds = new Set([
    ...gscRows.map((r) => r.projectId),
    ...bingRows.map((r) => r.projectId),
    ...ga4Rows.map((r) => r.projectId),
  ]);

  const targets = activeProjects
    .filter((p) => connectedProjectIds.has(p.id))
    .slice(0, MAX_PROJECTS_PER_CRON_RUN);

  let synced = 0;
  let failed = 0;
  for (const project of targets) {
    try {
      await syncAllConnectedOwnedSources({
        projectId: project.id,
        organizationId: project.organizationId,
      });
      await refreshKeywordOpportunitiesFromFacts({
        projectId: project.id,
        organizationId: project.organizationId,
      });
      await evaluateProjectAlerts({
        projectId: project.id,
        organizationId: project.organizationId,
      });
      synced += 1;
    } catch (err) {
      failed += 1;
      console.error(
        `[cron] Free-sources sync failed for project ${project.id}:`,
        err,
      );
    }
  }

  return { totalTargets: targets.length, synced, failed };
}
