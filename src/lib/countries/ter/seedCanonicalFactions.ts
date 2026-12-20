/**
 * Seed the 15 canonical Terena factions (native caucuses) and their opening
 * membership records from the canonical starting figures.
 *
 * Idempotent and additive: safe on a fresh draft world and as a backfill on an
 * existing dev world. Existing caucus/platform edits and gameplay membership
 * changes are preserved; only missing opening records are filled.
 */
import { ObjectId, type Db, type AnyBulkWriteOperation } from "mongodb";
import type { Caucus, CaucusMembership } from "@/lib/db/types/caucus";
import { caucusesCollection } from "@/lib/db/repositories/caucuses";
import { caucusMembershipsCollection } from "@/lib/db/repositories/caucusMemberships";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { normaliseCaucusSlug } from "@/lib/db/caucusLookup";
import { terenaOpeningId } from "./openingIds";
import canonParties from "./data/terena_parties.json";
import {
  canonicalFactionPlatform,
  canonicalPartyPlatform,
  computeOrganizationInfluence,
} from "./politics/rules";

interface OpeningFigure {
  id: string;
  name: string;
  party_id?: string | null;
  faction_id?: string | null;
  roles: Array<{ type: string; faction_id?: string | null }>;
}

function slugForFaction(name: string, partyShort: string): string {
  const base = normaliseCaucusSlug(name);
  return base || `faction-${partyShort.toLowerCase()}`;
}

function figureChairId(figures: readonly OpeningFigure[], factionId: string): string | null {
  const chair = figures.find((figure) =>
    figure.roles.some((role) => role.type === "faction_chair" && role.faction_id === factionId)
  );
  return chair?.id ?? null;
}

export interface SeedCanonicalFactionsResult {
  caucusesInserted: number;
  caucusesPreserved: number;
  partiesUpdated: number;
  membershipsInserted: number;
  nppsAssigned: number;
  chairsAssigned: number;
}

