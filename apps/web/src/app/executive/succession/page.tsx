import Link from "next/link";
import { desc, eq } from "@lorsain/db/drizzle";
import { presidentialTerms, politicians } from "@lorsain/db/schema";
import { GameShell } from "@/components/shell/GameShell";
import { ExecutiveSubnav } from "@/components/executive/ExecutiveSubnav";
import { getDb } from "@/lib/db";
import { formatStamp, getGameDateLabel, getSuccessionState } from "@/lib/executive";

export const dynamic = "force-dynamic";

export default async function SuccessionPage() {
  const db = getDb();
  const [gameDateLabel, state, history] = await Promise.all([
    getGameDateLabel(),
    getSuccessionState(),
    db
      .select({
        id: presidentialTerms.id,
        termIndex: presidentialTerms.termIndex,
        assumedAt: presidentialTerms.assumedAt,
        endedAt: presidentialTerms.endedAt,
        endReason: presidentialTerms.endReason,
        actingFor: presidentialTerms.actingFor,
        fullName: politicians.fullName,
        slug: politicians.slug,
      })
      .from(presidentialTerms)
      .innerJoin(politicians, eq(presidentialTerms.politicianId, politicians.id))
      .orderBy(desc(presidentialTerms.createdAt))
      .limit(12),
  ]);
  const acting = Boolean(state.term?.actingFor);

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">
          <Link href="/executive">Office of the President</Link>
        </p>
        <h1>Succession</h1>
        <p className="lo-page-sub">
          Article III vacancy: acting presidency for continuity. Acting service is not an elected
          term and does not reset the constitutional calendar.
        </p>
      </div>
      <ExecutiveSubnav current="succession" />

      <header className="lo-exec-masthead">
        <p className="lo-exec-office-label">{acting ? "Acting President" : "Sitting President"}</p>
        <h2 className="lo-exec-president-name">
          {state.president ? (
            <Link href={`/politicians/${state.president.slug}`}>{state.president.fullName}</Link>
          ) : (
            <span className="lo-exec-vacant">Vacant</span>
          )}
        </h2>
        <p className="lo-exec-termline">
          {acting && state.actingFor ? (
            <>
              Serving in place of{" "}
              <Link href={`/politicians/${state.actingFor.slug}`}>{state.actingFor.fullName}</Link>
            </>
          ) : state.president ? (
            <>
              Elected office · term {state.term?.termIndex ?? " - "} of {state.termLimit}
            </>
          ) : (
            "No live holder of the presidency"
          )}
          {state.term?.assumedAt ? ` · assumed ${formatStamp(state.term.assumedAt)}` : ""}
        </p>
        <div className="lo-exec-rule" aria-hidden="true" />
      </header>

      <div className="lo-exec-grid">
        <section>
          <div className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Constitutional line</h2>
            <p className="lo-exec-constitution">
              Upon a permanent vacancy, presidential authority passes in order to the Speaker of the
              National Assembly, the Minister of Justice, the Minister of Finance and the Minister of
              Foreign Affairs, each serving as Acting President while available.
            </p>
            <ol className="lo-exec-order">
              {state.line.map((row) => (
                <li key={row.officeId}>
                  <div>
                    <span className="lo-exec-order-office">{row.title}</span>
                    {row.holder ? (
                      <Link href={`/politicians/${row.holder.slug}`}>{row.holder.fullName}</Link>
                    ) : (
                      <span className="lo-exec-vacant">Office vacant</span>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            {state.nextAvailable ? (
              <p className="lo-agenda-meta" style={{ marginTop: 14 }}>
                First available successor: {state.nextAvailable.title}  - {" "}
                {state.nextAvailable.holder?.fullName}
              </p>
            ) : (
              <p className="lo-agenda-meta" style={{ marginTop: 14 }}>
                No available successor is currently seated in the constitutional line.
              </p>
            )}
          </div>

          <div className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Recent terms</h2>
            {history.length === 0 ? (
              <p className="lo-agenda-empty">No presidential terms recorded.</p>
            ) : (
              <div className="lo-exec-ledger">
                <div className="lo-exec-ledger-head">
                  <span>Officeholder</span>
                  <span>Term</span>
                  <span>Ended</span>
                </div>
                {history.map((row) => (
                  <div key={row.id} className="lo-exec-ledger-row">
                    <Link href={`/politicians/${row.slug}`}>{row.fullName}</Link>
                    <span>
                      {row.actingFor ? "Acting" : `#${row.termIndex}`}
                      {row.assumedAt ? ` · ${formatStamp(row.assumedAt)}` : ""}
                    </span>
                    <span>
                      {row.endedAt
                        ? `${formatStamp(row.endedAt)} (${(row.endReason ?? " - ").replaceAll("_", " ")})`
                        : "Sitting"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
        <aside>
          <section className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Pending assumption</h2>
            {state.pendingAssumption.length === 0 ? (
              <p className="lo-agenda-meta">
                No President-elect is waiting on the January 20 assumption date.
              </p>
            ) : (
              <ul className="lo-agenda-list">
                {state.pendingAssumption.map(({ term, person }) => (
                  <li key={term.id} className="lo-agenda-item">
                    <span className="lo-agenda-kind">Jan 20</span>
                    <span className="lo-agenda-title">{person?.fullName ?? "President-elect"}</span>
                    <span className="lo-agenda-detail">Assumes {formatStamp(term.assumedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Special election</h2>
            <p className="lo-agenda-meta">
              If more than 180 days remain before the regular presidential election, a special
              national RCV is held within 90 days. The winner serves the remainder of the term.
            </p>
          </section>
        </aside>
      </div>
    </GameShell>
  );
}
