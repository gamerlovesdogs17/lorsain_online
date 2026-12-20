/**
 * Party politics read model for the party headquarters Platform tab: rule,
 * platform, faction comparison and live internal contest support.
 */
import type { Db } from "mongodb";
import type { PoliticalParty } from "@/lib/db/types/party";
import { caucusesCollection } from "@/lib/db/repositories/caucuses";
import { caucusMembershipsCollection } from "@/lib/db/repositories/caucusMemberships";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import canonParties from "../data/terena_parties.json";
import {
  CANON_ISSUES,
  canonicalPartyPlatform,
  computeOrganizationInfluence,
  platformAgreement,
  terenaPartyRule,
  type PlatformPositions,
  type TerenaPartyRule,
} from "./rules";
import { loadCaucusContests, loadNationalContest, type ContestSnapshot } from "./contests";

export interface PartyFactionComparison {
  id: string;
  slug: string;
  name: string;
  canonicalId: string | null;
  color: string;
  chairName: string | null;
  members: { players: number; npps: number; total: number };
  organizationInfluence: number;
  agreement: number;
  positions: PlatformPositions;
  platformRevision: number;
}

export interface PartyActivityItem {
  id: string;
  turn: number;
  actorName: string;
  kind: string;
  summary: string;
}

export interface PartyPoliticsSnapshot {
  partyId: string;
  canonicalId: string | null;
  name: string;
  abbreviation: string;
  color: string;
  rule: TerenaPartyRule | null;
  positions: PlatformPositions;
  platformUpdatedAt: string | null;
  platformUpdatedByName: string | null;
  platformRevision: number;
  viewerCanEdit: boolean;
  editAuthorityLabel: string | null;
  factions: PartyFactionComparison[];
  nationalContest: ContestSnapshot | null;
  caucusContests: ContestSnapshot[];
  recentActivity: PartyActivityItem[];
  issues: typeof CANON_ISSUES;
}

