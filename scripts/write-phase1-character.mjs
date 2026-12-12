import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const w = (rel, body) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, body);
  console.log("W", rel);
};

w("apps/web/src/lib/slug.ts", `/** URL-safe politician slug from display name. */
export function slugifyName(fullName: string): string {
  const base = fullName
    .normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return base.length >= 2 ? base : \`politician-\${Date.now().toString(36)}\`;
}

export function initialsFromName(fullName: string): string {
  const parts = fullName.trim().split(/\\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}
`);

w("apps/web/src/lib/slug.test.ts", `import { describe, expect, it } from "vitest";
import { initialsFromName, slugifyName } from "./slug";

describe("slugifyName", () => {
  it("produces stable slugs", () => {
    expect(slugifyName("Elena Marik")).toBe("elena-marik");
    expect(slugifyName("  Jean-Luc  Picard ")).toBe("jean-luc-picard");
  });
});

describe("initialsFromName", () => {
  it("uses first and last", () => {
    expect(initialsFromName("Elena Marik")).toBe("EM");
    expect(initialsFromName("Madonna")).toBe("MA");
  });
});
`);

w("apps/web/src/app/api/commands/create-politician/route.ts", `import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { CreatePoliticianSchema } from "@lorsain/types";
import { CANON_PARTIES, getPartyById } from "@lorsain/content/parties";
import { getConstituency } from "@lorsain/content/geography";
import {
  accountOwnership,
  politicians,
  parties,
  partyMemberships,
} from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { slugifyName } from "@/lib/slug";

export async function POST(request: Request) {
  let account;
  try {
    account = await getCurrentAccount();
  } catch {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }
  if (!account) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!account.emailVerified) {
    return NextResponse.json({ error: "Email verification required" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = CreatePoliticianSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const partyCanon = getPartyById(input.partyId);
  if (!partyCanon) {
    return NextResponse.json({ error: "Unknown party" }, { status: 400 });
  }
  if (input.factionId && !partyCanon.factions.some((f) => f.id === input.factionId)) {
    return NextResponse.json({ error: "Faction does not belong to party" }, { status: 400 });
  }
  const constituency = getConstituency(input.homeConstituencyId);
  if (!constituency) {
    return NextResponse.json({ error: "Unknown constituency" }, { status: 400 });
  }

  try {
    const db = getDb();

    const existing = await db
      .select({ id: accountOwnership.id })
      .from(accountOwnership)
      .where(and(eq(accountOwnership.accountId, account.id), isNull(accountOwnership.releasedAt)))
      .limit(1);
    if (existing[0]) {
      return NextResponse.json({ error: "Account already has an active politician" }, { status: 409 });
    }

    const partyRow = await db.query.parties.findFirst({
      where: (t, { eq: e }) => e(t.canonId, input.partyId),
    });
    if (!partyRow) {
      return NextResponse.json(
        { error: "Party not seeded — run pnpm seed" },
        { status: 503 },
      );
    }

    let slug = slugifyName(input.fullName);
    const clash = await db.select({ id: politicians.id }).from(politicians).where(eq(politicians.slug, slug)).limit(1);
    if (clash[0]) {
      slug = \`\${slug}-\${Math.random().toString(36).slice(2, 6)}\`;
    }

    const birthDate = \`\${input.birthYear}-01-01\`;

    const [politician] = await db
      .insert(politicians)
      .values({
        fullName: input.fullName,
        slug,
        isNpc: false,
        birthDate,
        gender: input.gender ?? null,
        bio: input.bio ?? null,
        homeConstituencyId: input.homeConstituencyId,
        backgroundArchetype: input.background,
      })
      .returning();

    if (!politician) {
      return NextResponse.json({ error: "Could not create politician" }, { status: 500 });
    }

    await db.insert(accountOwnership).values({
      accountId: account.id,
      politicianId: politician.id,
    });

    await db.insert(partyMemberships).values({
      partyId: partyRow.id,
      politicianId: politician.id,
      role: "member",
    });

    return NextResponse.json({
      politician: {
        id: politician.id,
        fullName: politician.fullName,
        slug: politician.slug,
        partyId: partyCanon.id,
        partyShort: partyCanon.short,
        partyColor: partyCanon.color,
        homeConstituencyId: politician.homeConstituencyId,
        backgroundArchetype: politician.backgroundArchetype,
      },
      partiesAvailable: CANON_PARTIES.length,
    }, { status: 201 });
  } catch (err) {
    console.error("create-politician failed", err);
    return NextResponse.json({ error: "Command unavailable" }, { status: 503 });
  }
}
`);

