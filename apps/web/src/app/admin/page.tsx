import { notFound, redirect } from "next/navigation";
import { GameShell } from "@/components/shell/GameShell";
import { ModerationQueue } from "@/components/moderation/ModerationQueue";
import { AdminAppeals } from "@/components/admin/AdminAppeals";
import { AdminBootstrap } from "@/components/admin/AdminBootstrap";
import { AdminInvites } from "@/components/admin/AdminInvites";
import { AdminStaff } from "@/components/admin/AdminStaff";
import { AdminWorldTiming } from "@/components/admin/AdminWorldTiming";
import { AdminOpsOverview } from "@/components/admin/AdminOpsOverview";
import { AdminPartyBranding } from "@/components/admin/AdminPartyBranding";
import { AdminUxSettings } from "@/components/admin/AdminUxSettings";
import { AdminNpcAutonomy } from "@/components/admin/AdminNpcAutonomy";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { isAdminRole, isBootstrapUsername, loadAdminDashboard } from "@lorsain/db/services/admin";
import { getAdminPath } from "@/lib/admin-path";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { getShellPlayer } from "@/lib/owned-politician";
import { npcAutonomyFromWorldMeta } from "@lorsain/sim-core";
import { worldState } from "@lorsain/db/schema";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Administration",
  robots: { index: false, follow: false },
};

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