export async function loadPartyPolitics(
  db: Db,
  party: PoliticalParty,
  viewerCharacterId: string | null
): Promise<PartyPoliticsSnapshot> {
  const canonical = canonParties.parties.find(
    (row) => row.id === party.canonicalPartyId || row.name === party.name
  );
  const canonicalId = canonical?.id ?? party.canonicalPartyId ?? null;
  const rule = canonicalId ? terenaPartyRule(canonicalId) : terenaPartyRule(party.abbreviation);
  const positions =
    party.issuePositions ?? (canonicalId ? canonicalPartyPlatform(canonicalId) : {});
  const partyId = String(party.sequentialId);

  const [
    caucuses,
    memberships,
    activeNpps,
    activePlayers,
    updaterChar,
    contests,
    nationalContest,
    activeProfiles,
  ] = await Promise.all([
    caucusesCollection(db)
      .find({ countryId: "TER", partyId, disbandedAt: null })
      .sort({ name: 1 })
      .toArray(),
    caucusMembershipsCollection(db).find({ countryId: "TER", partyId, status: "active" }).toArray(),
    nppsCollection(db)
      .find({ countryId: "TER", party: partyId, retiredAt: null }, { projection: { _id: 1 } })
      .toArray(),
    charactersCollection(db)
      .find({ countryId: "TER", party: partyId }, { projection: { _id: 1 } })
      .toArray(),
    party.platformUpdatedByCharacterId
      ? charactersCollection(db).findOne(
          { _id: party.platformUpdatedByCharacterId },
          { projection: { name: 1 } }
        )
      : Promise.resolve(null),
    loadCaucusContests(db, partyId),
    loadNationalContest(db, partyId),
    nppsCollection(db)
      .find(
        {
          countryId: "TER",
          party: partyId,
          retiredAt: null,
          "politicalProfile.recentActivities.0": { $exists: true },
        },
        { projection: { name: 1, politicalProfile: 1 } }
      )
      .sort({ "politicalProfile.lastPoliticalActionTurn": -1 })
      .limit(40)
      .toArray(),
  ]);
  const recentActivity: PartyActivityItem[] = activeProfiles
    .flatMap((npp) =>
      (npp.politicalProfile?.recentActivities ?? []).map((entry, index) => ({
        id: `${npp._id.toString()}-${entry.turn}-${entry.kind}-${index}`,
        turn: entry.turn,
        actorName: npp.name,
        kind: entry.kind,
        summary: entry.summary,
      }))
    )
    .sort((a, b) => b.turn - a.turn || a.actorName.localeCompare(b.actorName))
    .slice(0, 10);
  const nppIds = activeNpps.map((npp) => npp._id);
  const activeNppMemberships = nppIds.length
    ? await caucusMembershipsCollection(db)
        .find(
          {
            caucusId: { $in: caucuses.map((caucus) => caucus._id) },
            memberType: "npp",
            status: "active",
            memberId: { $in: nppIds },
          },
          { projection: { caucusId: 1 } }
        )
        .toArray()
    : [];
  const nppCountByCaucus = new Map<string, number>();
  for (const membership of activeNppMemberships) {
    const key = membership.caucusId.toString();
    nppCountByCaucus.set(key, (nppCountByCaucus.get(key) ?? 0) + 1);
  }
  const playerCountByCaucus = new Map<string, number>();
  for (const membership of memberships) {
    if (membership.memberType !== "character") continue;
    const key = membership.caucusId.toString();
    playerCountByCaucus.set(key, (playerCountByCaucus.get(key) ?? 0) + 1);
  }
  const chairCharIds = caucuses
    .map((caucus) => caucus.chairId)
    .filter((id): id is NonNullable<typeof id> => !!id);
  const chairNppIds = caucuses
    .map((caucus) => caucus.chairNppId)
    .filter((id): id is NonNullable<typeof id> => !!id);
  const [chairChars, chairNpps] = await Promise.all([
    chairCharIds.length
      ? charactersCollection(db)
          .find({ _id: { $in: chairCharIds } }, { projection: { name: 1, currentOffice: 1 } })
          .toArray()
      : [],
    chairNppIds.length
      ? nppsCollection(db)
          .find({ _id: { $in: chairNppIds } }, { projection: { name: 1, currentOffice: 1 } })
          .toArray()
      : [],
  ]);
  const charNames = new Map(chairChars.map((row) => [row._id.toString(), row.name]));
  const nppNames = new Map(chairNpps.map((row) => [row._id.toString(), row.name]));
  const officeType = (office: unknown) => {
    if (!office) return null;
    if (typeof office === "string") return office;
    return typeof office === "object" && "type" in office
      ? String((office as { type?: unknown }).type ?? "")
      : null;
  };
  const chairCharOffice = new Map(
    chairChars.map((row) => [row._id.toString(), officeType(row.currentOffice)])
  );
  const chairNppOffice = new Map(
    chairNpps.map((row) => [row._id.toString(), officeType(row.currentOffice)])
  );
  const partyMemberTotal = activeNpps.length + activePlayers.length;

  const factions: PartyFactionComparison[] = caucuses.map((caucus) => {
    const npps = nppCountByCaucus.get(caucus._id.toString()) ?? 0;
    const players = playerCountByCaucus.get(caucus._id.toString()) ?? 0;
    const total = npps + players;
    const chairOffice = caucus.chairId
      ? chairCharOffice.get(caucus.chairId.toString())
      : caucus.chairNppId
        ? chairNppOffice.get(caucus.chairNppId.toString())
        : null;
    const influence = computeOrganizationInfluence({
      memberCount: total,
      partyMemberCount: partyMemberTotal || total,
      canonicalShare: caucus.canonicalShare,
      chairHoldsPartyOffice: !!caucus.chairId || !!caucus.chairNppId,
      chairHoldsAssemblySeat: chairOffice === "terAssembly",
    });
    const factionPositions =
      caucus.issuePositions ??
      (caucus.canonicalId
        ? (party.issuePositions ?? canonicalPartyPlatform(canonicalId ?? ""))
        : positions);
    return {
      id: caucus._id.toString(),
      slug: caucus.slug,
      name: caucus.name,
      canonicalId: caucus.canonicalId ?? null,
      color: caucus.color,
      chairName: caucus.chairId
        ? (charNames.get(caucus.chairId.toString()) ?? "Unknown")
        : caucus.chairNppId
          ? (nppNames.get(caucus.chairNppId.toString()) ?? null)
          : null,
      members: { players, npps, total },
      organizationInfluence: influence,
      agreement: platformAgreement(factionPositions, positions),
      positions: factionPositions,
      platformRevision: caucus.platformRevision ?? 0,
    };
  });

  const isChair = !!viewerCharacterId && party.chairId?.toString() === viewerCharacterId;
  const isActingChair =
    !!viewerCharacterId && !party.chairId && party.viceChairId?.toString() === viewerCharacterId;
  return {
    partyId,
    canonicalId,
    name: party.name,
    abbreviation: party.abbreviation,
    color: party.color,
    rule,
    positions,
    platformUpdatedAt: party.platformUpdatedAt?.toISOString() ?? null,
    platformUpdatedByName: updaterChar?.name ?? null,
    platformRevision: party.platformRevision ?? 0,
    viewerCanEdit: isChair || isActingChair,
    editAuthorityLabel: isChair ? "Party chair" : isActingChair ? "Acting party chair" : null,
    factions,
    nationalContest,
    caucusContests: contests,
    recentActivity,
    issues: CANON_ISSUES,
  };
}
