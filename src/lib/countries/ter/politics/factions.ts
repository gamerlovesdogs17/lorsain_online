/**
 * Terena faction directory and detail read models. Factions are native caucus
 * documents with canonical metadata; this layer only resolves names, counts,
 * influence and platform comparison for the interface.
 */
import { ObjectId, type Db } from "mongodb";
import { caucusesCollection } from "@/lib/db/repositories/caucuses";
import { caucusMembershipsCollection } from "@/lib/db/repositories/caucusMemberships";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import canonParties from "../data/terena_parties.json";
import {
  CANON_ISSUES,
  canonicalFactionPlatform,
  canonicalPartyPlatform,
  computeOrganizationInfluence,
  platformAgreement,
  terenaPartyRule,
  type PlatformPositions,
  type TerenaPartyRule,
} from "./rules";
import { loadCaucusContests, loadNationalContest, type ContestSnapshot } from "./contests";

export interface FactionChairInfo {
  name: string | null;
  characterId: string | null;
  nppId: string | null;
  isNpp: boolean;
  avatarUrl: string | null;
}

export interface FactionPartyInfo {
  canonicalId: string;
  sequentialId: string;
  name: string;
  abbreviation: string;
  color: string;
  rule: TerenaPartyRule | null;
  positions: PlatformPositions;
  platformUpdatedAt: string | null;
  platformRevision: number;
}

export interface FactionSummary {
  id: string;
  canonicalId: string | null;
  slug: string;
  name: string;
  description: string;
  color: string;
  party: FactionPartyInfo;
  canonicalShare: number | null;
  actualShare: number;
  members: { players: number; npps: number; total: number };
  partyNppTotal: number;
  organizationInfluence: number;
  chair: FactionChairInfo;
  positions: PlatformPositions;
  platformUpdatedAt: string | null;
  platformRevision: number;
  agreementWithParty: number;
}

export interface FactionDirectory {
  parties: FactionPartyInfo[];
  factions: FactionSummary[];
  issues: typeof CANON_ISSUES;
}

export interface FactionMemberPreview {
  name: string;
  isNpp: boolean;
  role: string;
  office: string | null;
  influence: number | null;
}

export interface FactionDetail extends FactionSummary {
  viewer: {
    characterId: string | null;
    partyId: string | null;
    isInParty: boolean;
    isMember: boolean;
    isPartyChair: boolean;
    isChair: boolean;
    canJoin: boolean;
    canLeave: boolean;
    canEditPlatform: boolean;
    editAuthorityLabel: string | null;
  };
  notableMembers: FactionMemberPreview[];
  contests: ContestSnapshot[];
  nationalContest: ContestSnapshot | null;
}