w("apps/web/src/components/character/CreatePoliticianForm.tsx", `"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { CanonParty } from "@lorsain/content/parties";
import type { CanonConstituency } from "@lorsain/content/geography";

const BACKGROUNDS = [
  { id: "trade_union_organiser", label: "Trade union organiser" },
  { id: "local_council_veteran", label: "Local council veteran" },
  { id: "academic_adviser", label: "Academic adviser" },
  { id: "journalist_communicator", label: "Journalist / communicator" },
] as const;

type Props = {
  parties: Array<Pick<CanonParty, "id" | "name" | "short" | "color" | "factions">>;
  constituencies: Array<Pick<CanonConstituency, "id" | "district_number" | "plurality_province_name" | "seats">>;
};

export function CreatePoliticianForm({ parties, constituencies }: Props) {
  const router = useRouter();
  const [partyId, setPartyId] = useState(parties[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const selected = useMemo(() => parties.find((p) => p.id === partyId), [parties, partyId]);
  const factions = selected?.factions ?? [];

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const fd = new FormData(e.currentTarget);
    const payload = {
      fullName: String(fd.get("fullName") ?? "").trim(),
      birthYear: Number(fd.get("birthYear")),
      gender: String(fd.get("gender") ?? "") || undefined,
      partyId: String(fd.get("partyId") ?? ""),
      factionId: String(fd.get("factionId") ?? "") || undefined,
      homeConstituencyId: String(fd.get("homeConstituencyId") ?? ""),
      background: String(fd.get("background") ?? ""),
      bio: String(fd.get("bio") ?? "") || undefined,
    };

    try {
      const res = await fetch("/api/commands/create-politician", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Could not create politician");
        setPending(false);
        return;
      }
      router.push(\`/politicians/\${data.politician.slug}\`);
      router.refresh();
    } catch {
      setError("Network error — is the database running?");
      setPending(false);
    }
  }

  return (
    <form className="lo-form" onSubmit={onSubmit} noValidate>
      <label className="lo-field">
        <span>Full name</span>
        <input name="fullName" required minLength={2} maxLength={80} autoComplete="name" />
      </label>

      <div className="lo-form-row">
        <label className="lo-field">
          <span>Birth year</span>
          <input name="birthYear" type="number" required min={1940} max={2008} defaultValue={1978} />
        </label>
        <label className="lo-field">
          <span>Gender (optional)</span>
          <input name="gender" maxLength={40} />
        </label>
      </div>

      <label className="lo-field">
        <span>Party</span>
        <select name="partyId" value={partyId} onChange={(e) => setPartyId(e.target.value)} required>
          {parties.map((p) => (
            <option key={p.id} value={p.id}>{p.name} ({p.short})</option>
          ))}
        </select>
      </label>

      {factions.length > 0 ? (
        <label className="lo-field">
          <span>Faction (optional)</span>
          <select name="factionId" defaultValue="">
            <option value="">—</option>
            {factions.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
        </label>
      ) : null}

      <label className="lo-field">
        <span>Home constituency</span>
        <select name="homeConstituencyId" required defaultValue="">
          <option value="" disabled>Select constituency</option>
          {constituencies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id} · District {c.district_number} · {c.plurality_province_name} · {c.seats} seats
            </option>
          ))}
        </select>
      </label>

      <label className="lo-field">
        <span>Background</span>
        <select name="background" required defaultValue={BACKGROUNDS[0].id}>
          {BACKGROUNDS.map((b) => (
            <option key={b.id} value={b.id}>{b.label}</option>
          ))}
        </select>
      </label>

      <label className="lo-field">
        <span>Short bio (optional)</span>
        <textarea name="bio" maxLength={500} rows={3} />
      </label>

      {error ? <p className="lo-form-error" role="alert">{error}</p> : null}
      <button type="submit" className="lo-btn lo-btn-primary" disabled={pending}>
        {pending ? "Creating…" : "Enter politics"}
      </button>
    </form>
  );
}
`);

