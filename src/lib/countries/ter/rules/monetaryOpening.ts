import type shape from "../data/terena_monetary_opening_2028.json";

/** Validate proposed stock counterparties before any native account activation. */
export function validateTerenaMonetaryOpening(d: typeof shape) {
  const cb = d.centralBank,
    b = d.backgroundCommercialBanks,
    g = d.government,
    p = d.nativeProjection;
  const stocks = [
    ...Object.values(cb),
    ...Object.values(b),
    g.debtPrincipalTrn,
    g.openingCashTrn,
    ...Object.values(p),
  ];
  if (stocks.some((n) => !Number.isSafeInteger(n) || n < 0))
    throw new Error("Invalid monetary stock");
  if (
    cb.sovereignAssetsTrn !==
    cb.currencyInCirculationTrn +
      cb.bankReserveLiabilitiesTrn +
      cb.governmentDepositLiabilitiesTrn +
      cb.equityTrn
  )
    throw new Error("Central bank balance sheet mismatch");
  if (
    b.reservesTrn + b.householdLoansTrn + b.businessLoansTrn + b.sovereignAssetsTrn !==
    b.householdDepositLiabilitiesTrn + b.businessDepositLiabilitiesTrn + b.equityTrn
  )
    throw new Error("Commercial balance sheet mismatch");
  if (
    cb.bankReserveLiabilitiesTrn !== b.reservesTrn ||
    cb.governmentDepositLiabilitiesTrn !== g.openingCashTrn ||
    cb.sovereignAssetsTrn + b.sovereignAssetsTrn !== g.debtPrincipalTrn
  )
    throw new Error("Financial counterparty mismatch");
  if (
    p.externalBroadMoneyTrn !==
      cb.currencyInCirculationTrn +
        b.householdDepositLiabilitiesTrn +
        b.businessDepositLiabilitiesTrn ||
    p.governmentLiquidTrn !== g.openingCashTrn ||
    p.m2BeforeCandidateGrantsTrn !== p.externalBroadMoneyTrn + p.governmentLiquidTrn ||
    p.m2AfterCandidateGrantsTrn !== p.m2BeforeCandidateGrantsTrn + p.candidateGrantIncrementTrn
  )
    throw new Error("Monetary aggregate mismatch");
  return {
    annualInterestTrn: (g.debtPrincipalTrn * g.annualCouponPercent) / 100,
    proposedM0Trn: cb.currencyInCirculationTrn + b.reservesTrn,
  };
}
