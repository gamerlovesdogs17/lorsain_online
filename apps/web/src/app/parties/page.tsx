import Link from "next/link";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { accountOwnership, parties, partyMemberships, politicians } from "@lorsain/db/schema";
import { partyAssetUrl } from "@/lib/party-images";
import { getCanonicalPartyPlatform } from "@lorsain/content/party-platforms";
import { CANON_ISSUES } from "@lorsain/content/issues";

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
      fullName: politicians.fullName,
      slug: politicians.slug,
    })
    .from(partyMemberships)
    .innerJoin(politicians, eq(partyMemberships.politicianId, politicians.id))
    .where(and(isNull(partyMemberships.leftAt), eq(partyMemberships.role, "leader")));
  const leaderByParty = new Map(leaders.map((l) => [l.partyId, l]));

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

  return (
    <GameShell gameDateLabel={await getLiveGameDateLabel()} player={shellPlayer}>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Politics</p>
          <h1>Political parties</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            Leadership, seats, and orientation across the chamber.
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <span className="lo-pill">{sorted.length} parties</span>
        </div>
      </div>

      <div className="lo-card" style={{ overflowX: "auto" }}>
        <table className="lo-table">
          <thead>
            <tr>
              <th>Party</th>
              <th>Chair</th>
              <th>Members</th>
              <th>Assembly</th>
              <th>Orientation</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => {
              const leader = leaderByParty.get(p.id);
              const platform = getCanonicalPartyPlatform(p.canonId);
              const ranked = CANON_ISSUES.map((issue) => ({
                label: issue.name,
                value: platform[issue.id] ?? 0,
              }))
                .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
                .slice(0, 3);
              const stanceChips = ranked.map((s) => {
                const mag = Math.abs(s.value);
                const intensity =
                  mag >= 0.7 ? "strongly" : mag >= 0.4 ? "clearly" : "moderately";
                const side = s.value >= 0 ? "for" : "against";
                return `${intensity} ${side} ${s.label.toLowerCase()}`;
              });
              return (
                <tr key={p.id} style={myPartyId === p.id ? { background: "var(--color-accent-soft)" } : undefined}>
                  <td>
                    <Link href={`/parties/${p.canonId}`} style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                      {(() => {
                        const logo = partyAssetUrl(p.logoKey);
                        return logo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={logo} alt="" width={22} height={22} style={{ borderRadius: 3 }} />
                        ) : (
                          <span className="lo-party-dot" style={{ background: p.colorHex }} />
                        );
                      })()}
                      <span>
                        <strong>{p.name}</strong>{" "}
                        <span style={{ color: "var(--color-text-muted)" }}>({p.shortName})</span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    {leader ? (
                      <Link href={`/politicians/${leader.slug}`}>{leader.fullName}</Link>
                    ) : (
                      <span style={{ color: "var(--color-text-muted)" }}> - </span>
                    )}
                  </td>
                  <td>{countByParty.get(p.id) ?? 0}</td>
                  <td>{p.assemblySeats}</td>
                  <td style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                    {stanceChips.length ? stanceChips.join(" · ") : " - "}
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
