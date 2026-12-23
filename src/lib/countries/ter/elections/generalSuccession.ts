import { type Db, type ObjectId } from "mongodb";
import { boundSession } from "@/lib/db/sessionDb";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { seatPresidentialExecutive } from "@/lib/elections/resolution/presidentExecutiveSeating";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import { assertTerenaConstitutionalTarget } from "../constitutionalTarget";
import { hasSuspendedTerenaDuties, suspendTerenaActingDuties } from "../actingDuties";
import { terenaActingSuccessor, terenaVacancyCalendar } from "../rules/constitution";
import type { TerenaPresidentialVacancy } from "../rules/presidentialElection";
import { scheduleTerenaSpecialPresidentialElection } from "./specialPresidentialElection";

/** The native vacancy transaction owns appointment; no election or candidacy is manufactured. */
export async function appointTerenaGeneralSuccessor(
  db: Db,
  office: ElectedOfficial,
  vacancy: TerenaPresidentialVacancy,
  now: Date
) {
  assertTerenaConstitutionalTarget(db);
  if (!boundSession(db))
    throw new Error("General succession host requires the native vacancy transaction");
  if (office.isActing) {
    const restored = await electedOfficialsCollection(db).findOne({
      _id: office._id,
      "terenaPresidentialVacancy.receiptId": vacancy.receiptId,
      "terenaActingService.receiptId": office.terenaActingService?.receiptId,
      "terenaActingService.endedAt": { $exists: true },
    });
    if (!vacancy.origin || !restored)
      throw new Error("Acting replacement requires restored native vacancy custody");
  }
  const originDate = vacancy.origin?.civilDate ?? vacancy.civilDate;
  const calendar = terenaVacancyCalendar(originDate);
  if (calendar.specialRequired) {
    await scheduleTerenaSpecialPresidentialElection(db, {
      office,
      cause: vacancy.cause,
      civilDate: originDate,
      turn: vacancy.origin?.turn ?? vacancy.turn,
      originReceiptId: vacancy.origin?.receiptId ?? vacancy.receiptId,
      now,
    });
  }
  if (office.termEnds?.toISOString().slice(0, 10) !== calendar.regularAssumption)
    throw new Error("General succession host cannot change the constitutional term calendar");
  const [speakers, ministers] = await Promise.all([
    electedOfficialsCollection(db).find({ countryId: "TER", officeType: "speaker" }).toArray(),
    cabinetMembersCollection(db)
      .find({
        countryId: "TER",
        positionId: {
          $in: ["minister_of_justice", "minister_of_finance", "minister_of_foreign_affairs"],
        },
      })
      .toArray(),
  ]);
  const rows = [
    ...speakers.map((row) => ({ row, key: "OFFICE_SPEAKER" })),
    ...ministers.map((row) => ({
      row,
      key: (
        {
          minister_of_justice: "OFFICE_MINISTER_JUSTICE",
          minister_of_finance: "OFFICE_MINISTER_FINANCE",
          minister_of_foreign_affairs: "OFFICE_MINISTER_FOREIGN",
        } as Record<string, string>
      )[row.positionId],
    })),
  ];
  if (new Set(rows.map(({ key }) => key)).size !== rows.length)
    throw new Error("General succession host found ambiguous native office custody");
  const [npps, players, mandates] = await Promise.all([
    nppsCollection(db)
      .find(
        {
          _id: { $in: rows.flatMap(({ row }) => (row.nppId ? [row.nppId] : [])) },
          countryId: "TER",
          retiredAt: null,
        },
        { projection: { name: 1, party: 1 } }
      )
      .toArray(),
    charactersCollection(db)
      .find(
        {
          _id: { $in: rows.flatMap(({ row }) => (row.characterId ? [row.characterId] : [])) },
          countryId: "TER",
        },
        { projection: { name: 1, party: 1 } }
      )
      .toArray(),
    electedOfficialsCollection(db)
      .find(
        { countryId: "TER", officeType: "terAssembly", seatsHeld: { $gt: 0 } },
        { projection: { nppId: 1, characterId: 1, countryId: 1, terenaDutySuspension: 1 } }
      )
      .toArray(),
  ]);
  const identities = new Map<
    string,
    { name: string; party?: string; nppId?: ObjectId; characterId: ObjectId; isNPP: boolean }
  >([
    ...npps.map(
      (row) =>
        [`npp:${row._id}`, { ...row, nppId: row._id, characterId: row._id, isNPP: true }] as const
    ),
    ...players.map(
      (row) =>
        [
          `player:${row._id}`,
          { ...row, nppId: undefined, characterId: row._id, isNPP: false },
        ] as const
    ),
  ]);
  const identityOf = (row: { nppId?: unknown; characterId?: unknown }) =>
    row.nppId ? `npp:${row.nppId}` : row.characterId ? `player:${row.characterId}` : null;
  const holders = Object.fromEntries(
    rows.map(({ row, key }) => {
      const id = identityOf(row);
      const available =
        id &&
        identities.has(id) &&
        id !== vacancy.vacatedHolder &&
        !hasSuspendedTerenaDuties(row) &&
        (key !== "OFFICE_SPEAKER" ||
          mandates.some(
            (mandate) => identityOf(mandate) === id && !hasSuspendedTerenaDuties(mandate)
          ));
      return [key, available ? id : null];
    })
  );
  const successor = terenaActingSuccessor(
    holders,
    new Set(vacancy.unavailableHolders ?? [vacancy.vacatedHolder])
  );
  const person = successor ? identities.get(successor) : null;
  if (!person) throw new Error("General succession host has no available constitutional successor");
  const holder = person.isNPP ? { nppId: person.nppId } : { characterId: person.characterId };
  await suspendTerenaActingDuties(db, {
    presidentOfficeId: office._id,
    receiptId: vacancy.receiptId,
    holder,
    civilDate: vacancy.civilDate,
    turn: vacancy.turn,
  });
  await seatPresidentialExecutive(db, {
    appointment: { countryId: "TER", receiptId: vacancy.receiptId },
    winnerCandidate: {
      ...holder,
      characterId: person.characterId,
      isNPP: person.isNPP,
      characterName: person.name,
      party: person.party ?? "independent",
    },
    now,
    turn: vacancy.turn,
    acting: true,
    preserveCabinet: true,
    retainedDutiesReceiptId: vacancy.receiptId,
  });
  const seated = await electedOfficialsCollection(db).findOne({
    _id: office._id,
    ...holder,
    isActing: true,
  });
  if (!seated) throw new Error("General acting authority failed to persist");
}
