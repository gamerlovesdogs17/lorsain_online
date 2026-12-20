import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { EconomyClient } from "./EconomyClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Economy"),
  description:
    "The national economy of the Republic of Terena: GDP, inflation, employment, government finances, markets and sector mix in Terenan marks.",
};

export default function EconomyPage() {
  return <EconomyClient />;
}
