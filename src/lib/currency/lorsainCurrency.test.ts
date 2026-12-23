import { describe, expect, it } from "vitest";
import {
  displayDomesticCurrencyText,
  formatLorsain,
  formatLorsainCompact,
  LORSAIN_CURRENCY_SYMBOL,
} from "./lorsainCurrency";

describe("lorsainCurrency", () => {
  it("formats domestic amounts with the national mark", () => {
    expect(LORSAIN_CURRENCY_SYMBOL).toBe("Ŧ");
    expect(formatLorsain(25_000)).toBe("Ŧ25,000");
    expect(formatLorsainCompact(2_400_000)).toBe("Ŧ2.4M");
    expect(formatLorsainCompact(97_200_000_000)).toBe("Ŧ97.2B");
  });

  it("converts legacy embedded TRN text for display without touching other countries", () => {
    expect(
      displayDomesticCurrencyText(
        "Appropriates TRN 25,000 for roads, TRN97.2 billion in total and 1,200 TRN in fees.",
        "TER"
      )
    ).toBe("Appropriates Ŧ25,000 for roads, Ŧ97.2 billion in total and Ŧ1,200 in fees.");
    expect(displayDomesticCurrencyText("TRN 25,000", "US")).toBe("TRN 25,000");
    expect(displayDomesticCurrencyText(null, "TER")).toBe("");
  });
});
