import type { CountryCommandFlavor } from "@/lib/military/theaters";
import type { ExecutiveSurfaceConfig } from "@/lib/constants/executiveSurface";
import type { IdentityText } from "@/lib/constants/institutionIdentity";
import type { NationalIdentity } from "@/lib/constants/nationalIdentity";
import type { TreasuryIdentity } from "@/lib/constants/treasuryIdentity";
import type { CountryIdentity } from "../contract";

/**
 * Republic of Terena names, labels and surface text (Lorsain / Dual-Mandate).
 * Palette: deep slate + Valen brass (distinct from AHD US/UK chrome).
 */

const national: NationalIdentity = {
  glyph: "TER",
  serif: "mono",
  motif: "laurel",
  name: "Republic of Terena",
  native: "Republic of Terena",
  registry: "Terena · National Register",
  ministry: "OFFICE OF THE PRESIDENT",
  publicSeal: "PUBLIC RECORD",
  hqCity: "Valen",
  palette: ["#1a2b3c", "#0f1c28", "#081018"],
  accent: "#c4a35a",
  accentSoft: "#d9c48a",
  accentName: "Valen brass",
};

const treasuryText: Omit<TreasuryIdentity, "palette" | "accent" | "accentSoft"> = {
  glyph: "TER",
  serif: "mono",
  budgetTitle: "National Budget",
  ministry: "MINISTRY OF FINANCE",
  publicSeal: "PUBLIC RECORD",
  registry: "Terena · Ministry of Finance",
  native: "Republic of Terena · Ministry of Finance",
};

const executiveText: IdentityText = {
  glyph: "PR",
  serif: "mono",
  registry: "Terena · Office of the President",
  title: "Presidency",
};

const policyText: IdentityText = {
  glyph: "§",
  serif: "mono",
  registry: "Statute Book · Republic of Terena",
  title: "National Policy",
};

const executiveSurface: ExecutiveSurfaceConfig = {
  clock: {
    kind: "election",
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
  deskKind: "orders",
  deskLabel: "Presidential Desk",
  rosterTitle: "Cabinet",
  heroImage: "/brand/terena-seal.svg",
  heroAlt: "Seal of the Republic of Terena",
};

const commandFlavor: CountryCommandFlavor = {
  glyph: "TR",
  command: "DEFENCE STAFF",
  strip: "◆ RESTRICTED",
  acc: "#c4a35a",
};

export const TER_IDENTITY: CountryIdentity = {
  cabinet: {
    glyph: national.glyph,
    serif: national.serif,
    gov: national.accent,
    govSoft: national.accentSoft,
    g0: national.palette[0],
    g1: national.palette[1],
    g2: national.palette[2],
  },
  commandFlavor,
  displayName: "Republic of Terena",
  national,
  treasuryText,
  executiveText,
  policyText,
  executiveSurface,
  executiveSeal: {
    src: "/brand/terena-seal.svg",
    alt: "Seal of the Republic of Terena",
  },
};