export async function seedCanonicalFactions(
  db: Db,
  options: { now?: Date } = {}
): Promise<SeedCanonicalFactionsResult> {
  const now = options.now ?? new Date();
  if (!Number.isFinite(now.getTime())) throw new Error("Faction seed timestamp must be valid");
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { preset: 1, currentTurn: 1 } }
  );
  if (state?.preset !== "2028-default") {
    throw new Error("Canonical faction seed requires the Terena 2028 draft world");
  }
  const currentTurn =
    Number.isSafeInteger(state.currentTurn) && state.currentTurn >= 0 ? state.currentTurn : 0;
  const startingFigures = (await import("./data/terena_starting_figures.json")).default;
  const FIGURES = startingFigures.figures as OpeningFigure[];

  const parties = await politicalPartiesCollection(db).find({ countryId: "TER" }).toArray();
  const nativePartyByCanonical = new Map<
    string,
    { sequentialId: number; name: string; short: string; color: string; _id: ObjectId }
  >();
  for (const canonical of canonParties.parties) {
    if (canonical.organization_type !== "membership_party") continue;
    const native = parties.find((row) => row.name === canonical.name);
    if (!native) throw new Error(`Missing native party for faction seed: ${canonical.name}`);
    nativePartyByCanonical.set(canonical.id, {
      sequentialId: native.sequentialId,
      name: native.name,
      short: canonical.short,
      color: canonical.color,
      _id: native._id,
    });
  }

  // Backfill canonical party platform fields without overwriting live edits.
  const partyOps: Array<{
    updateOne: { filter: { _id: ObjectId }; update: { $set: Record<string, unknown> } };
  }> = [];
  let partiesUpdated = 0;
  for (const canonical of canonParties.parties) {
    if (canonical.organization_type !== "membership_party") continue;
    const native = nativePartyByCanonical.get(canonical.id)!;
    const doc = parties.find((row) => row._id.equals(native._id))!;
    const set: Record<string, unknown> = {};
    if (!doc.canonicalPartyId) set.canonicalPartyId = canonical.id;
    if (!doc.issuePositions) {
      set.issuePositions = canonicalPartyPlatform(canonical.id);
      set.platformUpdatedAt = now;
      set.platformRevision = 1;
      set.platformUpdatedByCharacterId = null;
      set.platformUpdatedByNppId = null;
    }
    if (Object.keys(set).length > 0) {
      partyOps.push({ updateOne: { filter: { _id: native._id }, update: { $set: set } } });
      partiesUpdated += 1;
    }
  }
  if (partyOps.length > 0) await politicalPartiesCollection(db).bulkWrite(partyOps);

  const canonicalFactionIds = canonParties.parties.flatMap((party) =>
    party.organization_type === "membership_party"
      ? party.factions.map((faction) => ({ faction, party }))
      : []
  );
  const existingCaucuses = await caucusesCollection(db).find({ countryId: "TER" }).toArray();
  const existingByCanonicalId = new Map(
    existingCaucuses
      .filter((caucus) => caucus.canonicalId)
      .map((caucus) => [caucus.canonicalId!, caucus])
  );

  const caucusOps: AnyBulkWriteOperation<Caucus>[] = [];
  const membershipOps: AnyBulkWriteOperation<CaucusMembership>[] = [];
  const nppFactionAssignments = new Map<string, ObjectId>(); // npp hex -> caucus _id
  const chairByCaucus = new Map<string, string>(); // caucus hex -> figure id
  const partyNppTotal = new Map<string, number>();
  let caucusesInserted = 0;
  let caucusesPreserved = 0;
  let membershipsInserted = 0;
  let chairsAssigned = 0;

  // Count canonical NPPs per party for opening calibration influence only.
  for (const figure of FIGURES) {
    if (!figure.party_id || figure.party_id === "PARTY_IND") continue;
    partyNppTotal.set(figure.party_id, (partyNppTotal.get(figure.party_id) ?? 0) + 1);
  }

  // Index existing active NPP faction pointers so backfill never overwrites
  // gameplay moves or creates a second active membership.
  const figureNppIds = FIGURES.filter((figure) => figure.faction_id).map((figure) =>
    terenaOpeningId("npp", figure.id)
  );
  const existingNpps =
    figureNppIds.length > 0
      ? await nppsCollection(db)
          .find(
            { _id: { $in: figureNppIds } },
            { projection: { _id: 1, party: 1, factionId: 1, retiredAt: 1, currentOffice: 1 } }
          )
          .toArray()
      : [];
  const nppById = new Map(existingNpps.map((npp) => [npp._id.toHexString(), npp]));
  const existingMemberships = await caucusMembershipsCollection(db)
    .find(
      { countryId: "TER", memberType: "npp" },
      { projection: { caucusId: 1, memberId: 1, status: 1 } }
    )
    .toArray();
  const activeMembershipByNpp = new Map(
    existingMemberships
      .filter((entry) => entry.status === "active")
      .map((entry) => [entry.memberId.toHexString(), entry])
  );
  const existingMembershipKeys = new Set(
    existingMemberships.map(
      (entry) => `${entry.caucusId.toHexString()}:${entry.memberId.toHexString()}`
    )
  );

  for (const { faction, party } of canonicalFactionIds) {
    const nativeParty = nativePartyByCanonical.get(party.id)!;
    const partyId = String(nativeParty.sequentialId);
    const existing =
      existingByCanonicalId.get(faction.id) ??
      existingCaucuses.find(
        (caucus) =>
          caucus.partyId === partyId && caucus.name === faction.name && !caucus.disbandedAt
      );
    const chairFigureId = figureChairId(FIGURES, faction.id);
    const chairNppId = chairFigureId ? terenaOpeningId("npp", chairFigureId) : null;

    let caucusId: ObjectId;
    if (existing) {
      caucusesPreserved += 1;
      caucusId = existing._id;
      // Fill only missing canonical metadata; never overwrite titles, descriptions,
      // platform edits, or a player chair.
      const set: Record<string, unknown> = {};
      if (!existing.canonicalId) set.canonicalId = faction.id;
      if (existing.canonicalShare == null) set.canonicalShare = faction.share;
      if (!existing.issuePositions) {
        set.issuePositions = canonicalFactionPlatform(faction.id);
        set.platformUpdatedAt = now;
        set.platformRevision = 1;
        set.platformUpdatedByNppId = null;
        set.platformUpdatedByCharacterId = null;
      }
      if (existing.chairNppId === undefined && chairNppId && !existing.chairId) {
        const chairNpp = nppById.get(chairNppId.toHexString());
        if (chairNpp && chairNpp.party === partyId && !chairNpp.retiredAt) {
          set.chairNppId = chairNppId;
        }
      }
      if (Object.keys(set).length > 0) {
        caucusOps.push({
          updateOne: { filter: { _id: existing._id }, update: { $set: set } },
        });
      }
    } else {
      caucusId = terenaOpeningId("caucus", faction.id);
      const preferredSlug = slugForFaction(faction.name, nativeParty.short);
      const slugTaken = existingCaucuses.some(
        (caucus) => caucus.partyId === partyId && caucus.slug === preferredSlug
      );
      const slug = slugTaken
        ? `${preferredSlug}-${nativeParty.short.toLowerCase()}`
        : preferredSlug;
      const chairEligible =
        chairNppId &&
        (() => {
          const chairNpp = nppById.get(chairNppId.toHexString());
          return !!chairNpp && chairNpp.party === partyId && !chairNpp.retiredAt;
        })();
      const doc: Caucus = {
        _id: caucusId,
        slug,
        previousSlugs: [],
        countryId: "TER",
        partyId,
        name: faction.name,
        description: faction.description,
        color: nativeParty.color,
        logoUrl: null,
        ideology: {
          economic: parties.find((row) => row._id.equals(nativeParty._id))?.economicPosition ?? 0,
          social: parties.find((row) => row._id.equals(nativeParty._id))?.socialPosition ?? 0,
        },
        chairId: null,
        chairNppId: chairEligible ? chairNppId : null,
        viceChairId: null,
        canonicalId: faction.id,
        canonicalShare: faction.share,
        organizationInfluence: 0,
        issuePositions: canonicalFactionPlatform(faction.id),
        platformUpdatedAt: now,
        platformUpdatedByCharacterId: null,
        platformUpdatedByNppId: null,
        platformRevision: 1,
        whipMode: "soft",
        treasury: 0,
        taxRate: 0,
        lastElectedTurn: null,
        nextElectionTurn: null,
        termsServed: 0,
        disbandedAt: null,
        createdBy: null,
        createdAt: now,
        updatedAt: now,
      };
      caucusOps.push({
        updateOne: { filter: { _id: caucusId }, update: { $setOnInsert: doc }, upsert: true },
      });
      caucusesInserted += 1;
      if (chairEligible) {
        chairsAssigned += 1;
        chairByCaucus.set(caucusId.toHexString(), chairFigureId!);
      }
    }
    if (existing?.chairNppId && !existing.chairId) {
      const existingChairFigure = FIGURES.find((figure) =>
        terenaOpeningId("npp", figure.id).equals(existing.chairNppId!)
      );
      if (existingChairFigure) chairByCaucus.set(caucusId.toHexString(), existingChairFigure.id);
    }

    const partyFigures = FIGURES.filter(
      (figure) => figure.faction_id === faction.id && figure.party_id === party.id
    );
    for (const figure of partyFigures) {
      const nppId = terenaOpeningId("npp", figure.id);
      const npp = nppById.get(nppId.toHexString());
      // Only assign opening members whose NPP exists and still belongs to this party.
      if (!npp || npp.party !== partyId || npp.retiredAt) continue;
      const active = activeMembershipByNpp.get(nppId.toHexString());
      if (active && !active.caucusId.equals(caucusId)) continue;
      if (npp.factionId && !npp.factionId.equals(caucusId)) continue;

      const isChair = chairByCaucus.get(caucusId.toHexString()) === figure.id;
      const membershipKey = `${caucusId.toHexString()}:${nppId.toHexString()}`;
      if (existingMembershipKeys.has(membershipKey)) {
        // Never recreate a membership that gameplay left or removed; only
        // promote an active canonical chair to the chair role.
        if (isChair) {
          membershipOps.push({
            updateOne: {
              filter: { caucusId, memberType: "npp", memberId: nppId, status: "active" },
              update: { $set: { role: "chair", updatedAt: now } },
            },
          });
        }
        continue;
      }
      membershipsInserted += 1;
      existingMembershipKeys.add(membershipKey);
      membershipOps.push({
        updateOne: {
          filter: { caucusId, memberType: "npp", memberId: nppId },
          update: {
            $setOnInsert: {
              _id: terenaOpeningId("caucus-membership", `${faction.id}:${figure.id}`),
              caucusId,
              countryId: "TER",
              partyId,
              memberType: "npp",
              memberId: nppId,
              role: isChair ? "chair" : "member",
              status: "active",
              invitedAt: null,
              joinedAt: now,
              joinedAtTurn: currentTurn,
              leftAt: null,
              complianceScore: -1,
              createdAt: now,
              updatedAt: now,
            } satisfies CaucusMembership,
          },
          upsert: true,
        },
      });
      if (!npp.factionId) nppFactionAssignments.set(nppId.toHexString(), caucusId);
    }
  }

  if (caucusOps.length > 0) await caucusesCollection(db).bulkWrite(caucusOps);
  if (membershipOps.length > 0) await caucusMembershipsCollection(db).bulkWrite(membershipOps);

  // Stamp factionId only on NPPs that had no faction pointer.
  if (nppFactionAssignments.size > 0) {
    await nppsCollection(db).bulkWrite(
      Array.from(nppFactionAssignments.entries()).map(([nppHex, caucusId]) => ({
        updateOne: {
          filter: { _id: new ObjectId(nppHex), factionId: null },
          update: { $set: { factionId: caucusId, updatedAt: now } },
        },
      }))
    );
  }

  // Refresh derived organizational influence from actual membership.
  const allCanonicalMemberships = await caucusMembershipsCollection(db)
    .find({
      countryId: "TER",
      memberType: "npp",
      status: "active",
      caucusId: {
        $in: canonicalFactionIds.map(
          ({ faction }) =>
            existingByCanonicalId.get(faction.id)?._id ?? terenaOpeningId("caucus", faction.id)
        ),
      },
    })
    .toArray();
  const countByCaucus = new Map<string, number>();
  for (const entry of allCanonicalMemberships) {
    const hex = entry.caucusId.toHexString();
    countByCaucus.set(hex, (countByCaucus.get(hex) ?? 0) + 1);
  }
  const influenceOps: Array<{
    updateOne: { filter: { _id: ObjectId }; update: { $set: Record<string, unknown> } };
  }> = [];
  for (const { faction, party } of canonicalFactionIds) {
    const caucusId =
      existingByCanonicalId.get(faction.id)?._id ?? terenaOpeningId("caucus", faction.id);
    const memberCount = countByCaucus.get(caucusId.toHexString()) ?? 0;
    const partyId = String(nativePartyByCanonical.get(party.id)!.sequentialId);
    const partyMembers = Array.from(nppById.values()).filter((npp) => npp.party === partyId).length;
    const chairHex = chairByCaucus.get(caucusId.toHexString());
    const chairNpp = chairHex ? nppById.get(chairHex) : null;
    const chairIsAssembly =
      !!chairNpp &&
      (chairNpp.currentOffice as { type?: string } | null | undefined)?.type === "terAssembly";
    const influence = computeOrganizationInfluence({
      memberCount,
      partyMemberCount: partyMembers || partyNppTotal.get(party.id) || memberCount,
      canonicalShare: faction.share,
      chairHoldsAssemblySeat: chairIsAssembly,
    });
    influenceOps.push({
      updateOne: {
        filter: { _id: caucusId },
        update: { $set: { organizationInfluence: influence, updatedAt: now } },
      },
    });
  }
  if (influenceOps.length > 0) await caucusesCollection(db).bulkWrite(influenceOps);

  return {
    caucusesInserted,
    caucusesPreserved,
    partiesUpdated,
    membershipsInserted,
    nppsAssigned: nppFactionAssignments.size,
    chairsAssigned,
  };
}
