import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const w = (rel, body) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, body);
  console.log("W", rel);
};

// --- content: scenario export ---
w("packages/content/src/scenario.ts", `import scenarioJson from "../terena/scenario_terena_2028.json" with { type: "json" };

export type CanonScenario = {
  id: string;
  date: string;
  canonical_seed: string;
  president_id: string;
  speaker_id: string;
  assembly: {
    elected: number;
    election_date: string;
    term_start: string;
    term_end: string;
    next_election: string;
    party_seats: Record<string, number>;
  };
  presidential_election: {
    date: string;
    regular_term_begins: string;
    incumbent_eligible: boolean;
    status: string;
  };
  starting_pressures: Array<{ id: string; name: string; salience: number }>;
  content_version: string;
  country_id: string;
  world_country_id: string;
};

export const CANON_SCENARIO = scenarioJson as CanonScenario;
export const SCENARIO_START_DATE = CANON_SCENARIO.date;
export const NEXT_ASSEMBLY_ELECTION = CANON_SCENARIO.assembly.next_election;
export const NEXT_PRESIDENTIAL_ELECTION = CANON_SCENARIO.presidential_election.date;
`);

w("packages/content/package.json", JSON.stringify({
  name: "@lorsain/content",
  version: "0.1.0",
  private: true,
  license: "UNLICENSED",
  type: "module",
  exports: {
    "./terena/*": "./terena/*",
    "./parties": "./src/parties.ts",
    "./geography": "./src/geography.ts",
    "./scenario": "./src/scenario.ts",
  },
  scripts: {
    typecheck: "tsc --noEmit",
    test: "vitest run",
  },
  devDependencies: {
    typescript: "^5.8.2",
    vitest: "^3.0.9",
  },
}, null, 2) + "\n");

w("packages/content/vitest.config.ts", `import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
  },
});
`);

w("packages/content/tsconfig.json", JSON.stringify({
  extends: "../../tsconfig.base.json",
  compilerOptions: {
    noEmit: true,
    rootDir: ".",
    allowImportingTsExtensions: true,
  },
  include: ["src/**/*", "terena/**/*"],
}, null, 2) + "\n");

// --- sim-core vitest ---
w("packages/sim-core/vitest.config.ts", `import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["src/**/*.test.ts"] },
});
`);

// --- web package.json with auth deps ---
w("apps/web/package.json", JSON.stringify({
  name: "@lorsain/web",
  version: "0.1.0",
  private: true,
  license: "UNLICENSED",
  scripts: {
    dev: "next dev --turbopack",
    build: "next build",
    start: "next start",
    lint: "next lint",
    typecheck: "tsc --noEmit",
    test: "vitest run --passWithNoTests",
  },
  dependencies: {
    "@lorsain/content": "workspace:*",
    "@lorsain/db": "workspace:*",
    "@lorsain/sim-core": "workspace:*",
    "@lorsain/types": "workspace:*",
    argon2: "^0.41.1",
    "drizzle-orm": "^0.40.1",
    next: "15.5.29",
    postgres: "^3.4.5",
    react: "19.1.0",
    "react-dom": "19.1.0",
    zod: "^3.24.2",
  },
  devDependencies: {
    "@types/node": "^20",
    "@types/react": "^19",
    "@types/react-dom": "^19",
    typescript: "^5",
    vitest: "^3.0.9",
  },
}, null, 2) + "\n");

// --- auth libs ---
w("apps/web/src/lib/password.ts", `import argon2 from "argon2";

const OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 65_536,
  timeCost: 3,
  parallelism: 4,
};

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}
`);

w("apps/web/src/lib/session-token.ts", `import { createHash, randomBytes } from "node:crypto";

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export const SESSION_COOKIE = "lo_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
`);

w("apps/web/src/lib/db.ts", `import { createDb, type Database } from "@lorsain/db";

let cached: Database | null = null;

export function getDb(): Database {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  if (!cached) {
    cached = createDb(url);
  }
  return cached;
}
`);

