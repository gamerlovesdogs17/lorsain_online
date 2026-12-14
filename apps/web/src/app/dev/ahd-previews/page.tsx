/**
 * FIXTURE PREVIEW — isolated AHD-inspired layout samples without Mongo.
 * Not production navigation. Labelled for visual benchmarking evidence.
 */
import Link from "next/link";
import {
  ORGANIZING_ACTIONS,
  directivesForPortfolio,
  standingRecognitionScore,
} from "@lorsain/sim-core";
import { PoliticalDesk } from "@/components/agenda/PoliticalDesk";
import { AgendaDueItem } from "@/components/agenda/AgendaDueItem";
import { OrganizingPanel } from "@/components/agenda/OrganizingPanel";
import { LegislativeFloorDesk } from "@/components/assembly/LegislativeFloorDesk";
import { GovernmentOppositionDesk } from "@/components/politics/GovernmentOppositionDesk";
import { MinisterialDirectiveDesk } from "@/components/executive/MinisterialDirectiveDesk";

export const dynamic = "force-dynamic";

const fixtureStanding = {
  publicRecognition: 0.28,
  constituencyFamiliarity: 0.41,
  partyInfluence: 0.22,
};

export default function AhdFixturePreviewsPage() {
  return (
    <main className="lo-main" style={{ paddingTop: 24 }}>
      <p
        style={{
          background: "var(--color-accent-soft, #e8eef5)",
          border: "1px solid var(--color-accent)",
          padding: "10px 14px",
          borderRadius: 6,
          fontWeight: 600,
        }}
      >
        FIXTURE PREVIEW — AHD-adapted desk patterns on Lorsain Concept B tokens. Not live world
        data.
      </p>

      <h1 style={{ fontFamily: "var(--font-serif)" }}>Visual harness</h1>
      <p className="lo-muted">
        Reference patterns from AHD <code>OfficeDashboardBody</code>, <code>DueSoonBody</code>, and
        influence queues — restyled for Terena.
      </p>

      <PoliticalDesk
        name="Amelia Varga"
        roleHints={["Unelected · Maris Coast", "Labour", "Organiser"]}
        actionsRemaining={3}
        actionsGranted={5}
        urgentCount={2}
        opportunityCount={4}
        profileHref="/politicians"
        links={[
          { href: "/elections", label: "Elections" },
          { href: "/assembly", label: "Assembly" },
          { href: "/parties", label: "Party HQ" },
        ]}
      />

      <div style={{ marginTop: 16 }}>
        <OrganizingPanel
          actions={ORGANIZING_ACTIONS.map((a) => ({
            id: a.id,
            label: a.label,
            description: a.description,
            apCost: a.apCost,
            requiresParty: a.requiresParty,
            requiresAllyTarget: a.requiresAllyTarget,
          }))}
          standing={fixtureStanding}
          recognitionScore={standingRecognitionScore(fixtureStanding)}
          hasParty
          allyOptions={[{ id: "00000000-0000-4000-8000-000000000001", name: "Fixture ally" }]}
        />
      </div>

      <section className="lo-card" style={{ marginTop: 16 }}>
        <h2 className="lo-agenda-heading">Due soon (fixture)</h2>
        <ul className="lo-agenda-list">
          <AgendaDueItem
            kind="Legislative vote"
            title="Housing Support Bill — final reading"
            detail="Closes in under 6 hours"
            href="/assembly"
            urgency="now"
          />
          <AgendaDueItem
            kind="Election"
            title="Filing closes — Maris Coast"
            detail="Home constituency"
            href="/elections"
            urgency="soon"
          />
          <AgendaDueItem
            kind="Notice"
            title="Party caucus tomorrow"
            detail="Organisational"
            urgency="later"
          />
        </ul>
      </section>

      <div style={{ marginTop: 16 }}>
        <LegislativeFloorDesk
          openVotes={2}
          governmentHint="welfare"
          oppositionHint="tax"
          occupiedSeats={218}
          totalSeats={420}
          majorityThreshold={211}
          bills={[
            {
              id: "fixture-1",
              shortCode: "HSB-12",
              title: "Housing Support Bill",
              stage: "Final reading",
              href: "/assembly",
            },
            {
              id: "fixture-2",
              shortCode: "LAB-4",
              title: "Workplace Bargaining Act",
              stage: "Committee",
              href: "/assembly",
            },
          ]}
        />
      </div>

      <GovernmentOppositionDesk
        governmentLabel="Government · Labour"
        oppositionLabel="Opposition · National Unity"
        governmentItems={[
          { domain: "welfare", direction: "raise", priority: 0.9 },
          { domain: "labor", direction: "raise", priority: 0.8 },
          { domain: "climate", direction: "raise", priority: 0.7 },
        ]}
        oppositionItems={[
          { domain: "welfare", direction: "lower", priority: 0.75 },
          { domain: "labor", direction: "lower", priority: 0.65 },
          { domain: "climate", direction: "hold", priority: 0.4 },
        ]}
        sourceNote="FIXTURE — not live world metadata."
      />

      <MinisterialDirectiveDesk
        portfolioName="Social Affairs"
        directives={directivesForPortfolio("Social Affairs")}
        enabled={false}
        governmentDomains={["ISS_WELFARE", "ISS_HOUSING"]}
      />

      <section className="lo-card lo-influence-panel" style={{ marginTop: 16 }}>
        <header className="lo-influence-panel-head">
          <div>
            <p className="lo-eyebrow">Influence queue (fixture)</p>
            <h2 className="lo-influence-title">Available political asks</h2>
          </div>
          <div className="lo-influence-standing">
            <span className="lo-influence-standing-label">Standing</span>
            <span className="lo-influence-standing-value">Cordial</span>
          </div>
        </header>
        <div className="lo-influence-queue">
          <div className="lo-influence-item">
            <div>
              <strong>Legislative support</strong>
              <p className="lo-muted" style={{ margin: "4px 0 0", fontSize: "0.82rem" }}>
                Request an explicit commitment on the open housing vote.
              </p>
            </div>
            <span className="lo-campaign-action-cost">1 AP</span>
          </div>
          <div className="lo-influence-item">
            <div>
              <strong>Campaign endorsement</strong>
              <p className="lo-muted" style={{ margin: "4px 0 0", fontSize: "0.82rem" }}>
                Ask for a public election endorsement.
              </p>
            </div>
            <span className="lo-campaign-action-cost">1 AP</span>
          </div>
        </div>
      </section>

      <p style={{ marginTop: 24 }}>
        <Link href="/agenda">← Agenda</Link>
      </p>
    </main>
  );
}
