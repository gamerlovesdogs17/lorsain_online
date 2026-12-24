"use client";

import Link from "next/link";
import type { CountryId } from "@/lib/constants/countriesCore";
import { BillsList } from "@/components/bills/BillsList";
import { LegislatureMembersTab } from "./components/shared/LegislatureMembersTab";
import { LegislaturePageShell } from "./components/shared/LegislaturePageShell";
import { useLegislatureData } from "@/components/legislature/useLegislatureData";

export function TerenaAssemblyPage({ countryId }: { countryId: CountryId }) {
  const { members, bills, leaders, loading, error, refetch } = useLegislatureData(
    countryId,
    "terAssembly"
  );
  const speaker = leaders?.speaker;
  return (
    <LegislaturePageShell
      loading={loading}
      error={error}
      onRetry={refetch}
      header={
        <header className="mb-6 rounded-xl border border-card-border bg-card p-5">
          <h1 className="text-heading font-bold">National Assembly</h1>
          <p className="mt-2 text-body text-muted">
            Republic of Terena. Members are elected by the single transferable vote.
          </p>
          <p className="mt-2 text-body">
            Speaker:{" "}
            {speaker ? (
              <Link
                href={`/${speaker.isNPP ? "politicians/npp" : "character"}/${speaker.sequentialId ?? speaker.nppId ?? speaker.characterId}`}
              >
                {speaker.characterName}
              </Link>
            ) : (
              "No currently authorized Speaker"
            )}
          </p>
        </header>
      }
    >
      <LegislatureMembersTab
        members={members}
        loading={loading}
        countryId="TER"
        chamberLabel="Assembly mandates"
        showSeatsColumn
        regionLabel="District"
        compositionOptions={{ includeAvatars: true }}
      />
      <section className="mt-8" aria-labelledby="assembly-business">
        <h2 id="assembly-business" className="mb-4 text-heading font-semibold">
          Legislative record and agenda
        </h2>
        {bills && <BillsList bills={bills.bills} onVoted={refetch} />}
      </section>
    </LegislaturePageShell>
  );
}
