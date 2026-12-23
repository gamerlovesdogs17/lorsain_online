import type { Bill } from "@/lib/db/types/legislation";
import type { NPPVotePrediction } from "@/lib/db/types/nppVotePrediction";
import type { StateBill } from "@/lib/db/types/stateBill";
import type { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { CrossPressureForceBar } from "@/components/CrossPressureForceBar";
import { billsCollection } from "@/lib/db/repositories/bills";
import { stateBillsCollection } from "@/lib/db/repositories/stateBills";
import { nppVotePredictionsCollection } from "@/lib/db/repositories/nppVotePredictions";
import { displayDomesticCurrencyText } from "@/lib/currency/lorsainCurrency";

/**
 * Server component — loads the most recent cross-pressure prediction this NPP
 * has on file and renders the Forecast card. Hidden when no prediction exists
 * (e.g. brand-new NPP with no bills voted yet).
 *
 * Forecast data is written by `processBillVoting` and `applyWhipVotesToBill`
 * (Phase 4); see `src/lib/turn/npp/crossPressure.ts` for force semantics.
 */
async function loadLatestPrediction(nppId: ObjectId): Promise<{
  prediction: NPPVotePrediction;
  bill:
    | Pick<Bill, "_id" | "title" | "status" | "currentChamber">
    | Pick<StateBill, "_id" | "title" | "status">;
} | null> {
  const db = await getDb();
  const prediction = await nppVotePredictionsCollection(db).findOne(
    { nppId },
    { sort: { computedAtTurn: -1, updatedAt: -1 } }
  );
  if (!prediction) return null;

  const bill = prediction.billId
    ? await billsCollection(db).findOne(
        { _id: prediction.billId },
        { projection: { _id: 1, title: 1, status: 1, currentChamber: 1 } }
      )
    : prediction.stateBillId
      ? await stateBillsCollection(db).findOne(
          { _id: prediction.stateBillId },
          { projection: { _id: 1, title: 1, status: 1 } }
        )
      : null;
  if (!bill) return null;
  return { prediction, bill };
}

export async function NppForecastCard({ nppId }: { nppId: ObjectId }) {
  const data = await loadLatestPrediction(nppId);
  if (!data) {
    return (
      <section className="lr-card lr-card-pad">
        <p className="lr-eyebrow">Voting outlook</p>
        <h2 className="lr-section-title mt-1">Cross-pressure forecast</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
          No active vote prediction on file. The next bill this representative votes on will
          populate the forecast with their ideology, whip, constituency and donor pulls.
        </p>
      </section>
    );
  }
  const { prediction, bill } = data;
  const verdict = prediction.verdict;
  const verdictPill =
    verdict === "for"
      ? "!border-[var(--success)]/50 !text-[var(--success)] !bg-[var(--success)]/10"
      : verdict === "against"
        ? "!border-[var(--error)]/50 !text-[var(--error)] !bg-[var(--error)]/10"
        : "";

  return (
    <section className="lr-card lr-card-pad space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="lr-eyebrow">Voting outlook</p>
          <h2 className="lr-section-title mt-1">Cross-pressure forecast · most recent vote</h2>
          <p className="mt-2 text-sm font-semibold text-[var(--foreground)]">
            {displayDomesticCurrencyText(
              bill.title,
              (bill as { countryId?: string }).countryId ?? "TER"
            )}
          </p>
          <p className="text-xs text-[var(--muted)]">
            Snapshot from turn {prediction.computedAtTurn}
          </p>
        </div>
        <span className={`lr-pill uppercase tracking-wider ${verdictPill}`}>
          Verdict: {verdict}
        </span>
      </div>

      <CrossPressureForceBar forces={prediction.forces} />

      <div className="rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] px-3 py-2 text-xs text-[var(--muted)]">
        <span className="font-semibold text-[var(--foreground)]">Donors:</span>{" "}
        {prediction.donorsLabel}
      </div>
    </section>
  );
}
