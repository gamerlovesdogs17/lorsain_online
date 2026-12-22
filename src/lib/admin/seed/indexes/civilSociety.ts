import type { CreateIndexesOptions, Db, IndexSpecification } from "mongodb";
import { ensureIndex } from "./helpers";

const CIVIL_SOCIETY_INDEXES: readonly {
  collection: string;
  key: IndexSpecification;
  options: CreateIndexesOptions & { name: string };
}[] = [
  {
    collection: "civilSocietyOrganizations",
    key: { countryId: 1, canonicalId: 1 },
    options: { name: "civilSocietyOrganizations_country_canonicalId", unique: true },
  },
  {
    collection: "civilSocietyOrganizations",
    key: { countryId: 1, slug: 1 },
    options: { name: "civilSocietyOrganizations_country_slug", unique: true },
  },
  {
    collection: "civilSocietyOrganizations",
    key: { countryId: 1, category: 1, status: 1 },
    options: { name: "civilSocietyOrganizations_country_category_status" },
  },
  {
    collection: "civilSocietyMemberships",
    key: { orgId: 1, memberKind: 1, memberId: 1 },
    options: { name: "civilSocietyMemberships_org_member_unique", unique: true },
  },
  {
    collection: "civilSocietyMemberships",
    key: { memberKind: 1, memberId: 1, status: 1 },
    options: { name: "civilSocietyMemberships_member_status" },
  },
  {
    collection: "civilSocietyAdvocacy",
    key: { orgId: 1, turn: -1 },
    options: { name: "civilSocietyAdvocacy_org_turn" },
  },
  {
    collection: "civilSocietyAdvocacy",
    key: { countryId: 1, targetKind: 1, targetId: 1, active: 1 },
    options: { name: "civilSocietyAdvocacy_target_active" },
  },
  {
    collection: "civilSocietyCivicEvents",
    key: { orgId: 1, createdTurn: -1 },
    options: { name: "civilSocietyCivicEvents_org_created" },
  },
  {
    collection: "civilSocietyCivicEvents",
    key: { countryId: 1, status: 1, startTurn: 1 },
    options: { name: "civilSocietyCivicEvents_country_status_start" },
  },
  {
    collection: "civilSocietyOpinionSnapshots",
    key: { countryId: 1, turn: -1 },
    options: { name: "civilSocietyOpinionSnapshots_country_turn" },
  },
];

export async function seedCivilSocietyIndexes(db: Db, log: (msg: string) => void) {
  for (const { collection, key, options } of CIVIL_SOCIETY_INDEXES) {
    await ensureIndex(db, collection, key, options, log);
  }
}
