import type { BankingTransition } from "@/lib/banking/rules/boundary";
import { TERENA_DEVELOPMENT_FISCAL_POLICY } from "./institutionalLiquidity";
import { usesTerenaAnnualBudget } from "./budgetEligibility";

export const TERENA_PRIMARY_APPROPRIATIONS = {
  healthcare: { annual: 226_800_000_000, ministries: ["minister_of_health"] },
  education: { annual: 162_000_000_000, ministries: ["minister_of_education"] },
  socialSecurity: { annual: 291_600_000_000, ministries: ["minister_of_labour"] },
  defense: { annual: 64_800_000_000, ministries: ["minister_of_defence"] },
  infrastructure: {
    annual: 97_200_000_000,
    ministries: ["minister_of_transport", "minister_of_energy"],
  },
  administration: {
    annual: 97_200_000_000,
    ministries: [
      "minister_of_finance",
      "minister_of_foreign_affairs",
      "minister_of_justice",
      "minister_of_interior",
    ],
  },
  other: {
    annual: 174_960_000_000,
    ministries: ["minister_of_economy", "minister_of_agriculture", "minister_of_energy"],
  },
} as const;
export type TerenaSpendingPurpose = keyof typeof TERENA_PRIMARY_APPROPRIATIONS;

export function terenaCashFilingProblem(
  scope: { countryId: string; stateId?: string },
  plan: Parameters<typeof terenaCashPlanProblem>[0]
) {
  if (!plan.terenaCashPolicy) return null;
  if (!usesTerenaAnnualBudget(scope))
    return "Terena cash authority requires a national annual or continuing appropriation.";
  return terenaCashPlanProblem(plan);
}

export interface TerenaCashLaw {
  policy: typeof TERENA_DEVELOPMENT_FISCAL_POLICY;
  billId: string;
  originalBillId?: string;
  periodStart: number;
  effectiveTurn: number;
  through: number;
  kind: "annual" | "continuation";
  lines: readonly { programId: string; percent: number }[];
}

/** A new cash regime cannot retroactively replace a market already funded this turn. */
export function terenaCashActivationTurn(
  grantEffectiveTurn: number,
  processingTargetTurn?: number
) {
  if (
    !Number.isSafeInteger(grantEffectiveTurn) ||
    grantEffectiveTurn < 1 ||
    (processingTargetTurn !== undefined &&
      (!Number.isSafeInteger(processingTargetTurn) || processingTargetTurn < 1))
  )
    throw new Error("Invalid fiscal activation clock");
  return processingTargetTurn === undefined
    ? grantEffectiveTurn
    : Math.max(grantEffectiveTurn, processingTargetTurn + 1);
}

export function terenaCashPlanProblem(plan: {
  kind: string;
  lines: readonly { programId: string; percent: number }[];
  terenaCashPolicy?: string;
}) {
  if (
    plan.terenaCashPolicy !== TERENA_DEVELOPMENT_FISCAL_POLICY ||
    (plan.kind !== "annual" && plan.kind !== "continuation")
  )
    return "Terena cash authority requires its approved annual or continuing instrument";
  if (
    new Set(plan.lines.map((line) => line.programId)).size !== plan.lines.length ||
    plan.lines.some(
      (line) =>
        !Object.hasOwn(TERENA_PRIMARY_APPROPRIATIONS, line.programId) ||
        !Number.isFinite(line.percent) ||
        line.percent < 0 ||
        line.percent > 100
    )
  )
    return "Cash authority must use the approved shared purposes and ceilings";
  if (plan.kind === "continuation" && plan.lines.length)
    return "Continuing cash supply cannot change the previous enacted limits";
  return null;
}

export function terenaAnnualPurposeLimit(law: TerenaCashLaw, purpose: TerenaSpendingPurpose) {
  const percent = law.lines.find((line) => line.programId === purpose)?.percent ?? 100;
  if (!Number.isFinite(percent) || percent < 0 || percent > 100)
    throw new Error("Cash authority cannot exceed its enacted purpose ceiling");
  return (TERENA_PRIMARY_APPROPRIATIONS[purpose].annual * percent) / 100;
}

