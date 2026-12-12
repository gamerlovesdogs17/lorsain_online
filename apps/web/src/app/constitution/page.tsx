import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { ConstitutionBrowser } from "@/components/constitution/ConstitutionBrowser";
import { getLiveGameDateLabel } from "@/lib/live-world";
import constitution from "@lorsain/content/constitution";

export const dynamic = "force-dynamic";

export default async function ConstitutionPage() {
  const gameDateLabel = await getLiveGameDateLabel();
  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Supreme law</p>
        <h1>{constitution.document.title}</h1>
        <p className="lo-page-sub">
          {constitution.document.preamble}{" "}
          <Link href="/constitution/amendments">Amendment catalogue</Link>
        </p>
      </div>
      <ConstitutionBrowser document={constitution.document} />
    </GameShell>
  );
}
