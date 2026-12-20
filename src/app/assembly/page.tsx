import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { AssemblyClient } from "./AssemblyClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("National Assembly"),
  description: "The National Assembly of Terena: hemicycle, leadership, legislation, voting record and members.",
};

export default function AssemblyPage() {
  return <AssemblyClient />;
}
