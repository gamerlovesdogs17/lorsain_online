import { logger } from "@/lib/observability/logger";
import { ApiError } from "@/lib/api/errors";
import { withSessionDb, afterCommit, unboundDb } from "@/lib/db/sessionDb";
import type { Db } from "@/lib/mongodb";
import type { Character, CareerEvent, OfficeType } from "@/lib/db/types/character";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import { COUNTRY_CONFIGS } from "@/lib/constants/countries";
import {
  getExecutiveOfficialFilter,
  type ExecutiveOfficeType,
} from "@/lib/elections/executiveOfficeFilters";
import { getOfficeLabel } from "@/lib/utils/officeTitle";
import { captureOfficeTransition } from "@/lib/analytics/officeTransitionAnalytics";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import type { NPP } from "@/lib/db/types/npp";
import {
  continueCountryExecutiveAfterResignation,
  prepareCountryExecutiveResignation,
} from "@/lib/countries/executiveContinuity";

/** Vacate the native executive slot through the seated player's resignation. */
export async function resignExecutiveOffice(
  db: Db,
  official: ElectedOfficial,
  character: Character,
  now: Date
): Promise<void> {
  return resignNativeExecutiveOffice(db, official, { kind: "character", person: character }, now);
}

export async function resignNppExecutiveOffice(
  db: Db,
  official: ElectedOfficial,
  npp: NPP,
  now: Date
): Promise<void> {
  return resignNativeExecutiveOffice(db, official, { kind: "npp", person: npp }, now);
}

async function resignNativeExecutiveOffice(
  db: Db,
  official: ElectedOfficial,
  actor: { kind: "character"; person: Character } | { kind: "npp"; person: NPP },
  now: Date
): Promise<void> {
  return withSessionDb(db, async (db) => {
    const character = actor.person;
    const officeType = official.officeType;
    if (officeType !== "president" && officeType !== "vicePresident") {
      throw new Error("Not an executive office");
    }

    const countryId = official.countryId ?? COUNTRY_CONFIGS.US.id;
    const executiveOfficeType = officeType as ExecutiveOfficeType;

    const holder =
      actor.kind === "npp" ? { isNPP: true, nppId: character._id } : { characterId: character._id };
    if (
      actor.kind === "npp"
        ? !official.isNPP || !official.nppId?.equals(character._id)
        : !official.characterId?.equals(character._id)
    )
      throw new ApiError(409, "Office holder changed. Refresh and try again.");
    const retainedDuties = await prepareCountryExecutiveResignation(db, official, now);
    const vacated = await electedOfficialsCollection(db).updateOne(
      {
        ...getExecutiveOfficialFilter(countryId, executiveOfficeType),
        _id: official._id,
        ...holder,
      },
      {
        $set: {
          characterId: null,
          isNPP: false,
          updatedAt: now,
        },
        $unset: {
          characterName: "",
          party: "",
          nppId: "",
          electedAt: "",
        },
      }
    );

    if (vacated.matchedCount !== 1)
      throw new ApiError(409, "Office holder changed. Refresh and try again.");

    const executiveOffice: OfficeType = { type: executiveOfficeType };
    const careerEvent: CareerEvent = {
      type: "resigned",
      office: executiveOffice,
      officeLabel: getOfficeLabel(executiveOffice, countryId),
      party: character.party,
      partyCountryId: countryId,
      date: now,
    };

    if (actor.kind === "npp" && !retainedDuties) {
      await nppsCollection(db).updateOne(
        { _id: character._id },
        { $set: { currentOffice: null, updatedAt: now } }
      );
    } else if (actor.kind === "character")
      await charactersCollection(db).updateOne(
        {
          _id: character._id,
          ...(!retainedDuties ? { currentOffice: character.currentOffice ?? null } : {}),
        },
        {
          $set: { ...(!retainedDuties ? { currentOffice: null } : {}), updatedAt: now },
          $push: { careerHistory: careerEvent },
        }
      );

    await continueCountryExecutiveAfterResignation(db, official, now);

    const gameState = await gameStateCollection(db)
      .findOne({ _id: "current" }, { projection: { currentTurn: 1, iteration: 1 } })
      .catch(() => null);
    await afterCommit(db, () =>
      captureOfficeTransition({
        db: unboundDb(db),
        officeType,
        transitionType: "left",
        partyId: character.party,
        selectionMethod: "resignation",
        tenureTurns: 0,
        careerStage: actor.kind === "character" ? (actor.person.careerHistory?.length ?? 0) : 0,
        nationId: countryId,
        turn: gameState?.currentTurn ?? 0,
        iteration: gameState?.iteration,
        flush: true,
      }).catch((error) => {
        logger.error("value-safety", "Office transition telemetry failed", error);
      })
    );
  });
}
