import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { PartiesClient } from "./PartiesClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Political parties"),
  description:
    "Party leadership, membership, Assembly strength, regional organizations and finances in the Republic of Terena.",
};

export default function PartiesPage() {
  return <PartiesClient />;
}
