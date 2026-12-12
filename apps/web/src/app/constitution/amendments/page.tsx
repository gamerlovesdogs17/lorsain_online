import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { AmendmentProposePanel } from "@/components/constitution/AmendmentProposePanel";
import { AMENDMENT_SUBJECTS } from "@lorsain/content/constitution/amendments";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { isSittingAssemblyMember } from "@/lib/legislature";
import { getDb } from "@/lib/db";
import { getConstitutionalState } from "@lorsain/db/services/constitution";

export const dynamic = "force-dynamic";

export default async function ConstitutionAmendmentsPage() {
  const gameDateLabel = await getLiveGameDateLabel();
  const account = await getCurrentAccount().catch(() => null);
  const me = account ? await getOwnedPolitician(account.id) : null;
  const canPropose = me ? await isSittingAssemblyMember(me.id) : false;
  const state = await getConstitutionalState(getDb()).catch(() => null);

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Supreme law</p>
        <h1>Amendment catalogue</h1>
        <p className="lo-page-sub">
          Propose a constitutional amendment for Assembly supermajority. Some alternatives also
          require provincial ratification before order patches apply.{" "}
          <Link href="/constitution">Read the Constitution</Link>
        </p>
      </div>

      {state?.order ? (
        <div className="lo-card" style={{ marginBottom: 14 }}>
          <h2 style={{ fontSize: "0.95rem" }}>Live constitutional order</h2>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.85rem" }}>
            <li>Party system: {state.order.partySystem}</li>
            <li>Civil liberties: {state.order.civilLiberties}</li>
            <li>Provincial competence: {state.order.provincialCompetence}</li>
            <li>Local government: {state.order.localGovernment}</li>
          </ul>
        </div>
      ) : null}

      {state?.proposals?.length ? (
        <div className="lo-card" style={{ marginBottom: 14 }}>
          <h2 style={{ fontSize: "0.95rem" }}>Active proposals</h2>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.85rem" }}>
            {state.proposals.map((p) => (
              <li key={p.id}>
                {p.title} — {p.status}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <AmendmentProposePanel subjects={[...AMENDMENT_SUBJECTS]} canPropose={canPropose} />

      <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
        Catalogue entries: {AMENDMENT_SUBJECTS.length} subjects. Full `.orig` archive retains
        unsupported alternatives for parity documentation.
      </p>
    </GameShell>
  );
}
