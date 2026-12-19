import type { CountryReadinessExpectations } from "@/lib/constants/countryReadinessExpectations";
import { TER_CABINET_POSITIONS } from "@/lib/countries/ter/cabinet/positions";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { sovereignClaimCashShortfall } from "@/lib/budget/rules/treasuryCashBridge";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { activeSupplyGrant } from "@/lib/appropriations/rules";
import { terenaOutstandingUnpaidObligations } from "@/lib/countries/ter/rules/fiscalDistress";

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
  async (db) => {
    const [state, budget] = await Promise.all([
      gameStateCollection(db).findOne(
        { _id: "current" },
        { projection: { currentTurn: 1, worldEpochId: 1 } }
      ),
      federalBudgetCollection(db).findOne(
        { _id: "TER", countryId: "TER" },
        { projection: { legislativeSupply: 1, treasuryCashLocal: 1 } }
      ),
    ]);
    const grant = state
      ? activeSupplyGrant(budget?.legislativeSupply, state.currentTurn)
      : undefined;
    const law = budget?.legislativeSupply?.terenaCashLaws?.find(
      (row) => row.billId === grant?.billId
    );
    if (
      !state?.worldEpochId ||
      !law ||
      law.policy !== "TER-DEV-FISCAL-1" ||
      state.currentTurn < law.effectiveTurn ||
      state.currentTurn > law.through
    )
      return {
        name: "RecurringFiscalCash",
        status: "missing",
        detail:
          "No effective enacted cash authority; opening budget supply does not establish recurring fiscal settlement",
      };
    const count = await bankMoneyMovesCollection<{ _id: string }>(db).countDocuments({
      _id: {
        $in: [
          `terena-background-tax:${state.worldEpochId}:${state.currentTurn}`,
          `terena-recurring-primary:${state.worldEpochId}:${state.currentTurn}`,
          `terena-market-advance:${state.worldEpochId}:${state.currentTurn}`,
          `terena-market-return:${state.worldEpochId}:${state.currentTurn}`,
        ],
      },
      status: "applied",
      $or: [
        { kind: { $ne: "terena_recurring_primary" } },
        { "event.meta.unusedPublicAdvanceLocal": { $gte: 0 } },
      ],
      "event.meta.billId": {
        $in: budget!
          .legislativeSupply!.terenaCashLaws!.filter(
            (row) => row.effectiveTurn <= state.currentTurn && row.through >= state.currentTurn
          )
          .map((row) => row.billId),
      },
    });
    const outstanding = terenaOutstandingUnpaidObligations(
      budget?.legislativeSupply?.terenaUnpaidObligations
    );
    return {
      name: "RecurringFiscalCash",
      status:
        count === 4 && (budget?.treasuryCashLocal ?? -1) >= 0
          ? outstanding > 0
            ? "warning"
            : "ok"
          : "missing",
      count,
      detail: `${count}/4 current-turn market funding, return, revenue and net primary receipts; ${outstanding} TRN enacted primary obligations remain unpaid; accounting qualification does not forecast future solvency`,
    };
  },
];
