import { GameShell } from "@/components/shell/GameShell";
import { BillActions } from "@/components/assembly/BillActions";
import { formatGameDate } from "@lorsain/sim-core";
import { getBill, getPresidentPoliticianId, isSittingAssemblyMember } from "@/lib/legislature";
import { getLiveAssemblySnapshot } from "@/lib/assembly";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { offices, officeHolders, partyMemberships } from "@lorsain/db/schema";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RollCallList } from "@/components/legislature/RollCallList";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export default async function BillDetailPage({ params }: Params) {
  const { id } = await params;
  const [live, detail, account] = await Promise.all([
    getLiveAssemblySnapshot(),
    getBill(id),
    getCurrentAccount().catch(() => null),
  ]);
  if (!detail) notFound();
  const { bill, author, legislativeVotes, amendments, debate, versions, rollCall } = detail;
  const provisions = (bill.provisions ?? []) as Array<{
    lever?: string;
    delta?: number;
    note?: string;
    provisionId?: string;
    optionId?: string;
    label?: string;
    change?: string;
  }>;
  const openVote = legislativeVotes.find((v) => v.status === "open") ?? null;

  const me = account ? await getOwnedPolitician(account.id) : null;
  const sitting = me ? await isSittingAssemblyMember(me.id) : false;
  const presidentId = await getPresidentPoliticianId();
  const isPresident = Boolean(me && presidentId && me.id === presidentId);
  const isAdmin =
    account?.role === "owner" || account?.role === "admin" || account?.role === "moderator";

  let isSpeaker = false;
  let canWhip = false;
  let partyId: string | null = null;
  if (me) {
    const db = getDb();
    const off = await db.select().from(offices).where(eq(offices.officeType, "assembly_speaker")).limit(1);
    if (off[0]) {
      const hold = await db
        .select()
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
    const mem = await db
      .select({ partyId: partyMemberships.partyId, role: partyMemberships.role })
      .from(partyMemberships)
      .where(and(eq(partyMemberships.politicianId, me.id), isNull(partyMemberships.leftAt)))
      .limit(1);
    if (mem[0]) {
      partyId = mem[0].partyId;
      canWhip = ["leader", "whip", "floor_leader"].includes(mem[0].role) || isAdmin;
    }
  }

  const nav = [
    { href: "#text", label: "Text" },
    { href: "#amendments", label: "Amendments" },
    { href: "#debate", label: "Debate" },
    { href: "#voting", label: "Voting" },
    { href: "#rollcall", label: "Roll call" },
    { href: "#history", label: "History" },
  ];

  return (
    <GameShell gameDateLabel={formatGameDate(live.gameDate)}>
      <article className="lo-bill-doc">
        <div className="lo-inst-banner">
          <div>
            <p className="lo-eyebrow">
              <Link href="/assembly/bills">Legislation</Link> · {bill.shortCode}
            </p>
            <h1>{bill.title}</h1>
            <p className="lo-page-sub" style={{ margin: 0 }}>
              Status: <strong>{bill.status}</strong>
              {author ? (
                <>
                  {" "}
                  · Introduced by <Link href={`/politicians/${author.slug}`}>{author.fullName}</Link>
                </>
              ) : null}
            </p>
          </div>
          <div className="lo-inst-banner-meta" aria-hidden>
            <span className="lo-pill">{bill.status}</span>
          </div>
        </div>

        <nav className="lo-bill-nav" aria-label="Bill sections">
          {nav.map((n) => (
            <a key={n.href} href={n.href} className="lo-bill-nav-link">
              {n.label}
            </a>
          ))}
        </nav>

        <div className="lo-agenda-grid">
          <div>
            {bill.summary ? (
              <section className="lo-card" style={{ marginBottom: 16 }}>
                <h2 style={{ fontSize: "0.85rem" }}>Purpose</h2>
                <p style={{ margin: 0 }}>{bill.summary}</p>
              </section>
            ) : null}

            <section
              id="text"
              className="lo-card"
              style={{
                marginBottom: 16,
                fontFamily: "var(--font-serif, Georgia, serif)",
                whiteSpace: "pre-wrap",
                lineHeight: 1.55,
              }}
            >
              <h2 style={{ fontSize: "0.85rem", fontFamily: "var(--font-sans, sans-serif)" }}>
                Legislative text
              </h2>
              <p style={{ margin: 0 }}>{bill.body || "No body text filed."}</p>
              <p
                style={{
                  marginTop: 12,
                  fontSize: "0.75rem",
                  color: "var(--color-text-muted)",
                  fontFamily: "var(--font-sans, sans-serif)",
                }}
              >
                Narrative text does not create hidden policy effects.
              </p>
            </section>

            <section className="lo-card" style={{ marginBottom: 16 }}>
              <h2 style={{ fontSize: "0.85rem" }}>What this bill changes</h2>
              {provisions.length === 0 ? (
                <p style={{ margin: 0, color: "var(--color-text-muted)" }}>
                  No mechanical policy levers attached.
                </p>
              ) : (
                <ul className="lo-plain-list">
                  {provisions.map((p, i) => {
                    const label =
                      p.label ||
                      p.change ||
                      p.note ||
                      (p.provisionId && p.optionId
                        ? `${p.provisionId.replace(/_/g, " ")} → ${p.optionId.replace(/_/g, " ")}`
                        : p.lever
                          ? `${String(p.lever).replace(/_/g, " ")}: ${(p.delta ?? 0) > 0 ? "+" : ""}${p.delta ?? 0}`
                          : "Provision");
                    return <li key={i}>{label}</li>;
                  })}
                </ul>
              )}
            </section>

            <section id="amendments" className="lo-card" style={{ marginBottom: 16 }}>
              <h2 style={{ fontSize: "0.85rem" }}>Amendments</h2>
              {amendments.length === 0 ? (
                <p className="lo-agenda-meta">No amendments filed.</p>
              ) : (
                <ul>
                  {amendments.map((a) => (
                    <li key={a.id}>
                      <strong>{a.title}</strong> · {a.status}
                      {a.bodyDelta ? (
                        <div style={{ fontSize: "0.8rem", marginTop: 4, opacity: 0.85 }}>{a.bodyDelta}</div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section id="debate" className="lo-card" style={{ marginBottom: 16 }}>
              <h2 style={{ fontSize: "0.85rem" }}>Debate</h2>
              {debate.length === 0 ? (
                <p className="lo-agenda-meta">No debate posts yet.</p>
              ) : (
                <ul className="lo-agenda-list">
                  {debate.map((d) => (
                    <li key={d.id} className="lo-agenda-item">
                      <span className="lo-agenda-kind">Floor</span>
                      <span className="lo-agenda-title">{d.body}</span>
                      <span className="lo-agenda-detail">{d.createdAt.toISOString().slice(0, 16)}Z</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section id="voting" className="lo-card" style={{ marginBottom: 16 }}>
              <h2 style={{ fontSize: "0.85rem" }}>Votes</h2>
              {legislativeVotes.length === 0 ? (
                <p className="lo-agenda-meta">No legislative votes opened.</p>
              ) : (
                <ul style={{ margin: 0, paddingLeft: 16, fontSize: "0.82rem" }}>
                  {legislativeVotes.map((v) => (
                    <li key={v.id}>
                      {v.purpose} · bill v{v.billVersion} · {v.status}
                      {v.passed == null ? "" : v.passed ? " · passed" : " · failed"}
                      {v.status === "resolved"
                        ? ` (${v.yesCount}/${v.noCount}/${v.abstainCount})`
                        : ""}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section id="rollcall" className="lo-card" style={{ marginBottom: 16 }}>
              <h2 style={{ fontSize: "0.85rem" }}>Roll call</h2>
              {rollCall.length === 0 ? (
                <p className="lo-agenda-meta">No ballots recorded for the latest vote.</p>
              ) : (
                <RollCallList ballots={rollCall} />
              )}
            </section>

            <section id="history" className="lo-card" style={{ marginBottom: 16 }}>
              <h2 style={{ fontSize: "0.85rem" }}>Legislative history</h2>
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: "0.82rem" }}>
                {versions.map((v) => (
                  <li key={v.id}>
                    Version {v.version}
                    {v.note ? `  -  ${v.note}` : ""}
                  </li>
                ))}
                {bill.presidentialDecision ? (
                  <li>Presidential decision: {bill.presidentialDecision}</li>
                ) : null}
                {bill.presidentialNote ? <li>{bill.presidentialNote}</li> : null}
                <li>Current status: {bill.status}</li>
              </ul>
            </section>
          </div>

          <aside>
            <section className="lo-card" style={{ marginBottom: 12 }}>
              <h2 className="lo-agenda-heading">Status</h2>
              <p className="lo-agenda-meta">
                Yes {bill.yesCount} · No {bill.noCount} · Abstain {bill.abstainCount}
              </p>
              {bill.presidentialDecision ? (
                <p className="lo-agenda-meta">President: {bill.presidentialDecision}</p>
              ) : null}
              {openVote ? (
                <p className="lo-agenda-meta">
                  Open {openVote.purpose} vote · closes {openVote.closesAt.toISOString().slice(0, 16)}Z
                </p>
              ) : null}
            </section>

            <section className="lo-card" style={{ marginBottom: 12 }}>
              <h2 className="lo-agenda-heading">Actions</h2>
              <BillActions
                billId={bill.id}
                status={bill.status}
                openVoteId={openVote?.id}
                canAct={Boolean(me)}
                isSitting={sitting}
                isSpeaker={isSpeaker}
                isPresident={isPresident}
                isAdmin={Boolean(isAdmin)}
                canWhip={canWhip}
                partyId={partyId}
              />
            </section>

            <section className="lo-card">
              <h2 className="lo-agenda-heading">Sponsorship</h2>
              <p className="lo-agenda-meta">
                {author ? (
                  <Link href={`/politicians/${author.slug}`}>{author.fullName}</Link>
                ) : (
                  "Unknown"
                )}
              </p>
              <p className="lo-agenda-meta">Introduced {bill.introducedAt.toISOString().slice(0, 10)}</p>
            </section>
          </aside>
        </div>
      </article>
    </GameShell>
  );
}