w("apps/web/src/app/create/page.tsx", `import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { GameShell } from "@/components/shell/GameShell";
import { CreatePoliticianForm } from "@/components/character/CreatePoliticianForm";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { accountOwnership } from "@lorsain/db/schema";
import { CANON_PARTIES } from "@lorsain/content/parties";
import { CANON_CONSTITUENCIES } from "@lorsain/content/geography";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

export default async function CreatePoliticianPage() {
  let account = null as Awaited<ReturnType<typeof getCurrentAccount>>;
  try {
    account = await getCurrentAccount();
  } catch {
    account = null;
  }
  if (!account) redirect("/login");

  try {
    const db = getDb();
    const owned = await db
      .select({ id: accountOwnership.id })
      .from(accountOwnership)
      .where(and(eq(accountOwnership.accountId, account.id), isNull(accountOwnership.releasedAt)))
      .limit(1);
    if (owned[0]) redirect("/agenda");
  } catch {
    // DB down — still show form; submit will 503 with clear error
  }

  return (
    <GameShell
      gameDateLabel={formatGameDate(SCENARIO_START_DATE)}
      player={{
        fullName: account.username,
        initials: account.username.slice(0, 2).toUpperCase(),
        partyShort: null,
        partyColor: "#5a7d8c",
        constituencyLabel: null,
      }}
    >
      <div className="lo-page-title">
        <p className="lo-eyebrow">Character</p>
        <h1>Create your politician</h1>
        <p className="lo-page-sub">
          Choose a name, party, and home constituency among Terena’s 48 STV districts.
          {!account.emailVerified ? " Email verification is required before creation completes." : ""}
        </p>
      </div>
      <div className="lo-card" style={{ maxWidth: 560 }}>
        <CreatePoliticianForm
          parties={CANON_PARTIES.map((p) => ({
            id: p.id,
            name: p.name,
            short: p.short,
            color: p.color,
            factions: p.factions,
          }))}
          constituencies={CANON_CONSTITUENCIES.map((c) => ({
            id: c.id,
            district_number: c.district_number,
            plurality_province_name: c.plurality_province_name,
            seats: c.seats,
          }))}
        />
      </div>
    </GameShell>
  );
}
`);

