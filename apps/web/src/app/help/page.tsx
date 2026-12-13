import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { TerenaGuide } from "@/components/onboarding/TerenaGuide";
import { TutorialReplayButton } from "@/components/onboarding/BeginnerTutorial";
import { HelpSearch } from "@/components/onboarding/HelpSearch";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getLiveGameDateLabel } from "@/lib/live-world";

export const dynamic = "force-dynamic";

const SECTIONS = [
  {
    id: "getting-started",
    title: "Getting started",
    body: (
      <ol className="lo-help-list">
        <li>
          <Link href="/register">Create an account</Link>, then{" "}
          <Link href="/create">create a politician</Link> with a home constituency.
        </li>
        <li>
          Set political positions on your{" "}
          <Link href="/settings">profile settings</Link> once your politician exists.
        </li>
        <li>
          Join a <Link href="/parties">party</Link> or remain independent, then use your{" "}
          <Link href="/agenda">agenda</Link> as HQ.
        </li>
        <li>
          Follow the <Link href="/elections">electoral calendar</Link> and{" "}
          <Link href="/calendar">political calendar</Link> for deadlines.
        </li>
      </ol>
    ),
  },
  {
    id: "paused-world",
    title: "Paused world & prelaunch",
    body: (
      <>
        <p>
          Before official launch the world may show <strong>awaiting launch</strong> or{" "}
          <strong>paused</strong>. That is intentional — not a broken site.
        </p>
        <ul className="lo-help-list">
          <li>
            <strong>Available now:</strong> registration, politician creation, portraits (subject to
            moderation), ideology editing, party join/leave, browsing institutions, preparing
            leadership contests, filing where the game already allows it.
          </li>
          <li>
            <strong>Not available yet:</strong> casting leadership or election ballots, resolving
            contests, advancing the in-game calendar, and other competitive actions blocked while
            paused.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "elections",
    title: "Elections",
    body: (
      <ul className="lo-help-list">
        <li>
          National Assembly seats use multi-member constituencies and ranked voting (STV-style
          counting in the simulation).
        </li>
        <li>
          Open the <Link href="/elections">electoral calendar</Link> for maps and race stages
          (filing, campaign, voting).
        </li>
        <li>
          Individual campaign desks focus the map on your constituency when applicable.
        </li>
        <li>
          Published polling is an estimate — it is not the hidden electoral truth.
        </li>
      </ul>
    ),
  },
  {
    id: "parties",
    title: "Parties & leadership",
    body: (
      <ul className="lo-help-list">
        <li>
          Party pages are organized into Overview, Leadership, Platform, Elections, Caucuses,
          Members, and Management (for authorized officers).
        </li>
        <li>
          Parties with membership-elected leadership (e.g. Civic Reform) allow eligible members to{" "}
          <strong>challenge</strong> the sitting leader without the incumbent&apos;s permission,
          subject to a cooldown.
        </li>
        <li>
          Preparing a contest is allowed while paused; casting ballots waits for launch.
        </li>
      </ul>
    ),
  },
  {
    id: "legislature",
    title: "Legislature",
    body: (
      <ul className="lo-help-list">
        <li>
          The <Link href="/assembly">National Assembly</Link> shows composition, leadership, and
          business; bills live under <Link href="/assembly/bills">Bills</Link>.
        </li>
        <li>Open votes appear on your agenda when you hold a seat.</li>
        <li>There is no Prime Minister — the presidency is separate from the chamber.</li>
      </ul>
    ),
  },
  {
    id: "executive",
    title: "Executive & cabinet",
    body: (
      <ul className="lo-help-list">
        <li>
          The President appoints and dismisses ministers. See{" "}
          <Link href="/executive/cabinet">Cabinet</Link>.
        </li>
        <li>Environment may be intentionally vacant at scenario start until filled.</li>
      </ul>
    ),
  },
  {
    id: "ideology",
    title: "Political ideology",
    body: (
      <ul className="lo-help-list">
        <li>
          Positions use a signed scale on each canonical issue (−1 to +1). Unset is different from
          neutral zero.
        </li>
        <li>
          Party and caucus platforms are organizational; personal positions remain yours.
        </li>
        <li>Ideological change penalties are disabled by default in the current build.</li>
      </ul>
    ),
  },
  {
    id: "actions",
    title: "Political action allowances",
    body: (
      <ul className="lo-help-list">
        <li>
          While the world runs, political actions refresh with each processing tick (hourly
          processing; one in-game month per 24 active real hours).
        </li>
        <li>
          Remaining actions appear in the world status banner when you are signed in with a
          politician.
        </li>
        <li>Paused / awaiting-launch worlds do not consume competitive contest duration the same way running worlds do for ballots — preparation remains available.</li>
      </ul>
    ),
  },
  {
    id: "time",
    title: "Time & calendar",
    body: (
      <ul className="lo-help-list">
        <li>In-game dates follow the Terena calendar shown in the shell.</li>
        <li>
          Real-world deadlines (filing, voting, contests) respect your account timezone (default
          Central Time).
        </li>
        <li>
          Use the <Link href="/calendar">political calendar</Link> for a consolidated deadline list.
        </li>
      </ul>
    ),
  },
  {
    id: "glossary",
    title: "Glossary",
    body: (
      <dl className="lo-dl">
        <div>
          <dt>Constituency</dt>
          <dd>Multi-member electoral district for Assembly seats.</dd>
        </div>
        <div>
          <dt>Caucus / faction</dt>
          <dd>Internal party organization with its own optional platform.</dd>
        </div>
        <div>
          <dt>STV / ranked ballot</dt>
          <dd>Voters rank candidates; seats are filled by transferable counting.</dd>
        </div>
        <div>
          <dt>Leadership contest</dt>
          <dd>Internal party election for leader (and related rules by party).</dd>
        </div>
      </dl>
    ),
  },
  {
    id: "faq",
    title: "New player FAQ",
    body: (
      <dl className="lo-dl">
        <div>
          <dt>What is Lorsain?</dt>
          <dd>
            A persistent multiplayer political simulation set in the Republic of Terena. You play a
            politician — not a separate avatar class.
          </dd>
        </div>
        <div>
          <dt>What can I do right now?</dt>
          <dd>
            Check the world banner. While awaiting launch or paused, focus on creating your
            politician, setting positions, joining a party, preparing contests, and learning the
            map. See <Link href="/help#paused-world">Paused world</Link>.
          </dd>
        </div>
        <div>
          <dt>How do I become an elected politician?</dt>
          <dd>
            Choose a home constituency, join (or stay independent of) a party, file when elections
            open, campaign, then win a seat under STV counting. Start at{" "}
            <Link href="/elections">Elections</Link>.
          </dd>
        </div>
        <div>
          <dt>Which constituency should I choose?</dt>
          <dd>
            Pick a place you want to represent long-term. Relocating later may carry temporary
            electoral costs if that policy is enabled. Use the electoral map on Elections to explore
            districts.
          </dd>
        </div>
        <div>
          <dt>How do parties differ, and how do I join or lead one?</dt>
          <dd>
            Compare platforms and Assembly strength on <Link href="/parties">Parties</Link> and{" "}
            <Link href="/politics/compare">Compare parties</Link>. Join from a party page. Leadership
            rules vary — membership parties may allow challenges after a cooldown.
          </dd>
        </div>
        <div>
          <dt>What does ideology affect?</dt>
          <dd>
            Personal issue positions shape how voters and allies read you. Party platforms are
            organizational and separate from your personal dossier.
          </dd>
        </div>
        <div>
          <dt>What is a political action?</dt>
          <dd>
            A scarce monthly allowance for competitive political moves while the world is running.
            Remaining actions show in the world status banner.
          </dd>
        </div>
        <div>
          <dt>How do I introduce legislation?</dt>
          <dd>
            Sitting members draft bills under <Link href="/assembly/bills/new">Draft a bill</Link>.
            Introduction is blocked while paused — drafts save in your browser.
          </dd>
        </div>
        <div>
          <dt>Where should I go next?</dt>
          <dd>
            After character creation, open your <Link href="/agenda">Agenda</Link> checklist, then
            explore Parties, Elections, and Help tips as they appear.
          </dd>
        </div>
      </dl>
    ),
  },
] as const;

export default async function HelpPage() {
  const account = await getCurrentAccount().catch(() => null);
  const player = account ? await getShellPlayer(account.id, account.username) : null;
  const gameDateLabel = await getLiveGameDateLabel().catch(() => null);

  return (
    <GameShell gameDateLabel={gameDateLabel} player={player}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Help</p>
        <h1>Player handbook</h1>
        <p className="lo-page-sub">
          Practical reference for mechanics that exist in Lorsain today — not a wishlist.
        </p>
      </div>

      <HelpSearch
        sections={SECTIONS.map((s) => ({
          id: s.id,
          title: s.title,
        }))}
      />

      <div className="lo-help-sections">
        {SECTIONS.map((s) => (
          <section key={s.id} id={s.id} className="lo-card lo-help-section">
            <h2 style={{ fontSize: "1.05rem", marginBottom: 10 }}>{s.title}</h2>
            {s.body}
          </section>
        ))}
      </div>

      <div className="lo-card" style={{ marginTop: 20 }}>
        <h2 style={{ fontSize: "1.05rem", marginBottom: 10 }}>Beginner tutorial</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.9rem", color: "var(--color-text-muted)" }}>
          A short, dismissible walkthrough. Experienced players can skip it.
        </p>
        <TutorialReplayButton />
      </div>

      <div style={{ marginTop: 20 }}>
        <TerenaGuide variant={player?.hasPolitician ? "agenda" : "unelected"} />
      </div>

      <p style={{ marginTop: 24, fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
        Site photography credits and imagery policy:{" "}
        <Link href="/credits/imagery">Imagery attribution</Link>.
      </p>
    </GameShell>
  );
}
