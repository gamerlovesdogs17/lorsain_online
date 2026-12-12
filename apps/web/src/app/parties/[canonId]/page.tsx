import Link from "next/link";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { notFound } from "next/navigation";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { isAdminRole } from "@lorsain/db/services/admin";
import { GameShell } from "@/components/shell/GameShell";
import { PartyActions } from "@/components/parties/PartyActions";
import { PartyLeadershipPanel } from "@/components/parties/PartyLeadershipPanel";
import { PartyContestsPanel } from "@/components/parties/PartyContestsPanel";
import { PartyBrandingPanel } from "@/components/parties/PartyBrandingPanel";
import { PartyPlatformPanel } from "@/components/parties/PartyPlatformPanel";
import { FactionJoinButtons } from "@/components/parties/FactionJoinButtons";
import { DefaultPortrait } from "@/components/ui/DefaultPortrait";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import {
  accountOwnership,
  parties,
  partyFactions,
  partyMemberships,
  politicians,
} from "@lorsain/db/schema";
import { getPartyById } from "@lorsain/content/parties";
import { getNominationRule, isJoinableParty, roleHasPermission } from "@lorsain/content/party-rules";
import { initialsFromName } from "@/lib/slug";
import { partyAssetUrl } from "@/lib/party-images";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ canonId: string }> };

export default async function PartyDetailPage({ params }: Props) {
  const { canonId } = await params;
  const account = await getCurrentAccount().catch(() => null);
  const db = getDb();

  const rows = await db.select().from(parties).where(eq(parties.canonId, canonId)).limit(1);
  const party = rows[0];
  if (!party) notFound();

  const canon = getPartyById(party.canonId);
  const factions = await db.select().from(partyFactions).where(eq(partyFactions.partyId, party.id));

  const members = await db
    .select({
      id: politicians.id,
      fullName: politicians.fullName,
      slug: politicians.slug,
      isNpc: politicians.isNpc,
      role: partyMemberships.role,
    })
    .from(partyMemberships)
    .innerJoin(politicians, eq(partyMemberships.politicianId, politicians.id))
    .where(and(eq(partyMemberships.partyId, party.id), isNull(partyMemberships.leftAt)))
    .limit(40);

  let ownedId: string | null = null;
  let isMember = false;
  let myRole: string | null = null;
  if (account) {
    const owned = await db
      .select({ id: politicians.id })
      .from(accountOwnership)
      .innerJoin(politicians, eq(accountOwnership.politicianId, politicians.id))
      .where(and(eq(accountOwnership.accountId, account.id), isNull(accountOwnership.releasedAt)))
      .limit(1);
    ownedId = owned[0]?.id ?? null;
    if (ownedId) {
      const mine = members.find((m) => m.id === ownedId);
      isMember = Boolean(mine);
      myRole = mine?.role ?? null;
    }
  }

  const nomination = canon ? getNominationRule(canon) : null;
  const joinable = canon ? isJoinableParty(canon.id) : false;
  const canBrand =
    Boolean(account && isAdminRole(account.role)) ||
    (myRole ? roleHasPermission(myRole, "manage_branding") : false);
  const logoUrl = partyAssetUrl(party.logoKey);
  const bannerUrl = partyAssetUrl(party.bannerKey);

  return (
    <GameShell
      gameDateLabel={await getLiveGameDateLabel()}
      player={
        account
          ? {
              fullName: account.username,
              initials: account.username.slice(0, 2).toUpperCase(),
              partyShort: isMember ? party.shortName : null,
              partyColor: party.colorHex,
              constituencyLabel: null,
            }
          : null
      }
    >
      {bannerUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={bannerUrl}
          alt=""
          className="lo-party-banner"
        />
      ) : (
        <div
          className="lo-party-banner lo-party-banner--fallback"
          style={{ background: `linear-gradient(120deg, ${party.colorHex} 0%, color-mix(in srgb, ${party.colorHex} 35%, #1a1a1e) 100%)` }}
          aria-hidden
        />
      )}

      <div className="lo-page-title" style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="" className="lo-party-logo" width={64} height={64} />
        ) : (
          <div
            className="lo-party-logo lo-party-logo--fallback"
            style={{ background: party.colorHex }}
            aria-hidden
          >
            {party.shortName.slice(0, 3)}
          </div>
        )}
        <div style={{ minWidth: 0 }}>
          <p className="lo-eyebrow" style={{ color: party.colorHex }}>
            {party.shortName}
          </p>
          <h1>{party.name}</h1>
          <p className="lo-page-sub">
            {party.assemblySeats} Assembly seats
            {canon?.position ? ` · ${canon.position}` : ""}
            {nomination ? ` · ${nomination.label}` : ""}
          </p>
        </div>
      </div>

      <div className="lo-card" style={{ marginBottom: 16, borderLeft: `4px solid ${party.colorHex}` }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Organization</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.9rem", color: "var(--color-text-muted)" }}>
          {party.description?.trim() ||
            canon?.factions.map((f) => f.name).join(" · ") ||
            "Membership rules apply equally to human and NPC politicians."}
        </p>
        {joinable ? (
          <PartyActions partyId={party.id} isMember={isMember} canJoin={Boolean(ownedId)} />
        ) : (
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            Independents are not a joinable membership party. Candidates self-nominate.
          </p>
        )}
      </div>

      <PartyBrandingPanel
        partyId={party.id}
        colorHex={party.colorHex}
        description={party.description}
        canEdit={canBrand}
      />

      <PartyPlatformPanel partyId={party.id} canEdit={canBrand} />

      {joinable ? (
        <PartyLeadershipPanel
          partyId={party.id}
          myRole={myRole}
          members={members.map((m) => ({
            id: m.id,
            fullName: m.fullName,
            role: m.role,
            isNpc: m.isNpc,
          }))}
          nominationLabel={nomination?.label ?? "Not set"}
        />
      ) : null}

      {joinable ? (
        <PartyContestsPanel
          partyId={party.id}
          myPoliticianId={ownedId}
          isMember={isMember}
        />
      ) : null}

      {factions.length > 0 ? (
        <div className="lo-card" style={{ marginBottom: 16 }}>
          <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Factions and caucuses</h2>
          {isMember ? (
            <FactionJoinButtons
              factions={factions.map((f) => ({ id: f.id, name: f.name }))}
            />
          ) : null}
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {factions.map((f) => (
              <li key={f.id} style={{ marginBottom: 6 }}>
                <strong>{f.name}</strong>
                {f.description ? (
                  <span style={{ color: "var(--color-text-muted)" }}> · {f.description}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="lo-card">
        <h2 style={{ fontSize: "1rem", marginBottom: 12 }}>Members</h2>
        {members.length === 0 ? (
          <p style={{ margin: 0, color: "var(--color-text-muted)" }}>No active members yet.</p>
        ) : (
          <ul
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            {members.map((m) => (
              <li key={m.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <DefaultPortrait
                  initials={initialsFromName(m.fullName)}
                  partyColor={party.colorHex}
                  size={36}
                  label={`${m.fullName} portrait`}
                />
                <div style={{ minWidth: 0 }}>
                  <Link href={`/politicians/${m.slug}`} style={{ fontWeight: 600 }}>
                    {m.fullName}
                  </Link>
                  <div style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                    {m.role}
                    {m.isNpc ? " · NPC" : " · player"}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p style={{ marginTop: 16 }}>
        <Link href="/parties" className="lo-btn lo-btn-ghost">
          All parties
        </Link>
      </p>
    </GameShell>
  );
}
