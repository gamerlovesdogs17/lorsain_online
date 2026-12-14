import { sitePageTitle } from "@/lib/siteBrand";
import type { Metadata } from "next";
import { wikiPublicPageMetadata } from "@/lib/siteMetadata";

export const metadata: Metadata = wikiPublicPageMetadata({
  title: sitePageTitle("Roadmap"),
  description:
    "Planned, in-progress, and completed features for A House Divided, alpha, beta, and release milestones.",
  pathname: "/wiki/roadmap",
});

export default function WikiRoadmapLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
