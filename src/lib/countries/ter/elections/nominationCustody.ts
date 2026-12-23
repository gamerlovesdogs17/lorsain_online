import type { Db, ObjectId } from "mongodb";
import type { ElectionStatus } from "@/lib/db/types/election";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import {
  assertTerenaPresidentialMandate,
  terenaCivilDateTurn,
} from "../rules/presidentialElection";
import { terenaNominationFilingWindow } from "../rules/nomination";
import { loadTerenaNominationAuthorization } from "./nominationAuthorization";

/** The shared filing custody checked before any candidate-scoped nomination support write. */
export async function loadTerenaNominationFilingContest(
  tx: Db,
  input: {
    candidate: { electionId: ObjectId; party: string };
    application: { authorityReceiptId?: string; canonicalPartyId: string };
    state: { currentTurn: number; startingYear?: number; isProcessing?: boolean };
    options?: { turn?: number; allowProcessing?: boolean };
  }
) {
  const currentTurn = input.options?.turn ?? input.state.currentTurn;
  const processing = input.options?.allowProcessing ? false : input.state.isProcessing === true;
  const [election, party] = await Promise.all([
    electionsCollection(tx).findOne({
      _id: input.candidate.electionId,
      countryId: "TER",
      electionType: { $in: ["president", "special_president"] },
    }),
    politicalPartiesCollection(tx).findOne(
      {
        countryId: "TER",
        sequentialId: Number(input.candidate.party),
        regimeStatus: { $ne: "banned" },
      },
      { projection: { sequentialId: 1 } }
    ),
  ]);
  if (
    !election ||
    !party ||
    election.state !== "TER" ||
    election.totalSeats !== 1 ||
    election.conversionTerms ||
    !Number.isSafeInteger(input.state.startingYear)
  )
    throw new Error("Native presidential contest or party is unavailable");
  assertTerenaPresidentialMandate(election.terenaPresidentialMandate);
  if (
    election.terenaPresidentialMandate.certification ||
    !terenaNominationFilingWindow({
      status: election.status,
      currentTurn,
      primaryEndTurn: election.primaryEndTurn,
      pollTurn: terenaCivilDateTurn(
        election.terenaPresidentialMandate.pollDate,
        input.state.startingYear!
      ),
      processing,
    })
  )
    throw new Error("The nomination filing window is closed");
  const authorization = await loadTerenaNominationAuthorization(tx, {
    electionId: election._id,
    nativePartyId: party._id,
    canonicalPartyId: input.application.canonicalPartyId,
  });
  if (
    !input.application.authorityReceiptId ||
    !authorization ||
    authorization.receiptId !== input.application.authorityReceiptId
  )
    throw new Error("The application has no current native contest custody");
  return { election, party, authorization };
}

export async function fenceTerenaNominationParty(tx: Db, party: { _id: ObjectId }, now: Date) {
  const fenced = await politicalPartiesCollection(tx).updateOne(
    { _id: party._id, countryId: "TER", regimeStatus: { $ne: "banned" } },
    { $inc: { nominationAuthorizationRevision: 1 }, $set: { updatedAt: now } }
  );
  if (fenced.matchedCount !== 1) throw new Error("Nomination party custody changed");
}

export async function fenceTerenaNominationSupporter(
  tx: Db,
  actor: { kind: "npp" | "player"; id: ObjectId },
  party: string | undefined
) {
  const filter = {
    _id: actor.id,
    countryId: "TER" as const,
    ...(party ? { party } : {}),
  };
  const fenced =
    actor.kind === "npp"
      ? await nppsCollection(tx).updateOne(
          { ...filter, retiredAt: null },
          { $inc: { nominationSupportRevision: 1 } }
        )
      : await charactersCollection(tx).updateOne(filter, {
          $inc: { nominationSupportRevision: 1 },
        });
  if (fenced.matchedCount !== 1) throw new Error("Nomination support membership changed");
}

export async function fenceTerenaNominationContest(
  tx: Db,
  election: { _id: ObjectId; status: ElectionStatus; primaryEndTurn?: number },
  now: Date
) {
  const fenced = await electionsCollection(tx).updateOne(
    { _id: election._id, status: election.status, primaryEndTurn: election.primaryEndTurn },
    { $inc: { primarySnapshotRevision: 1 }, $set: { updatedAt: now } }
  );
  if (fenced.matchedCount !== 1) throw new Error("Nomination contest custody changed");
}
