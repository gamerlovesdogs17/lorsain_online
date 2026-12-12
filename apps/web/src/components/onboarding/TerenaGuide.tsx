import Link from "next/link";

/** Compact contextual guide  -  not an intrusive modal tutorial. */
export function TerenaGuide({ variant = "create" }: { variant?: "create" | "agenda" | "unelected" }) {
  if (variant === "create") {
    return (
      <aside className="lo-onboard" aria-label="Getting started">
        <h2 className="lo-onboard-title">Entering Terena</h2>
        <p className="lo-onboard-lede">
          Terena is a presidential republic. The National Assembly has 420 seats across 48 STV
          constituencies. The President is separately elected and appoints ministers. There is no
          Prime Minister.
        </p>
        <ol className="lo-onboard-steps">
          <li>Create a politician, then join a party and faction.</li>
          <li>
            Set <Link href="/issues">policy positions</Link>, publish statements, and seek
            endorsements.
          </li>
          <li>
            Prepare for nominations under your party&apos;s rules and file when{" "}
            <Link href="/elections">elections</Link> open.
          </li>
          <li>Five political actions replenish each in-game month (about one real day while running).</li>
          <li>Office is not required. Party work, campaigns and public politics remain available.</li>
        </ol>
        <p className="lo-onboard-meta">
          <Link href="/assembly">Assembly</Link>
          {" · "}
          <Link href="/parties">Parties</Link>
          {" · "}
          <Link href="/elections/polling">Polling</Link>
          {" · "}
          <Link href="/history">History</Link>
        </p>
      </aside>
    );
  }

  if (variant === "unelected") {
    return (
      <aside className="lo-onboard" aria-label="Unelected opportunities">
        <h2 className="lo-onboard-title">Between elections</h2>
        <ul className="lo-onboard-steps">
          <li>
            <Link href="/messages">Communicate</Link> with colleagues. In-character political talk and
            out-of-character coordination stay distinct.
          </li>
          <li>
            Set positions on <Link href="/issues">issues</Link>, publish statements, and endorse
            allies.
          </li>
          <li>
            Join a faction, file for leadership or nomination contests, and cast ranked ballots on
            the party page under the party&apos;s selectorate rules.
          </li>
          <li>
            File for candidacy when <Link href="/elections">elections</Link> open. Check{" "}
            <Link href="/elections/polling">polling</Link> before you campaign.
          </li>
          <li>Follow Assembly and executive business even without a seat.</li>
        </ul>
      </aside>
    );
  }

  return (
    <aside className="lo-onboard" aria-label="Agenda guidance">
      <h2 className="lo-onboard-title">Political opportunities</h2>
      <p className="lo-onboard-lede">
        Your agenda lists open votes, campaigns, messages, and executive duties that apply to you.
        Deadlines use real-time institutional windows so players across time zones can participate.
      </p>
    </aside>
  );
}
