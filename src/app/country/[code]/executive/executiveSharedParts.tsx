import { PartyChip } from "@/app/congress/components/CongressShared";
import { SectionLabel } from "@/components/ui";
import type { CountryId } from "@/lib/constants/countries";
import { formationTurnToLarpDate } from "@/lib/government/formationDate";

export interface ExecutivePartyRow {
  seqKey: string;
  seats: number;
  doc?: { name?: string | null; color?: string | null; logoUrl?: string | null } | null;
}

export function GovernmentRecordCard({
  hasHead,
  formedTurn,
  status,
  startingYear,
  preIterationTurns,
}: {
  hasHead: boolean;
  formedTurn?: number | null;
  status?: string | null;
  startingYear: number;
  preIterationTurns: number;
}) {
  return (
    <div className="rounded-2xl border border-card-border bg-card p-6 shadow-card">
      <SectionLabel as="h3">Government record</SectionLabel>
      {hasHead ? (
        <div className="space-y-3 text-body-sm text-muted">
          {formedTurn ? (
            <p>
              Formed{" "}
              {formationTurnToLarpDate(formedTurn, {
                startingYear,
                preIterationTurns,
              })}
            </p>
          ) : null}
          {status ? (
            <p className="capitalize">
              Status:{" "}
              <span className="font-medium text-foreground">{status.replace(/_/g, " ")}</span>
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-body-sm text-muted">
          Formation and confidence votes appear above when applicable.
        </p>
      )}
    </div>
  );
}

export function ExecutiveSeatsPanel({
  title,
  description,
  partyRows,
  majorityThreshold,
  emptyText,
  countryId,
}: {
  title: string;
  description: string;
  partyRows: readonly ExecutivePartyRow[];
  majorityThreshold: number;
  emptyText: string;
  countryId: CountryId;
}) {
  return (
    <div className="rounded-2xl border border-card-border bg-card p-6 shadow-card">
      <SectionLabel as="h3">{title}</SectionLabel>
      <p className="-mt-2 mb-4 text-body-sm text-muted">{description}</p>
      {partyRows.length > 0 ? (
        <>
          <div className="mb-5 flex h-5 w-full overflow-hidden rounded-full bg-card-muted ring-1 ring-card-border">
            {partyRows.map((row) => (
              <div
                key={row.seqKey}
                className="h-full min-w-0 transition-opacity hover:opacity-90"
                style={{ flex: row.seats, backgroundColor: row.doc?.color ?? "#6b7280" }}
                title={`${row.doc?.name ?? row.seqKey}: ${row.seats}`}
              />
            ))}
          </div>
          <ul className="space-y-2">
            {partyRows.map((row) => (
              <li
                key={row.seqKey}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card-elevated px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <PartyChip
                    partyName={row.doc?.name ?? "Independent"}
                    partyColor={row.doc?.color ?? "#888888"}
                    partyId={row.seqKey}
                    countryId={countryId}
                    logoUrl={row.doc?.logoUrl ?? undefined}
                  />
                </div>
                <span className="shrink-0 text-body-lg font-bold tabular-nums text-foreground">
                  {row.seats}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-center justify-between border-t border-card-border pt-3 text-body-sm">
            <span className="font-medium text-muted">Majority threshold</span>
            <span className="font-bold tabular-nums text-foreground">{majorityThreshold}</span>
          </div>
        </>
      ) : (
        <p className="text-muted">{emptyText}</p>
      )}
    </div>
  );
}
