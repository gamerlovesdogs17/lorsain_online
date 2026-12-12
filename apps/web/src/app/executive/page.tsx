import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { ExecutiveSubnav } from "@/components/executive/ExecutiveSubnav";
import { PoliticianPortrait } from "@/components/ui/PoliticianPortrait";
import { getApprovedPortraitUrls } from "@/lib/portraits-batch";
import { initialsFromName } from "@/lib/slug";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import {
  formatStamp,
  getCabinetRoster,
  getCurrentPresidentialTerm,
  getGameDateLabel,
  getPendingSignatureBills,
  getPresidentRecord,
  getSittingPresidentId,
} from "@/lib/executive";

export const dynamic = "force-dynamic";

export default async function ExecutiveOfficePage() {
  const [gameDateLabel, presidentId, roster, pending, account] = await Promise.all([
    getGameDateLabel(),
    getSittingPresidentId(),
    getCabinetRoster(),
    getPendingSignatureBills(),
    getCurrentAccount().catch(() => null),
  ]);
  const [president, term] = await Promise.all([
    getPresidentRecord(presidentId),
    getCurrentPresidentialTerm(presidentId),
  ]);
  const shellPlayer = account ? await getShellPlayer(account.id, account.username) : null;
  const portraitUrls = await getApprovedPortraitUrls([
    ...(presidentId ? [presidentId] : []),
    ...roster.filter((s) => s.appointment).map((s) => s.appointment!.politicianId),
  ]);

  const filled = roster.filter((s) => s.appointment);
  const acting = Boolean(term?.actingFor);
  const termLine = !president
    ? "The presidency is vacant. Succession is governed by Article III."
    : acting
      ? `Acting President  -  continuity of office; acting service does not consume an elected term.`
      : `Elected term ${term?.termIndex ?? " - "} of ${WORLD_CONFIG.institutions.presidentialTermLimit} · ${WORLD_CONFIG.simulation.presidentialTermYears}-year term · assumption 20 January`;

  return (
    <GameShell gameDateLabel={gameDateLabel} player={shellPlayer}>
      <div className="lo-inst-banner" data-institution="executive">
        <div>
          <p className="lo-eyebrow">Republic of Terena</p>
          <h1>Office of the President</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            Directly elected head of the executive. Ministers serve at pleasure; the Assembly
            controls legislation.
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <span className="lo-pill">{filled.length} ministers seated</span>
          <span className="lo-pill">{pending.length} bills awaiting signature</span>
        </div>
      </div>
      <ExecutiveSubnav current="office" />

      <header className="lo-exec-masthead">
        <p className="lo-exec-office-label">Sitting President</p>
        <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          {president ? (
            <PoliticianPortrait
              fullName={president.fullName}
              initials={initialsFromName(president.fullName)}
              partyColor="#5a7d8c"
              portraitUrl={presidentId ? portraitUrls.get(presidentId) ?? null : null}
              size={72}
            />
          ) : null}
          <h2 className="lo-exec-president-name" style={{ margin: 0 }}>
            {president ? (
              <Link href={`/politicians/${president.slug}`}>{president.fullName}</Link>
            ) : (
              <span className="lo-exec-vacant">Vacant</span>
            )}
          </h2>
        </div>
        <p className="lo-exec-termline">
          {termLine}
          {term?.assumedAt ? ` · assumed ${formatStamp(term.assumedAt)}` : ""}
          {term?.electedAt && !acting ? ` · elected ${formatStamp(term.electedAt)}` : ""}
        </p>
        <div className="lo-exec-rule" aria-hidden="true" />
      </header>

      <div className="lo-exec-grid">
        <section>
          <div className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Bills awaiting signature</h2>
            {pending.length === 0 ? (
              <p className="lo-agenda-empty">No bills currently await presidential signature.</p>
            ) : (
              <ul className="lo-agenda-list">
                {pending.map((b) => (
                  <li key={b.id} className="lo-agenda-item">
                    <span className="lo-agenda-kind">Signature</span>
                    <Link href={`/assembly/bills/${b.id}`} className="lo-agenda-title">
                      {b.shortCode}: {b.title}
                    </Link>
                    <span className="lo-agenda-detail">Passed the Assembly  -  sign or return</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Cabinet at a glance</h2>
            {filled.length === 0 ? (
              <p className="lo-agenda-empty">No live ministerial appointments. Portfolios remain vacant.</p>
            ) : (
              <div className="lo-exec-ledger">
                {filled.slice(0, 8).map((s) => (
                  <div key={s.portfolioId} className="lo-exec-ledger-row">
                    <Link href={`/executive/ministry/${s.portfolioId}`} className="lo-exec-portfolio">
                      {s.portfolioName}
                    </Link>
                    <Link href={`/politicians/${s.appointment!.slug}`}>{s.appointment!.fullName}</Link>
                    <span className="lo-exec-meta">{formatStamp(s.appointment!.assumedAt)}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="lo-agenda-actions">
              <Link href="/executive/cabinet" className="lo-btn lo-btn-ghost">
                Full cabinet
              </Link>
            </p>
          </div>
        </section>

        <aside>
          <section className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Succession</h2>
            <p className="lo-exec-constitution">
              Upon a permanent vacancy, authority passes to the Speaker, then the Ministers of
              Justice, Finance, and Foreign Affairs, each serving as Acting President while
              available.
            </p>
            <div className="lo-agenda-actions">
              <Link href="/executive/succession" className="lo-btn lo-btn-ghost">
                Line of succession
              </Link>
            </div>
          </section>
          <section className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">The programme</h2>
            <p className="lo-agenda-meta">
              Legislative commitments of the sitting executive  -  advanced by coalition or
              confidence-and-supply, not by investiture.
            </p>
            <div className="lo-agenda-actions">
              <Link href="/executive/programme" className="lo-btn lo-btn-ghost">
                Government programme
              </Link>
              <Link href="/executive/coalition" className="lo-btn lo-btn-ghost">
                Agreements
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </GameShell>
  );
}
