import { pageHead } from "@/shared/page-title";
import { queryClient } from "@/client/tanstack-db/queryClient";
import { googleConnectionOptions } from "@/client/features/integrations/googleProviders";
import { createFileRoute } from "@tanstack/react-router";
import { BingWebmasterCard } from "@/client/features/integrations/BingWebmasterCard";
import { FreeSourcesCard } from "@/client/features/integrations/FreeSourcesCard";
import { GoogleConnectionCard } from "@/client/features/integrations/GoogleConnectionCard";
import { PagespeedCard } from "@/client/features/integrations/PagespeedCard";
import { SeoAlertCard } from "@/client/features/integrations/SeoAlertCard";
import { SourceHealthCard } from "@/client/features/integrations/SourceHealthCard";
import { CrawlerAccessSettings } from "@/client/features/settings/CrawlerAccessSettings";
import { IndexNowSettings } from "@/client/features/settings/IndexNowSettings";

export const Route = createFileRoute(
  "/_app/p/$projectId/settings/integrations",
)({
  head: pageHead("title.integrations"),
  loader: ({ params }) => {
    // Start both database checks on link intent without holding up navigation.
    void queryClient.prefetchQuery(
      googleConnectionOptions("gsc", params.projectId),
    );
    void queryClient.prefetchQuery(
      googleConnectionOptions("ga4", params.projectId),
    );
  },
  component: ProjectIntegrationsRoute,
});

function ProjectIntegrationsRoute() {
  const { projectId } = Route.useParams();

  return (
    <div className="space-y-8">
      <section id="source-health" className="scroll-mt-6">
        <SourceHealthCard projectId={projectId} />
      </section>

      <section id="seo-alerts" className="scroll-mt-6">
        <SeoAlertCard projectId={projectId} />
      </section>

      {/* The ids are the targets old #search-console / #google-analytics deep
          links are redirected to from the settings index. Each card's title
          names its integration, so the sections carry no heading. */}
      <section id="search-console" className="scroll-mt-6">
        <GoogleConnectionCard provider="gsc" projectId={projectId} />
      </section>

      <section id="google-analytics" className="scroll-mt-6">
        <GoogleConnectionCard provider="ga4" projectId={projectId} />
      </section>

      <section id="owned-site-sources" className="scroll-mt-6">
        <FreeSourcesCard projectId={projectId} />
      </section>

      <section id="pagespeed-insights" className="scroll-mt-6">
        <PagespeedCard projectId={projectId} />
      </section>

      <section id="bing-webmaster" className="scroll-mt-6">
        <BingWebmasterCard projectId={projectId} />
      </section>

      <IndexNowSettings projectId={projectId} />

      <CrawlerAccessSettings projectId={projectId} />
    </div>
  );
}