w("apps/web/src/app/politicians/[slug]/page.tsx", `import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { GameShell } from "@/components/shell/GameShell";
import { DefaultPortrait } from "@/components/ui/DefaultPortrait";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { politicians, parties, partyMemberships } from "@lorsain/db/schema";
import { getConstituency } from "@lorsain/content/geography";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";
import { initialsFromName } from "@/lib/slug";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export default async function PoliticianProfilePage({ params }: Props) {
  const { slug } = await params;
  let account = null as Awaited<ReturnType<typeof getCurrentAccount>>;
  try {
    account = await getCurrentAccount();
  } catch {
    account = null;
  }

  let politician: typeof politicians.$inferSelect | null = null;
  let party: { shortName: string; colorHex: string; name: string } | null = null;

  try {
    const db = getDb();
    const rows = await db.select().from(politicians).where(eq(politicians.slug, slug)).limit(1);
    politician = rows[0] ?? null;
    if (politician) {
      const mem = await db
        .select({
          shortName: parties.shortName,
          colorHex: parties.colorHex,
          name: parties.name,
        })
        .from(partyMemberships)
        .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
        .where(eq(partyMemberships.politicianId, politician.id))
        .limit(1);
      party = mem[0] ?? null;
    }
  } catch {
    notFound();
  }

  if (!politician) notFound();

  const constituency = politician.homeConstituencyId
    ? getConstituency(politician.homeConstituencyId)
    : undefined;
  const color = party?.colorHex ?? "#5a7d8c";
  const initials = initialsFromName(politician.fullName);

  return (
    <GameShell
      gameDateLabel={formatGameDate(SCENARIO_START_DATE)}
      player={account ? {
        fullName: account.username,
        initials: account.username.slice(0, 2).toUpperCase(),
        partyShort: null,
        partyColor: "#5a7d8c",
        constituencyLabel: null,
      } : null}
    >
      <div className="lo-profile-hero">
        <DefaultPortrait
          initials={initials}
          partyColor={color}
          size={96}
          label={politician.isNpc ? \`\${politician.fullName} default portrait\` : \`\${politician.fullName} portrait\`}
        />
        <div style={{ minWidth: 0 }}>
          <p className="lo-eyebrow">{politician.isNpc ? "NPC" : "Politician"}</p>
          <h1 style={{ fontSize: "1.75rem" }}>{politician.fullName}</h1>
          <p className="lo-page-sub">
            {[party?.name, constituency ? \`\${constituency.id} · \${constituency.plurality_province_name}\` : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>

      <div className="lo-card" style={{ maxWidth: 640 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Identity</h2>
        <dl className="lo-dl">
          <div><dt>Background</dt><dd>{politician.backgroundArchetype?.replaceAll("_", " ") ?? "—"}</dd></div>
          <div><dt>Portrait</dt><dd>{politician.portraitKey ? "Uploaded" : "Default portrait"}</dd></div>
          <div><dt>Bio</dt><dd>{politician.bio?.trim() || "No public bio yet."}</dd></div>
        </dl>
        <p style={{ marginTop: 16 }}>
          <Link href="/agenda" className="lo-btn lo-btn-ghost">← Agenda</Link>
        </p>
      </div>
    </GameShell>
  );
}
`);

// Update agenda next-steps link
w("apps/web/src/app/agenda/page.tsx", `import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { GameShell } from "@/components/shell/GameShell";
import { getCurrentAccount, destroySession } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { accountOwnership, politicians } from "@lorsain/db/schema";
import { formatGameDate, daysBetween } from "@lorsain/sim-core";
import {
  CANON_SCENARIO,
  NEXT_ASSEMBLY_ELECTION,
  NEXT_PRESIDENTIAL_ELECTION,
  SCENARIO_START_DATE,
} from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

async function signOut() {
  "use server";
  await destroySession();
  redirect("/");
}

export default async function AgendaPage() {
  let account = null as Awaited<ReturnType<typeof getCurrentAccount>>;
  try {
    account = await getCurrentAccount();
  } catch {
    account = null;
  }
  if (!account) redirect("/login");

  let ownedPolitician: { fullName: string; slug: string } | null = null;
  try {
    const db = getDb();
    const rows = await db
      .select({
        fullName: politicians.fullName,
        slug: politicians.slug,
      })
      .from(accountOwnership)
      .innerJoin(politicians, eq(accountOwnership.politicianId, politicians.id))
      .where(and(eq(accountOwnership.accountId, account.id), isNull(accountOwnership.releasedAt)))
      .limit(1);
    ownedPolitician = rows[0] ?? null;
  } catch {
    ownedPolitician = null;
  }

  const daysToAssembly = daysBetween(SCENARIO_START_DATE, NEXT_ASSEMBLY_ELECTION);
  const daysToPres = daysBetween(SCENARIO_START_DATE, NEXT_PRESIDENTIAL_ELECTION);

  return (
    <GameShell
      gameDateLabel={formatGameDate(SCENARIO_START_DATE)}
      player={{
        fullName: ownedPolitician?.fullName ?? account.username,
        initials: (ownedPolitician?.fullName ?? account.username).slice(0, 2).toUpperCase(),
        partyShort: null,
        partyColor: "#5a7d8c",
        constituencyLabel: null,
      }}
    >
      <div className="lo-page-title">
        <p className="lo-eyebrow">Personal</p>
        <h1>Agenda</h1>
        <p className="lo-page-sub">
          Signed in as {account.username}
          {account.emailVerified ? "" : " · email not verified yet"}
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>World calendar</h2>
        <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
          Scenario {CANON_SCENARIO.id} · {formatGameDate(SCENARIO_START_DATE)} ·
          Assembly election in {daysToAssembly} days ({formatGameDate(NEXT_ASSEMBLY_ELECTION)}) ·
          Presidential election in {daysToPres} days ({formatGameDate(NEXT_PRESIDENTIAL_ELECTION)})
        </p>
      </div>

      <div className="lo-card">
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Your politician</h2>
        {ownedPolitician ? (
          <p style={{ margin: "0 0 12px", fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
            <Link href={\`/politicians/\${ownedPolitician.slug}\`}>{ownedPolitician.fullName}</Link>
          </p>
        ) : (
          <p style={{ margin: "0 0 12px", fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
            No politician yet. Create one to enter public life.
          </p>
        )}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {!ownedPolitician ? (
            <Link href="/create" className="lo-btn lo-btn-primary">Create politician</Link>
          ) : (
            <Link href={\`/politicians/\${ownedPolitician.slug}\`} className="lo-btn lo-btn-primary">View profile</Link>
          )}
          <form action={signOut}>
            <button type="submit" className="lo-btn lo-btn-ghost">Sign out</button>
          </form>
        </div>
      </div>
    </GameShell>
  );
}
`);

