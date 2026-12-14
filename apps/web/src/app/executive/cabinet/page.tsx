import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { ExecutiveSubnav } from "@/components/executive/ExecutiveSubnav";
import { AppointMinisterForm, DismissMinisterForm } from "@/components/executive/CabinetForms";
import { CensureForm } from "@/components/executive/CensureActions";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician, getShellPlayer } from "@/lib/owned-politician";
import { getApprovedPortraitUrls } from "@/lib/portraits-batch";
import { PoliticianPortrait } from "@/components/ui/PoliticianPortrait";
import { CabinetPartyShare } from "@/components/viz/CabinetPartyShare";
import { UnavailableAction } from "@/components/ui/UnavailableAction";
import { initialsFromName } from "@/lib/slug";
import { isSittingAssemblyMember } from "@/lib/legislature";
import {
  formatStamp,
  getCabinetRoster,
  getGameDateLabel,
  listPoliticianOptions,
  getSittingPresidentId,
} from "@/lib/executive";
import { getDb } from "@/lib/db";
import { worldState } from "@lorsain/db/schema";
import { getWorldTiming } from "@lorsain/db/services/world-timing";
import { GovernmentOppositionDesk } from "@/components/politics/GovernmentOppositionDesk";

export const dynamic = "force-dynamic";

