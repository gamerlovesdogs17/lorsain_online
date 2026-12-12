import { CANON_PARTIES, type CanonParty } from "./parties";

/**
 * Canonical party organizational rules (from terena_parties.json).
 * Parties are not mechanically identical.
 */

export type NominationRuleId =
  | "labour_member_union_rcv"
  | "national_union_closed_rcv"
  | "civic_open_supporter_rcv"
  | "green_transferable_convention"
  | "regional_weighted_delegates"
  | "people_direct_member_ballot"
  | "independent";

export type PartyOrgType = "membership_party" | "independent_aggregate";

export type PartyLeadershipPermission =
  | "appoint_officers"
  | "remove_officers"
  | "nominate_candidates"
  | "issue_party_comms"
  | "set_whip"
  | "call_leadership_election"
  | "manage_branding";

const RULE_META: Record<
  NominationRuleId,
  {
    label: string;
    description: string;
    /** Who may stand in internal leadership contests */
    leadershipElectorate: "members" | "delegates" | "closed_caucus" | "none";
    /** Who may authorize Assembly nominations for this party */
    nominationAuthority: "leader" | "membership_ballot" | "convention" | "self";
  }
> = {
  labour_member_union_rcv: {
    label: "Labour member–union RCV",
    description: "Leadership and nominations via transferable member ballot with union affiliate weight.",
    leadershipElectorate: "members",
    nominationAuthority: "membership_ballot",
  },
  national_union_closed_rcv: {
    label: "National Union closed RCV",
    description: "Closed membership RCV; leadership slate influence remains strong.",
    leadershipElectorate: "members",
    nominationAuthority: "leader",
  },
  civic_open_supporter_rcv: {
    label: "Civic open supporter RCV",
    description: "Open supporter primary for nominations; membership elects leadership.",
    leadershipElectorate: "members",
    nominationAuthority: "membership_ballot",
  },
  green_transferable_convention: {
    label: "Green transferable convention",
    description: "Convention of members with transferable rankings.",
    leadershipElectorate: "delegates",
    nominationAuthority: "convention",
  },
  regional_weighted_delegates: {
    label: "Regional weighted delegates",
    description: "Provincial delegate weights; leadership contests use delegate RCV.",
    leadershipElectorate: "delegates",
    nominationAuthority: "convention",
  },
  people_direct_member_ballot: {
    label: "People’s direct member ballot",
    description: "Direct one-member-one-vote for leadership and nominations.",
    leadershipElectorate: "members",
    nominationAuthority: "membership_ballot",
  },
  independent: {
    label: "Independent (no party)",
    description: "Not a membership party; candidates self-nominate.",
    leadershipElectorate: "none",
    nominationAuthority: "self",
  },
};

/** Role → permissions. Leadership is political authority, not absolute admin over players. */
export const ROLE_PERMISSIONS: Record<string, PartyLeadershipPermission[]> = {
  leader: [
    "appoint_officers",
    "remove_officers",
    "nominate_candidates",
    "issue_party_comms",
    "set_whip",
    "call_leadership_election",
    "manage_branding",
  ],
  deputy: ["issue_party_comms", "nominate_candidates", "manage_branding"],
  whip: ["set_whip", "issue_party_comms"],
  spokesperson: ["issue_party_comms"],
  member: [],
};

export function getNominationRule(party: CanonParty) {
  const id = (party as CanonParty & { nomination_rule_id?: string }).nomination_rule_id as
    | NominationRuleId
    | undefined;
  const ruleId = (id ?? "independent") as NominationRuleId;
  return { ruleId, ...RULE_META[ruleId] };
}

export function getPartyOrgType(party: CanonParty): PartyOrgType {
  const t = (party as CanonParty & { organization_type?: string }).organization_type;
  return t === "independent_aggregate" ? "independent_aggregate" : "membership_party";
}

export function isJoinableParty(canonId: string): boolean {
  const p = CANON_PARTIES.find((x) => x.id === canonId);
  if (!p) return false;
  return getPartyOrgType(p) === "membership_party";
}

export function roleHasPermission(role: string, permission: PartyLeadershipPermission): boolean {
  return (ROLE_PERMISSIONS[role] ?? []).includes(permission);
}

export function leadershipRoles(): string[] {
  return ["leader", "deputy", "whip", "spokesperson", "member"];
}