export function terenaCashLawProblem(law: TerenaCashLaw | undefined, turn: number) {
  if (!law || law.policy !== TERENA_DEVELOPMENT_FISCAL_POLICY || !/^[a-f\d]{24}$/.test(law.billId))
    return "An enacted native fiscal instrument is required";
  const planProblem = terenaCashPlanProblem({
    kind: law.kind === "continuation" ? "annual" : law.kind,
    lines: law.lines,
    terenaCashPolicy: law.policy,
  });
  if (planProblem) return planProblem;
  if (
    (law.kind !== "annual" && law.kind !== "continuation") ||
    (law.kind === "continuation" && !/^[a-f\d]{24}$/.test(law.originalBillId ?? ""))
  )
    return "Continuing supply requires its original enacted annual instrument";
  if (
    ![turn, law.periodStart, law.effectiveTurn, law.through].every(Number.isSafeInteger) ||
    law.periodStart < 1 ||
    law.effectiveTurn < law.periodStart ||
    law.through < law.effectiveTurn ||
    turn < law.effectiveTurn ||
    turn > law.through ||
    (law.kind === "continuation" && law.through - law.effectiveTurn >= 4) ||
    (law.kind === "annual" && law.through >= law.periodStart + 48)
  )
    return "The enacted fiscal authority is not effective for this native turn";
  return null;
}

export function terenaFiscalPayment(input: {
  worldEpoch: string;
  turn: number;
  operationId: string;
  law: TerenaCashLaw | undefined;
  supplyRevision: number;
  purpose: TerenaSpendingPurpose;
  positionId: string;
  amount: number;
  spentInPeriod: number;
  spentInTurn: number;
  treasuryCash: number;
  essential: boolean;
  newProject: boolean;
  recipient: { kind: "background" } | { kind: "publicBuyer"; accountId: string };
  localPerAnchor: number;
}): { ok: false; reason: string } | { ok: true; transition: BankingTransition } {
  const problem = terenaCashLawProblem(input.law, input.turn);
  if (problem || !input.law) return { ok: false, reason: problem! };
  const law = input.law;
  if (
    !input.worldEpoch ||
    !/^[a-zA-Z\d:_-]{1,160}$/.test(input.operationId) ||
    !Number.isSafeInteger(input.supplyRevision) ||
    input.supplyRevision < 0 ||
    ![
      input.amount,
      input.spentInPeriod,
      input.spentInTurn,
      input.treasuryCash,
      input.localPerAnchor,
    ].every(Number.isFinite) ||
    input.amount <= 0 ||
    input.localPerAnchor <= 0 ||
    input.spentInPeriod < 0 ||
    input.spentInTurn < 0
  )
    return { ok: false, reason: "Invalid fiscal settlement inputs" };
  const portfolios: readonly string[] = TERENA_PRIMARY_APPROPRIATIONS[input.purpose].ministries;
  if (!portfolios.includes(input.positionId))
    return { ok: false, reason: "This ministry does not control the expenditure purpose" };
  if (law.kind === "continuation" && (!input.essential || input.newProject))
    return { ok: false, reason: "Continuing supply funds existing essential services only" };
  const annualLimit = terenaAnnualPurposeLimit(law, input.purpose);
  if (
    input.spentInPeriod + input.amount > annualLimit ||
    (law.kind === "continuation" && input.spentInTurn + input.amount > annualLimit / 48)
  )
    return { ok: false, reason: "The enacted appropriation is exhausted" };
  if (input.amount > input.treasuryCash)
    return { ok: false, reason: "Insufficient funded treasury cash" };
  const periodPath = `legislativeSupply.cashSpentByPeriod.${law.periodStart}.${input.purpose}`;
  const turnPath = `legislativeSupply.cashSpentByTurn.${input.turn}.${input.purpose}`;
  const valuation = { currencyCode: "TRN", localPerAnchor: input.localPerAnchor };
  return {
    ok: true,
    transition: {
      key: `terena-fiscal-payment:${input.worldEpoch}:${input.operationId}`,
      kind: "terena_authorized_expenditure",
      turn: input.turn,
      currency: "TRN",
      event: {
        kind: "monetary.executed",
        command: "terena.authorizedExpenditure",
        subjectType: "country",
        subjectId: "TER",
        amount: input.amount,
        meta: {
          billId: law.billId,
          purpose: input.purpose,
          positionId: input.positionId,
          periodStart: law.periodStart,
        },
      },
      legs: [
        {
          kind: "debit",
          collection: "federalBudget",
          filter: {
            _id: "TER",
            countryId: "TER",
            treasuryCashLocal: input.treasuryCash,
            "legislativeSupply.revision": input.supplyRevision,
            [periodPath]: input.spentInPeriod === 0 ? { $in: [null, 0] } : input.spentInPeriod,
            [turnPath]: input.spentInTurn === 0 ? { $in: [null, 0] } : input.spentInTurn,
          },
          path: "treasuryCashLocal",
          amount: input.amount,
          valuation,
          inc: {
            [periodPath]: input.amount,
            [turnPath]: input.amount,
            "legislativeSupply.revision": 1,
          },
          note: "Treasury payment consumes the same enacted shared purpose ceiling",
        },
        {
          kind: "credit",
          collection:
            input.recipient.kind === "background" ? "centralBanks" : "producerEconomyAccounts",
          filter:
            input.recipient.kind === "background"
              ? { _id: "TER", countryId: "TER" }
              : { _id: input.recipient.accountId, countryId: "TER" },
          path: input.recipient.kind === "background" ? "externalBroadMoney" : "cash",
          amount: input.amount,
          valuation,
          note: "Named native counterparty receives authorized public payment",
        },
      ],
      projections: [],
    },
  };
}

