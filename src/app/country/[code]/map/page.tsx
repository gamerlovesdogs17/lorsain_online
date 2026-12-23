import { COUNTRY_CONFIGS, type CountryId } from "@/lib/constants/countries";
import { getCountryClientConfig } from "@/lib/constants/countryClientConfig";
import { notFound, redirect } from "next/navigation";
import { getGameStateCore } from "@/lib/gameState";
import { getDb } from "@/lib/mongodb";
import { resolveCountryIdentity } from "@/lib/country/countryIdentity";
import { USA_GEO_URL } from "@/lib/maps/usaGeometry";
import { mapVariantFor } from "@/lib/world/mapVariant";
import CountryMapClient from "./CountryMapClient";
import { loadReferenceAtlas } from "@/lib/maps/referenceAtlases";
import { ReferenceCountryAtlas } from "@/components/maps/ReferenceCountryAtlas";
import { SITE_BRAND } from "@/lib/siteMetadata";
import { isActiveLorsainCountry } from "@/lib/countries/ter/activeCountry";

interface Props {
  params: Promise<{ code: string }>;
  searchParams?: Promise<{ layer?: string | string[] }>;
}

export async function generateMetadata({ params }: Props) {
  const { code } = await params;
  const countryId = code.toUpperCase() as CountryId;
  if (!Object.hasOwn(COUNTRY_CONFIGS, countryId)) notFound();
  const atlas = await loadReferenceAtlas(countryId);
  if (atlas) return { title: `${atlas.name} Map | ${SITE_BRAND}` };
  const gameState = await getGameStateCore();
  const { name } = await resolveCountryIdentity(await getDb(), countryId, gameState?.preset);

  return {
    title: `${name} Map | ${SITE_BRAND}`,
    description: `Interactive electoral map of ${name}`,
  };
}

export default async function CountryMapPage({ params, searchParams }: Props) {
  const { code } = await params;
  const countryId = code.toUpperCase() as CountryId;
  if (!Object.hasOwn(COUNTRY_CONFIGS, countryId)) notFound();
  const requestedLayer =
    (await searchParams)?.layer === "constituencies" ? "constituencies" : "provinces";
  if (isActiveLorsainCountry(countryId)) {
    redirect(`/atlas?layer=${requestedLayer}`);
  }
  const atlas = await loadReferenceAtlas(countryId);
  if (atlas) {
    return (
      <ReferenceCountryAtlas key={requestedLayer} atlas={atlas} initialLayer={requestedLayer} />
    );
  }
  const config = getCountryClientConfig(countryId);
  return (
    <CountryMapClient
      countryId={countryId}
      usaGeometryUrl={mapVariantFor(countryId) === "us" ? USA_GEO_URL : undefined}
      config={{ id: config.id, name: config.name, overviewPath: config.overviewPath }}
    />
  );
}
