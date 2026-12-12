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
import { PoliticianPortrait } from "@/components/ui/PoliticianPortrait";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getApprovedPortraitUrls } from "@/lib/portraits-batch";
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
  const shellPlayer = account ? await getShellPlayer(account.id, account.username) : null;
  const portraitUrls = await getApprovedPortraitUrls(members.map((m) => m.id));
  const officials = members.filter((m) =>
    ["leader", "deputy", "whip", "spokesperson", "chair", "treasurer"].includes(m.role),
  );

  return (
    <GameShell gameDateLabel={await getLiveGameDateLabel()} player={shellPlayer}>
      <div className="lo-inst-banner" style={{ borderColor: party.colorHex }}>
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="" width={72} height={72} style={{ borderRadius: 6 }} />
        ) : (
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 6,
              background: party.colorHex,
              color: "#fff",
              display: "grid",
              placeItems: "center",
              fontWeight: 700,
            }}
          >
            {party.shortName.slice(0, 3)}
          </div>
        )}
        <div>
          <p className="lo-eyebrow" style={{ color: party.colorHex }}>
            {party.shortName}
          </p>
          <h1>{party.name}</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            {party.assemblySeats} Assembly seats · {members.length} active members
            {canon?.position ? ` · ${canon.position}` : ""}
            {nomination ? ` · ${nomination.label}` : ""}
          </p>
        </div>
      </div>
      {bannerUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={bannerUrl} alt="" className="lo-party-banner" style={{ marginBottom: 16 }} />
      ) : null}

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

      {officials.length > 0 ? (
        <div className="lo-card" style={{ marginBottom: 16 }}>
          <h2 style={{ fontSize: "1rem", marginBottom: 12 }}>Party officials</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 12 }}>
            {officials.map((m) => (
              <Link
                key={m.id}
                href={`/politicians/${m.slug}`}
                style={{ display: "flex", gap: 10, alignItems: "center", textDecoration: "none", color: "inherit" }}
              >
                <PoliticianPortrait
                  fullName={m.fullName}
                  initials={initialsFromName(m.fullName)}
                  partyColor={party.colorHex}
                  portraitUrl={portraitUrls.get(m.id) ?? null}
                  size={48}
                />
                <span>
                  <strong style={{ display: "block" }}>{m.fullName}</strong>
                  <span style={{ fontSize: "0.78rem", color: "var(--color-text-muted)" }}>{m.role}</span>
                </span>
              </Link>
            ))}
          </div>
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
                <PoliticianPortrait
                  fullName={m.fullName}
                  initials={initialsFromName(m.fullName)}
                  partyColor={party.colorHex}
                  portraitUrl={portraitUrls.get(m.id) ?? null}
                  size={36}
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
