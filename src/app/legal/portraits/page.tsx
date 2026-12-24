import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { bundledTerenaPhotographicCatalogue } from "@/lib/countries/ter/portraits/service";
import { PortraitAttributionContent } from "@/components/portraits/PortraitAttributionContent";

export const metadata: Metadata = {
  title: sitePageTitle("Portrait attribution"),
  description:
    "Licences, creators and illustrative-likeness notice for Terena politician photographs.",
};

export const dynamic = "force-static";

export default function PortraitAttributionPage() {
  return (
    <main className="lr-page min-h-screen">
      <PortraitAttributionContent catalogue={bundledTerenaPhotographicCatalogue()} />
    </main>
  );
}
