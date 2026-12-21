import { sitePageTitle } from "@/lib/siteBrand";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { COUNTRY_CONFIGS, type CountryId } from "@/lib/constants/countries";
import CabinetClient from "./CabinetClient";
import { COUNTRY_CLIENT_CONFIGS } from "@/lib/constants/countryClientConfig";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ code: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  const id = code.toUpperCase() as CountryId;
  const config = COUNTRY_CONFIGS[id];
  if (!config) return { title: sitePageTitle("Cabinet not found") };
  return {
    title: sitePageTitle(`Cabinet | ${config.name}`),
    description: `${config.name} cabinet positions and appointments.`,
  };
}

export default async function CabinetPage({ params }: PageProps) {
  const { code } = await params;
  const countryId = code.toUpperCase() as CountryId;
  if (!COUNTRY_CONFIGS[countryId]) notFound();
  if (countryId === COUNTRY_CLIENT_CONFIGS.TER.id) redirect("/government");
  return <CabinetClient countryId={countryId} />;
}
