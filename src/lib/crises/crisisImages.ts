import type { CrisisKind } from "@/lib/crises/rules/boardView";

/** Local deterministic SVG illustrations for crisis cards. */
export const CRISIS_IMAGE_KEYS = [
  "wildfire",
  "flood",
  "earthquake",
  "hurricane",
  "tornado",
  "tsunami",
  "volcano",
  "drought",
  "winter",
  "heat",
  "landslide",
  "avalanche",
  "dust",
  "hail",
  "bank",
  "markets",
  "recession",
  "prices",
  "shortage",
  "port",
  "shipping",
  "strike",
  "protest",
  "war",
  "cyber",
  "power",
  "blackout",
  "nuclear",
  "refugees",
  "pandemic",
  "hospital",
  "government",
  "coup",
  "industrial",
  "bridge",
  "water",
  "pest",
  "housing",
  "solar",
  "orbit",
  "automation",
  "computing",
  "globe",
] as const;

export type CrisisImageKey = (typeof CRISIS_IMAGE_KEYS)[number];

/** First match wins, so the specific rules sit above the broad ones. */
const RULES: ReadonlyArray<readonly [RegExp, CrisisImageKey]> = [
  [/wildfire|megafire|forest fire|fire season/, "wildfire"],
  [/chip fab fire|industrial accident|refinery|plant fire|explosion/, "industrial"],
  [/tsunami/, "tsunami"],
  [/storm surge|king tide|coastal storm/, "flood"],
  [/flood/, "flood"],
  [/earthquake|quake/, "earthquake"],
  [/hurricane|cyclone|typhoon/, "hurricane"],
  [/tornado/, "tornado"],
  [/volcan/, "volcano"],
  [/solar storm|geomagnetic/, "solar"],
  [/orbital|orbit|satellite/, "orbit"],
  [/winter storm|blizzard|ice storm/, "winter"],
  [/avalanche/, "avalanche"],
  [/landslide|mudslide/, "landslide"],
  [/dust storm/, "dust"],
  [/hail/, "hail"],
  [/\bheat/, "heat"],
  [/aquifer|water crisis|water rationing|municipal water/, "water"],
  [/drought|famine/, "drought"],
  [/blight|crop|harvest|food/, "drought"],
  [/pest|beetle|infestation/, "pest"],
  [/pandemic|epidemic|outbreak of|virus|disease/, "pandemic"],
  [/hospital|health system/, "hospital"],
  [/nuclear/, "nuclear"],
  [/bridge/, "bridge"],
  [/grid|blackout|power outage/, "blackout"],
  [/energy|power/, "power"],
  [/cyber|hack|ransom|data breach/, "cyber"],
  [/disinformation|synthetic media|ai model/, "computing"],
  [/automation|robotic|autonomous|logistics stall/, "automation"],
  [/refugee|displac/, "refugees"],
  [/bank run|banking|bank failure|lender run|run on/, "bank"],
  [/housing|property/, "housing"],
  [/shortage|panic buying|supply/, "shortage"],
  [/stock|market|bubble|tech|currency|crash|panic|financial/, "markets"],
  [/inflation|price/, "prices"],
  [/trade war|tariff|shipping|embargo/, "shipping"],
  [/strike|lockout|walkout|labor|labour|union/, "strike"],
  [/\bport\b|\bdock|longshore/, "port"],
  [/protest|riot|unrest|march|campus|backlash|reform movement/, "protest"],
  [/coup|junta/, "coup"],
  [/war|vietnam|invasion|conflict|civil defense|bombing|missile/, "war"],
  [/debt|default|pension|insurance|recession|unemployment|layoff/, "recession"],
  [/scandal|election|parliament|ceiling|government|accord|treaty|pact/, "government"],
];

const KIND_FALLBACK: Record<CrisisKind, CrisisImageKey> = {
  war: "war",
  disaster: "flood",
  economic: "markets",
  political: "government",
  opportunity: "globe",
};

export interface CrisisImageSubject {
  name: string;
  kind: CrisisKind;
  templateKey?: string | null;
}

export function crisisImageKey(subject: CrisisImageSubject): CrisisImageKey {
  const haystack = `${subject.templateKey ?? ""} ${subject.name}`.toLowerCase().replace(/_/g, " ");
  if (subject.kind === "opportunity") return "globe";
  for (const [pattern, key] of RULES) {
    if (pattern.test(haystack)) return key;
  }
  return KIND_FALLBACK[subject.kind];
}

/** Local illustration path for a crisis card. */
export function crisisImageUrl(subject: CrisisImageSubject, _width = 640): string {
  return `/crises/${crisisImageKey(subject)}.svg`;
}
