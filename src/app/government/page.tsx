import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { GovernmentClient } from "./GovernmentClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Government"),
  description: "The Presidency, Cabinet and ministries of the Republic of Terena.",
};

export default function GovernmentPage() {
  return <GovernmentClient />;
}
