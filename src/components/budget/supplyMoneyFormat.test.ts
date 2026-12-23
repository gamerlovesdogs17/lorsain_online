import { describe, expect, it } from "vitest";
import {
  currencySymbolFor,
  formatBudgetAmount,
  formatExactCurrency,
  formatSignedBudgetAmount,
  usesCompactBudgetScale,
} from "./supplyMoneyFormat";

describe("supplyMoneyFormat", () => {
  it("uses the canonical Terenan symbol instead of the raw TRN code", () => {
    expect(currencySymbolFor("TRN")).toBe("Ŧ");
    expect(formatExactCurrency(25_000, "TRN")).toBe("Ŧ25,000");
    expect(formatExactCurrency(25_000.5, "TRN")).toBe("Ŧ25,000.50");
    expect(formatExactCurrency(-25_000, "TRN")).toBe("-Ŧ25,000");
    expect(formatBudgetAmount(2_400_000, "TRN", true)).toBe("Ŧ2.4M");
    expect(formatBudgetAmount(97_200_000_000, "TRN", true)).toBe("Ŧ97.2B");
    expect(formatBudgetAmount(3_240_000_000_000, "TRN", true)).toBe("Ŧ3.24T");
    expect(formatBudgetAmount(25_000, "TRN", false)).toBe("Ŧ25,000");
    expect(formatSignedBudgetAmount(1_000_000, "TRN", true)).toBe("+Ŧ1.0M");
    expect(formatSignedBudgetAmount(-1_000_000, "TRN", true)).toBe("-Ŧ1.0M");
    expect(formatExactCurrency(25_000, "TRN")).not.toContain("TRN");
  });

  it("keeps Intl formatting for currencies Intl already knows", () => {
    expect(currencySymbolFor("USD")).toBe("$");
    expect(currencySymbolFor("GBP")).toBe("£");
    expect(formatExactCurrency(25_000, "USD")).toBe("$25,000");
    expect(formatBudgetAmount(2_400_000, "USD", true)).toBe("$2.4M");
  });

  it("uses compact scale only for budgets of at least one million", () => {
    expect(usesCompactBudgetScale(999_999)).toBe(false);
    expect(usesCompactBudgetScale(1_000_000)).toBe(true);
    expect(usesCompactBudgetScale(null)).toBe(false);
    expect(formatBudgetAmount(null, "TRN", true)).toBe("Unavailable");
  });
});
