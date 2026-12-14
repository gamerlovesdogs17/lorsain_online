import Link from "next/link";
import { notFound } from "next/navigation";
import { GameShell } from "@/components/shell/GameShell";
import { ExecutiveSubnav } from "@/components/executive/ExecutiveSubnav";
import { AppointMinisterForm, DismissMinisterForm } from "@/components/executive/CabinetForms";
import { CensureBallotForm, CensureForm } from "@/components/executive/CensureActions";
import { DirectiveForm } from "@/components/executive/DirectiveForm";
import { MinisterialDirectiveDesk } from "@/components/executive/MinisterialDirectiveDesk";
import { PortfolioIndicators } from "@/components/executive/PortfolioIndicators";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { isSittingAssemblyMember } from "@/lib/legislature";
import { getDb } from "@/lib/db";
import { offices, officeHolders, worldState } from "@lorsain/db/schema";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { directivesForPortfolio } from "@lorsain/sim-core";
import {
  formatStamp,
  getGameDateLabel,
  getMinistryWorkspace,
  getSittingPresidentId,
  listPoliticianOptions,
} from "@/lib/executive";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ portfolioId: string }> };

export default async function MinistryPage({ params }: Params) {
  const { portfolioId } = await params;
  const [gameDateLabel, workspace, presidentId, account] = await Promise.all([
    getGameDateLabel(),
    getMinistryWorkspace(portfolioId),
    getSittingPresidentId(),
    getCurrentAccount().catch(() => null),
  ]);
  if (!workspace) notFound();

  const { seat, motions, names, appointedByName } = workspace;
  const me = account ? await getOwnedPolitician(account.id) : null;
  const isPresident = Boolean(me && presidentId && me.id === presidentId);
  const sitting = me ? await isSittingAssemblyMember(me.id) : false;
  const isAdmin =
    account?.role === "owner" || account?.role === "admin" || account?.role === "moderator";
  const isThisMinister = Boolean(me && seat.appointment?.politicianId === me.id);

  let isSpeaker = false;
  if (me) {
    const db = getDb();
    const off = await db.select().from(offices).where(eq(offices.officeType, "assembly_speaker")).limit(1);
    if (off[0]) {
      const hold = await db
        .select({ id: officeHolders.id })
        .from(officeHolders)
        .where(
          and(
            eq(officeHolders.officeId, off[0].id),
            eq(officeHolders.politicianId, me.id),
            isNull(officeHolders.vacatedAt),
          ),
        )
        .limit(1);
      isSpeaker = Boolean(hold[0]);
    }
  }

  const people = isPresident ? await listPoliticianOptions(presidentId ? [presidentId] : []) : [];
  const openMotions = motions.filter((m) => m.status === "voting" || m.status === "tabled");
  const catalogue = directivesForPortfolio(seat.portfolioName);
  const dbMeta = getDb();
  const [ws] = await dbMeta.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const govDomains =
    ws?.metadata &&
    typeof ws.metadata === "object" &&
    Array.isArray((ws.metadata as { governingAgendaIssues?: unknown }).governingAgendaIssues)
      ? ((ws.metadata as { governingAgendaIssues: string[] }).governingAgendaIssues as string[])
      : [];

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">
          <Link href="/executive/cabinet">The Cabinet</Link>
        </p>
        <h1>{seat.portfolioName}</h1>
        <p className="lo-page-sub">
          {seat.appointment ? (
            <>
              Minister:{" "}
              <Link href={`/politicians/${seat.appointment.slug}`}>{seat.appointment.fullName}</Link>
              {seat.appointment.partyShort ? ` · ${seat.appointment.partyShort}` : ""}
              {` · assumed ${formatStamp(seat.appointment.assumedAt)}`}
            </>
          ) : (
            "Portfolio vacant"
          )}
        </p>
        <p className="lo-muted" style={{ margin: "8px 0 0" }}>
          Review national conditions on{" "}
          <Link href="/statistics">Statistics</Link>
          {seat.levers.length
            ? ` · levers: ${seat.levers.slice(0, 4).map((l) => l.replaceAll("_", " ")).join(", ")}`
            : " · limited portfolio depth in this build"}
          .
        </p>
      </div>
      <ExecutiveSubnav current="cabinet" />

      <PortfolioIndicators portfolioId={portfolioId} portfolioName={seat.portfolioName} />

      <MinisterialDirectiveDesk
        portfolioName={seat.portfolioName}
        directives={catalogue}
        enabled={isThisMinister}
        governmentDomains={govDomains.slice(0, 6)}
      />

      <div className="lo-exec-grid">
        <section className="lo-exec-folio">
          <p className="lo-exec-folio-kicker">Ministerial workspace</p>
          {seat.description ? <p className="lo-exec-lede">{seat.description}</p> : (
            <p className="lo-exec-lede">
              Policy levers attached to this portfolio may be adjusted by the sitting minister within
              budget and coalition constraints. Cabinet deliberations are not public.
            </p>
          )}
          {appointedByName ? (
            <p className="lo-agenda-meta">
              Appointed by{" "}
              <Link href={`/politicians/${appointedByName.slug}`}>{appointedByName.fullName}</Link>
            </p>
          ) : null}

          <div className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Policy levers</h2>
            {seat.levers.length === 0 ? (
              <p className="lo-agenda-empty">No levers recorded for this portfolio.</p>
            ) : (
              <div className="lo-exec-levers">
                {seat.levers.map((lever) => (
                  <span key={lever} className="lo-exec-lever">
                    {lever.replaceAll("_", " ")}
                  </span>
                ))}
              </div>
            )}
            {isThisMinister ? (
              <div style={{ marginTop: 16 }}>
                <h3 className="lo-exec-panel-title">Issue directive</h3>
                <DirectiveForm
                  portfolioId={seat.portfolioId}
                  levers={seat.levers}
                  enabled={isThisMinister}
                />
              </div>
            ) : null}
          </div>

          <div className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Censure record</h2>
            {motions.length === 0 ? (
              <p className="lo-agenda-empty">No ministerial censure motions against this portfolio.</p>
            ) : (
              <ul className="lo-agenda-list">
                {motions.map((m) => {
                  const target = names.get(m.targetPoliticianId);
                  const tabled = names.get(m.tabledBy);
                  return (
                    <li key={m.id} className="lo-agenda-item">
                      <span className="lo-agenda-kind">{m.status}</span>
                      <span className="lo-agenda-title">
                        {target?.fullName ?? "Minister"}  -  individual censure
                      </span>
                      <span className="lo-agenda-detail">
                        Tabled by {tabled?.fullName ?? "a member"}
                        {m.rationale ? ` · ${m.rationale}` : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <aside>
          {isPresident ? (
            <section className="lo-exec-panel">
              <h2 className="lo-exec-panel-title">Appointment</h2>
              <AppointMinisterForm
                portfolios={[{ id: seat.portfolioId, name: seat.portfolioName, filled: Boolean(seat.appointment) }]}
                people={people}
              />
              {seat.appointment ? (
                <div style={{ marginTop: 16 }}>
                  <DismissMinisterForm
                    live={[
                      {
                        portfolioId: seat.portfolioId,
                        portfolioName: seat.portfolioName,
                        politicianName: seat.appointment.fullName,
                      },
                    ]}
                  />
                </div>
              ) : null}
            </section>
          ) : null}
          <section className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Table censure</h2>
            <CensureForm
              enabled={sitting}
              targets={
                seat.appointment
                  ? [
                      {
                        politicianId: seat.appointment.politicianId,
                        portfolioId: seat.portfolioId,
                        label: `${seat.portfolioName}  -  ${seat.appointment.fullName}`,
                      },
                    ]
                  : []
              }
            />
          </section>
          {sitting && openMotions[0]?.voteId ? (
            <section className="lo-exec-panel">
              <h2 className="lo-exec-panel-title">Censure ballot</h2>
              <CensureBallotForm voteId={openMotions[0].voteId} enabled={sitting} />
            </section>
          ) : null}
          {isSpeaker || isAdmin ? (
            <p className="lo-agenda-meta">
              Officers cannot invent division tallies. Resolution runs after the vote window from
              cast ballots{isAdmin ? " (admin corrections are audited separately)" : ""}.
            </p>
          ) : null}
        </aside>
      </div>
    </GameShell>
  );
}
