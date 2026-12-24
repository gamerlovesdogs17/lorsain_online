import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getGameState } from "@/lib/gameState";
import { readTerenaCode } from "@/lib/countries/ter/legislation/codeRead";
import { ASSEMBLY_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { TerenaCodeClient } from "./TerenaCodeClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Terena Code"),
  description:
    "Current Terena law, the policy options the National Assembly can pass, and the record of enacted changes.",
};

export default async function TerenaCodePage() {
  const db = await getDb();
  const gameState = await getGameState(db).catch(() => null);
  const year = Math.max(2028, gameState?.currentYear ?? 2028);
  const data = await readTerenaCode(db, { year }).catch(() => null);

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="National Assembly of Terena · Enacted law"
          title="Terena Code"
          lede="Current law, the options open to the Assembly and the record of every change."
          emblem="code"
          tabs={ASSEMBLY_NAV}
          tabLabel="Assembly sections"
          stats={
            data
              ? [
                  { label: "Laws", value: data.totalLaws },
                  { label: "Public programmes", value: data.programLaws },
                  { label: "Tax rates", value: data.taxLaws },
                  { label: "Changed from baseline", value: data.changedLaws },
                ]
              : undefined
          }
        />
        {data ? (
          <TerenaCodeClient data={data} />
        ) : (
          <div className="lr-alert lr-alert-error">
            The Terena Code could not be read. Try reloading the page.
          </div>
        )}
        <p className="mt-5 text-xs text-[var(--lr-muted)]">
          Every law in the Terena Code changes public metrics, public spending or tax rates. Enacted
          records come from the same law ledger that bills update when they pass.
        </p>
      </div>
    </div>
  );
}
