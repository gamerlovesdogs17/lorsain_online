import { redirect } from "next/navigation";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { GameShell } from "@/components/shell/GameShell";
import { ModerationQueue } from "@/components/moderation/ModerationQueue";
import { getCurrentAccount } from "@/lib/auth-session";
import { isModeratorRole } from "@lorsain/db/services/admin";

export const dynamic = "force-dynamic";

export default async function ModerationPage() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect("/login");
  if (!isModeratorRole(account.role)) redirect("/agenda");

  return (
    <GameShell gameDateLabel={await getLiveGameDateLabel()}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Moderation</p>
        <h1>Portrait queue</h1>
        <p className="lo-page-sub">
          Review player reports. Removals restore the default portrait and block asset delivery.
        </p>
      </div>
      <ModerationQueue />
    </GameShell>
  );
}
