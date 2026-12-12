/**
 * Web façade over the presidential executive service + RSC query helpers.
 */
import { and, asc, desc, eq, inArray, isNull } from "@lorsain/db/drizzle";
import {
  bills,
  cabinetAppointments,
  candidacies,
  coalitionAgreements,
  elections,
  electionWindows,
  ministerialCensureMotions,
  ministerialPortfolios,
  officeHolders,
  offices,
  parties,
  partyMemberships,
  politicians,
  presidentialTerms,
  governmentProgrammeItems,
  worldState,
} from "@lorsain/db/schema";
import {
  addProgrammeItem as addProgrammeItemAuth,
  appointMinister as appointMinisterAuth,
  dismissMinister as dismissMinisterAuth,
  ensureDefaultPortfolios,
  listLiveCabinet,
  proposeCoalition as proposeCoalitionAuth,
  ratifyCoalition as ratifyCoalitionAuth,
  resolveMinisterialCensure as resolveMinisterialCensureAuth,
  tableMinisterialCensure as tableMinisterialCensureAuth,
  castInstitutionalBallot as castInstitutionalBallotAuth,
  resolveInstitutionalVote as resolveInstitutionalVoteAuth,
  DEFAULT_PORTFOLIOS,
} from "@lorsain/db/services/executive";
import { getPresidentId } from "@lorsain/db/services/legislature";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { deriveStatus } from "@/lib/elections";

export { DEFAULT_PORTFOLIOS };

export type RcvRound =
  | { type: "elect"; candidateId: string; votes: number; surplus?: number }
  | { type: "eliminate"; candidateId: string; votes: number }
  | { type: "tie_break"; candidateId: string; reason: string };

export type PresidentialResultSummary = {
  method?: string;
  quota?: number;
  elected?: string[];
  winner?: string | null;
  rounds?: RcvRound[];
  finalTallies?: Record<string, number>;
  moe?: number;
  seats?: number;
};

export type CabinetSeat = {
  portfolioId: string;
  portfolioName: string;
  sortOrder: number;
  levers: string[];
  description: string | null;
  appointment: {
    appointmentId: string;
    politicianId: string;
    fullName: string;
    slug: string;
    assumedAt: Date;
    partyShort: string | null;
    partyColor: string | null;
  } | null;
};

export type PoliticianOption = { id: string; fullName: string; slug: string };

export function formatStamp(d: Date | null | undefined): string {
  if (!d) return " - ";
  return formatGameDate(d.toISOString().slice(0, 10));
}

export async function getGameDateIso(): Promise<string> {
  const db = getDb();
  const ws = await db.select({ gameDate: worldState.gameDate }).from(worldState).limit(1);
  return ws[0]?.gameDate ?? SCENARIO_START_DATE;
}

export async function getGameDateLabel(): Promise<string> {
  return formatGameDate(await getGameDateIso());
}

export async function getSittingPresidentId(): Promise<string | null> {
  return getPresidentId(getDb());
}

export async function getApiActor() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return { ok: false as const, status: 401 as const, error: "Unauthorized" };
  if (account.suspendedUntil) {
    const until = Date.parse(account.suspendedUntil);
    if (!Number.isNaN(until) && until > Date.now()) {
      return {
        ok: false as const,
        status: 403 as const,
        error: "Account temporarily suspended",
      };
    }
  }
  const me = await getOwnedPolitician(account.id);
  if (!me) return { ok: false as const, status: 403 as const, error: "No owned politician" };
  return { ok: true as const, account, me };
}

async function partyMapFor(politicianIds: string[]) {
  const map = new Map<string, { short: string; color: string }>();
  if (politicianIds.length === 0) return map;
  const db = getDb();
  const rows = await db
    .select({
      politicianId: partyMemberships.politicianId,
      short: parties.shortName,
      color: parties.colorHex,
    })
    .from(partyMemberships)
    .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
    .where(and(inArray(partyMemberships.politicianId, politicianIds), isNull(partyMemberships.leftAt)));
  for (const r of rows) {
    if (!map.has(r.politicianId)) map.set(r.politicianId, { short: r.short, color: r.color });
  }
  return map;
}

