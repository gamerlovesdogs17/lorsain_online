/**
 * Terena ministerial censure lifecycle host. Advances open motions from
 * debate to voting, records bounded autonomous NPP Assembly votes, computes
 * the live 55 percent seat tally, certifies the outcome and removes a censured
 * minister. Human ballots recorded by command are preserved.
 */
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import type { CabinetMember } from "@/lib/db/types/cabinet";
import type {
  TerenaCensureCertification,
  TerenaCensureMotion,
  TerenaCensureTally,
} from "@/lib/db/types/terenaCensure";
import { withSessionDb, afterCommit, unboundDb } from "@/lib/db/sessionDb";
import { terenaCensureMotionsCollection } from "@/lib/db/repositories/terenaCensureMotions";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { restoreCharacterOfficeAfterCabinet } from "@/lib/cabinet/restoreOffice";
import {
  cabinetHolderMatchesSnapshot,
  loadTerenaAssemblyRoster,
  terenaCensurePositionName,
  type TerenaAssemblyRoster,
} from "./shared";
import {
  tallyTerenaCensureVotes,
  terenaCensureNppChoice,
  terenaCensureRetryAfterTurn,
  terenaCensureSeatsRequired,
  TERENA_CENSURE_VOTING_TURNS,
  type TerenaCensureChoice,
  type TerenaCensureStance,
} from "./rules";

export interface TerenaCensureLifecycleResult {
  openedVoting: number;
  npcVotesCast: number;
  resolved: number;
  removed: number;
  failed: number;
  cancelled: number;
}

function zeroResult(): TerenaCensureLifecycleResult {
  return { openedVoting: 0, npcVotesCast: 0, resolved: 0, removed: 0, failed: 0, cancelled: 0 };
}

function stanceOf(policies: unknown): TerenaCensureStance | null {
  if (!policies || typeof policies !== "object") return null;
  const economic = (policies as { economic?: unknown }).economic;
  const social = (policies as { social?: unknown }).social;
  if (typeof economic !== "number" || !Number.isFinite(economic)) return null;
  if (typeof social !== "number" || !Number.isFinite(social)) return null;
  return { economic, social };
}

export async function restoreCensuredMinisterOffice(
  tx: Db,
  member: CabinetMember,
  now: Date
): Promise<void> {
  if (member.isNPP === true && member.nppId) {
    const npp = await nppsCollection(tx).findOne(
      { _id: member.nppId },
      { projection: { currentOffice: 1 } }
    );
    const office = npp?.currentOffice as { type?: string; positionId?: string } | null | undefined;
    if (
      !office ||
      office.type !== "parliamentaryCabinet" ||
      office.positionId !== member.positionId
    )
      return;
    const seat = await electedOfficialsCollection(tx).findOne({
      countryId: "TER",
      officeType: "terAssembly",
      nppId: member.nppId,
      seatsHeld: { $gt: 0 },
    });
    if (seat) {
      await nppsCollection(tx).updateOne(
        { _id: member.nppId },
        {
          $set: {
            currentOffice: {
              type: "terAssembly",
              ...(seat.state ? { state: seat.state } : {}),
              ...(seat.constituencyId ? { constituencyId: seat.constituencyId } : {}),
              seatsHeld: seat.seatsHeld ?? 1,
            },
            updatedAt: now,
          },
        }
      );
    } else {
      await nppsCollection(tx).updateOne(
        { _id: member.nppId },
        { $unset: { currentOffice: "" }, $set: { updatedAt: now } }
      );
    }
    return;
  }
  if (member.characterId) {
    await restoreCharacterOfficeAfterCabinet(tx, "TER", member.characterId, now);
  }
}

function cancelCertification(
  motion: TerenaCensureMotion,
  roster: TerenaAssemblyRoster,
  input: {
    now: Date;
    currentTurn: number;
    cancelReason: TerenaCensureCertification["cancelReason"];
  }
): TerenaCensureCertification {
  return {
    outcome: "cancelled",
    at: input.now,
    turn: input.currentTurn,
    totalSeats: roster.totalSeats,
    seatsRequired: terenaCensureSeatsRequired(roster.totalSeats),
    seatsFor: 0,
    seatsAgainst: 0,
    seatsAbstain: 0,
    seatsNotVoting: roster.totalSeats,
    thresholdMet: false,
    positionId: motion.target.positionId,
    positionName: motion.target.positionName,
    ...(input.cancelReason ? { cancelReason: input.cancelReason } : {}),
  };
}

interface CensureNotice {
  title: string;
  content: string;
}

