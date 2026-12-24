import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { generateMetadata as generatePartiesMetadata } from "./layout";
import PartiesClient from "./PartiesClient";
import { terenaConsolidatedRedirect } from "@/lib/countries/ter/consolidatedRoutes";

export function generateMetadata(props: { params: Promise<{ code: string }> }): Promise<Metadata> {
  return generatePartiesMetadata(props);
}

export default async function PartiesPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const consolidated = terenaConsolidatedRedirect(code, "parties");
  if (consolidated) redirect(consolidated);
  return <PartiesClient />;
}
