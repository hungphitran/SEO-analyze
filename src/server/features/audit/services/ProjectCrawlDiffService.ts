import { AuditRepository } from "@/server/features/audit/repositories/AuditRepository";
import { diffCrawlSnapshots } from "@/server/features/audit/services/CrawlDiffService";
import { SeoFactsRepository } from "@/server/features/free-sources/repositories/SeoFactsRepository";

function mapAuditPageForDiff(p: {
  url: string;
  statusCode: number | null;
  redirectUrl: string | null;
  title: string | null;
  metaDescription: string | null;
  canonicalUrl: string | null;
  headerCanonicalUrl: string | null;
  isIndexable: boolean;
  inlinkCount: number | null;
  inSitemap: boolean;
}) {
  return {
    url: p.url,
    statusCode: p.statusCode,
    redirectUrl: p.redirectUrl,
    title: p.title,
    metaDescription: p.metaDescription,
    canonicalUrl: p.canonicalUrl ?? p.headerCanonicalUrl ?? null,
    isIndexable: p.isIndexable,
    inlinkCount: p.inlinkCount,
    inSitemap: p.inSitemap,
  };
}

/**
 * Computes the diff between two project audits (defaulting to the two latest
 * completed audits when no IDs are specified).
 */
export async function getProjectCrawlDiff(input: {
  projectId: string;
  currentAuditId?: string;
  previousAuditId?: string;
}) {
  const audits = await AuditRepository.getAuditsByProject(input.projectId);
  const currentAudit = input.currentAuditId
    ? audits.find((a) => a.id === input.currentAuditId)
    : (audits.find((a) => a.status === "completed") ?? audits[0]);

  if (!currentAudit) {
    return {
      available: false as const,
      reason: "Không tìm thấy bản crawl hiện tại.",
    };
  }

  const currentIdx = audits.findIndex((a) => a.id === currentAudit.id);
  const earlierAudits = audits.slice(currentIdx + 1);
  const previousAudit = input.previousAuditId
    ? audits.find((a) => a.id === input.previousAuditId)
    : (earlierAudits.find((a) => a.status === "completed") ?? earlierAudits[0]);

  if (!previousAudit) {
    return {
      available: false as const,
      reason: "Cần ít nhất 2 lần crawl để so sánh thay đổi.",
    };
  }

  const [prevPages, currPages, gscFacts] = await Promise.all([
    AuditRepository.getPagesForAudit(previousAudit.id),
    AuditRepository.getPagesForAudit(currentAudit.id),
    SeoFactsRepository.listDailyFacts({
      projectId: input.projectId,
      source: "gsc",
      limit: 2000,
    }),
  ]);

  const gscKnownUrls = Array.from(
    new Set(
      gscFacts
        .map((f) => f.pageUrl)
        .filter((u): u is string => typeof u === "string" && u.length > 0),
    ),
  );

  const diff = diffCrawlSnapshots({
    previousPages: prevPages.map(mapAuditPageForDiff),
    currentPages: currPages.map(mapAuditPageForDiff),
    previousComplete: previousAudit.status === "completed",
    currentComplete: currentAudit.status === "completed",
    gscKnownUrls,
  });

  return {
    available: true as const,
    currentAuditId: currentAudit.id,
    previousAuditId: previousAudit.id,
    previousStartedAt: previousAudit.startedAt,
    currentStartedAt: currentAudit.startedAt,
    diff,
  };
}
