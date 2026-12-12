import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { ExecutiveSubnav } from "@/components/executive/ExecutiveSubnav";
import { ProgrammeForm } from "@/components/executive/ProgrammeForm";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import {
  getExecutiveOfficeFor,
  getGameDateLabel,
  getProgrammeItems,
} from "@/lib/executive";

export const dynamic = "force-dynamic";

export default async function ProgrammePage() {
  const [gameDateLabel, items, account] = await Promise.all([
    getGameDateLabel(),
    getProgrammeItems(),
    getCurrentAccount().catch(() => null),
  ]);
  const me = account ? await getOwnedPolitician(account.id) : null;
  const office = me ? await getExecutiveOfficeFor(me.id) : null;
  const canEdit = Boolean(office?.isPresident || office?.minister);

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">
          <Link href="/executive">Office of the President</Link>
        </p>
        <h1>Government programme</h1>
        <p className="lo-page-sub">
          Public legislative agenda of the sitting executive. Passage still requires the Assembly;
          this list tracks commitments, not enacted law.
        </p>
      </div>
      <ExecutiveSubnav current="programme" />

      <div className="lo-exec-grid">
        <section>
          {items.length === 0 ? (
            <p className="lo-agenda-empty">No programme items have been recorded.</p>
          ) : (
            <ul className="lo-agenda-list">
              {items.map((item) => (
                <li key={item.id} className="lo-agenda-item">
                  <span className="lo-agenda-kind">{item.status}</span>
                  <span className="lo-agenda-title">{item.title}</span>
                  <span className="lo-agenda-detail">
                    {item.notes ?? "No note"}
                    {item.billId ? (
                      <>
                        {" "}
                        · <Link href={`/assembly/bills/${item.billId}`}>linked bill</Link>
                      </>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside>
          <section className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Add commitment</h2>
            <ProgrammeForm enabled={canEdit} />
          </section>
        </aside>
      </div>
    </GameShell>
  );
}