w("apps/web/src/lib/auth-session.ts", `import { cookies } from "next/headers";
import { eq, and, gt } from "drizzle-orm";
import { accounts, sessions } from "@lorsain/db/schema";
import { getDb } from "./db";
import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  generateSessionToken,
  hashToken,
} from "./session-token";

export type SessionAccount = {
  id: string;
  username: string;
  email: string;
  emailVerified: boolean;
  role: string;
};

export async function createSession(accountId: string, meta?: { userAgent?: string; ipAddress?: string }) {
  const db = getDb();
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    accountId,
    tokenHash,
    expiresAt,
    userAgent: meta?.userAgent ?? null,
    ipAddress: meta?.ipAddress ?? null,
  });

  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });

  return { token, expiresAt };
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = getDb();
    await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }
  jar.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getCurrentAccount(): Promise<SessionAccount | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const db = getDb();
  const tokenHash = hashToken(token);
  const now = new Date();

  const rows = await db
    .select({
      id: accounts.id,
      username: accounts.username,
      email: accounts.email,
      emailVerified: accounts.emailVerified,
      role: accounts.role,
      isBanned: accounts.isBanned,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .innerJoin(accounts, eq(sessions.accountId, accounts.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  const row = rows[0];
  if (!row || row.isBanned) return null;

  return {
    id: row.id,
    username: row.username,
    email: row.email,
    emailVerified: row.emailVerified,
    role: row.role,
  };
}
`);

w("apps/web/src/app/api/auth/register/route.ts", `import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { RegisterSchema } from "@lorsain/types";
import { accounts } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { createSession } from "@/lib/auth-session";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = RegisterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { username, email, password } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();

  try {
    const db = getDb();

    const existing = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.email, normalizedEmail))
      .limit(1);
    if (existing[0]) {
      return NextResponse.json({ error: "Email already registered" }, { status: 409 });
    }

    const byUser = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.username, username))
      .limit(1);
    if (byUser[0]) {
      return NextResponse.json({ error: "Username taken" }, { status: 409 });
    }

    const passwordHash = await hashPassword(password);
    const inserted = await db
      .insert(accounts)
      .values({
        username,
        email: normalizedEmail,
        passwordHash,
        emailVerified: process.env.AUTH_DEV_AUTO_VERIFY === "true",
      })
      .returning({
        id: accounts.id,
        username: accounts.username,
        email: accounts.email,
        emailVerified: accounts.emailVerified,
      });

    const account = inserted[0];
    if (!account) {
      return NextResponse.json({ error: "Could not create account" }, { status: 500 });
    }

    await createSession(account.id, {
      userAgent: request.headers.get("user-agent") ?? undefined,
    });

    return NextResponse.json({
      account: {
        id: account.id,
        username: account.username,
        email: account.email,
        emailVerified: account.emailVerified,
      },
    }, { status: 201 });
  } catch (err) {
    console.error("register failed", err);
    return NextResponse.json({ error: "Registration unavailable" }, { status: 503 });
  }
}
`);

w("apps/web/src/app/api/auth/login/route.ts", `import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { LoginSchema } from "@lorsain/types";
import { accounts } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { createSession } from "@/lib/auth-session";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  }

  const email = parsed.data.email.trim().toLowerCase();

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(accounts)
      .where(eq(accounts.email, email))
      .limit(1);
    const account = rows[0];

    if (!account || account.isBanned) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const ok = await verifyPassword(account.passwordHash, parsed.data.password);
    if (!ok) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    await db
      .update(accounts)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(accounts.id, account.id));

    await createSession(account.id, {
      userAgent: request.headers.get("user-agent") ?? undefined,
    });

    return NextResponse.json({
      account: {
        id: account.id,
        username: account.username,
        email: account.email,
        emailVerified: account.emailVerified,
        role: account.role,
      },
    });
  } catch (err) {
    console.error("login failed", err);
    return NextResponse.json({ error: "Login unavailable" }, { status: 503 });
  }
}
`);

w("apps/web/src/app/api/auth/logout/route.ts", `import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth-session";

export async function POST() {
  try {
    await destroySession();
  } catch (err) {
    console.error("logout failed", err);
  }
  return NextResponse.json({ ok: true });
}
`);

