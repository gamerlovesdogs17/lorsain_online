export type PartySectionId =
  | "overview"
  | "leadership"
  | "platform"
  | "elections"
  | "caucuses"
  | "members"
  | "management";

export const PARTY_SECTIONS: Array<{ id: PartySectionId; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "leadership", label: "Leadership" },
  { id: "platform", label: "Platform" },
  { id: "elections", label: "Elections" },
  { id: "caucuses", label: "Caucuses" },
  { id: "members", label: "Members" },
  { id: "management", label: "Management" },
];

export function parsePartySection(raw: string | string[] | undefined): PartySectionId {
  const v = Array.isArray(raw) ? raw[0] : raw;
  const allowed = PARTY_SECTIONS.map((s) => s.id);
  if (v && (allowed as string[]).includes(v)) return v as PartySectionId;
  return "overview";
}
