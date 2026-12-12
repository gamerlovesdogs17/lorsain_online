import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { ExecutiveSubnav } from "@/components/executive/ExecutiveSubnav";
import { AppointMinisterForm, DismissMinisterForm } from "@/components/executive/CabinetForms";
import { CensureForm } from "@/components/executive/CensureActions";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician, getShellPlayer } from "@/lib/owned-politician";
import { getApprovedPortraitUrls } from "@/lib/portraits-batch";
import { PoliticianPortrait } from "@/components/ui/PoliticianPortrait";
import { initialsFromName } from "@/lib/slug";
import { isSittingAssemblyMember } from "@/lib/legislature";
import {
  formatStamp,
  getCabinetRoster,
  getGameDateLabel,
  listPoliticianOptions,
  getSittingPresidentId,
} from "@/lib/executive";

export const dynamic = "force-dynamic";

export default async function CabinetPage() {
  const [gameDateLabel, roster, presidentId, account] = await Promise.all([
    getGameDateLabel(),
    getCabinetRoster(),
    getSittingPresidentId(),
    getCurrentAccount().catch(() => null),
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

  return (
    <GameShell gameDateLabel={gameDateLabel} player={shellPlayer}>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Office of the President</p>
          <h1>The Cabinet</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            Live ministerial appointments across the executive.
          </p>
        </div>
      </div>
      <div className="lo-page-title">
        <p className="lo-eyebrow">
          <Link href="/executive">Office of the President</Link>
        </p>
        <h1 className="sr-only">The Cabinet</h1>
        <p className="lo-page-sub">
          Live ministerial appointments. The President appoints and dismisses ministers directly.
          Individual censure may vacate a single portfolio; it does not fall the presidency.
        </p>
      </div>
      <ExecutiveSubnav current="cabinet" />

      <div className="lo-exec-grid">
        <section>
          <div className="lo-exec-ledger">
            <div className="lo-exec-ledger-head">
              <span>Portfolio</span>
              <span>Minister</span>
              <span>Assumed</span>
            </div>
            {roster.map((s) => (
              <div key={s.portfolioId} className="lo-exec-ledger-row">
                <Link href={`/executive/ministry/${s.portfolioId}`} className="lo-exec-portfolio">
                  {s.portfolioName}
                </Link>
                {s.appointment ? (
                  <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                    <PoliticianPortrait
                      fullName={s.appointment.fullName}
                      initials={initialsFromName(s.appointment.fullName)}
                      partyColor="#5a7d8c"
                      portraitUrl={portraitUrls.get(s.appointment.politicianId) ?? null}
                      size={28}
                    />
                    <span>
                      <Link href={`/politicians/${s.appointment.slug}`}>{s.appointment.fullName}</Link>
                      {s.appointment.partyShort ? (
                        <span className="lo-exec-meta"> · {s.appointment.partyShort}</span>
                      ) : null}
                    </span>
                  </span>
                ) : (
                  <span className="lo-exec-vacant">Vacant</span>
                )}
                <span className="lo-exec-meta">
                  {s.appointment ? formatStamp(s.appointment.assumedAt) : " - "}
                </span>
              </div>
            ))}
          </div>
        </section>
        <aside>
          {isPresident ? (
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
          ) : (
            <section className="lo-exec-panel">
              <h2 className="lo-exec-panel-title">Appointments</h2>
              <p className="lo-agenda-meta">Only the sitting President may appoint or dismiss ministers.</p>
            </section>
          )}
          <section className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Censure</h2>
            <CensureForm enabled={sitting} targets={censureTargets} />
          </section>
        </aside>
      </div>
    </GameShell>
  );
}