w("apps/web/src/app/api/auth/me/route.ts", `import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth-session";

export async function GET() {
  try {
    const account = await getCurrentAccount();
    if (!account) {
      return NextResponse.json({ account: null }, { status: 401 });
    }
    return NextResponse.json({ account });
  } catch (err) {
    console.error("me failed", err);
    return NextResponse.json({ error: "Session unavailable" }, { status: 503 });
  }
}
`);

w("apps/web/src/components/auth/RegisterForm.tsx", `"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function RegisterForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const fd = new FormData(e.currentTarget);
    const payload = {
      username: String(fd.get("username") ?? ""),
      email: String(fd.get("email") ?? ""),
      password: String(fd.get("password") ?? ""),
    };

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Registration failed");
        setPending(false);
        return;
      }
      router.push("/agenda");
      router.refresh();
    } catch {
      setError("Network error — is the database running?");
      setPending(false);
    }
  }

  return (
    <form className="lo-form" onSubmit={onSubmit} noValidate>
      <label className="lo-field">
        <span>Username</span>
        <input name="username" autoComplete="username" required minLength={3} maxLength={32} pattern="[A-Za-z0-9_]+" />
      </label>
      <label className="lo-field">
        <span>Email</span>
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label className="lo-field">
        <span>Password</span>
        <input name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} />
        <span className="lo-field-hint">At least 10 characters.</span>
      </label>
      {error ? <p className="lo-form-error" role="alert">{error}</p> : null}
      <button type="submit" className="lo-btn lo-btn-primary" disabled={pending}>
        {pending ? "Creating…" : "Create account"}
      </button>
      <p className="lo-form-footer">
        Already registered? <Link href="/login">Sign in</Link>
      </p>
    </form>
  );
}
`);

w("apps/web/src/components/auth/LoginForm.tsx", `"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const fd = new FormData(e.currentTarget);
    const payload = {
      email: String(fd.get("email") ?? ""),
      password: String(fd.get("password") ?? ""),
    };

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Sign-in failed");
        setPending(false);
        return;
      }
      router.push("/agenda");
      router.refresh();
    } catch {
      setError("Network error — is the database running?");
      setPending(false);
    }
  }

  return (
    <form className="lo-form" onSubmit={onSubmit} noValidate>
      <label className="lo-field">
        <span>Email</span>
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label className="lo-field">
        <span>Password</span>
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error ? <p className="lo-form-error" role="alert">{error}</p> : null}
      <button type="submit" className="lo-btn lo-btn-primary" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
      <p className="lo-form-footer">
        Need an account? <Link href="/register">Register</Link>
      </p>
    </form>
  );
}
`);

w("apps/web/src/app/register/page.tsx", `import { GameShell } from "@/components/shell/GameShell";
import { RegisterForm } from "@/components/auth/RegisterForm";

export default function RegisterPage() {
  return (
    <GameShell>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Account</p>
        <h1>Register</h1>
        <p className="lo-page-sub">Create a player account. Character creation follows after email verification.</p>
      </div>
      <div className="lo-card" style={{ maxWidth: 420 }}>
        <RegisterForm />
      </div>
    </GameShell>
  );
}
`);

w("apps/web/src/app/login/page.tsx", `import { GameShell } from "@/components/shell/GameShell";
import { LoginForm } from "@/components/auth/LoginForm";

export default function LoginPage() {
  return (
    <GameShell>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Account</p>
        <h1>Sign in</h1>
        <p className="lo-page-sub">Return to the Republic of Terena.</p>
      </div>
      <div className="lo-card" style={{ maxWidth: 420 }}>
        <LoginForm />
      </div>
    </GameShell>
  );
}
`);

