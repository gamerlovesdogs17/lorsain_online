import { ObjectId, type Db } from "mongodb";
import { boundSession } from "@/lib/db/sessionDb";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { assertTerenaConstitutionalTarget } from "./constitutionalTarget";
import {
  terenaActingDutyPlan,
  terenaDutyIsSuspended,
  type TerenaDutySuspension,
} from "./rules/actingDuties";

type NativeHolder = { nppId?: ObjectId | null; characterId?: ObjectId | null };
const identityOf = (row: NativeHolder) =>
  row.nppId ? `npp:${row.nppId}` : row.characterId ? `player:${row.characterId}` : null;

export function hasSuspendedTerenaDuties(
  row: NativeHolder & { countryId?: string; terenaDutySuspension?: TerenaDutySuspension }
) {
  return terenaDutyIsSuspended({ ...row, holderIdentity: identityOf(row) });
}

/** The vacancy transaction retains office rows and fences their actual holder identities. */
export async function suspendTerenaActingDuties(
  db: Db,
  input: {
    presidentOfficeId: ObjectId;
    receiptId: string;
    holder: NativeHolder;
    civilDate: string;
    turn: number;
  }
) {
  assertTerenaConstitutionalTarget(db);
  if (!boundSession(db))
    throw new Error("Acting duty suspension requires the native authority transaction");
  const identity = identityOf(input.holder);
  if (!identity) throw new Error("Acting authority requires an identified holder");
  if (!!input.holder.nppId === !!input.holder.characterId)
    throw new Error("Acting holder identity is ambiguous");
  const holder = input.holder.nppId
    ? { nppId: input.holder.nppId }
    : { characterId: input.holder.characterId! };
  const [office, elected, cabinet, person] = await Promise.all([
    electedOfficialsCollection(db).findOne({
      _id: input.presidentOfficeId,
      countryId: "TER",
      officeType: "president",
    }),
    electedOfficialsCollection(db)
      .find(
        { ...holder, officeType: { $ne: "president" } },
        {
          projection: {
            countryId: 1,
            officeType: 1,
            nppId: 1,
            characterId: 1,
            terenaDutySuspension: 1,
          },
        }
      )
      .toArray(),
    cabinetMembersCollection(db)
      .find(holder, {
        projection: {
          countryId: 1,
          positionId: 1,
          nppId: 1,
          characterId: 1,
          terenaDutySuspension: 1,
        },
      })
      .toArray(),
    input.holder.nppId
      ? nppsCollection(db).findOne(
          { _id: input.holder.nppId },
          { projection: { currentOffice: 1, retiredAt: 1 } }
        )
      : charactersCollection(db).findOne(
          { _id: input.holder.characterId! },
          { projection: { currentOffice: 1 } }
        ),
  ]);
  if (!office || !person || office.terenaPresidentialVacancy?.receiptId !== input.receiptId)
    throw new Error("Acting duty suspension requires current native vacancy custody");
  const prior = office.terenaActingService;
  if (prior && !prior.endedAt) {
    if (prior.receiptId === input.receiptId && prior.holderIdentity === identity) return prior;
    throw new Error("Another acting service retains these duties");
  }
  const plan = terenaActingDutyPlan({
    ...input,
    holderIdentity: identity,
    priorOffice: person.currentOffice ?? null,
    duties: [
      ...elected.map((row) => ({
        id: row._id.toHexString(),
        countryId: row.countryId,
        kind: "elected" as const,
        duty: row.officeType,
      })),
      ...cabinet.map((row) => ({
        id: row._id.toHexString(),
        countryId: row.countryId,
        kind: "cabinet" as const,
        duty: row.positionId,
      })),
    ],
  });
  if ([...elected, ...cabinet].some(hasSuspendedTerenaDuties))
    throw new Error("Retained duties already belong to another acting service");
  const suspension = { receiptId: input.receiptId, holderIdentity: identity };
  const [electedWrite, cabinetWrite] = await Promise.all([
    elected.length
      ? electedOfficialsCollection(db).bulkWrite(
          elected.map((row) => ({
            updateOne: {
              filter: { _id: row._id, ...holder },
              update: {
                $set: { terenaDutySuspension: suspension },
                $inc: { directiveRevision: 1 },
              },
            },
          }))
        )
      : { matchedCount: 0 },
    cabinet.length
      ? cabinetMembersCollection(db).bulkWrite(
          cabinet.map((row) => ({
            updateOne: {
              filter: { _id: row._id, ...holder },
              update: {
                $set: { terenaDutySuspension: suspension },
                $inc: { fiscalAuthorityRevision: 1 },
              },
            },
          }))
        )
      : { matchedCount: 0 },
  ]);
  if (electedWrite.matchedCount !== elected.length || cabinetWrite.matchedCount !== cabinet.length)
    throw new Error("Retained office custody changed during acting appointment");
  const claimed = await electedOfficialsCollection(db).updateOne(
    { _id: office._id, "terenaPresidentialVacancy.receiptId": input.receiptId },
    { $set: { terenaActingService: plan }, $inc: { actingAppointmentRevision: 1 } }
  );
  if (claimed.matchedCount !== 1) throw new Error("Acting service custody changed");
  return plan;
}

