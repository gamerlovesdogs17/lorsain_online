import Link from "next/link";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { and, eq, inArray, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import {
  accountOwnership,
  parties,
  partyMemberships,
  partyPlatformPositions,
  politicians,
} from "@lorsain/db/schema";
import { partyAssetUrl } from "@/lib/party-images";
import { getCanonicalPartyPlatform } from "@lorsain/content/party-platforms";
import { deriveBroadOrientations, formatSignedDisplay } from "@lorsain/content/stance-registry";
import { getApprovedPortraitUrls } from "@/lib/portraits-batch";
import { PoliticianPortrait } from "@/components/ui/PoliticianPortrait";
import { SeatCompositionBar } from "@/components/viz/SeatCompositionBar";
import { initialsFromName } from "@/lib/slug";

export const dynamic = "force-dynamic";

export default async function PartiesPage() {
  const account = await getCurrentAccount().catch(() => null);
  const shellPlayer = account ? await getShellPlayer(account.id, account.username) : null;
  const db = getDb();

  const partyRows = await db.select().from(parties).where(isNull(parties.dissolvedAt));
  const activeMemberships = await db
    .select({ partyId: partyMemberships.partyId })
    .from(partyMemberships)
    .where(isNull(partyMemberships.leftAt));
  const countByParty = new Map<string, number>();
  for (const m of activeMemberships) {
    countByParty.set(m.partyId, (countByParty.get(m.partyId) ?? 0) + 1);
  }

  const leaders = await db
    .select({
      partyId: partyMemberships.partyId,
      politicianId: politicians.id,
      fullName: politicians.fullName,
      slug: politicians.slug,
    })
    .from(partyMemberships)
    .innerJoin(politicians, eq(partyMemberships.politicianId, politicians.id))
    .where(and(isNull(partyMemberships.leftAt), eq(partyMemberships.role, "leader")));
  const leaderByParty = new Map(leaders.map((l) => [l.partyId, l]));
  const portraitUrls = await getApprovedPortraitUrls(leaders.map((l) => l.politicianId));

  const partyIds = partyRows.map((p) => p.id);
  const liveRows = partyIds.length
    ? await db
        .select({
          partyId: partyPlatformPositions.partyId,
          issueId: partyPlatformPositions.issueId,
          position: partyPlatformPositions.position,
        })
        .from(partyPlatformPositions)
        .where(inArray(partyPlatformPositions.partyId, partyIds))
    : [];
  const liveByParty = new Map<string, Record<string, number>>();
  for (const row of liveRows) {
    const cur = liveByParty.get(row.partyId) ?? {};
    cur[row.issueId] = Number(row.position);
    liveByParty.set(row.partyId, cur);
  }

  let myPartyId: string | null = null;
  if (account) {
    const owned = await db
      .select({ id: politicians.id })
      .from(accountOwnership)
      .innerJoin(politicians, eq(accountOwnership.politicianId, politicians.id))
      .where(and(eq(accountOwnership.accountId, account.id), isNull(accountOwnership.releasedAt)))
      .limit(1);
    const ownedId = owned[0]?.id ?? null;
    if (ownedId) {
      const mem = await db
        .select({ partyId: partyMemberships.partyId })
        .from(partyMemberships)
        .where(and(eq(partyMemberships.politicianId, ownedId), isNull(partyMemberships.leftAt)))
        .limit(1);
      myPartyId = mem[0]?.partyId ?? null;
    }
  }

  const sorted = [...partyRows].sort((a, b) => b.assemblySeats - a.assemblySeats);
  const maxSeats = Math.max(...sorted.map((p) => p.assemblySeats), 1);

  return (
    <GameShell gameDateLabel={await getLiveGameDateLabel()} player={shellPlayer}>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Politics</p>
          <h1>Political parties</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            Leaders, membership, Assembly strength, and derived ideological orientations from live
            platforms.
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <Link href="/politics/compare" className="lo-btn lo-btn-ghost lo-btn-compact">
            Compare parties
          </Link>
          <span className="lo-pill">{sorted.length} parties</span>
        </div>
      </div>

      <section className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1.05rem", marginTop: 0 }}>Chamber share</h2>
        <p className="lo-muted" style={{ marginTop: 0 }}>
          Current Assembly seats by party. The vertical mark is the majority threshold.
        </p>
        <SeatCompositionBar
          parties={sorted.map((p) => ({
            id: p.id,
            short: p.shortName,
            name: p.name,
            color: p.colorHex,
            seats: p.assemblySeats,
          }))}
          totalSeats={sorted.reduce((s, p) => s + p.assemblySeats, 0) || 420}
          majorityThreshold={
            Math.floor((sorted.reduce((s, p) => s + p.assemblySeats, 0) || 420) / 2) + 1
          }
        />
      </section>

      <div className="lo-card" style={{ overflowX: "auto" }}>
        <table className="lo-table">
          <thead>
            <tr>
              <th>Party</th>
              <th>Leader</th>
              <th>Members</th>
              <th>Assembly</th>
              <th>Orientation</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => {
              const leader = leaderByParty.get(p.id);
              const live = liveByParty.get(p.id);
              const platform =
                live && Object.keys(live).length
                  ? live
                  : getCanonicalPartyPlatform(p.canonId);
              const orients = deriveBroadOrientations(platform).filter((o) => o.value != null);
              const logo = partyAssetUrl(p.logoKey);
              return (
                <tr
                  key={p.id}
                  style={myPartyId === p.id ? { background: "var(--color-accent-soft)" } : undefined}
                >
                  <td>
                    <Link
                      href={`/parties/${p.canonId}`}
                      style={{ display: "inline-flex", gap: 8, alignItems: "center" }}
                    >
                      {logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logo} alt="" width={22} height={22} style={{ borderRadius: 3 }} />
                      ) : (
                        <span className="lo-party-dot" style={{ background: p.colorHex }} />
                      )}
                      <span>
                        <strong>{p.name}</strong>{" "}
                        <span style={{ color: "var(--color-text-muted)" }}>({p.shortName})</span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    {leader ? (
                      <Link
                        href={`/politicians/${leader.slug}`}
                        style={{ display: "inline-flex", gap: 8, alignItems: "center" }}
                      >
                        <PoliticianPortrait
                          fullName={leader.fullName}
                          initials={initialsFromName(leader.fullName)}
                          partyColor={p.colorHex}
                          portraitUrl={portraitUrls.get(leader.politicianId) ?? null}
                          size={28}
                        />
                        {leader.fullName}
                      </Link>
                    ) : (
                      <span style={{ color: "var(--color-text-muted)" }}>Vacant</span>
                    )}
                  </td>
                  <td className="lo-tabular">{countByParty.get(p.id) ?? 0}</td>
                  <td style={{ minWidth: 120 }}>
                    <div className="lo-assembly-bar" style={{ margin: 0 }}>
                      <span className="lo-tabular">{p.assemblySeats}</span>
                      <span className="lo-assembly-bar-track">
                        <span
                          className="lo-assembly-bar-fill"
                          style={{
                            width: `${(p.assemblySeats / maxSeats) * 100}%`,
                            background: p.colorHex,
                          }}
                        />
                      </span>
                    </div>
                  </td>
                  <td style={{ fontSize: "0.8rem" }}>
                    {orients.length ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        {orients.slice(0, 3).map((o) => (
                          <span key={o.id}>
                            <strong>{o.name}</strong> — {o.label}{" "}
                            <span className="lo-tabular" style={{ color: "var(--color-text-muted)" }}>
                              ({formatSignedDisplay(o.display)})
                            </span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span style={{ color: "var(--color-text-muted)" }}>—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </GameShell>
  );
}
