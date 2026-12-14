import { sitePageTitle } from "@/lib/siteBrand";
import type { Metadata } from "next";
import { COUNTRY_CONFIGS, type CountryId } from "@/lib/constants/countries";
import { isCountryId } from "@/lib/country/countryIds";
import { getEconomyIdentity } from "@/lib/constants/economyIdentity";
import { publicPageMetadata } from "@/lib/siteMetadata";
import { EconomyOutlookClient } from "./EconomyOutlookClient";

interface PageProps {
  params: Promise<{ code: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  const id = code.toUpperCase() as CountryId;
  const config = COUNTRY_CONFIGS[id];
  if (!config) {
    return { title: sitePageTitle("Economic outlook") };
  }
  return publicPageMetadata({
    title: sitePageTitle(`Economic Outlook | ${config.name}`),
    description: `GDP, growth, inflation, prime rate, credit standing, and the national sector mix for ${config.name} in A House Divided, with growth and inflation updated every half hour.`,
    pathname: `/country/${code}/economy`,
  });
}

export default async function EconomicOutlookPage({ params }: PageProps) {
  const { code } = await params;
  const normalizedCode = code.toUpperCase();
  const countryId = isCountryId(normalizedCode) ? normalizedCode : "US";
  return <EconomyOutlookClient countryId={countryId} identity={getEconomyIdentity(countryId)} />;
}