async function loadCore(db: Db) {
  const [parties, caucuses, memberships, activeNppParties, activePlayers] = await Promise.all([
    politicalPartiesCollection(db).find({ countryId: "TER" }).toArray(),
    caucusesCollection(db).find({ countryId: "TER", disbandedAt: null }).toArray(),
    caucusMembershipsCollection(db)
      .find(
        { countryId: "TER", status: "active" },
        { projection: { caucusId: 1, memberId: 1, memberType: 1, role: 1 } }
      )
      .toArray(),
    nppsCollection(db)
      .find({ countryId: "TER", retiredAt: null }, { projection: { party: 1 } })
      .toArray(),
    charactersCollection(db)
      .find({ countryId: "TER" }, { projection: { party: 1 } })
      .toArray(),
  ]);

  const partyNppTotalBySeq = new Map<string, number>();
  for (const npp of activeNppParties) {
    partyNppTotalBySeq.set(npp.party, (partyNppTotalBySeq.get(npp.party) ?? 0) + 1);
  }
  const partyPlayerTotalBySeq = new Map<string, number>();
  for (const player of activePlayers) {
    partyPlayerTotalBySeq.set(player.party, (partyPlayerTotalBySeq.get(player.party) ?? 0) + 1);
  }

  const partyInfoBySeq = new Map<string, FactionPartyInfo>();
  for (const party of parties) {
    const canonical = canonParties.parties.find(
      (row) => row.id === party.canonicalPartyId || row.name === party.name
    );
    if (!canonical || canonical.organization_type !== "membership_party") continue;
    const positions = party.issuePositions ?? canonicalPartyPlatform(canonical.id);
    partyInfoBySeq.set(String(party.sequentialId), {
      canonicalId: canonical.id,
      sequentialId: String(party.sequentialId),
      name: party.name,
      abbreviation: canonical.short,
      color: canonical.color,
      rule: terenaPartyRule(canonical.id),
      positions,
      platformUpdatedAt: party.platformUpdatedAt?.toISOString() ?? null,
      platformRevision: party.platformRevision ?? 0,
    });
  }

  const countsByCaucus = new Map<
    string,
    { players: number; npps: number; characterIds: string[] }
  >();
  for (const membership of memberships) {
    const key = membership.caucusId.toString();
    const entry = countsByCaucus.get(key) ?? { players: 0, npps: 0, characterIds: [] };
    if (membership.memberType === "character") {
      entry.players += 1;
      entry.characterIds.push(membership.memberId.toString());
    } else {
      entry.npps += 1;
    }
    countsByCaucus.set(key, entry);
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
          .find(
            { _id: { $in: chairCharIds } },
            { projection: { name: 1, currentOffice: 1, avatarUrl: 1 } }
          )
          .toArray()
      : [],
    chairNppIds.length
      ? nppsCollection(db)
          .find(
            { _id: { $in: chairNppIds } },
            { projection: { name: 1, currentOffice: 1, avatarUrl: 1 } }
          )
          .toArray()
      : [],
  ]);
  const charNames = new Map(chairChars.map((row) => [row._id.toString(), row.name]));
  const nppNames = new Map(chairNpps.map((row) => [row._id.toString(), row.name]));
  const charAvatars = new Map(chairChars.map((row) => [row._id.toString(), row.avatarUrl ?? null]));
  const nppAvatars = new Map(chairNpps.map((row) => [row._id.toString(), row.avatarUrl ?? null]));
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

  const factions: FactionSummary[] = [];
  for (const caucus of caucuses) {
    const party = partyInfoBySeq.get(caucus.partyId);
    if (!party) continue;
    const counts = countsByCaucus.get(caucus._id.toString()) ?? {
      players: 0,
      npps: 0,
      characterIds: [],
    };
    const total = counts.players + counts.npps;
    const partyNppTotal = partyNppTotalBySeq.get(caucus.partyId) ?? 0;
    const partyPlayerTotal = partyPlayerTotalBySeq.get(caucus.partyId) ?? 0;
    const partyMemberTotal = partyNppTotal + partyPlayerTotal;
    const actualShare =
      partyMemberTotal > 0 ? Math.round((total / partyMemberTotal) * 1000) / 1000 : 0;
    const positions =
      caucus.issuePositions ??
      (caucus.canonicalId ? canonicalFactionPlatform(caucus.canonicalId) : party.positions);
    const chairOffice = caucus.chairId
      ? chairCharOffice.get(caucus.chairId.toString())
      : caucus.chairNppId
        ? chairNppOffice.get(caucus.chairNppId.toString())
        : null;
    const chairIsAssembly = chairOffice === "terAssembly";
    const chair: FactionChairInfo = caucus.chairId
      ? {
          name: charNames.get(caucus.chairId.toString()) ?? "Unknown",
          characterId: caucus.chairId.toString(),
          nppId: null,
          isNpp: false,
          avatarUrl: charAvatars.get(caucus.chairId.toString()) ?? null,
        }
      : caucus.chairNppId
        ? {
            name: nppNames.get(caucus.chairNppId.toString()) ?? null,
            characterId: null,
            nppId: caucus.chairNppId.toString(),
            isNpp: true,
            avatarUrl: nppAvatars.get(caucus.chairNppId.toString()) ?? null,
          }
        : { name: null, characterId: null, nppId: null, isNpp: false, avatarUrl: null };
    const influence = computeOrganizationInfluence({
      memberCount: total,
      partyMemberCount: partyMemberTotal || total,
      canonicalShare: caucus.canonicalShare,
      chairHoldsPartyOffice: !!caucus.chairId || !!caucus.chairNppId,
      chairHoldsAssemblySeat: chairIsAssembly,
    });
    factions.push({
      id: caucus._id.toString(),
      canonicalId: caucus.canonicalId ?? null,
      slug: caucus.slug,
      name: caucus.name,
      description: caucus.description,
      color: caucus.color,
      party,
      canonicalShare: caucus.canonicalShare ?? null,
      actualShare,
      members: { players: counts.players, npps: counts.npps, total },
      partyNppTotal,
      organizationInfluence: influence,
      chair,
      positions,
      platformUpdatedAt: caucus.platformUpdatedAt?.toISOString() ?? null,
      platformRevision: caucus.platformRevision ?? 0,
      agreementWithParty: platformAgreement(positions, party.positions),
    });
  }

  const canonicalOrder = new Map<string, number>();
  let order = 0;
  for (const party of canonParties.parties) {
    if (party.organization_type !== "membership_party") continue;
    for (const faction of party.factions) {
      canonicalOrder.set(faction.id, order++);
    }
  }
  factions.sort(
    (a, b) =>
      (canonicalOrder.get(a.canonicalId ?? "") ?? 999) -
        (canonicalOrder.get(b.canonicalId ?? "") ?? 999) || a.name.localeCompare(b.name)
  );

  return {
    parties: Array.from(partyInfoBySeq.values()),
    factions,
    countsByCaucus,
  };
}

