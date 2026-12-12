import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "@lorsain/db/drizzle";
import { accounts } from "@lorsain/db/schema";
import { isAdminRole, isModeratorRole } from "@lorsain/db/services/admin";
import { GameShell } from "@/components/shell/GameShell";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { getAdminPath } from "@/lib/admin-path";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect("/login");
  const me = await getOwnedPolitician(account.id);
  const [row] = await getDb()
    .select({ settings: accounts.settings, username: accounts.username })
    .from(accounts)
    .where(eq(accounts.id, account.id))
    .limit(1);

  const staffModerator = isModeratorRole(account.role);
  const staffAdmin = isAdminRole(account.role);

  return (
    <GameShell
      gameDateLabel={formatGameDate(SCENARIO_START_DATE)}
      player={
        me
          ? {
              fullName: me.fullName,
              initials: me.fullName.slice(0, 2).toUpperCase(),
              partyShort: null,
              partyColor: "#5a7d8c",
              constituencyLabel: null,
            }
          : {
              fullName: account.username,
              initials: account.username.slice(0, 2).toUpperCase(),
              partyShort: null,
              partyColor: "#5a7d8c",
              constituencyLabel: null,
            }
      }
    >
      <div className="lo-page-title">
        <p className="lo-eyebrow">Account</p>
        <h1>Settings</h1>
        <p className="lo-page-sub">
          Notification preferences, data-saving mode, and account deletion. Deletion retires your
          human character — it never becomes an NPC.
        </p>
      </div>
      {staffModerator ? (
        <div className="lo-card" style={{ marginBottom: 16, maxWidth: 520 }}>
          <h2 style={{ fontSize: "1rem" }}>Staff tools</h2>
          <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            Signed in as <strong>{account.role}</strong>. Panels open automatically for your role.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link href="/moderation" className="lo-btn lo-btn-ghost">
              Moderation queue
            </Link>
            {staffAdmin ? (
              <Link href={getAdminPath()} className="lo-btn lo-btn-ghost">
                Administration
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
      <SettingsForm
        username={row?.username ?? account.username}
        initial={(row?.settings ?? {}) as Record<string, unknown>}
      />
    </GameShell>
  );
}
