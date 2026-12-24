"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Search } from "lucide-react";
import { BillsList } from "@/components/bills/BillsList";
import { ASSEMBLY_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { useLegislatureData } from "@/components/legislature/useLegislatureData";

const ProposeLegislationModal = dynamic(
  () =>
    import("@/components/legislation/ProposeLegislationModal").then(
      (module) => module.ProposeLegislationModal
    ),
  { ssr: false }
);

export function AssemblyLegislationClient() {
  const { members, bills, loading, error, refetch } = useLegislatureData("TER", "terAssembly");
  const [showModal, setShowModal] = useState(false);
  const [query, setQuery] = useState("");

  const allBills = useMemo(() => bills?.bills ?? [], [bills]);
  const filteredBills = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return allBills;
    return allBills.filter((bill) =>
      `${bill.title} ${bill.summary ?? ""} ${bill.sponsorName ?? ""}`.toLowerCase().includes(needle)
    );
  }, [allBills, query]);

  const canPropose = bills?.canPropose ?? false;
  const hasActiveBill = Boolean(bills?.hasActiveBill);
  const totalSeats = members?.totalSeats ?? 420;
  const filledSeats = members?.filledSeats ?? null;

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="National Assembly of Terena · Legislation"
          title="Legislative record"
          lede="Bills before the Assembly, their progress and the law they change. Members introduce substantive bills from the Terena Code."
          emblem="assembly"
          tabs={ASSEMBLY_NAV}
          tabLabel="Assembly sections"
          stats={[
            { label: "Bills on record", value: bills ? bills.total : "Unavailable" },
            {
              label: "Seats",
              value: filledSeats == null ? `${totalSeats}` : `${filledSeats} of ${totalSeats}`,
            },
            { label: "Status", value: bills ? `${allBills.length} shown` : "Loading" },
          ]}
          actions={
            canPropose ? (
              <button
                type="button"
                className="lr-btn lr-btn-primary lr-btn-sm"
                onClick={() => setShowModal(true)}
              >
                Propose a bill
              </button>
            ) : undefined
          }
        />

        <div className="lr-split">
          <div className="space-y-5">
            <section className="lr-card lr-card-pad" aria-label="Bills">
              <div className="lr-row-wrap !items-center !justify-between">
                <h2 className="lr-section-title">Bills before the Assembly</h2>
                <label className="relative min-w-0 basis-56">
                  <span className="sr-only">Search bills</span>
                  <Search
                    size={15}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--lr-muted)]"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search bills"
                    className="lr-input w-full !pl-9"
                  />
                </label>
              </div>

              {loading ? (
                <div className="mt-4 space-y-2" aria-busy="true">
                  <div className="lr-skeleton h-5 w-2/3" />
                  <div className="lr-skeleton h-5 w-1/2" />
                  <div className="lr-skeleton h-5 w-3/5" />
                </div>
              ) : error ? (
                <div className="lr-alert lr-alert-error mt-4">
                  The legislative record could not be loaded.{" "}
                  <button type="button" className="lr-link font-semibold" onClick={refetch}>
                    Try again
                  </button>
                </div>
              ) : allBills.length === 0 ? (
                <div className="lr-empty mt-4">
                  <p className="lr-empty-strong">No bills are filed yet.</p>
                  <p className="mt-1">
                    {canPropose
                      ? "Use Propose a bill to draft substantive legislation from the Terena Code."
                      : "Seated members can introduce substantive legislation from the Terena Code."}
                  </p>
                </div>
              ) : filteredBills.length === 0 ? (
                <div className="lr-empty mt-4">
                  No bills match this search.{" "}
                  <button
                    type="button"
                    className="lr-link font-semibold"
                    onClick={() => setQuery("")}
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                <div className="mt-4">
                  <BillsList bills={filteredBills} onVoted={refetch} />
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-5">
            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Terena Code</h2>
              <p className="mt-2 text-sm text-[var(--lr-muted)]">
                Read the current law, every option the Assembly can pass, what each option changes
                and when it was enacted.
              </p>
              <Link href="/assembly/code" className="lr-btn lr-btn-sm mt-3 w-full">
                Browse the Code
              </Link>
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">How a bill becomes law</h2>
              <ol className="mt-3 space-y-2 text-sm text-[var(--lr-muted)]">
                <li>1. A seated member files a bill with the provisions it changes.</li>
                <li>2. The Speaker schedules it for debate and a floor vote.</li>
                <li>3. A majority of the Assembly must vote for it.</li>
                <li>
                  4. The President signs it or returns a veto; a two-thirds vote can override.
                </li>
              </ol>
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Assembly business</h2>
              <div className="mt-3 flex flex-col gap-2">
                <Link href="/assembly/committees" className="lr-btn lr-btn-sm">
                  Committee reviews
                </Link>
                <Link href="/assembly/office" className="lr-btn lr-btn-sm">
                  My Assembly office
                </Link>
                <Link href="/assembly/ballot" className="lr-btn lr-btn-sm">
                  Assembly ballot
                </Link>
              </div>
            </section>
          </aside>
        </div>

        {showModal ? (
          <ProposeLegislationModal
            countryId="TER"
            chambers={[{ value: "terAssembly", label: "National Assembly" }]}
            hasActiveBill={!canPropose && hasActiveBill}
            adminOverride={bills?.adminOverride ?? false}
            blockedProvisions={bills?.blockedProvisions}
            proposalWarning={bills?.proposalWarnings?.terAssembly ?? null}
            onClose={() => setShowModal(false)}
            onSuccess={() => {
              setShowModal(false);
              refetch();
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
