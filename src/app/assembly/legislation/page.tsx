import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { AssemblyLegislationClient } from "./AssemblyLegislationClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Legislative record"),
  description:
    "Bills before the Terena National Assembly, their progress and the records they change.",
};

export default function AssemblyLegislationPage() {
  return <AssemblyLegislationClient />;
}
