import { GameShell } from "@/components/shell/GameShell";
import { formatGameDate } from "@lorsain/sim-core";
import { getBill } from "@/lib/legislature";
import { getLiveAssemblySnapshot } from "@/lib/assembly";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export default async function BillDetailPage({ params }: Params) {
  const { id } = await params;
  const [live, detail] = await Promise.all([getLiveAssemblySnapshot(), getBill(id)]);
  if (!detail) notFound();
  const { bill, votes, author } = detail;
  const provisions = (bill.provisions ?? []) as Array<{ lever: string; delta: number; note?: string }>;

  return (
    <GameShell gameDateLabel={formatGameDate(live.gameDate)}>
      <article className="lo-bill-doc">
        <div className="lo-page-title">
          <p className="lo-eyebrow">
            <Link href="/assembly/bills">Legislation</Link> · {bill.shortCode}
          </p>
          <h1>{bill.title}</h1>
          <p className="lo-page-sub">
            Status: <strong>{bill.status}</strong>
            {author ? (
              <>
                {" "}
                · Introduced by{" "}
                <Link href={`/politicians/${author.slug}`}>{author.fullName}</Link>
              </>
            ) : null}
            {bill.jurisdiction ? ` · ${bill.jurisdiction}` : ""}
          </p>
        </div>

        {bill.summary ? (
          <section className="lo-card" style={{ marginBottom: 16 }}>
            <h2 style={{ fontSize: "0.85rem" }}>Purpose</h2>
            <p style={{ margin: 0 }}>{bill.summary}</p>
          </section>
        ) : null}

        <section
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
          <h2 style={{ fontSize: "0.85rem" }}>Structured provisions</h2>
          {provisions.length === 0 ? (
            <p style={{ margin: 0, color: "var(--color-text-muted)" }}>
              No mechanical levers attached.
            </p>
          ) : (
            <ul>
              {provisions.map((p, i) => (
                <li key={i}>
                  <code>{p.lever}</code>: {p.delta > 0 ? "+" : ""}
                  {p.delta}
                  {p.note ? ` — ${p.note}` : ""}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lo-card" style={{ marginBottom: 16 }}>
          <h2 style={{ fontSize: "0.85rem" }}>Vote</h2>
          <p style={{ margin: 0, fontSize: "0.9rem" }}>
            Yes {bill.yesCount} · No {bill.noCount} · Abstain {bill.abstainCount}
            {bill.presidentialDecision ? ` · President: ${bill.presidentialDecision}` : ""}
          </p>
          {votes.length > 0 ? (
            <p style={{ margin: "8px 0 0", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
              Roll call recorded: {votes.length} votes
            </p>
          ) : (
            <p style={{ margin: "8px 0 0", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
              No roll call yet.
            </p>
          )}
          {bill.presidentialNote ? (
            <p style={{ margin: "8px 0 0", fontSize: "0.9rem" }}>{bill.presidentialNote}</p>
          ) : null}
        </section>
      </article>
    </GameShell>
  );
}
