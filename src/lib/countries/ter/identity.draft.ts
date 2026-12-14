/**
 * DRAFT Lorsain / Terena identity — not wired into nationalIdentity tables yet.
 * Palette intentionally distinct from default AHD US/UK chrome and from common AI purple/cream clichés.
 */

export const TER_DRAFT_IDENTITY = {
  glyph: "TER",
  productName: "Lorsain",
  countryName: "Republic of Terena",
  native: "Republic of Terena",
  hqCity: "Valen",
  serif: "serif" as const,
  motif: "laurel" as const,
  /** Deep slate + river teal + warm brass (Valen / assembly halls). */
  palette: ["#1a2b3c", "#0f1c28", "#081018"],
  accent: "#c4a35a",
  accentSoft: "#d9c48a",
  accentName: "Valen brass",
  ministry: "OFFICE OF THE PRESIDENT",
  registry: "Terena · National Register",
  publicSeal: "PUBLIC RECORD",
  legislatureName: "National Assembly",
  executiveSurface: {
    clock: {
      kind: "election" as const,
      label: "Term Clock",
      countdownNoun: "next presidential election",
    },
    actLabels: {
      signed: "ENACTED",
      vetoed: "RETURNED",
      onDesk: "AWAITING",
      order: "EXECUTIVE ORDER",
      confirmed: "APPOINTED",
      nominated: "NOMINATED",
      acting: "ACTING",
    },
    deskKind: "orders" as const,
    deskLabel: "Presidential Desk",
    rosterTitle: "Cabinet",
    heroAlt: "National Assembly, Valen",
  },
  parties: [
    { id: "PARTY_LAB", name: "Labour Party", short: "LAB", color: "#c94b4b" },
    { id: "PARTY_NU", name: "National Union", short: "NU", color: "#496f9d" },
    { id: "PARTY_CR", name: "Civic Reform Party", short: "CR", color: "#d2a845" },
    { id: "PARTY_GRN", name: "Green Alliance", short: "GRN", color: "#5e9c68" },
    { id: "PARTY_RL", name: "Regional League", short: "RL", color: "#8b7655" },
    { id: "PARTY_PM", name: "People’s Movement", short: "PM", color: "#86639a" },
    { id: "PARTY_IND", name: "Independents", short: "IND", color: "#777777" },
  ],
};
