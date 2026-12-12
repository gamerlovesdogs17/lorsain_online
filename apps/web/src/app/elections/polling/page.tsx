import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { getDb } from "@/lib/db";
import { listPublishedPolls, pollingAverage } from "@lorsain/db/services/polling-authoritative";
import { CANON_POLLSTERS } from "@lorsain/content/pollsters";

export const dynamic = "force-dynamic";

export default async function PollingPage() {
  const gameDateLabel = await getLiveGameDateLabel();
  const db = getDb();
  const polls = await listPublishedPolls(db, { limit: 30 }).catch(() => []);
  const avg = await pollingAverage(db).catch(() => ({
    average: {} as Record<string, number>,
    n: 0,
    methodology: "",
  }));

  const avgEntries = Object.entries(avg.average).sort((a, b) => b[1] - a[1]);
  const maxShare = avgEntries[0]?.[1] ?? 1;

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Elections</p>
          <h1>Polling desk</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            Published surveys from established pollsters. Figures are noisy observations, not the
            underlying electorate.
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <Link href="/elections" className="lo-btn lo-btn-ghost lo-btn-compact">
            Electoral calendar
          </Link>
          <span className="lo-pill">{CANON_POLLSTERS.length} pollsters</span>
          <span className="lo-pill">{polls.length} recent</span>
        </div>
      </div>

      <section className="lo-card">
        <h2>Polling average</h2>
        <p className="lo-muted">{avg.methodology || "No polls published yet."}</p>
        {avg.n > 0 ? (
          <div className="lo-poll-bars">
            {avgEntries.map(([party, share]) => (
              <div key={party} className="lo-poll-bar-row">
                <strong>{party}</strong>
                <div className="lo-poll-bar-track" aria-hidden>
                  <div
                    className="lo-poll-bar-fill"
                    style={{ width: `${Math.max(2, (share / maxShare) * 100)}%` }}
                  />
                </div>
                <span>{(share * 100).toFixed(1)}%</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="lo-muted">Averages appear after the first monthly fieldwork cycle.</p>
        )}
      </section>

      <section className="lo-card">
        <h2>Recent polls</h2>
        {polls.length === 0 ? (
          <p className="lo-muted">
            No polls on record yet. Fieldwork publishes on the monthly calendar, not when this page
            loads.
          </p>
        ) : (
          <ul className="lo-stack">
            {polls.map((p) => (
              <li key={p.id}>
                <strong>{p.pollsterName}</strong>
                {" · "}
                {p.fieldworkEnd}
                {" · n="}
                {p.sampleSize}
                <ul>
                  {Object.entries(p.results)
                    .sort((a, b) => b[1] - a[1])
                    .map(([party, share]) => (
                      <li key={party}>
                        {party}: {(share * 100).toFixed(1)}%
                      </li>
                    ))}
                  <li>Undecided: {(p.undecidedPct * 100).toFixed(1)}%</li>
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="lo-card">
        <h2>Pollsters</h2>
        <ul className="lo-stack">
          {CANON_POLLSTERS.map((p) => (
            <li key={p.id}>
              <strong>{p.name}</strong>
              {" · "}
              {p.method.replaceAll("_", " ")}
              {" · "}
              samples {p.sampleSizeMin}–{p.sampleSizeMax}
              {" · "}
              {p.cadence.replaceAll("_", " ")}
            </li>
          ))}
        </ul>
      </section>
    </GameShell>
  );
}
