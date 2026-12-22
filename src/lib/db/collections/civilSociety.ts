import type { Collection, Db } from "mongodb";
import type {
  CivilSocietyAdvocacyRecord,
  CivilSocietyCivicEvent,
  CivilSocietyMembership,
  CivilSocietyOpinionSnapshot,
  CivilSocietyOrganization,
} from "@/lib/db/types/civilSociety";

function collection<T extends object>(db: Db, name: string): Collection<T> {
  return db.collection<T>(name);
}

export function civilSocietyOrganizationsCollection<T extends object = CivilSocietyOrganization>(
  db: Db
): Collection<T> {
  return collection<T>(db, "civilSocietyOrganizations");
}

export function civilSocietyMembershipsCollection<T extends object = CivilSocietyMembership>(
  db: Db
): Collection<T> {
  return collection<T>(db, "civilSocietyMemberships");
}

export function civilSocietyAdvocacyCollection<T extends object = CivilSocietyAdvocacyRecord>(
  db: Db
): Collection<T> {
  return collection<T>(db, "civilSocietyAdvocacy");
}

export function civilSocietyCivicEventsCollection<T extends object = CivilSocietyCivicEvent>(
  db: Db
): Collection<T> {
  return collection<T>(db, "civilSocietyCivicEvents");
}

export function civilSocietyOpinionSnapshotsCollection<
  T extends object = CivilSocietyOpinionSnapshot,
>(db: Db): Collection<T> {
  return collection<T>(db, "civilSocietyOpinionSnapshots");
}
