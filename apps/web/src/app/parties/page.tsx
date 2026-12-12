import Link from "next/link";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { accountOwnership, parties, partyMemberships, politicians } from "@lorsain/db/schema";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

export default async function PartiesPage() {
  const account = await getCurrentAccount().catch(() => null);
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
    <GameShell
      gameDateLabel={formatGameDate(SCENARIO_START_DATE)}
      player={
        account
          ? {
              fullName: account.username,
              initials: account.username.slice(0, 2).toUpperCase(),
              partyShort: null,
              partyColor: "#5a7d8c",
              constituencyLabel: null,
            }
          : null
      }
    >
      <div className="lo-page-title">
        <p className="lo-eyebrow">Institutions</p>
        <h1>Political parties</h1>
        <p className="lo-page-sub">
          Canonical Terena parties — membership, leadership, and caucuses. Independents may sit
          unaffiliated or with the Independent grouping.
        </p>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {sorted.map((p) => (
          <Link
            key={p.id}
            href={`/parties/${p.canonId}`}
            className="lo-card"
            style={{
              display: "block",
              textDecoration: "none",
              color: "inherit",
              borderLeft: `4px solid ${p.colorHex}`,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <strong style={{ fontFamily: "var(--font-serif)", fontSize: "1.1rem" }}>{p.name}</strong>
                <p style={{ margin: "4px 0 0", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
                  {p.shortName} · {p.assemblySeats} seats · {countByParty.get(p.id) ?? 0} active
                  members
                  {myPartyId === p.id ? " · your party" : ""}
                </p>
              </div>
              <span className="lo-btn lo-btn-ghost" style={{ pointerEvents: "none" }}>
                Open
              </span>
            </div>
          </Link>
        ))}
      </div>
    </GameShell>
  );
}
