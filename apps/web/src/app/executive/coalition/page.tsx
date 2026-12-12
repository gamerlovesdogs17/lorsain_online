import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { ExecutiveSubnav } from "@/components/executive/ExecutiveSubnav";
import { CoalitionForm, RatifyCoalitionButton } from "@/components/executive/CoalitionActions";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { isSittingAssemblyMember } from "@/lib/legislature";
import {
  formatStamp,
  getCoalitionAgreements,
  getGameDateLabel,
  getSittingPresidentId,
  listPartiesForCoalition,
  partyLabel,
} from "@/lib/executive";

export const dynamic = "force-dynamic";

export default async function CoalitionPage() {
  const [gameDateLabel, agreements, parties, presidentId, account] = await Promise.all([
    getGameDateLabel(),
    getCoalitionAgreements(),
    listPartiesForCoalition(),
    getSittingPresidentId(),
    getCurrentAccount().catch(() => null),
  ]);
  const me = account ? await getOwnedPolitician(account.id) : null;
  const sitting = me ? await isSittingAssemblyMember(me.id) : false;
  const isPresident = Boolean(me && presidentId && me.id === presidentId);
  const canPropose = sitting || isPresident;

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">
          <Link href="/executive">Office of the President</Link>
        </p>
        <h1>Legislative agreements</h1>
        <p className="lo-page-sub">
          Coalition and confidence-and-supply understandings. They define cooperation in the
          Assembly; they do not invest or topple the President.
        </p>
      </div>
      <ExecutiveSubnav current="coalition" />

      <div className="lo-exec-grid">
        <section>
          {agreements.length === 0 ? (
            <p className="lo-agenda-empty">No agreements have been proposed.</p>
          ) : (
            <div className="lo-exec-ledger">
              {agreements.map((a) => (
                <article key={a.id} className="lo-exec-panel">
                  <h2 className="lo-exec-portfolio">{a.title}</h2>
                  <p className="lo-exec-meta">
                    {a.status}
                    {a.ratifiedAt ? ` · ratified ${formatStamp(a.ratifiedAt)}` : ` · ${formatStamp(a.createdAt)}`}
                  </p>
                  <p className="lo-exec-lede" style={{ marginTop: 8 }}>
                    {(a.partyIds ?? []).map((id) => partyLabel(id, parties)).join(" · ") || "No groups listed"}
                  </p>
                  {a.body ? <p className="lo-agenda-meta">{a.body}</p> : null}
                  {a.status === "proposed" && canPropose ? (
                    <div style={{ marginTop: 10 }}>
                      <RatifyCoalitionButton agreementId={a.id} />
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </section>
        <aside>
          <section className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Propose</h2>
            <CoalitionForm
              enabled={canPropose}
              parties={parties.map((p) => ({ id: p.id, shortName: p.shortName, name: p.name }))}
            />
          </section>
        </aside>
      </div>
    </GameShell>
  );
}
