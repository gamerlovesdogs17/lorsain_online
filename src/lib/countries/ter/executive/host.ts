/**
 * Terena executive lifecycle host. Fills cabinet vacancies left by censure,
 * resignation or retirement under an NPC President, resolves Assembly review
 * of regulations, resolves treaty ratification votes, and runs bounded
 * autonomous ministerial directives with cooldowns and action budgets.
 */
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import type { CabinetMember } from "@/lib/db/types/cabinet";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { billsCollection } from "@/lib/db/repositories/bills";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { afterCommit, unboundDb } from "@/lib/db/sessionDb";
import { MINISTERIAL_ACTION_CAP } from "@/lib/constants/cabinetMechanicsTypes";
import { yearOfTurn } from "@/lib/utils/gameDate";
import { TER_CABINET_POSITIONS } from "../cabinet/positions";
import { readTerenaConstitutionalOrder } from "../constitutionalAmendments";
import { loadTerenaAssemblyRoster } from "./censure/shared";
import { isTerenaAgendaBill, mayDesignateTerenaPriority } from "../rules/legislativeAgenda";
import { buildTerenaCabinetMember, pushTerenaCabinetHistory } from "./cabinet";
import { pruneTerenaRegulations } from "./regulations";
import { pruneTerenaTreaties } from "./treaties";
import {
  findSeatedTerenaPresident,
  holderKindOf,
  loadNppStances,
  loadTerenaPolicyStance,
  restoreTerenaCabinetOffices,
  terenaExecutivePosition,
  withTerenaExecutiveTransaction,
} from "./shared";
import {
  readTerenaApprovalRating,
  readTerenaExecutiveState,
  writeTerenaExecutiveState,
  type TerenaCabinetHistoryEntry,
  type TerenaExecutiveRegulation,
  type TerenaNpcExecutiveActionState,
} from "./state";
import {
  TERENA_TREATY_CATEGORIES,
  decideTerenaNpcMinisterAction,
  rankTerenaNpcMinisterCandidates,
  shouldDesignateTerenaNpcPriority,
  tallyTerenaChamberVotes,
  terenaCabinetVacancyReady,
  terenaRegulationNpcChoice,
  terenaRegulationReviewEndsTurn,
  terenaRegulationReviewRule,
  terenaSeatThreshold,
  terenaTreatyNpcChoice,
} from "./rules";

export interface TerenaExecutiveLifecycleResult {
  vacanciesDetected: number;
  vacanciesFilled: number;
  regulationsResolved: number;
  regulationsEffective: number;
  regulationsAnnulled: number;
  treatiesResolved: number;
  treatiesRatified: number;
  treatiesRejected: number;
  npcMinisterActions: number;
  npcPrioritiesDesignated: number;
}

interface ExecutiveNotice {
  title: string;
  content: string;
}

function zeroResult(): TerenaExecutiveLifecycleResult {
  return {
    vacanciesDetected: 0,
    vacanciesFilled: 0,
    regulationsResolved: 0,
    regulationsEffective: 0,
    regulationsAnnulled: 0,
    treatiesResolved: 0,
    treatiesRatified: 0,
    treatiesRejected: 0,
    npcMinisterActions: 0,
    npcPrioritiesDesignated: 0,
  };
}

