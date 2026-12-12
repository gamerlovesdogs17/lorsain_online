import Link from "next/link";

/** Compact contextual guide  -  not an intrusive modal tutorial. */
export function TerenaGuide({ variant = "create" }: { variant?: "create" | "agenda" | "unelected" }) {
  if (variant === "create") {
    return (
      <aside className="lo-onboard" aria-label="Getting started">
        <h2 className="lo-onboard-title">Entering Terena</h2>
        <p className="lo-onboard-lede">
          Terena is a presidential republic. The National Assembly has 420 seats across 48 STV
          constituencies. The President is separately elected and appoints ministers  -  there is no
          Prime Minister.
        </p>
        <ol className="lo-onboard-steps">
          <li>Choose a home constituency and party affiliation.</li>
          <li>Build a career through statements, endorsements, campaigns, and legislation.</li>
          <li>Actions replenish each simulation tick (one in-game month ≈ one real day).</li>
          <li>
            Federal office is not required to play  -  party work and public politics remain available.
          </li>
        </ol>
        <p className="lo-onboard-meta">
          Invite-only community · Concept D institutional presentation ·{" "}
          <Link href="/assembly">See the Chamber</Link>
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
            <Link href="/messages">Communicate</Link> with colleagues  -  IC political talk and OOC
            coordination stay distinct.
          </li>
          <li>Publish statements, endorse allies, and join party contests.</li>
          <li>
            File for candidacy when <Link href="/elections">elections</Link> open.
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
        Deadlines are real-time institutional windows so players across timezones can participate.
      </p>
    </aside>
  );
}