export default async function AdminPage() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect("/login");

  const canLegacyBootstrap = isBootstrapUsername(account.username);
  if (!isAdminRole(account.role) && !canLegacyBootstrap) notFound();
  const gameDateLabel = await getLiveGameDateLabel();
  const shellPlayer = await getShellPlayer(account.id, account.username);

  if (!isAdminRole(account.role)) {
    return (
      <GameShell gameDateLabel={gameDateLabel} player={shellPlayer}>
        <div className="lo-page-title">
          <p className="lo-eyebrow">Operations</p>
          <h1>Administration</h1>
          <p className="lo-page-sub">
            Prefer <a href="/owner-setup">/owner-setup</a> with OWNER_BOOTSTRAP_SECRET. Legacy username
            claim remains for migration only.
          </p>
        </div>
        <AdminBootstrap />
      </GameShell>
    );
  }

  const db = getDb();
  const data = await loadAdminDashboard(db, {
    id: account.id,
    username: account.username,
    role: account.role,
  });
  const pop = data.population;
  const [wsMeta] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const npcAutonomy = npcAutonomyFromWorldMeta(wsMeta?.metadata);

  return (
    <GameShell gameDateLabel={gameDateLabel} player={shellPlayer}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Operations</p>
        <h1>Administration</h1>
        <p className="lo-page-sub">
          Secondary staff tools at {getAdminPath()}. Population repairs never convert humans into
          NPCs. Admins cannot invent election results or force-resolve contests via HTTP. Destructive
          actions require password confirmation.
        </p>
        <p>
          <a href="/admin/offices" className="lo-btn lo-btn-primary lo-btn-compact">
            Political office management
          </a>
        </p>
      </div>

      <div className="lo-stat-row">
        <div className="lo-card lo-stat">
          <p className="lo-stat-label">On-stage figures</p>
          <p className="lo-stat-value">
            {pop.countedTowardTarget}
            <span className="lo-stat-suffix"> / {pop.softActiveTarget}</span>
          </p>
        </div>
        <div className="lo-card lo-stat">
          <p className="lo-stat-label">Open reports</p>
          <p className="lo-stat-value">{data.openReportCount}</p>
        </div>
        <div className="lo-card lo-stat">
          <p className="lo-stat-label">Open appeals</p>
          <p className="lo-stat-value">{data.openAppealCount}</p>
        </div>
        <div className="lo-card lo-stat">
          <p className="lo-stat-label">Reserve NPCs</p>
          <p className="lo-stat-value">{pop.reserveNpcs}</p>
        </div>
      </div>

      <nav className="lo-admin-nav" aria-label="Admin sections">
        <a href="#ops">Operations</a>
        <a href="#world-timing">World timing</a>
        <a href="#npc-autonomy">NPC autonomy</a>
        <a href="#ux-settings">UX settings</a>
        <a href="#party-branding">Party branding</a>
        <a href="#population">Population</a>
        <a href="#reports">Reports</a>
        <a href="#appeals">Appeals</a>
        <a href="#staff">Staff</a>
        <a href="#invites">Invites</a>
        <a href="#audit">Audit</a>
      </nav>

      <section className="lo-admin-section" id="ops">
        <h2>Operations</h2>
        <AdminOpsOverview />
      </section>

      <section className="lo-admin-section" id="world-timing">
        <h2>World timing and registration</h2>
        <AdminWorldTiming />
      </section>

      <section className="lo-admin-section" id="npc-autonomy">
        <h2>NPC autonomy</h2>
        <AdminNpcAutonomy initialLevel={npcAutonomy.level} />
      </section>

      <section className="lo-admin-section" id="ux-settings">
        <h2>Player UX settings</h2>
        <AdminUxSettings />
      </section>

      <section className="lo-admin-section" id="party-branding">
        <h2>Party branding</h2>
        <AdminPartyBranding />
      </section>

      <section className="lo-admin-section" id="population">
        <h2>Population</h2>
        <div className="lo-card">
          <table className="lo-table">
            <tbody>
              <tr>
                <th>Active humans</th>
                <td>{pop.activeHumans}</td>
                <th>Inactive humans</th>
                <td>{pop.inactiveHumans}</td>
              </tr>
              <tr>
                <th>Active NPCs</th>
                <td>{pop.activeNpcs}</td>
                <th>Reserve NPCs</th>
                <td>{pop.reserveNpcs}</td>
              </tr>
              <tr>
                <th>Retired humans</th>
                <td>{pop.retiredHumans}</td>
                <th>Humans in reserve</th>
                <td>{pop.humansInReserve}</td>
              </tr>
            </tbody>
          </table>
          {pop.humansInReserve > 0 ? (
            <p className="lo-form-error" style={{ marginTop: 12 }}>
              Inconsistency: human rows in reserve. Do not convert them to NPCs  -  repair via the
              population service only.
            </p>
          ) : (
            <p className="lo-field-hint" style={{ marginTop: 12 }}>
              Delta from soft target: {pop.deltaFromTarget > 0 ? "+" : ""}
              {pop.deltaFromTarget}. Inspection only on this panel.
            </p>
          )}
        </div>
      </section>

      <section className="lo-admin-section" id="reports">
        <h2>Reports</h2>
        <ModerationQueue />
      </section>

      <section className="lo-admin-section" id="appeals">
        <h2>Appeals</h2>
        <AdminAppeals
          appeals={data.appeals.map((a) => ({
            id: a.id,
            reason: a.reason,
            status: a.status,
            createdAt: iso(a.createdAt) ?? "",
            username: a.username,
          }))}
        />
      </section>

      <section className="lo-admin-section" id="staff">
        <h2>Staff</h2>
        <AdminStaff isOwner={account.role === "owner"} />
      </section>

      <section className="lo-admin-section" id="invites">
        <h2>Invites</h2>
        <AdminInvites
          invites={data.invites.map((inv) => ({
            id: inv.id,
            note: inv.note,
            maxUses: inv.maxUses,
            useCount: inv.useCount,
            expiresAt: iso(inv.expiresAt),
            revokedAt: iso(inv.revokedAt),
            createdAt: iso(inv.createdAt) ?? "",
          }))}
        />
      </section>

      <section className="lo-admin-section" id="audit">
        <h2>Audit log</h2>
        <div className="lo-card" style={{ overflowX: "auto" }}>
          {data.audit.length === 0 ? (
            <p style={{ margin: 0, color: "var(--color-text-muted)" }}>No audit entries yet.</p>
          ) : (
            <table className="lo-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Event</th>
                  <th>Target</th>
                </tr>
              </thead>
              <tbody>
                {data.audit.map((row) => (
                  <tr key={row.id}>
                    <td>{iso(row.createdAt)?.slice(0, 19).replace("T", " ") ?? " - "}</td>
                    <td>{row.eventType}</td>
                    <td>
                      {[row.targetEntity, row.targetId].filter(Boolean).join(" · ") || " - "}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </GameShell>
  );
}
