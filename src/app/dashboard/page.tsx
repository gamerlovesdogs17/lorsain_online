import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { DashboardClient } from "./DashboardClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("National dashboard"),
  description: "National developments, institutions, leadership, economy and player opportunities in the Republic of Terena.",
};

export default function DashboardPage() {
  return <DashboardClient />;
}
