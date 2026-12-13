import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAdminRole } from "@lorsain/db/services/admin";
import { GameShell } from "@/components/shell/GameShell";
import { AdminOfficeManager } from "@/components/admin/AdminOfficeManager";
import { getCurrentAccount } from "@/lib/auth-session";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { getShellPlayer } from "@/lib/owned-politician";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Political offices",
  robots: { index: false, follow: false },
};

export default async function AdminOfficesPage() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect("/login");
  if (!isAdminRole(account.role)) notFound();

  const shellPlayer = await getShellPlayer(account.id, account.username);

  return (
    <GameShell gameDateLabel={await getLiveGameDateLabel()} player={shellPlayer}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Operations</p>
        <h1>Political office management</h1>
        <p className="lo-page-sub">
          Assign or correct Assembly seats, Presidency, Speaker, cabinet portfolios, and party
          leadership roles. Account roles are unchanged. Allowed while the world is paused.
        </p>
        <p>
          <Link href="/admin" className="lo-btn lo-btn-ghost lo-btn-compact">
            ← Administration
          </Link>
        </p>
      </div>
      <AdminOfficeManager />
    </GameShell>
  );
}
