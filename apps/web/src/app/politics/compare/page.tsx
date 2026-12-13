import Link from "next/link";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { inArray, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { parties, partyPlatformPositions } from "@lorsain/db/schema";
import { getCanonicalPartyPlatform } from "@lorsain/content/party-platforms";
import { OrientationMeters } from "@/components/viz/OrientationMeters";
import { SeatCompositionBar } from "@/components/viz/SeatCompositionBar";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<{ a?: string; b?: string }>;
};

export default async function PartyComparePage({ searchParams }: Props) {
  const sp = await searchParams;
  const account = await getCurrentAccount().catch(() => null);
  const shellPlayer = account ? await getShellPlayer(account.id, account.username) : null;
  const db = getDb();

  const all = await db
    .select({
      id: parties.id,
      canonId: parties.canonId,
      name: parties.name,
      shortName: parties.shortName,
      colorHex: parties.colorHex,
      assemblySeats: parties.assemblySeats,
    })
    .from(parties)
    .where(isNull(parties.dissolvedAt));

  const byCanon = new Map(all.map((p) => [p.canonId, p]));
  const defaultA = all.sort((x, y) => y.assemblySeats - x.assemblySeats)[0]?.canonId ?? "";
  const defaultB =
    all.sort((x, y) => y.assemblySeats - x.assemblySeats)[1]?.canonId ?? defaultA;

  const aId = byCanon.has(sp.a ?? "") ? (sp.a as string) : defaultA;
  const bId = byCanon.has(sp.b ?? "") ? (sp.b as string) : defaultB;
  const partyA = byCanon.get(aId)!;
  const partyB = byCanon.get(bId)!;

  const liveRows = await db
    .select({
      partyId: partyPlatformPositions.partyId,
      issueId: partyPlatformPositions.issueId,
      position: partyPlatformPositions.position,
    })
    .from(partyPlatformPositions)
    .where(inArray(partyPlatformPositions.partyId, [partyA.id, partyB.id]));

  const liveA: Record<string, number> = {};
  const liveB: Record<string, number> = {};
  for (const row of liveRows) {
    const target = row.partyId === partyA.id ? liveA : liveB;
    target[row.issueId] = Number(row.position);
  }
  const platformA =
    Object.keys(liveA).length > 0 ? liveA : getCanonicalPartyPlatform(partyA.canonId);
  const platformB =
    Object.keys(liveB).length > 0 ? liveB : getCanonicalPartyPlatform(partyB.canonId);

  const totalSeats = all.reduce((s, p) => s + p.assemblySeats, 0) || 420;
  const majority = Math.floor(totalSeats / 2) + 1;

  return (
    <GameShell gameDateLabel={await getLiveGameDateLabel()} player={shellPlayer}>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Politics</p>
          <h1>Compare parties</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            Side-by-side Assembly strength and derived ideological orientations from live platforms.
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <Link href="/parties" className="lo-btn lo-btn-ghost lo-btn-compact">
            All parties
          </Link>
        </div>
      </div>

      <form className="lo-card lo-viz-compare-form" method="get">
        <label className="lo-field">
          <span>Party A</span>
          <select className="lo-input" name="a" defaultValue={aId}>
            {all
              .slice()
              .sort((x, y) => x.name.localeCompare(y.name))
              .map((p) => (
                <option key={p.canonId} value={p.canonId}>
                  {p.name} ({p.shortName})
                </option>
              ))}
          </select>
        </label>
        <label className="lo-field">
          <span>Party B</span>
          <select className="lo-input" name="b" defaultValue={bId}>
            {all
              .slice()
              .sort((x, y) => x.name.localeCompare(y.name))
              .map((p) => (
                <option key={p.canonId} value={p.canonId}>
                  {p.name} ({p.shortName})
                </option>
              ))}
          </select>
        </label>
        <button type="submit" className="lo-btn lo-btn-primary">
          Update comparison
        </button>
      </form>

      <section className="lo-card" style={{ marginTop: 16 }}>
        <h2 style={{ fontSize: "1.05rem" }}>Assembly seats</h2>
        <SeatCompositionBar
          parties={[
            {
              id: partyA.id,
              short: partyA.shortName,
              name: partyA.name,
              color: partyA.colorHex,
              seats: partyA.assemblySeats,
            },
            {
              id: partyB.id,
              short: partyB.shortName,
              name: partyB.name,
              color: partyB.colorHex,
              seats: partyB.assemblySeats,
            },
          ]}
          totalSeats={totalSeats}
          majorityThreshold={majority}
          caption={`${partyA.shortName} ${partyA.assemblySeats} · ${partyB.shortName} ${partyB.assemblySeats} (of ${totalSeats}; majority ${majority})`}
        />
      </section>

      <section className="lo-card" style={{ marginTop: 16 }}>
        <h2 style={{ fontSize: "1.05rem" }}>Ideological orientations</h2>
        <p className="lo-muted">
          Markers show {partyA.shortName} (
          <span className="lo-party-dot" style={{ background: partyA.colorHex, display: "inline-block" }} />
          ) against {partyB.shortName} (
          <span className="lo-party-dot" style={{ background: partyB.colorHex, display: "inline-block" }} />
          ). Derived from issue platforms — not separate stored scores.
        </p>
        <OrientationMeters
          positions={platformA}
          primaryLabel={partyA.shortName}
          primaryColor={partyA.colorHex}
          compare={{
            label: partyB.shortName,
            positions: platformB,
            color: partyB.colorHex,
          }}
        />
        <p style={{ marginTop: 12, fontSize: "0.85rem" }}>
          <Link href={`/parties/${partyA.canonId}`}>Open {partyA.name}</Link>
          {" · "}
          <Link href={`/parties/${partyB.canonId}`}>Open {partyB.name}</Link>
        </p>
      </section>
    </GameShell>
  );
}