export async function processTerenaCensureLifecycle(
  db: Db,
  now: Date,
  currentTurn: number
): Promise<TerenaCensureLifecycleResult> {
  if (!Number.isFinite(now.getTime()) || !Number.isSafeInteger(currentTurn) || currentTurn < 1) {
    throw new Error("Invalid Terena censure lifecycle turn");
  }
  const run = db.client
    ? withSessionDb
    : async <T>(_db: Db, work: (tx: Db) => Promise<T>) => work(db);
  return run(db, async (tx) => {
    const result = zeroResult();
    const open = await terenaCensureMotionsCollection(tx)
      .find({ countryId: "TER", status: { $in: ["debating", "voting"] } })
      .toArray();
    if (open.length === 0) return result;

    const targetMemberIds = [
      ...new Map(
        open.map((motion) => [
          motion.target.cabinetMemberId.toHexString(),
          motion.target.cabinetMemberId,
        ])
      ).values(),
    ];
    const [targetRows, roster, president] = await Promise.all([
      cabinetMembersCollection(tx)
        .find({ countryId: "TER", _id: { $in: targetMemberIds } })
        .toArray(),
      loadTerenaAssemblyRoster(tx),
      electedOfficialsCollection(tx).findOne(
        { countryId: "TER", officeType: "president", seatsHeld: { $gt: 0 } },
        { projection: { party: 1 } }
      ),
    ]);
    const targetById = new Map(targetRows.map((row) => [row._id.toHexString(), row]));
    const nppIds = new Map<string, ObjectId>();
    for (const entry of roster.entries) {
      if (entry.kind === "npp") nppIds.set(entry.id.toHexString(), entry.id);
    }
    const characterIds = new Map<string, ObjectId>();
    for (const motion of open) {
      if (motion.target.holderKind === "npp" && motion.target.nppId) {
        nppIds.set(motion.target.nppId.toHexString(), motion.target.nppId);
      }
      if (motion.target.holderKind === "character" && motion.target.characterId) {
        characterIds.set(motion.target.characterId.toHexString(), motion.target.characterId);
      }
    }
    const [nppDocs, characterDocs] = await Promise.all([
      nppIds.size
        ? nppsCollection(tx)
            .find(
              { _id: { $in: [...nppIds.values()] } },
              {
                projection: {
                  name: 1,
                  party: 1,
                  "policies.economic": 1,
                  "policies.social": 1,
                },
              }
            )
            .toArray()
        : [],
      characterIds.size
        ? charactersCollection(tx)
            .find(
              { _id: { $in: [...characterIds.values()] } },
              { projection: { "policies.economic": 1, "policies.social": 1 } }
            )
            .toArray()
        : [],
    ]);
    const nppById = new Map(nppDocs.map((row) => [row._id.toHexString(), row]));
    const characterById = new Map(characterDocs.map((row) => [row._id.toHexString(), row]));
    const presidentParty = president?.party ?? null;
    const notices: CensureNotice[] = [];
    const motionOps: AnyBulkWriteOperation<TerenaCensureMotion>[] = [];
    const removalOps: AnyBulkWriteOperation<CabinetMember>[] = [];

    for (const motion of open) {
      const targetRow = targetById.get(motion.target.cabinetMemberId.toHexString());
      if (!targetRow) {
        const certification = cancelCertification(motion, roster, {
          now,
          currentTurn,
          cancelReason: "office-vacant",
        });
        motionOps.push({
          updateOne: {
            filter: {
              _id: motion._id,
              countryId: "TER",
              status: motion.status,
              actionRevision: motion.actionRevision,
            },
            update: {
              $set: {
                status: "cancelled",
                cancelReason: "office-vacant",
                certification,
                resolvedTurn: currentTurn,
                resolvedAt: now,
                retryAfterTurn: null,
                updatedAt: now,
              },
              $inc: { actionRevision: 1 },
            },
          },
        });
        result.cancelled += 1;
        continue;
      }
      if (!cabinetHolderMatchesSnapshot(targetRow, motion.target)) {
        const certification = cancelCertification(motion, roster, {
          now,
          currentTurn,
          cancelReason: "holder-changed",
        });
        motionOps.push({
          updateOne: {
            filter: {
              _id: motion._id,
              countryId: "TER",
              status: motion.status,
              actionRevision: motion.actionRevision,
            },
            update: {
              $set: {
                status: "cancelled",
                cancelReason: "holder-changed",
                certification,
                resolvedTurn: currentTurn,
                resolvedAt: now,
                retryAfterTurn: null,
                updatedAt: now,
              },
              $inc: { actionRevision: 1 },
            },
          },
        });
        result.cancelled += 1;
        continue;
      }

      let status = motion.status;
      let votingStartsTurn = motion.votingStartsTurn;
      let votingEndsTurn = motion.votingEndsTurn;
      if (status === "debating" && currentTurn >= motion.debateEndsTurn) {
        status = "voting";
        votingStartsTurn = motion.debateEndsTurn;
        votingEndsTurn = votingStartsTurn + TERENA_CENSURE_VOTING_TURNS;
        if (currentTurn < votingEndsTurn) {
          motionOps.push({
            updateOne: {
              filter: {
                _id: motion._id,
                countryId: "TER",
                status: "debating",
                actionRevision: motion.actionRevision,
              },
              update: {
                $set: { status: "voting", votingStartsTurn, votingEndsTurn, updatedAt: now },
                $inc: { actionRevision: 1 },
              },
            },
          });
          result.openedVoting += 1;
          continue;
        }
      }
      if (status !== "voting" || currentTurn < votingEndsTurn) continue;

      const nppStance =
        motion.target.holderKind === "npp" && motion.target.nppId
          ? stanceOf(nppById.get(motion.target.nppId.toHexString())?.policies)
          : motion.target.characterId
            ? stanceOf(characterById.get(motion.target.characterId.toHexString())?.policies)
            : null;
      const votes = { ...(motion.votes ?? {}) };
      let npcAdded = 0;
      for (const entry of roster.entries) {
        if (entry.kind !== "npp" || entry.eligibleSeats < entry.seats) continue;
        if (votes[entry.identity]) continue;
        const npp = nppById.get(entry.id.toHexString());
        const choice: TerenaCensureChoice = terenaCensureNppChoice({
          nppParty: entry.party,
          nppStance: stanceOf(npp?.policies),
          targetParty: motion.target.party ?? null,
          targetStance: nppStance,
          presidentParty,
          coalitionPartner: false,
          publicApproval: null,
        });
        votes[entry.identity] = {
          choice,
          voterKind: "npp",
          voterName: entry.name,
          ...(entry.party !== "independent" ? { party: entry.party } : {}),
          seats: entry.seats,
          castTurn: currentTurn,
          castAt: now,
        };
        npcAdded += 1;
      }
      const tallyResult = tallyTerenaCensureVotes({
        voterSeats: roster.voterSeats,
        votes,
      });
      const tally: TerenaCensureTally = {
        ...tallyResult,
        computedTurn: currentTurn,
        computedAt: now,
      };
      let removed = false;
      if (tally.thresholdMet) {
        removalOps.push({
          deleteOne: {
            filter: {
              _id: targetRow._id,
              countryId: "TER",
              positionId: targetRow.positionId,
            },
          },
        });
        await restoreCensuredMinisterOffice(tx, targetRow, now);
        removed = true;
      }
      const certification: TerenaCensureCertification = {
        outcome: removed ? "removed" : "retained",
        at: now,
        turn: currentTurn,
        totalSeats: tally.totalSeats,
        seatsRequired: tally.seatsRequired,
        seatsFor: tally.seatsFor,
        seatsAgainst: tally.seatsAgainst,
        seatsAbstain: tally.seatsAbstain,
        seatsNotVoting: tally.seatsNotVoting,
        thresholdMet: tally.thresholdMet,
        positionId: motion.target.positionId,
        positionName: motion.target.positionName,
        ...(removed
          ? {
              removedCabinetMemberId: targetRow._id,
              removedHolderName: targetRow.characterName,
              removedHolderKind: motion.target.holderKind,
            }
          : {}),
      };
      motionOps.push({
        updateOne: {
          filter: {
            _id: motion._id,
            countryId: "TER",
            status: motion.status,
            actionRevision: motion.actionRevision,
          },
          update: {
            $set: {
              status: removed ? "passed" : "failed",
              votes,
              tally,
              certification,
              votingStartsTurn,
              votingEndsTurn,
              resolvedTurn: currentTurn,
              resolvedAt: now,
              retryAfterTurn: removed ? null : terenaCensureRetryAfterTurn(currentTurn),
              cancelReason: null,
              updatedAt: now,
            },
            $inc: { actionRevision: 1 },
          },
        },
      });
      result.npcVotesCast += npcAdded;
      result.resolved += 1;
      if (removed) {
        result.removed += 1;
        notices.push({
          title: "Minister removed by Assembly censure",
          content: `${targetRow.characterName}, ${terenaCensurePositionName(targetRow.positionId)}, was removed from office after the National Assembly passed a censure motion. The vote was ${tally.seatsFor} seats in favour, ${tally.seatsAgainst} against and ${tally.seatsAbstain} abstaining, with ${tally.seatsRequired} of ${tally.totalSeats} seats required. The office is now vacant.`,
        });
      } else {
        result.failed += 1;
        notices.push({
          title: "Censure motion rejected",
          content: `${targetRow.characterName}, ${terenaCensurePositionName(targetRow.positionId)}, remains in office after the National Assembly rejected a censure motion. The vote was ${tally.seatsFor} seats in favour, ${tally.seatsAgainst} against and ${tally.seatsAbstain} abstaining, short of the ${tally.seatsRequired} of ${tally.totalSeats} seats required.`,
        });
      }
    }

    if (removalOps.length > 0) {
      const removedWrite = await cabinetMembersCollection(tx).bulkWrite(removalOps);
      if (removedWrite.deletedCount !== removalOps.length) {
        throw new Error("Censure removal custody changed");
      }
    }
    if (motionOps.length > 0) {
      const motionWrite = await terenaCensureMotionsCollection(tx).bulkWrite(motionOps);
      if (motionWrite.matchedCount !== motionOps.length) {
        throw new Error("Censure motion custody changed");
      }
    }

    if (notices.length > 0) {
      await afterCommit(tx, async () => {
        try {
          const { createSystemNewsPost } = await import("@/lib/news");
          for (const notice of notices) {
            await createSystemNewsPost(notice.content, "executive", {
              db: unboundDb(tx),
              title: notice.title,
            });
          }
        } catch {
          /* A Chronicle outage must not undo a certified censure outcome. */
        }
      });
    }
    return result;
  });
}
