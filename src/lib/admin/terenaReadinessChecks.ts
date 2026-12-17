import type { CountryReadinessExpectations } from "@/lib/constants/countryReadinessExpectations";
import { TER_CABINET_POSITIONS } from "@/lib/countries/ter/cabinet/positions";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { sovereignClaimCashShortfall } from "@/lib/budget/rules/treasuryCashBridge";

export const TER_READINESS_CHECKS: NonNullable<CountryReadinessExpectations["extras"]> = [
  async (db) => {
    const ministers = await cabinetMembersCollection(db)
      .find({ countryId: "TER" }, { projection: { positionId: 1, nppId: 1, characterId: 1 } })
      .toArray();
    const missing = TER_CABINET_POSITIONS.filter(
      (position) =>
        ministers.filter((row) => row.positionId === position.id && (row.nppId || row.characterId))
          .length !== 1
    );
    return {
      name: "CanonicalMinistries",
      status: missing.length ? "missing" : "ok",
      count: TER_CABINET_POSITIONS.length - missing.length,
      detail: missing.length
        ? `Unfilled ministries: ${missing.map((row) => row.id).join(", ")}`
        : "All twelve canonical ministries have native holders",
    };
  },
  async (db) => {
    const officials = await electedOfficialsCollection(db)
      .find(
        { countryId: "TER", officeType: { $in: ["terAssembly", "president", "speaker"] } },
        { projection: { officeType: 1, nppId: 1, characterId: 1, seatsHeld: 1 } }
      )
      .toArray();
    const held = officials.filter((row) => row.nppId || row.characterId);
    const mandates = held
      .filter((row) => row.officeType === "terAssembly")
      .reduce((sum, row) => sum + (row.seatsHeld ?? 1), 0);
    const complete =
      mandates === 420 &&
      held.filter((row) => row.officeType === "president").length === 1 &&
      held.filter((row) => row.officeType === "speaker").length === 1;
    return {
      name: "NationalAuthority",
      status: complete ? "ok" : "missing",
      count: mandates,
      detail:
        "Requires exactly 420 held Assembly mandates, President and Speaker; Speaker is a retained mandate",
    };
  },
  async (db) => {
    const state = await gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { currentTurn: 1 } }
    );
    if (!state)
      return { name: "SovereignMaturities", status: "missing", detail: "No native world clock" };
    const due = await bondsCollection(db)
      .find(
        {
          countryId: "TER",
          issuerType: "sovereign",
          matured: { $ne: true },
          defaulted: { $ne: true },
          maturityTurn: { $lte: state.currentTurn },
        },
        { projection: { sovereignMaturityClaim: 1 } }
      )
      .toArray();
    const unfundedLocal = due.reduce(
      (sum, bond) =>
        sum +
        (bond.sovereignMaturityClaim
          ? sovereignClaimCashShortfall(bond.sovereignMaturityClaim)
          : 0),
      0
    );
    return {
      name: "SovereignMaturities",
      status: due.length ? "warning" : "ok",
      count: due.length,
      detail: due.length
        ? `${due.length} unsettled due instrument(s); ${unfundedLocal} TRN unfunded frozen claims; an unfrozen claim still requires resolution`
        : "No unsettled due sovereign instruments; this does not forecast future liquidity",
    };
  },
];