async function nameMapFor(politicianIds: string[]) {
  const map = new Map<string, { fullName: string; slug: string }>();
  if (politicianIds.length === 0) return map;
  const db = getDb();
  const rows = await db
    .select({ id: politicians.id, fullName: politicians.fullName, slug: politicians.slug })
    .from(politicians)
    .where(inArray(politicians.id, politicianIds));
  for (const r of rows) map.set(r.id, { fullName: r.fullName, slug: r.slug });
  return map;
}

export async function getCabinetRoster(): Promise<CabinetSeat[]> {
  const db = getDb();
  await ensureDefaultPortfolios(db);
  const [portfolios, live] = await Promise.all([
    db.select().from(ministerialPortfolios).orderBy(asc(ministerialPortfolios.sortOrder)),
    listLiveCabinet(db),
  ]);
  const ids = live.map((l) => l.politicianId);
  const [people, partiesByPol] = await Promise.all([nameMapFor(ids), partyMapFor(ids)]);
  const liveByPortfolio = new Map(live.map((l) => [l.portfolioId, l]));

  const source = portfolios.length > 0 ? portfolios : DEFAULT_PORTFOLIOS.map((p) => ({
    id: p.id,
    name: p.name,
    sortOrder: p.sortOrder,
    description: null as string | null,
    levers: [...p.levers],
  }));

  return source.map((p) => {
    const row = liveByPortfolio.get(p.id);
    const person = row ? people.get(row.politicianId) : undefined;
    const party = row ? partiesByPol.get(row.politicianId) : undefined;
    return {
      portfolioId: p.id,
      portfolioName: p.name,
      sortOrder: p.sortOrder,
      levers: (p.levers ?? []) as string[],
      description: p.description ?? null,
      appointment:
        row && person
          ? {
              appointmentId: row.appointmentId,
              politicianId: row.politicianId,
              fullName: person.fullName,
              slug: person.slug,
              assumedAt: row.assumedAt,
              partyShort: party?.short ?? null,
              partyColor: party?.color ?? null,
            }
          : null,
    };
  });
}

export async function listPoliticianOptions(excludeIds: string[] = []): Promise<PoliticianOption[]> {
  const db = getDb();
  const rows = await db
    .select({ id: politicians.id, fullName: politicians.fullName, slug: politicians.slug })
    .from(politicians)
    .where(isNull(politicians.retiredAt))
    .orderBy(asc(politicians.fullName))
    .limit(250);
  const skip = new Set(excludeIds);
  return rows.filter((r) => !skip.has(r.id));
}

