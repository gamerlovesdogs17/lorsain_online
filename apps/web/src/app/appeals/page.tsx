import { redirect } from "next/navigation";
import { GameShell } from "@/components/shell/GameShell";
import { AppealForm } from "@/components/moderation/AppealForm";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

export default async function AppealsPage() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect("/login");
  const me = await getOwnedPolitician(account.id);

  return (
    <GameShell
      gameDateLabel={formatGameDate(SCENARIO_START_DATE)}
      player={{
        fullName: me?.fullName ?? account.username,
        initials: (me?.fullName ?? account.username).slice(0, 2).toUpperCase(),
        partyShort: null,
        partyColor: "#5a7d8c",
        constituencyLabel: null,
      }}
    >
      <div className="lo-page-title">
        <p className="lo-eyebrow">Moderation</p>
        <h1>Appeal</h1>
        <p className="lo-page-sub">
          Submit a written appeal for async human moderator review. Login remains available while
          suspended so you can appeal.
        </p>
      </div>
      <AppealForm />
    </GameShell>
  );
}
