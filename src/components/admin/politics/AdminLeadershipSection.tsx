"use client";

import { type CountryId } from "@/lib/constants/countriesCore";
import { COUNTRY_CLIENT_CONFIGS } from "@/lib/constants/countryClientConfig";
import { USLeadershipPanel } from "../leadership/USLeadershipPanel";
import { UKLeadershipPanel } from "../leadership/UKLeadershipPanel";

interface AdminLeadershipSectionProps {
  countryId: CountryId;
}

const UK_ID = COUNTRY_CLIENT_CONFIGS.UK.id;
const US_ID = COUNTRY_CLIENT_CONFIGS.US.id;

export function AdminLeadershipSection({ countryId }: AdminLeadershipSectionProps) {
  if (countryId === UK_ID) return <UKLeadershipPanel />;
  if (countryId === US_ID) return <USLeadershipPanel />;
  return (
    <p className="rounded-lg border border-card-border bg-card px-3 py-2 text-body text-muted">
      This leadership panel exists only for the inherited United States and United Kingdom
      institutions. Use the native office pages and the Terena world tool for this country.
    </p>
  );
}