export default async function CabinetPage() {
  const [gameDateLabel, roster, presidentId, account, timing] = await Promise.all([
    getGameDateLabel(),
    getCabinetRoster(),
    getSittingPresidentId(),
    getCurrentAccount().catch(() => null),
    getWorldTiming(getDb()),
  ]);
  const me = account ? await getOwnedPolitician(account.id) : null;
  const shellPlayer = account ? await getShellPlayer(account.id, account.username) : null;
  const isPresident = Boolean(me && presidentId && me.id === presidentId);
  const sitting = me ? await isSittingAssemblyMember(me.id) : false;
  const people = isPresident ? await listPoliticianOptions(presidentId ? [presidentId] : []) : [];
  const portraitUrls = await getApprovedPortraitUrls(
    roster.filter((s) => s.appointment).map((s) => s.appointment!.politicianId),
  );

  const live = roster
    .filter((s) => s.appointment)
    .map((s) => ({
      portfolioId: s.portfolioId,
      portfolioName: s.portfolioName,
      politicianName: s.appointment!.fullName,
    }));
  const censureTargets = roster
    .filter((s) => s.appointment)
    .map((s) => ({
      politicianId: s.appointment!.politicianId,
      portfolioId: s.portfolioId,
      label: `${s.portfolioName}  -  ${s.appointment!.fullName}`,
    }));

  const db = getDb();
  const [ws] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const meta =
    ws?.metadata && typeof ws.metadata === "object"
      ? (ws.metadata as Record<string, unknown>)
      : {};
  const govAgenda =
    meta.governingAgenda && typeof meta.governingAgenda === "object"
      ? (meta.governingAgenda as {
          items?: Array<{ domain: string; direction: string; priority: number }>;
        })
      : null;
  const oppAgenda =
    meta.oppositionAgenda && typeof meta.oppositionAgenda === "object"
      ? (meta.oppositionAgenda as {
          items?: Array<{ domain: string; direction: string; priority: number }>;
        })
      : null;

  const filledSeats = roster.filter((s) => s.appointment);
  const cabinetByParty = new Map<
    string,
    { short: string; name: string; color: string; count: number }
  >();
  let cabinetIndependent = 0;
  for (const s of filledSeats) {
    const short = s.appointment!.partyShort;
    const partyColor = s.appointment!.partyColor;
    if (!short || !partyColor) {
      cabinetIndependent += 1;
      continue;
    }
    const cur = cabinetByParty.get(short) ?? { short, name: short, color: partyColor, count: 0 };
    cur.count += 1;
    cabinetByParty.set(short, cur);
  }

  return (
    <GameShell gameDateLabel={gameDateLabel} player={shellPlayer}>
      <div className="lo-inst-banner lo-cabinet-hero" data-institution="executive">
        <div>
          <p className="lo-eyebrow">Office of the President</p>
          <h1>The Cabinet</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            {roster.filter((s) => s.appointment).length} of {roster.length} portfolios filled
            {roster.some((s) => !s.appointment) ? " · vacancies open to appointment" : ""} ·
            government programme below.
          </p>
          <p className="lo-muted" style={{ margin: "8px 0 0", maxWidth: "62ch" }}>
            The President appoints and dismisses ministers. Censure may vacate a portfolio without
            falling the presidency.
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <Link href="/executive" className="lo-btn lo-btn-ghost lo-btn-compact">
            Executive overview
          </Link>
          <Link href="/executive/programme" className="lo-btn lo-btn-ghost lo-btn-compact">
            Programme
          </Link>
          <Link href="/statistics" className="lo-btn lo-btn-ghost lo-btn-compact">
            National statistics
          </Link>
        </div>
      </div>
      <ExecutiveSubnav current="cabinet" />
      <p className="lo-muted" style={{ margin: "0 0 14px", maxWidth: "70ch" }}>
        Portfolio desks link to national indicators where the simulation models them. Uneven ministry
        depth is intentional — only supported levers and charts appear.
      </p>

      <GovernmentOppositionDesk
        governmentLabel={`Government · ${(typeof meta.governingPartyShort === "string" && meta.governingPartyShort) || "—"}`}
        oppositionLabel={`Opposition · ${(typeof meta.oppositionPartyShort === "string" && meta.oppositionPartyShort) || (typeof meta.oppositionPartyName === "string" && meta.oppositionPartyName) || "—"}`}
        governmentItems={Array.isArray(govAgenda?.items) ? govAgenda!.items! : []}
        oppositionItems={Array.isArray(oppAgenda?.items) ? oppAgenda!.items! : []}
        sourceNote="Cabinet coordinates to the governing programme; opposition priorities are visible for political context."
      />

      <section className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1.05rem", marginTop: 0 }}>Cabinet by party</h2>
        <CabinetPartyShare
          filled={filledSeats.length}
          total={roster.length}
          byParty={[...cabinetByParty.values()]}
          independentCount={cabinetIndependent}
        />
      </section>

      <div className="lo-exec-grid">
        <section>
          <div className="lo-cabinet-grid">
            {roster.map((s) => (
              <article key={s.portfolioId} className="lo-cabinet-card">
                <p className="lo-eyebrow">{s.portfolioName}</p>
                {s.appointment ? (
                  <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    <PoliticianPortrait
                      fullName={s.appointment.fullName}
                      initials={initialsFromName(s.appointment.fullName)}
                      partyColor={s.appointment.partyColor ?? "#5a7d8c"}
                      portraitUrl={portraitUrls.get(s.appointment.politicianId) ?? null}
                      size={48}
                    />
                    <div style={{ minWidth: 0 }}>
                      <Link href={`/politicians/${s.appointment.slug}`} style={{ fontWeight: 600 }}>
                        {s.appointment.fullName}
                      </Link>
                      <p className="lo-muted" style={{ margin: "2px 0 0", fontSize: "0.82rem" }}>
                        {s.appointment.partyShort ? `${s.appointment.partyShort} · ` : ""}
                        Assumed {formatStamp(s.appointment.assumedAt)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="lo-vacancy-state">
                    <strong>Vacant</strong>
                    <p>
                      {isPresident
                        ? "Use Appoint to fill this portfolio."
                        : "Awaiting presidential appointment."}
                    </p>
                  </div>
                )}
                <p className="lo-muted" style={{ margin: "10px 0 0", fontSize: "0.78rem" }}>
                  {s.description
                    ? s.description
                    : s.levers.length
                      ? `Policy remit: ${s.levers.map((l) => l.replaceAll("_", " ")).join(", ")}`
                      : "Ministerial portfolio"}
                </p>
                <p style={{ margin: "8px 0 0" }}>
                  <Link href={`/executive/ministry/${s.portfolioId}`}>Open portfolio</Link>
                </p>
              </article>
            ))}
          </div>
        </section>
        <aside>
          {isPresident ? (
            timing.lifecycleStatus === "paused" || timing.lifecycleStatus === "awaiting_launch" ? (
              <section className="lo-exec-panel">
                <h2 className="lo-exec-panel-title">Appointments</h2>
                <UnavailableAction
                  title="Cabinet changes deferred"
                  reason={
                    timing.lifecycleStatus === "awaiting_launch"
                      ? "Ministerial appointments and dismissals wait until the world launches."
                      : "Ministerial appointments and dismissals are suspended while the world is paused."
                  }
                  nextStepHref="/help#paused-world"
                  nextStepLabel="Paused-world guide"
                />
              </section>
            ) : (
              <>
                <section className="lo-exec-panel">
                  <h2 className="lo-exec-panel-title">Appoint</h2>
                  <p className="lo-agenda-meta">
                    Occupied portfolios are reshuffled: the sitting minister is dismissed on appointment.
                  </p>
                  <AppointMinisterForm
                    portfolios={roster.map((s) => ({
                      id: s.portfolioId,
                      name: s.portfolioName,
                      filled: Boolean(s.appointment),
                    }))}
                    people={people}
                  />
                </section>
                <section className="lo-exec-panel">
                  <h2 className="lo-exec-panel-title">Dismiss</h2>
                  <DismissMinisterForm live={live} />
                </section>
              </>
            )
          ) : (
            <section className="lo-exec-panel">
              <h2 className="lo-exec-panel-title">Appointments</h2>
              <UnavailableAction
                title="Presidential authority required"
                reason="Only the sitting President may appoint or dismiss ministers."
                nextStepHref="/executive"
                nextStepLabel="Open the presidential office"
              />
            </section>
          )}
          <section className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Censure</h2>
            {sitting ? (
              <CensureForm enabled={sitting} targets={censureTargets} />
            ) : (
              <UnavailableAction
                title="Assembly membership required"
                reason="Only sitting Assembly members may table ministerial censure."
                nextStepHref="/assembly"
                nextStepLabel="View the National Assembly"
              />
            )}
          </section>
        </aside>
      </div>
    </GameShell>
  );
}
