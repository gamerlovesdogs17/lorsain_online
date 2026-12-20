import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { readTerenaAssembly } from "@/lib/countries/ter/assemblyRead";
import { AssemblyClient } from "./AssemblyClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("National Assembly"),
  description:
    "The National Assembly of Terena: current hemicycle, leadership, legislation, voting record and members.",
};

export default async function AssemblyPage() {
  const db = await getDb();
  const assembly = await readTerenaAssembly(db).catch(() => null);
  return <AssemblyClient initialAssembly={assembly} />;
}
