"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BlendSelect } from "@/components/blend/BlendControls";
import { useCountryDisplayName, useEnabledCountries } from "@/contexts/RegisteredCountriesContext";
import type { CountryId } from "@/lib/constants/countriesCore";
import { campaignManagerHref } from "@/lib/campaignManager/links";
import { EYEBROW } from "../ui";

/**
 * The country whose races Campaign Manager shows. A world with one playable
 * country has nothing to choose, so the selector is hidden and no disabled
 * country is offered as an option.
 */
export function CountryPicker({ countryId }: { countryId: string }) {
  const t = useTranslations("elections.campaignManager.finder");
  const router = useRouter();
  const countries = useEnabledCountries();
  const nameOf = useCountryDisplayName();
  if (countries.length <= 1) return null;
  const currentEnabled = countries.includes(countryId as CountryId);
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      <span style={EYEBROW}>{t("country")}</span>
      <BlendSelect
        aria-label={t("country")}
        value={countryId}
        onChange={(e) => {
          if (e.target.value !== countryId) {
            router.push(campaignManagerHref({ country: e.target.value }));
          }
        }}
      >
        {!currentEnabled && (
          <option value={countryId} disabled>
            {nameOf(countryId as CountryId)}
          </option>
        )}
        {countries.map((id) => (
          <option key={id} value={id}>
            {nameOf(id)}
          </option>
        ))}
      </BlendSelect>
    </label>
  );
}
