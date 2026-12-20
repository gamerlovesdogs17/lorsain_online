import { notFound } from "next/navigation";
import { COUNTRY_CONFIGS, type CountryId } from "@/lib/constants/countries";
import { fetchPoliticians } from "./fetchPoliticians";
import PoliticiansClient from "./PoliticiansClient";

// Revalidate every 2 minutes, matching the API cache header.
export const revalidate = 120;

interface Props {
  params: Promise<{ code: string }>;
}

export default async function PoliticiansPage({ params }: Props) {
  const { code } = await params;
  const countryId = code.toUpperCase() as CountryId;

  if (!COUNTRY_CONFIGS[countryId]) notFound();

  const { politicians, playerCount, nppCount } = await fetchPoliticians(countryId);

  return (
    <PoliticiansClient initialPoliticians={politicians} initialStats={{ playerCount, nppCount }} />
  );
}