w("apps/web/src/app/agenda/page.tsx", `import Link from "next/link";
import { redirect } from "next/navigation";
import { GameShell } from "@/components/shell/GameShell";
import { getCurrentAccount } from "@/lib/auth-session";
import { formatGameDate, daysBetween } from "@lorsain/sim-core";
import {
  CANON_SCENARIO,
  NEXT_ASSEMBLY_ELECTION,
  NEXT_PRESIDENTIAL_ELECTION,
  SCENARIO_START_DATE,
} from "@lorsain/content/scenario";

export default async function AgendaPage() {
  let account = null as Awaited<ReturnType<typeof getCurrentAccount>>;
  try {
    account = await getCurrentAccount();
  } catch {
    account = null;
  }
  if (!account) redirect("/login");

  const daysToAssembly = daysBetween(SCENARIO_START_DATE, NEXT_ASSEMBLY_ELECTION);
  const daysToPres = daysBetween(SCENARIO_START_DATE, NEXT_PRESIDENTIAL_ELECTION);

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
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Next steps</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
          Character creation is not available yet. Auth session is active.
        </p>
        <form action="/api/auth/logout" method="post">
          <LogoutButton />
        </form>
        <p style={{ marginTop: 12 }}>
          <Link href="/" className="lo-btn lo-btn-ghost">Public home</Link>
        </p>
      </div>
    </GameShell>
  );
}

function LogoutButton() {
  return (
    <form
      action={async () => {
        "use server";
        const { destroySession } = await import("@/lib/auth-session");
        await destroySession();
        const { redirect } = await import("next/navigation");
        redirect("/");
      }}
    >
      <button type="submit" className="lo-btn lo-btn-ghost">Sign out</button>
    </form>
  );
}
`);

// Fix nested form issue in agenda - rewrite cleaner
w("apps/web/src/app/agenda/page.tsx", `import Link from "next/link";
import { redirect } from "next/navigation";
import { GameShell } from "@/components/shell/GameShell";
import { getCurrentAccount, destroySession } from "@/lib/auth-session";
import { formatGameDate, daysBetween } from "@lorsain/sim-core";
import {
  CANON_SCENARIO,
  NEXT_ASSEMBLY_ELECTION,
  NEXT_PRESIDENTIAL_ELECTION,
  SCENARIO_START_DATE,
} from "@lorsain/content/scenario";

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

  const daysToAssembly = daysBetween(SCENARIO_START_DATE, NEXT_ASSEMBLY_ELECTION);
  const daysToPres = daysBetween(SCENARIO_START_DATE, NEXT_PRESIDENTIAL_ELECTION);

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
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Next steps</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
          Character creation is not available yet. Auth session is active.
        </p>
        <form action={signOut}>
          <button type="submit" className="lo-btn lo-btn-ghost">Sign out</button>
        </form>
        <p style={{ marginTop: 12 }}>
          <Link href="/" className="lo-btn lo-btn-ghost">Public home</Link>
        </p>
      </div>
    </GameShell>
  );
}
`);