/** Modeled corporate receipts satisfy part of the aggregate tax assessment, not another levy. */
export function terenaBackgroundTax(input: {
  worldEpoch: string;
  turn: number;
  law: TerenaCashLaw | undefined;
  supplyRevision: number;
  annualRevenue: number;
  corporateReceiptsLocal: number;
  backgroundCash: number;
  treasuryCash: number;
  localPerAnchor: number;
}): BankingTransition {
  const problem = terenaCashLawProblem(input.law, input.turn);
  if (problem) throw new Error(problem);
  if (
    !input.worldEpoch ||
    ![
      input.annualRevenue,
      input.corporateReceiptsLocal,
      input.backgroundCash,
      input.treasuryCash,
      input.localPerAnchor,
    ].every(Number.isFinite) ||
    input.annualRevenue < 0 ||
    input.corporateReceiptsLocal < 0 ||
    input.localPerAnchor <= 0 ||
    !Number.isSafeInteger(input.supplyRevision) ||
    input.supplyRevision < 0
  )
    throw new Error("Invalid background tax inputs");
  const amount = Math.max(0, input.annualRevenue / 48 - input.corporateReceiptsLocal);
  if (amount > input.backgroundCash)
    throw new Error("Insufficient funded background tax resources");
  const valuation = { currencyCode: "TRN", localPerAnchor: input.localPerAnchor };
  return {
    key: `terena-background-tax:${input.worldEpoch}:${input.turn}`,
    kind: "terena_background_tax",
    turn: input.turn,
    currency: "TRN",
    event: {
      kind: "monetary.executed",
      command: "terena.backgroundTax",
      subjectType: "country",
      subjectId: "TER",
      amount,
      meta: { billId: input.law!.billId, corporateReceiptsLocal: input.corporateReceiptsLocal },
    },
    legs:
      amount > 0
        ? [
            {
              kind: "debit",
              collection: "centralBanks",
              filter: { _id: "TER", countryId: "TER", externalBroadMoney: input.backgroundCash },
              path: "externalBroadMoney",
              amount,
              valuation,
              note: "Finite background taxpayers pay their assessed share",
            },
            {
              kind: "credit",
              collection: "federalBudget",
              filter: {
                _id: "TER",
                countryId: "TER",
                treasuryCashLocal: input.treasuryCash,
                "legislativeSupply.revision": input.supplyRevision,
              },
              path: "treasuryCashLocal",
              amount,
              valuation,
              inc: {
                [`legislativeSupply.cashRevenueByTurn.${input.turn}`]: amount,
                "legislativeSupply.revision": 1,
              },
              note: "Actual aggregate receipts exclude already settled corporate withholding",
            },
          ]
        : [],
    projections: [],
  };
}