export async function getCurrentPresidentialTerm(politicianId: string | null) {
  if (!politicianId) return null;
  const db = getDb();
  const rows = await db
    .select()
    .from(presidentialTerms)
    .where(and(eq(presidentialTerms.politicianId, politicianId), isNull(presidentialTerms.endedAt)))
    .orderBy(desc(presidentialTerms.assumedAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function getPresidentRecord(politicianId: string | null) {
  if (!politicianId) return null;
  const db = getDb();
  const rows = await db
    .select({
      id: politicians.id,
      fullName: politicians.fullName,
      slug: politicians.slug,
      isNpc: politicians.isNpc,
    })
    .from(politicians)
    .where(eq(politicians.id, politicianId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getPendingSignatureBills() {
  const db = getDb();
  return db
    .select({
      id: bills.id,
      title: bills.title,
      shortCode: bills.shortCode,
      status: bills.status,
    })
    .from(bills)
    .where(eq(bills.status, "passed_assembly"))
    .orderBy(desc(bills.introducedAt))
    .limit(12);
}

export async function getProgrammeItems() {
  const db = getDb();
  return db
    .select()
    .from(governmentProgrammeItems)
    .orderBy(asc(governmentProgrammeItems.sortOrder), desc(governmentProgrammeItems.createdAt))
    .limit(60);
}

export async function getCoalitionAgreements() {
  const db = getDb();
  return db
    .select()
    .from(coalitionAgreements)
    .orderBy(desc(coalitionAgreements.createdAt))
    .limit(40);
}

export async function listPartiesForCoalition() {
  const db = getDb();
  return db
    .select({
      id: parties.id,
      name: parties.name,
      shortName: parties.shortName,
      canonId: parties.canonId,
      colorHex: parties.colorHex,
      assemblySeats: parties.assemblySeats,
    })
    .from(parties)
    .where(isNull(parties.dissolvedAt))
    .orderBy(desc(parties.assemblySeats), asc(parties.name));
}

export function partyLabel(
  partyId: string,
  roster: Array<{ id: string; name: string; shortName: string; canonId: string }>,
): string {
  const p = roster.find((x) => x.id === partyId || x.canonId === partyId || x.shortName === partyId);
  return p ? `${p.shortName}  -  ${p.name}` : partyId;
}

export async function getCensureMotions(opts?: { portfolioId?: string; targetPoliticianId?: string }) {
  const db = getDb();
  const rows = await db
    .select()
    .from(ministerialCensureMotions)
    .orderBy(desc(ministerialCensureMotions.createdAt))
    .limit(40);
  return rows.filter((m) => {
    if (opts?.portfolioId && m.portfolioId !== opts.portfolioId) return false;
    if (opts?.targetPoliticianId && m.targetPoliticianId !== opts.targetPoliticianId) return false;
    return true;
  });
}

export async function getMinistryWorkspace(portfolioId: string) {
  const roster = await getCabinetRoster();
  const seat = roster.find((s) => s.portfolioId === portfolioId);
  if (!seat) return null;
  const db = getDb();
  const motions = await getCensureMotions({ portfolioId });
  const nameIds = [
    ...motions.map((m) => m.targetPoliticianId),
    ...motions.map((m) => m.tabledBy),
  ];
  const names = await nameMapFor(nameIds);
  let appointedByName: { fullName: string; slug: string } | null = null;
  if (seat.appointment) {
    const appt = await db
      .select({ appointedBy: cabinetAppointments.appointedBy })
      .from(cabinetAppointments)
      .where(eq(cabinetAppointments.id, seat.appointment.appointmentId))
      .limit(1);
    if (appt[0]?.appointedBy) {
      const n = await nameMapFor([appt[0].appointedBy]);
      appointedByName = n.get(appt[0].appointedBy) ?? null;
    }
  }
  return { seat, motions, names, appointedByName };
}

export async function getPresidentialCampaigns() {
  const db = getDb();
  const rows = await db
    .select({
      id: elections.id,
      status: elections.status,
      scheduledAt: elections.scheduledAt,
      resolvedAt: elections.resolvedAt,
      electionType: elections.electionType,
      title: electionWindows.title,
      seats: electionWindows.seats,
      filingOpensAt: electionWindows.filingOpensAt,
      filingClosesAt: electionWindows.filingClosesAt,
      campaignOpensAt: electionWindows.campaignOpensAt,
      campaignClosesAt: electionWindows.campaignClosesAt,
      votingOpensAt: electionWindows.votingOpensAt,
      votingClosesAt: electionWindows.votingClosesAt,
    })
    .from(elections)
    .innerJoin(electionWindows, eq(elections.id, electionWindows.electionId))
    .where(eq(elections.electionType, "presidential_rcv"))
    .orderBy(desc(elections.scheduledAt))
    .limit(24);

  return rows
    .filter((e) => !/integrity fixture|dual.?worker|fail-write|fail-claim/i.test(e.title))
    .map((e) => ({
      ...e,
      phase: e.resolvedAt
        ? "resolved"
        : deriveStatus({
            electionId: e.id,
            filingOpensAt: e.filingOpensAt,
            filingClosesAt: e.filingClosesAt,
            campaignOpensAt: e.campaignOpensAt,
            campaignClosesAt: e.campaignClosesAt,
            votingOpensAt: e.votingOpensAt,
            votingClosesAt: e.votingClosesAt,
            title: e.title,
            seats: e.seats,
          }),
    }));
}

export async function getPresidentialElection(id: string) {
  const db = getDb();
  const el = await db.select().from(elections).where(eq(elections.id, id)).limit(1);
  const election = el[0];
  if (!election || election.electionType !== "presidential_rcv") return null;
  const win = await db.select().from(electionWindows).where(eq(electionWindows.electionId, id)).limit(1);
  const windows = win[0];
  if (!windows) return null;

  const cands = await db
    .select({
      politicianId: politicians.id,
      fullName: politicians.fullName,
      slug: politicians.slug,
      place: candidacies.finishedPlace,
    })
    .from(candidacies)
    .innerJoin(politicians, eq(candidacies.politicianId, politicians.id))
    .where(and(eq(candidacies.electionId, id), isNull(candidacies.withdrewAt)));

  const phase = election.resolvedAt
    ? "resolved"
    : deriveStatus(windows);

  return {
    election,
    windows,
    candidates: cands,
    phase,
    summary: (election.resultSummary ?? null) as PresidentialResultSummary | null,
  };
}

export async function getSuccessionState() {
  const db = getDb();
  const presidentId = await getSittingPresidentId();
  const president = await getPresidentRecord(presidentId);
  const term = await getCurrentPresidentialTerm(presidentId);

  let actingFor: { id: string; fullName: string; slug: string } | null = null;
  if (term?.actingFor) {
    actingFor = (await getPresidentRecord(term.actingFor)) ?? null;
  }

  const speakerOff = await db
    .select({ id: offices.id, name: offices.name })
    .from(offices)
    .where(eq(offices.officeType, "assembly_speaker"))
    .limit(1);
  let speaker: { id: string; fullName: string; slug: string } | null = null;
  if (speakerOff[0]) {
    const hold = await db
      .select({
        id: politicians.id,
        fullName: politicians.fullName,
        slug: politicians.slug,
      })
      .from(officeHolders)
      .innerJoin(politicians, eq(officeHolders.politicianId, politicians.id))
      .where(and(eq(officeHolders.officeId, speakerOff[0].id), isNull(officeHolders.vacatedAt)))
      .limit(1);
    speaker = hold[0] ?? null;
  }

  const roster = await getCabinetRoster();
  const byId = new Map(roster.map((s) => [s.portfolioId, s]));

  const line = [
    {
      officeId: "OFFICE_SPEAKER",
      title: "Speaker of the National Assembly",
      holder: speaker
        ? { id: speaker.id, fullName: speaker.fullName, slug: speaker.slug }
        : null,
    },
    {
      officeId: "OFFICE_MINISTER_JUSTICE",
      title: "Minister of Justice",
      holder: byId.get("justice")?.appointment
        ? {
            id: byId.get("justice")!.appointment!.politicianId,
            fullName: byId.get("justice")!.appointment!.fullName,
            slug: byId.get("justice")!.appointment!.slug,
          }
        : null,
    },
    {
      officeId: "OFFICE_MINISTER_FINANCE",
      title: "Minister of Finance",
      holder: byId.get("finance")?.appointment
        ? {
            id: byId.get("finance")!.appointment!.politicianId,
            fullName: byId.get("finance")!.appointment!.fullName,
            slug: byId.get("finance")!.appointment!.slug,
          }
        : null,
    },
    {
      officeId: "OFFICE_MINISTER_FOREIGN",
      title: "Minister of Foreign Affairs",
      holder: byId.get("foreign_affairs")?.appointment
        ? {
            id: byId.get("foreign_affairs")!.appointment!.politicianId,
            fullName: byId.get("foreign_affairs")!.appointment!.fullName,
            slug: byId.get("foreign_affairs")!.appointment!.slug,
          }
        : null,
    },
  ];

  const nextAvailable = line.find((row) => row.holder && row.holder.id !== presidentId) ?? null;

  const pendingTerms = await db
    .select()
    .from(presidentialTerms)
    .where(isNull(presidentialTerms.endedAt))
    .orderBy(desc(presidentialTerms.assumedAt))
    .limit(8);

  const now = Date.now();
  const pendingAssumption = pendingTerms.filter(
    (t) => t.assumedAt && t.assumedAt.getTime() > now && t.politicianId !== presidentId,
  );

  const pendingPeople = await nameMapFor(pendingAssumption.map((t) => t.politicianId));

  return {
    president,
    term,
    actingFor,
    line,
    nextAvailable,
    pendingAssumption: pendingAssumption.map((t) => ({
      term: t,
      person: pendingPeople.get(t.politicianId) ?? null,
    })),
    termLimit: WORLD_CONFIG.institutions.presidentialTermLimit,
  };
}

export async function getExecutiveOfficeFor(politicianId: string) {
  const db = getDb();
  const presidentId = await getPresidentId(db);
  const live = await listLiveCabinet(db);
  const mine = live.find((c) => c.politicianId === politicianId) ?? null;
  return {
    isPresident: presidentId === politicianId,
    minister: mine
      ? { portfolioId: mine.portfolioId, portfolioName: mine.portfolioName }
      : null,
  };
}

export async function getAgendaExecutiveBlock(politicianId: string) {
  const office = await getExecutiveOfficeFor(politicianId);
  if (!office.isPresident && !office.minister) return null;

  const db = getDb();
  const [pendingBills, programme, coalitions, censures, live] = await Promise.all([
    office.isPresident ? getPendingSignatureBills() : Promise.resolve([]),
    getProgrammeItems(),
    getCoalitionAgreements(),
    getCensureMotions(office.minister ? { targetPoliticianId: politicianId } : undefined),
    listLiveCabinet(db),
  ]);

  const vacant = Math.max(0, DEFAULT_PORTFOLIOS.length - live.length);
  const openCensure = censures.filter((c) => c.status === "voting" || c.status === "tabled");
  const proposedCoalitions = coalitions.filter((c) => c.status === "proposed");

  return {
    office,
    pendingBills,
    programme: programme.slice(0, 4),
    vacant,
    openCensure: openCensure.slice(0, 4),
    proposedCoalitions: proposedCoalitions.slice(0, 3),
  };
}

export async function appointMinister(opts: {
  actorPoliticianId: string;
  portfolioId: string;
  appointeeId: string;
}) {
  return appointMinisterAuth(getDb(), opts);
}

export async function dismissMinister(opts: {
  actorPoliticianId: string;
  portfolioId: string;
  reason?: string;
}) {
  return dismissMinisterAuth(getDb(), opts);
}

export async function addProgrammeItem(opts: {
  actorPoliticianId: string;
  title: string;
  notes?: string;
}) {
  return addProgrammeItemAuth(getDb(), opts);
}

export async function proposeCoalition(opts: {
  proposedBy: string;
  title: string;
  partyIds: string[];
  body?: string;
  commitments?: Array<{ lever: string; note?: string }>;
}) {
  return proposeCoalitionAuth(getDb(), opts);
}

export async function ratifyCoalition(agreementId: string) {
  return ratifyCoalitionAuth(getDb(), agreementId);
}

export async function tableMinisterialCensure(opts: {
  tabledBy: string;
  targetPoliticianId: string;
  portfolioId?: string;
  rationale?: string;
}) {
  return tableMinisterialCensureAuth(getDb(), opts);
}

export async function resolveMinisterialCensure(opts: {
  motionId: string;
  yes?: number;
  no?: number;
  abstain?: number;
}) {
  return resolveMinisterialCensureAuth(getDb(), opts);
}

export async function castInstitutionalBallot(opts: {
  voteId: string;
  politicianId: string;
  vote: "yes" | "no" | "abstain";
}) {
  return castInstitutionalBallotAuth(getDb(), opts);
}

export async function resolveInstitutionalVote(voteId: string) {
  return resolveInstitutionalVoteAuth(getDb(), voteId);
}
