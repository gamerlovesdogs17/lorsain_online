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
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Supreme law</p>
          <h1>{constitution.document.title}</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            {constitution.document.preamble}
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <Link href="/constitution/amendments" className="lo-btn lo-btn-ghost lo-btn-compact">
            Amendment catalogue
          </Link>
          <Link href="/laws" className="lo-btn lo-btn-ghost lo-btn-compact">
            Statute book
          </Link>
        </div>
      </div>
      <ConstitutionBrowser document={constitution.document} />
    </GameShell>
  );
}