export async function loadTerenaFactions(db: Db): Promise<FactionDirectory> {
  const core = await loadCore(db);
  return { parties: core.parties, factions: core.factions, issues: CANON_ISSUES };
}

export async function loadTerenaFaction(
  db: Db,
  slugOrId: string,
  viewerCharacterId: string | null
): Promise<FactionDetail | null> {
  const [core, viewer] = await Promise.all([
    loadCore(db),
    viewerCharacterId && ObjectId.isValid(viewerCharacterId)
      ? charactersCollection(db).findOne(
          { _id: new ObjectId(viewerCharacterId) },
          { projection: { _id: 1, party: 1, factionId: 1, countryId: 1 } }
        )
      : Promise.resolve(null),
  ]);
  const faction =
    core.factions.find(
      (entry) => entry.slug === slugOrId || entry.canonicalId === slugOrId || entry.id === slugOrId
    ) ?? null;
  if (!faction) return null;

  const counts = core.countsByCaucus.get(faction.id) ?? {
    players: 0,
    npps: 0,
    characterIds: [],
  };
  const caucusDoc = await caucusesCollection(db).findOne({
    _id: ObjectId.createFromHexString(faction.id),
  });
  const partyDoc = await politicalPartiesCollection(db).findOne({
    countryId: "TER",
    sequentialId: Number(faction.party.sequentialId),
  });
  const memberships = await caucusMembershipsCollection(db)
    .find({ caucusId: caucusDoc?._id, status: "active" })
    .toArray();
  const nppMemberIds = memberships
    .filter((membership) => membership.memberType === "npp")
    .map((membership) => membership.memberId);
  const charMemberIds = memberships
    .filter((membership) => membership.memberType === "character")
    .map((membership) => membership.memberId);
  const [nppMembers, charMembers] = await Promise.all([
    nppMemberIds.length
      ? nppsCollection(db)
          .find(
            { _id: { $in: nppMemberIds }, retiredAt: null },
            { projection: { name: 1, currentOffice: 1, politicalInfluence: 1 } }
          )
          .toArray()
      : [],
    charMemberIds.length
      ? charactersCollection(db)
          .find({ _id: { $in: charMemberIds } }, { projection: { name: 1 } })
          .toArray()
      : [],
  ]);
  const charNameById = new Map(
    charMembers.map((character) => [character._id.toString(), character.name])
  );
  const roleByMember = new Map(
    memberships.map((membership) => [
      `${membership.memberType}:${membership.memberId}`,
      membership.role,
    ])
  );

  const notableMembers: FactionMemberPreview[] = [
    ...(faction.chair.characterId && charNameById.has(faction.chair.characterId)
      ? [
          {
            name: charNameById.get(faction.chair.characterId)!,
            isNpp: false,
            role: "chair",
            office: null,
            influence: null,
          },
        ]
      : []),
    ...charMembers
      .filter((character) => character._id.toString() !== faction.chair.characterId)
      .map((character) => ({
        name: character.name,
        isNpp: false,
        role: roleByMember.get(`character:${character._id}`) ?? "member",
        office: null,
        influence: null,
      })),
    ...nppMembers
      .map((npp) => {
        const office =
          typeof npp.currentOffice === "string"
            ? npp.currentOffice
            : npp.currentOffice && typeof npp.currentOffice === "object"
              ? ((npp.currentOffice as { type?: string }).type ?? null)
              : null;
        return {
          name: npp.name,
          isNpp: true,
          role:
            npp._id.toString() === faction.chair.nppId
              ? "chair"
              : (roleByMember.get(`npp:${npp._id}`) ?? "member"),
          office,
          influence: npp.politicalInfluence ?? null,
        };
      })
      .sort(
        (a, b) =>
          (b.role === "chair" ? 1 : 0) - (a.role === "chair" ? 1 : 0) ||
          (b.influence ?? 0) - (a.influence ?? 0) ||
          a.name.localeCompare(b.name)
      ),
  ].slice(0, 16);

  const viewerIsCharacterId = viewer?._id.toString() ?? null;
  const viewerPartyId = viewer?.party ?? null;
  const isInParty = viewerPartyId === faction.party.sequentialId;
  const isMember = !!viewerIsCharacterId && counts.characterIds.includes(viewerIsCharacterId);
  const isPartyChair =
    !!viewerIsCharacterId && partyDoc?.chairId?.toString() === viewerIsCharacterId;
  const isActingPartyChair =
    !!viewerIsCharacterId &&
    !partyDoc?.chairId &&
    partyDoc?.viceChairId?.toString() === viewerIsCharacterId;
  const isChair = !!viewerIsCharacterId && caucusDoc?.chairId?.toString() === viewerIsCharacterId;
  const canEditPlatform = isChair || isPartyChair || isActingPartyChair;
  const [contests, nationalContest] = await Promise.all([
    loadCaucusContests(db, faction.party.sequentialId, {
      _id: ObjectId.createFromHexString(faction.id),
    }),
    loadNationalContest(db, faction.party.sequentialId),
  ]);

  return {
    ...faction,
    chair: caucusDoc?.chairId
      ? {
          name: charNameById.get(caucusDoc.chairId.toString()) ?? faction.chair.name,
          characterId: caucusDoc.chairId.toString(),
          nppId: null,
          isNpp: false,
          avatarUrl: faction.chair.avatarUrl ?? null,
        }
      : faction.chair,
    viewer: {
      characterId: viewerIsCharacterId,
      partyId: viewerPartyId,
      isInParty,
      isMember,
      isPartyChair,
      isChair,
      canJoin: !!viewerIsCharacterId && isInParty && !isMember && !viewer?.factionId,
      canLeave: isMember && !isChair,
      canEditPlatform,
      editAuthorityLabel: isChair
        ? "Faction chair"
        : isPartyChair
          ? "Party chair"
          : isActingPartyChair
            ? "Acting party chair"
            : null,
    },
    notableMembers,
    contests,
    nationalContest,
  };
}