w("apps/web/src/app/page.tsx", `import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { CANON_PARTIES, ASSEMBLY_SEAT_TOTAL, MAJORITY_THRESHOLD } from "@lorsain/content/parties";
import { CANON_COUNTRY, PROVINCE_COUNT, CONSTITUENCY_COUNT } from "@lorsain/content/geography";
import {
  CANON_SCENARIO,
  NEXT_ASSEMBLY_ELECTION,
  NEXT_PRESIDENTIAL_ELECTION,
  SCENARIO_START_DATE,
} from "@lorsain/content/scenario";
import { formatGameDate, daysBetween } from "@lorsain/sim-core";

/** Landing page — canon facts only; dates from scenario JSON. */
export default function HomePage() {
  const daysToAssembly = daysBetween(SCENARIO_START_DATE, NEXT_ASSEMBLY_ELECTION);
  const daysToPres = daysBetween(SCENARIO_START_DATE, NEXT_PRESIDENTIAL_ELECTION);

  return (
    <GameShell gameDateLabel={formatGameDate(SCENARIO_START_DATE)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Republic of Terena</p>
        <h1>Lorsain Online</h1>
        <p className="lo-page-sub">
          Persistent multiplayer political simulation · {CANON_COUNTRY.capital} · {ASSEMBLY_SEAT_TOTAL}-seat National Assembly
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 20 }}>
        <p style={{ margin: "0 0 12px", color: "var(--color-text-muted)", fontSize: "0.9rem" }}>
          Phase 1 foundation. Concept D is the approved visual direction.
          Scenario {CANON_SCENARIO.id} opens {formatGameDate(SCENARIO_START_DATE)}.
          Next Assembly election in {daysToAssembly} days; presidential election in {daysToPres} days.
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link href="/register" className="lo-btn lo-btn-primary">Create account</Link>
          <Link href="/login" className="lo-btn lo-btn-ghost">Sign in</Link>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }} className="lo-home-grid">
        <div className="lo-card">
          <h2 style={{ fontSize: "1rem", marginBottom: 10 }}>Canon geography</h2>
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            {PROVINCE_COUNT} geographic units ({CANON_COUNTRY.provinces} provinces + Federal District) ·
            {" "}{CONSTITUENCY_COUNT} STV constituencies · {ASSEMBLY_SEAT_TOTAL} seats · majority {MAJORITY_THRESHOLD}
          </p>
        </div>
        <div className="lo-card">
          <h2 style={{ fontSize: "1rem", marginBottom: 10 }}>Assembly composition</h2>
          {CANON_PARTIES.map((p) => (
            <div key={p.id} className="lo-party-row">
              <span className="lo-party-dot" style={{ background: p.color }} />
              <span style={{ flex: 1, minWidth: 0 }}>{p.name}</span>
              <strong>{p.assembly_seats}</strong>
            </div>
          ))}
        </div>
      </div>
    </GameShell>
  );
}
`);

// Append form + responsive grid CSS
const shellPath = path.join(root, "apps/web/src/styles/shell.css");
let shell = fs.readFileSync(shellPath, "utf8");
if (!shell.includes(".lo-form")) {
  shell += `
.lo-form { display: flex; flex-direction: column; gap: 14px; }
.lo-field { display: flex; flex-direction: column; gap: 4px; font-size: 0.85rem; font-weight: 600; color: var(--color-text-secondary, #2e2e36); }
.lo-field input { font: inherit; font-weight: 400; padding: 10px 12px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-bg-sunken); color: var(--color-text-primary); }
.lo-field input:focus { outline: 2px solid var(--color-accent); outline-offset: 1px; }
.lo-field-hint { font-weight: 400; font-size: 0.75rem; color: var(--color-text-muted); }
.lo-form-error { margin: 0; color: #a33; font-size: 0.85rem; }
.lo-form-footer { margin: 0; font-size: 0.85rem; color: var(--color-text-muted); font-weight: 400; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
@media (max-width: 639px) {
  .lo-home-grid { grid-template-columns: 1fr !important; }
}
`;
  fs.writeFileSync(shellPath, shell);
  console.log("W apps/web/src/styles/shell.css (forms)");
}

// Password unit test (no DB)
w("apps/web/src/lib/password.test.ts", `import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password hashing", () => {
  it("hashes and verifies with Argon2id", async () => {
    const hash = await hashPassword("correct-horse-battery");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(hash, "correct-horse-battery")).toBe(true);
    expect(await verifyPassword(hash, "wrong-password")).toBe(false);
  }, 15_000);
});
`);

w("apps/web/src/lib/session-token.test.ts", `import { describe, expect, it } from "vitest";
import { generateSessionToken, hashToken } from "./session-token";

describe("session tokens", () => {
  it("generates unique tokens and stable hashes", () => {
    const a = generateSessionToken();
    const b = generateSessionToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).not.toBe(hashToken(b));
    expect(hashToken(a)).toMatch(/^[a-f0-9]{64}$/);
  });
});
`);

w("apps/web/vitest.config.ts", `import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
`);

// Update .env.example
w(".env.example", `DATABASE_URL=postgres://lorsain:lorsain@localhost:5432/lorsain
SESSION_SECRET=change-me-to-a-long-random-string
AUTH_DEV_AUTO_VERIFY=true
`);

console.log("auth + scenario files written");
