import { GameShell } from "@/components/shell/GameShell";
import { BillDraftForm } from "@/components/legislature/BillDraftForm";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { getCurrentAccount } from "@/lib/auth-session";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function NewBillPage() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect("/login");
  const gameDateLabel = await getLiveGameDateLabel();
  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Legislation</p>
        <h1>Draft a bill</h1>
        <p className="lo-page-sub">
          Choose policy changes from the statute catalogue, then set a title and summary.
        </p>
      </div>
      <BillDraftForm />
    </GameShell>
  );
}