export async function processTerenaExecutiveLifecycle(
  db: Db,
  now: Date,
  currentTurn: number
): Promise<TerenaExecutiveLifecycleResult> {
  if (!Number.isFinite(now.getTime()) || !Number.isSafeInteger(currentTurn) || currentTurn < 1) {
    throw new Error("Invalid Terena executive lifecycle turn");
  }
  return withTerenaExecutiveTransaction(db, async (tx) => {
    const result = zeroResult();
    const state = await readTerenaExecutiveState(tx);
    const order = await readTerenaConstitutionalOrder(tx);
    const [membersInitial, president, roster, approvalRating, gameState] = await Promise.all([
      cabinetMembersCollection(tx).find({ countryId: "TER" }).toArray(),
      findSeatedTerenaPresident(tx),
      loadTerenaAssemblyRoster(tx),
      readTerenaApprovalRating(tx),
      gameStateCollection(tx).findOne(
        { _id: "current" },
        {
          projection: {
            preset: 1,
            startingYear: 1,
            currentTurn: 1,
            preIteration: 1,
            preIterationTurns: 1,
          },
        }
      ),
    ]);
    const notices: ExecutiveNotice[] = [];
    let stateDirty = false;
    const cabinetOps: AnyBulkWriteOperation<CabinetMember>[] = [];
    const nppOfficeOps: AnyBulkWriteOperation<Record<string, unknown>>[] = [];

    const holderNppIds = new Map<string, ObjectId>();
    const holderCharacterIds = new Map<string, ObjectId>();
    for (const member of membersInitial) {
      const holder = holderKindOf(member);
      if (!holder.id) continue;
      if (holder.kind === "npp") holderNppIds.set(holder.id.toHexString(), holder.id);
      else holderCharacterIds.set(holder.id.toHexString(), holder.id);
    }
    const [holderNpps, holderCharacters] = await Promise.all([
      holderNppIds.size > 0
        ? nppsCollection(tx)
            .find(
              { _id: { $in: [...holderNppIds.values()] } },
              { projection: { _id: 1, retiredAt: 1 } }
            )
            .toArray()
        : [],
      holderCharacterIds.size > 0
        ? charactersCollection(tx)
            .find({ _id: { $in: [...holderCharacterIds.values()] } }, { projection: { _id: 1 } })
            .toArray()
        : [],
    ]);
    const validNppIds = new Set(
      holderNpps.filter((row) => !row.retiredAt).map((row) => row._id.toHexString())
    );
    const validCharacterIds = new Set(holderCharacters.map((row) => row._id.toHexString()));
    const removedMembers: CabinetMember[] = [];
    const activeMembers: CabinetMember[] = [];
    for (const member of membersInitial) {
      const holder = holderKindOf(member);
      const valid =
        holder.id !== null &&
        (holder.kind === "npp"
          ? validNppIds.has(holder.id.toHexString())
          : validCharacterIds.has(holder.id.toHexString()));
      if (valid) activeMembers.push(member);
      else removedMembers.push(member);
    }
    if (removedMembers.length > 0) {
      result.vacanciesDetected += removedMembers.length;
      stateDirty = true;
      await restoreTerenaCabinetOffices(tx, removedMembers, now);
      for (const member of removedMembers) {
        cabinetOps.push({
          deleteOne: {
            filter: { _id: member._id, countryId: "TER", positionId: member.positionId },
          },
        });
        const entry: Omit<TerenaCabinetHistoryEntry, "id"> = {
          type: "office-vacated",
          positionId: member.positionId,
          holderKind: holderKindOf(member).id ? holderKindOf(member).kind : null,
          holderId: holderKindOf(member).id,
          holderName: member.characterName,
          actorKind: "system",
          actorId: null,
          actorName: "Executive lifecycle",
          reason: "Holder no longer eligible to sit in the cabinet",
          turn: currentTurn,
          at: now,
        };
        pushTerenaCabinetHistory(state, entry);
        if (!state.vacancySince[member.positionId]) {
          state.vacancySince[member.positionId] = { turn: currentTurn, at: now };
        }
      }
    }

    const filledPositions = new Set(activeMembers.map((member) => member.positionId));
    const vacantPositions = TER_CABINET_POSITIONS.filter(
      (position) => !filledPositions.has(position.id)
    ).sort((a, b) => a.order - b.order);
    for (const position of vacantPositions) {
      if (!state.vacancySince[position.id]) {
        state.vacancySince[position.id] = { turn: currentTurn, at: now };
        stateDirty = true;
      }
    }
    const eligibleVacancy =
      president?.isNPP === true && president.nppId
        ? (vacantPositions.find((position) => {
            const since = state.vacancySince[position.id];
            return terenaCabinetVacancyReady({
              turn: currentTurn,
              sinceTurn: since ? since.turn : null,
            });
          }) ?? null)
        : null;
    if (eligibleVacancy && president?.nppId) {
      const candidates = await nppsCollection(tx)
        .find(
          { countryId: "TER", retiredAt: null },
          {
            projection: {
              name: 1,
              party: 1,
              currentOffice: 1,
              politicalInfluence: 1,
              favorability: 1,
              personality: 1,
            },
          }
        )
        .toArray();
      const seatedCabinetNppIds = new Set(
        activeMembers
          .filter((member) => member.isNPP === true && member.nppId)
          .map((member) => member.nppId!.toHexString())
      );
      const ranked = rankTerenaNpcMinisterCandidates({
        presidentParty: president.party ?? null,
        candidates: candidates
          .filter((candidate) => !seatedCabinetNppIds.has(candidate._id.toHexString()))
          .filter((candidate) => !candidate._id.equals(president.nppId!))
          .map((candidate) => {
            const personality = (candidate.personality ?? {}) as {
              loyalty?: unknown;
              ambition?: unknown;
            };
            const office = candidate.currentOffice as { type?: string } | null | undefined;
            return {
              id: candidate._id.toHexString(),
              name: candidate.name,
              party: candidate.party ?? "independent",
              isNPP: true,
              influence:
                typeof candidate.politicalInfluence === "number"
                  ? candidate.politicalInfluence
                  : 50,
              favorability:
                typeof candidate.favorability === "number" ? candidate.favorability : 50,
              loyalty: typeof personality.loyalty === "number" ? personality.loyalty : 50,
              ambition: typeof personality.ambition === "number" ? personality.ambition : 50,
              currentOfficeType: office?.type ?? null,
              retired: false,
            };
          }),
      });
      const chosen = ranked[0];
      if (chosen) {
        const member = buildTerenaCabinetMember({
          positionId: eligibleVacancy.id,
          holderKind: "npp",
          holderId: new ObjectId(chosen.id),
          holderName: chosen.name,
          party: chosen.party,
          actorId: president.nppId,
          now,
        });
        cabinetOps.push({ insertOne: { document: member } });
        activeMembers.push(member);
        nppOfficeOps.push({
          updateOne: {
            filter: { _id: member.nppId, countryId: "TER" },
            update: {
              $set: {
                currentOffice: { type: "parliamentaryCabinet", positionId: eligibleVacancy.id },
                updatedAt: now,
              },
            },
          },
        });
        delete state.vacancySince[eligibleVacancy.id];
        pushTerenaCabinetHistory(state, {
          type: "vacancy-filled",
          positionId: eligibleVacancy.id,
          holderKind: "npp",
          holderId: member.nppId ?? null,
          holderName: chosen.name,
          actorKind: "npp",
          actorId: president.nppId,
          actorName: president.characterName ?? "President",
          reason: "Autonomous cabinet vacancy appointment",
          turn: currentTurn,
          at: now,
        });
        result.vacanciesFilled += 1;
        stateDirty = true;
        notices.push({
          title: "Cabinet vacancy filled",
          content: `${chosen.name} was appointed ${eligibleVacancy.name} by President ${president.characterName ?? "the President"} after the seat became vacant.`,
        });
      }
    }
    if (cabinetOps.length > 0) await cabinetMembersCollection(tx).bulkWrite(cabinetOps);
    if (nppOfficeOps.length > 0) {
      await nppsCollection<Record<string, unknown>>(tx).bulkWrite(nppOfficeOps);
    }

    const nppStanceRows = await loadNppStances(
      tx,
      roster.entries.filter((entry) => entry.kind === "npp").map((entry) => entry.id)
    );
    const presidentProfile =
      president && (president.nppId || president.characterId)
        ? await loadTerenaPolicyStance(tx, {
            kind: president.isNPP && president.nppId ? "npp" : "character",
            id: (president.isNPP && president.nppId ? president.nppId : president.characterId)!,
          })
        : null;
    const presidentParty = president?.party ?? presidentProfile?.party ?? null;
    const presidentStance = presidentProfile?.stance ?? null;
    for (const regulation of state.regulations) {
      if (regulation.status !== "under_review") continue;
      if (regulation.reviewEndsTurn === null || currentTurn < regulation.reviewEndsTurn) continue;
      const votes = { ...(regulation.votes ?? {}) };
      for (const entry of roster.entries) {
        if (entry.kind !== "npp" || entry.eligibleSeats < entry.seats) continue;
        if (votes[entry.identity]) continue;
        const stanceRow = nppStanceRows.get(entry.id.toHexString());
        votes[entry.identity] = {
          choice: terenaRegulationNpcChoice({
            nppParty: entry.party,
            presidentParty,
            issuerParty: regulation.issuerParty ?? null,
            nppStance: stanceRow?.stance ?? null,
            issuerStance: regulation.issuerStance ?? null,
          }),
          voterKind: "npp",
          voterName: entry.name,
          ...(entry.party !== "independent" ? { party: entry.party } : {}),
          seats: entry.seats,
          castTurn: currentTurn,
          castAt: now,
        };
      }
      const tally = tallyTerenaChamberVotes({
        voterSeats: roster.voterSeats,
        votes,
        forChoice: "annul",
        againstChoice: "uphold",
        seatsRequired: regulation.seatsRequired ?? terenaSeatThreshold(roster.totalSeats, 0.5),
      });
      regulation.votes = votes;
      regulation.tally = { ...tally, computedTurn: currentTurn, computedAt: now };
      regulation.status = tally.thresholdMet ? "annulled" : "effective";
      regulation.decidedTurn = currentTurn;
      regulation.decidedAt = now;
      result.regulationsResolved += 1;
      stateDirty = true;
      if (tally.thresholdMet) {
        result.regulationsAnnulled += 1;
        notices.push({
          title: "Assembly annuls executive regulation",
          content: `${regulation.title} was annulled by the National Assembly. The review vote was ${tally.seatsFor} seats to annul, ${tally.seatsAgainst} to uphold and ${tally.seatsAbstain} abstaining, with ${tally.seatsRequired} of ${tally.totalSeats} seats required.`,
        });
      } else {
        result.regulationsEffective += 1;
        notices.push({
          title: "Executive regulation survives Assembly review",
          content: `${regulation.title} took effect after Assembly review. The review vote was ${tally.seatsFor} seats to annul, ${tally.seatsAgainst} to uphold and ${tally.seatsAbstain} abstaining, short of the ${tally.seatsRequired} of ${tally.totalSeats} seats required.`,
        });
      }
    }

    for (const treaty of state.treaties) {
      if (treaty.status !== "voting") continue;
      if (treaty.votingEndsTurn === null || currentTurn < treaty.votingEndsTurn) continue;
      const votes = { ...(treaty.votes ?? {}) };
      for (const entry of roster.entries) {
        if (entry.kind !== "npp" || entry.eligibleSeats < entry.seats) continue;
        if (votes[entry.identity]) continue;
        const stanceRow = nppStanceRows.get(entry.id.toHexString());
        votes[entry.identity] = {
          choice: terenaTreatyNpcChoice({
            nppParty: entry.party,
            presidentParty: treaty.proposedByParty ?? presidentParty,
            category: TERENA_TREATY_CATEGORIES.includes(treaty.category)
              ? treaty.category
              : "other",
            nppStance: stanceRow?.stance ?? null,
            presidentStance: treaty.proposedByStance ?? presidentStance,
          }),
          voterKind: "npp",
          voterName: entry.name,
          ...(entry.party !== "independent" ? { party: entry.party } : {}),
          seats: entry.seats,
          castTurn: currentTurn,
          castAt: now,
        };
      }
      const tally = tallyTerenaChamberVotes({
        voterSeats: roster.voterSeats,
        votes,
        forChoice: "ratify",
        againstChoice: "reject",
        seatsRequired: treaty.seatsRequired ?? terenaSeatThreshold(roster.totalSeats, 0.5),
      });
      treaty.votes = votes;
      treaty.tally = { ...tally, computedTurn: currentTurn, computedAt: now };
      treaty.status = tally.thresholdMet ? "ratified" : "rejected";
      treaty.decidedTurn = currentTurn;
      treaty.decidedAt = now;
      result.treatiesResolved += 1;
      stateDirty = true;
      if (tally.thresholdMet) {
        result.treatiesRatified += 1;
        notices.push({
          title: "Assembly ratifies treaty",
          content: `The National Assembly ratified ${treaty.title} with ${treaty.partner}. The vote was ${tally.seatsFor} seats in favour, ${tally.seatsAgainst} against and ${tally.seatsAbstain} abstaining, with ${tally.seatsRequired} of ${tally.totalSeats} seats required.`,
        });
      } else {
        result.treatiesRejected += 1;
        notices.push({
          title: "Assembly rejects treaty",
          content: `The National Assembly rejected ${treaty.title} with ${treaty.partner}. The vote was ${tally.seatsFor} seats in favour, ${tally.seatsAgainst} against and ${tally.seatsAbstain} abstaining, short of the ${tally.seatsRequired} of ${tally.totalSeats} seats required.`,
        });
      }
    }

    const ministerPoolOps: AnyBulkWriteOperation<CabinetMember>[] = [];
    for (const member of activeMembers) {
      if (member.isNPP !== true || !member.nppId) continue;
      const position = terenaExecutivePosition(member.positionId);
      if (!position) continue;
      const key = `cabinet:${member._id.toHexString()}`;
      const prior: TerenaNpcExecutiveActionState | undefined = state.npcActions[key];
      const activeDirectives = state.regulations.filter(
        (row) =>
          row.scope === member.positionId && row.kind === "directive" && row.status === "effective"
      ).length;
      const action = decideTerenaNpcMinisterAction({
        positionId: member.positionId,
        positionName: position.name,
        turn: currentTurn,
        lastActionTurn: prior?.lastTurn ?? null,
        approvalRating,
        activeDirectives,
        cycle: currentTurn,
      });
      if (!action) continue;
      const reviewRule = terenaRegulationReviewRule(order, action.kind);
      const requiresReview = reviewRule.allowed && reviewRule.requiresAssemblyReview;
      const stanceRow = nppStanceRows.get(member.nppId.toHexString());
      const regulation: TerenaExecutiveRegulation = {
        _id: new ObjectId(),
        kind: action.kind,
        title: action.title,
        text: action.text,
        legalBasis: action.legalBasis,
        scope: member.positionId,
        issuerKind: "npp",
        issuerId: member.nppId,
        issuerName: member.characterName,
        issuerParty: member.party ?? stanceRow?.party ?? null,
        issuerStance: stanceRow?.stance ?? null,
        issuedTurn: currentTurn,
        issuedAt: now,
        status: requiresReview ? "under_review" : "effective",
        reviewEndsTurn: requiresReview ? terenaRegulationReviewEndsTurn(currentTurn) : null,
        seatsRequired: requiresReview
          ? terenaSeatThreshold(roster.totalSeats, reviewRule.annulFraction)
          : null,
        totalSeatsAtIssue: requiresReview ? roster.totalSeats : null,
        votes: {},
        tally: null,
        decidedTurn: requiresReview ? null : currentTurn,
        decidedAt: requiresReview ? null : now,
        revokedTurn: null,
        revokedAt: null,
      };
      state.regulations.push(regulation);
      state.npcActions[key] = {
        lastTurn: currentTurn,
        lastKind: `minister:${action.kind}`,
        count: (prior?.count ?? 0) + 1,
      };
      const pool = member as CabinetMember & { ministerialActions?: number };
      const currentActions =
        typeof pool.ministerialActions === "number"
          ? pool.ministerialActions
          : MINISTERIAL_ACTION_CAP;
      ministerPoolOps.push({
        updateOne: {
          filter: { _id: member._id, countryId: "TER", positionId: member.positionId },
          update: {
            $set: {
              ministerialActions: Math.max(0, currentActions - 1),
              updatedAt: now,
            },
          },
        },
      });
      result.npcMinisterActions += 1;
      stateDirty = true;
      notices.push({
        title:
          action.kind === "directive"
            ? "Ministerial directive issued"
            : "Ministerial regulation issued",
        content: `${member.characterName}, ${position.name}, issued ${regulation.title} under existing legal authority.`,
      });
    }
    if (ministerPoolOps.length > 0) {
      await cabinetMembersCollection(tx).bulkWrite(ministerPoolOps);
    }

    if (
      president?.isNPP === true &&
      president.nppId &&
      gameState?.preset === "2028-default" &&
      gameState.startingYear === 2028
    ) {
      const key = "president:priority";
      const prior = state.npcActions[key];
      const clock = {
        preIterationActive: gameState.preIteration?.active,
        preIterationTurns: gameState.preIterationTurns,
      };
      const year = yearOfTurn(currentTurn, gameState.startingYear, clock);
      const used = await billsCollection(tx).countDocuments({
        countryId: "TER",
        "terenaPriority.year": year,
      });
      if (
        shouldDesignateTerenaNpcPriority({
          turn: currentTurn,
          lastPriorityTurn: prior?.lastTurn ?? null,
          usedThisYear: used,
          limit: 3,
        }) &&
        mayDesignateTerenaPriority(used)
      ) {
        const bill = await billsCollection(tx).findOne(
          {
            countryId: "TER",
            status: "proposed",
            floorLeadershipGate: true,
            terenaPriority: { $exists: false },
          },
          {
            projection: {
              _id: 1,
              countryId: 1,
              status: 1,
              originChamber: 1,
              currentChamber: 1,
              floorLeadershipGate: 1,
              title: 1,
            },
            sort: { _id: 1 },
          }
        );
        if (bill && isTerenaAgendaBill(bill)) {
          const fence = await electedOfficialsCollection(tx).updateOne(
            {
              _id: president._id,
              countryId: "TER",
              officeType: "president",
              nppId: president.nppId,
              seatsHeld: { $gt: 0 },
            },
            { $inc: { directiveRevision: 1 } }
          );
          if (fence.matchedCount === 1) {
            const updated = await billsCollection(tx).updateOne(
              {
                _id: bill._id,
                countryId: "TER",
                status: "proposed",
                terenaPriority: { $exists: false },
              },
              {
                $set: {
                  terenaPriority: { year, designatedAt: now, presidentOfficeId: president._id },
                  updatedAt: now,
                },
              }
            );
            if (updated.modifiedCount === 1) {
              state.npcActions[key] = {
                lastTurn: currentTurn,
                lastKind: "president:priority",
                count: (prior?.count ?? 0) + 1,
              };
              result.npcPrioritiesDesignated += 1;
              stateDirty = true;
              notices.push({
                title: "President designates priority business",
                content: `President ${president.characterName ?? "the President"} designated ${bill.title} as priority business for the National Assembly.`,
              });
            }
          }
        }
      }
    }

    if (stateDirty) {
      state.regulations = pruneTerenaRegulations(state.regulations);
      state.treaties = pruneTerenaTreaties(state.treaties);
      state.revision += 1;
      await writeTerenaExecutiveState(tx, state, now);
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
          /* A Chronicle outage must not undo a committed executive outcome. */
        }
      });
    }
    return result;
  });
}

export { appointTerenaMinister, removeTerenaMinister } from "./cabinet";
export {
  castTerenaRegulationVote,
  issueTerenaRegulation,
  revokeTerenaRegulation,
} from "./regulations";
export { castTerenaTreatyVote, proposeTerenaTreaty, withdrawTerenaTreaty } from "./treaties";