// CSS additions
const shellPath = path.join(root, "apps/web/src/styles/shell.css");
let shell = fs.readFileSync(shellPath, "utf8");
if (!shell.includes(".lo-form-row")) {
  shell += `
.lo-form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.lo-field select, .lo-field textarea {
  font: inherit; font-weight: 400; padding: 10px 12px;
  border: 1px solid var(--color-border); border-radius: var(--radius-sm);
  background: var(--color-bg-sunken); color: var(--color-text-primary);
}
.lo-field textarea { resize: vertical; min-height: 72px; }
.lo-profile-hero { display: flex; gap: 20px; align-items: center; margin-bottom: 24px; min-width: 0; }
.lo-dl { display: grid; gap: 10px; margin: 0; }
.lo-dl > div { display: grid; grid-template-columns: 120px 1fr; gap: 8px; font-size: 0.88rem; }
.lo-dl dt { color: var(--color-text-muted); font-weight: 600; }
.lo-dl dd { margin: 0; }
@media (max-width: 639px) {
  .lo-form-row { grid-template-columns: 1fr; }
  .lo-profile-hero { flex-direction: column; align-items: flex-start; }
  .lo-dl > div { grid-template-columns: 1fr; }
}
`;
  fs.writeFileSync(shellPath, shell);
  console.log("W shell.css character styles");
}

// Fix seed date
const seedPath = path.join(root, "packages/db/src/seed/index.ts");
let seed = fs.readFileSync(seedPath, "utf8");
if (!seed.includes("SCENARIO_START_DATE")) {
  seed = seed.replace(
    'import { CANON_PROVINCES, CANON_CONSTITUENCIES, CANON_COUNTRY } from "@lorsain/content/geography";',
    'import { CANON_PROVINCES, CANON_CONSTITUENCIES, CANON_COUNTRY } from "@lorsain/content/geography";\\nimport { SCENARIO_START_DATE, CANON_SCENARIO } from "@lorsain/content/scenario";',
  );
  seed = seed.replace('gameDate: "2028-01-11"', "gameDate: SCENARIO_START_DATE");
  seed = seed.replace('scenarioId: "terena_2028"', "scenarioId: CANON_SCENARIO.id");
  fs.writeFileSync(seedPath, seed);
  console.log("W seed calendar fix");
}

console.log("character slice written");