export async function assertTerenaActingRetention(
  db: Db,
  input: {
    countryId: string;
    acting: boolean;
    receiptId: string;
    holder: NativeHolder;
  }
) {
  assertTerenaConstitutionalTarget(db);
  if (!boundSession(db) || input.countryId !== "TER" || !input.acting)
    throw new Error("Retained duties require transactional Terena acting authority");
  const office = await electedOfficialsCollection(db).findOne(
    {
      countryId: "TER",
      officeType: "president",
      "terenaActingService.receiptId": input.receiptId,
      "terenaActingService.holderIdentity": identityOf(input.holder),
    },
    { projection: { terenaActingService: 1 } }
  );
  if (!office?.terenaActingService || office.terenaActingService.endedAt)
    throw new Error("Acting duty retention lacks its current native receipt");
}

/** Changed ownership is preserved; restoration never recreates an office lost through another transition. */
export async function restoreTerenaActingDuties(db: Db, now: Date) {
  if (!boundSession(db))
    throw new Error("Acting duty restoration requires the native authority transaction");
  const office = await electedOfficialsCollection(db).findOne({
    countryId: "TER",
    officeType: "president",
  });
  const service = office?.terenaActingService;
  if (!service || service.endedAt) return 0;
  assertTerenaConstitutionalTarget(db);
  if (!office.isActing || identityOf(office) !== service.holderIdentity)
    throw new Error("Acting service restoration lost presidential custody");
  const [elected, cabinet] = await Promise.all([
    electedOfficialsCollection(db)
      .find(
        {
          _id: {
            $in: service.retained
              .filter((row) => row.kind === "elected")
              .map((row) => new ObjectId(row.id)),
          },
        },
        {
          projection: {
            countryId: 1,
            officeType: 1,
            nppId: 1,
            characterId: 1,
            terenaDutySuspension: 1,
          },
        }
      )
      .toArray(),
    cabinetMembersCollection(db)
      .find(
        {
          _id: {
            $in: service.retained
              .filter((row) => row.kind === "cabinet")
              .map((row) => new ObjectId(row.id)),
          },
        },
        {
          projection: {
            countryId: 1,
            positionId: 1,
            nppId: 1,
            characterId: 1,
            terenaDutySuspension: 1,
          },
        }
      )
      .toArray(),
  ]);
  const matches = (row: NativeHolder & { terenaDutySuspension?: TerenaDutySuspension }) =>
    identityOf(row) === service.holderIdentity &&
    row.terenaDutySuspension?.receiptId === service.receiptId;
  const retainedElected = elected.filter(matches),
    retainedCabinet = cabinet.filter(matches);
  const writes = await Promise.all([
    retainedElected.length
      ? electedOfficialsCollection(db).bulkWrite(
          retainedElected.map((row) => ({
            updateOne: {
              filter: {
                _id: row._id,
                "terenaDutySuspension.receiptId": service.receiptId,
                ...(office.nppId ? { nppId: office.nppId } : { characterId: office.characterId }),
              },
              update: { $unset: { terenaDutySuspension: "" }, $inc: { directiveRevision: 1 } },
            },
          }))
        )
      : { matchedCount: 0 },
    retainedCabinet.length
      ? cabinetMembersCollection(db).bulkWrite(
          retainedCabinet.map((row) => ({
            updateOne: {
              filter: {
                _id: row._id,
                "terenaDutySuspension.receiptId": service.receiptId,
                ...(office.nppId ? { nppId: office.nppId } : { characterId: office.characterId }),
              },
              update: {
                $unset: { terenaDutySuspension: "" },
                $inc: { fiscalAuthorityRevision: 1 },
              },
            },
          }))
        )
      : { matchedCount: 0 },
  ]);
  const restoredIds = [...retainedElected, ...retainedCabinet].map((row) => row._id.toHexString());
  if (writes.reduce((sum, row) => sum + row.matchedCount, 0) !== restoredIds.length)
    throw new Error("Retained office restoration changed concurrently");
  const priorStillHeld =
    retainedElected.some((row) => row.officeType === service.priorOffice?.type) ||
    (retainedCabinet.length > 0 && !!service.priorOffice?.type.toLowerCase().includes("cabinet"));
  const priorOffice = priorStillHeld
    ? service.priorOffice
    : retainedElected[0]
      ? { type: retainedElected[0].officeType }
      : retainedCabinet[0]
        ? { type: "terCabinet", positionId: retainedCabinet[0].positionId }
        : null;
  const personWrite = office.nppId
    ? await nppsCollection(db).updateOne(
        { _id: office.nppId, "currentOffice.type": "president" },
        { $set: { currentOffice: priorOffice, updatedAt: now } }
      )
    : await charactersCollection(db).updateOne(
        { _id: office.characterId!, "currentOffice.type": "president" },
        { $set: { currentOffice: priorOffice, updatedAt: now } }
      );
  if (personWrite.matchedCount !== 1)
    throw new Error("Acting holder identity changed before restoration");
  const ended = await electedOfficialsCollection(db).updateOne(
    { _id: office._id, "terenaActingService.receiptId": service.receiptId },
    {
      $set: { "terenaActingService.endedAt": now, "terenaActingService.restoredIds": restoredIds },
      $inc: { actingAppointmentRevision: 1 },
    }
  );
  if (ended.matchedCount !== 1) throw new Error("Acting service completion changed concurrently");
  return restoredIds.length;
}
