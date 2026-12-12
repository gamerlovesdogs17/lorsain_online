import fs from "fs";
import path from "path";

const root = path.resolve("C:/Users/zydlo/OneDrive/Desktop/lorsain_online");
const w = (rel, content) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  console.log("W", rel);
};

w(
  "apps/web/src/styles/shell.css",
  `.lo-shell { min-height: 100vh; display: flex; flex-direction: column; }
.lo-nav { position: sticky; top: 0; z-index: 200; background: var(--color-bg-surface); border-bottom: 1px solid var(--color-border); }
.lo-nav-inner { display: flex; align-items: center; gap: var(--space-3); min-width: 0; max-width: var(--content-max); margin: 0 auto; padding: 0 var(--space-4); height: var(--nav-height); }
.lo-brand { display: flex; align-items: center; gap: var(--space-2); flex-shrink: 0; color: var(--color-text-primary); text-decoration: none; }
.lo-brand:hover { text-decoration: none; }
.lo-brand-name { font-family: var(--font-serif); font-size: 1.1rem; font-weight: 700; }
.lo-nav-toggle { display: none; align-items: center; justify-content: center; width: 40px; height: 40px; margin-left: auto; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-bg-sunken); color: var(--color-text-primary); cursor: pointer; }
.lo-nav-links { display: flex; align-items: stretch; flex: 1; min-width: 0; list-style: none; margin: 0; padding: 0; }
.lo-nav-link { display: flex; align-items: center; gap: 6px; height: var(--nav-height); padding: 0 12px; font-size: 0.82rem; font-weight: 500; color: var(--color-text-muted); text-decoration: none; border-bottom: 2px solid transparent; white-space: nowrap; }
.lo-nav-link:hover { color: var(--color-text-primary); text-decoration: none; }
.lo-nav-link[aria-current="page"] { color: var(--color-accent); border-bottom-color: var(--color-accent); font-weight: 600; }
.lo-player-pill { display: flex; align-items: center; gap: 8px; margin-left: auto; padding: 4px 10px 4px 4px; background: var(--color-bg-sunken); border: 1px solid var(--color-border); border-radius: 24px; flex-shrink: 0; min-width: 0; max-width: 220px; text-decoration: none; color: inherit; }
.lo-player-name { font-size: 0.8rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lo-player-meta { font-size: 0.68rem; color: var(--color-text-muted); }
.lo-main { flex: 1; width: 100%; max-width: var(--content-max); margin: 0 auto; padding: var(--space-6) var(--space-4) 60px; min-width: 0; }
.lo-page-title { margin-bottom: var(--space-6); padding-bottom: var(--space-4); border-bottom: 1px solid var(--color-border); }
.lo-eyebrow { font-size: 0.72rem; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; color: var(--color-accent); margin: 0 0 6px; }
.lo-page-sub { color: var(--color-text-muted); font-size: 0.88rem; margin: 4px 0 0; }
.lo-nav-drawer { display: none; }
.lo-nav-drawer[data-open="true"] { display: block; }
.lo-nav-drawer-backdrop { position: fixed; inset: 0; background: rgba(26,26,30,0.4); z-index: 210; border: 0; cursor: pointer; }
.lo-nav-drawer-panel { position: fixed; top: 0; right: 0; bottom: 0; width: min(300px, 88vw); background: var(--color-bg-surface); z-index: 220; border-left: 1px solid var(--color-border); display: flex; flex-direction: column; padding: var(--space-4); gap: var(--space-2); overflow-y: auto; }
.lo-nav-drawer-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--space-3); padding-bottom: var(--space-3); border-bottom: 1px solid var(--color-border-fine); }
.lo-nav-drawer-link { display: flex; align-items: center; gap: 10px; padding: 12px 10px; border-radius: var(--radius-sm); color: var(--color-text-secondary, #2e2e36); text-decoration: none; font-size: 0.95rem; font-weight: 500; }
.lo-nav-drawer-link:hover, .lo-nav-drawer-link[aria-current="page"] { background: var(--color-accent-soft); color: var(--color-accent-hover); text-decoration: none; }
.lo-card { background: var(--color-bg-surface); border: 1px solid var(--color-border); border-radius: var(--radius-sm); padding: var(--space-4); min-width: 0; }
.lo-btn { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: var(--radius-sm); font-size: 0.85rem; font-weight: 600; border: 1px solid transparent; cursor: pointer; text-decoration: none; }
.lo-btn-primary { background: var(--color-accent); color: #fff; border-color: var(--color-accent-hover); }
.lo-btn-primary:hover { background: var(--color-accent-hover); text-decoration: none; color: #fff; }
.lo-btn-ghost { background: transparent; color: var(--color-text-muted); border-color: var(--color-border); }
.lo-btn-ghost:hover { border-color: var(--color-accent); color: var(--color-accent); text-decoration: none; }
.lo-party-row { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--color-border-fine); font-size: 0.85rem; min-width: 0; }
.lo-party-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
@media (max-width: 1099px) { .lo-player-meta { display: none; } }
@media (max-width: 767px) {
  .lo-nav-toggle { display: inline-flex; }
  .lo-nav-links { display: none; }
  .lo-player-pill { max-width: 140px; }
  .lo-main { padding: var(--space-4) var(--space-3) 48px; }
}
@media (max-width: 389px) {
  .lo-nav-inner { padding: 0 var(--space-2); }
  .lo-player-name { display: none; }
  .lo-player-pill { padding: 2px; border-radius: 50%; }
  .lo-brand-name { font-size: 1rem; }
  .lo-nav-toggle { display: inline-flex; }
}
`,
);

w(
  "apps/web/src/components/ui/DefaultPortrait.tsx",
  `type Props = { initials: string; partyColor: string; size?: number; label?: string };
export function DefaultPortrait({ initials, partyColor, size = 36, label }: Props) {
  return (
    <span
      role="img"
      aria-label={label ?? \`Portrait placeholder \${initials}\`}
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: partyColor,
        color: "#fff",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: Math.max(10, size * 0.34),
        fontWeight: 700,
        flexShrink: 0,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <span aria-hidden style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.12)" }} />
      <span style={{ position: "relative", zIndex: 1 }}>{initials}</span>
    </span>
  );
}
`,
);

w(
  "apps/web/src/components/shell/nav-config.ts",
  `export type NavItem = { href: string; label: string; requiresPolitician?: boolean };
export const PRIMARY_NAV: NavItem[] = [
  { href: "/agenda", label: "Agenda", requiresPolitician: true },
  { href: "/assembly", label: "Assembly", requiresPolitician: true },
  { href: "/profile", label: "Profile", requiresPolitician: true },
  { href: "/party", label: "Party", requiresPolitician: true },
  { href: "/elections", label: "Elections", requiresPolitician: true },
  { href: "/messages", label: "Messages", requiresPolitician: true },
];
export const PUBLIC_NAV: NavItem[] = [
  { href: "/login", label: "Sign in" },
  { href: "/register", label: "Register" },
];
`,
);

w(
  "apps/web/src/components/shell/GameShell.tsx",
  `"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useState } from "react";
import { DefaultPortrait } from "@/components/ui/DefaultPortrait";
import { PRIMARY_NAV, PUBLIC_NAV } from "./nav-config";

export type ShellPlayer = {
  fullName: string;
  initials: string;
  partyShort: string | null;
  partyColor: string;
  constituencyLabel: string | null;
};

type Props = {
  children: React.ReactNode;
  player?: ShellPlayer | null;
  gameDateLabel?: string | null;
};

export function GameShell({ children, player = null, gameDateLabel }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const drawerId = useId();
  const navItems = player ? PRIMARY_NAV : PUBLIC_NAV;
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => { close(); }, [pathname, close]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, close]);

  return (
    <div className="lo-shell">
      <header className="lo-nav">
        <div className="lo-nav-inner">
          <Link className="lo-brand" href={player ? "/agenda" : "/"}>
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden>
              <path d="M11 2 C6.5 2 3 6 3 11 L3 13 L19 13 L19 11 C19 6 15.5 2 11 2Z" stroke="currentColor" strokeWidth="1.5" />
              <line x1="1" y1="16" x2="21" y2="16" stroke="currentColor" strokeWidth="1.5" />
            </svg>
            <span className="lo-brand-name">Lorsain</span>
          </Link>
          <nav aria-label="Primary" style={{ flex: 1, minWidth: 0 }}>
            <ul className="lo-nav-links">
              {navItems.map((item) => {
                const current = pathname === item.href || pathname.startsWith(item.href + "/");
                return (
                  <li key={item.href}>
                    <Link href={item.href} className="lo-nav-link" aria-current={current ? "page" : undefined}>
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          {player ? (
            <Link href="/profile" className="lo-player-pill" title={player.fullName}>
              <DefaultPortrait initials={player.initials} partyColor={player.partyColor} size={28} label={player.fullName + " portrait"} />
              <span style={{ minWidth: 0, display: "flex", flexDirection: "column", lineHeight: 1.15 }}>
                <span className="lo-player-name">{player.fullName}</span>
                <span className="lo-player-meta">{[player.partyShort, player.constituencyLabel].filter(Boolean).join(" · ")}</span>
              </span>
            </Link>
          ) : null}
          <button type="button" className="lo-nav-toggle" aria-expanded={open} aria-controls={drawerId} onClick={() => setOpen((v) => !v)}>
            <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
              {open ? (
                <path d="M4 4 L14 14 M14 4 L4 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              ) : (
                <>
                  <path d="M3 5 H15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  <path d="M3 9 H15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  <path d="M3 13 H15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </>
              )}
            </svg>
          </button>
        </div>
        <div className="lo-nav-drawer" data-open={open ? "true" : "false"} id={drawerId}>
          {open ? (
            <>
              <button type="button" className="lo-nav-drawer-backdrop" aria-label="Close menu" onClick={close} />
              <div className="lo-nav-drawer-panel" role="dialog" aria-modal="true" aria-label="Navigation">
                <div className="lo-nav-drawer-header">
                  <strong style={{ fontFamily: "var(--font-serif)" }}>Menu</strong>
                  <button type="button" className="lo-nav-toggle" onClick={close} aria-label="Close menu">×</button>
                </div>
                {gameDateLabel ? <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: "0 0 8px" }}>{gameDateLabel}</p> : null}
                {navItems.map((item) => {
                  const current = pathname === item.href || pathname.startsWith(item.href + "/");
                  return (
                    <Link key={item.href} href={item.href} className="lo-nav-drawer-link" aria-current={current ? "page" : undefined} onClick={close}>
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </>
          ) : null}
        </div>
      </header>
      <main className="lo-main">{children}</main>
    </div>
  );
}
`,
);

w(
  "apps/web/src/app/layout.tsx",
  `import type { Metadata } from "next";
import "@/styles/design-tokens.css";
import "@/styles/shell.css";

export const metadata: Metadata = {
  title: { default: "Lorsain Online", template: "%s · Lorsain Online" },
  description: "Persistent multiplayer political simulation in the Republic of Terena.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
`,
);

w(
  "apps/web/src/app/page.tsx",
  `import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { CANON_PARTIES, ASSEMBLY_SEAT_TOTAL, MAJORITY_THRESHOLD } from "@lorsain/content/parties";
import { CANON_COUNTRY, PROVINCE_COUNT, CONSTITUENCY_COUNT } from "@lorsain/content/geography";
import { formatGameDate } from "@lorsain/sim-core";

/** Landing page — no fictional prototype demo data. Canon facts only. */
export default function HomePage() {
  const gameDate = "2028-01-11";

  return (
    <GameShell gameDateLabel={formatGameDate(gameDate)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Republic of Terena</p>
        <h1>Lorsain Online</h1>
        <p className="lo-page-sub">
          Persistent multiplayer political simulation · {CANON_COUNTRY.capital} · {ASSEMBLY_SEAT_TOTAL}-seat National Assembly
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 20 }}>
        <p style={{ margin: "0 0 12px", color: "var(--color-text-muted)", fontSize: "0.9rem" }}>
          Phase 1 foundation is under construction. Concept D is the approved visual direction.
          Register to create a politician when auth is enabled.
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link href="/register" className="lo-btn lo-btn-primary">Create account</Link>
          <Link href="/login" className="lo-btn lo-btn-ghost">Sign in</Link>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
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
`,
);

w(
  "apps/web/src/app/register/page.tsx",
  `import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";

export default function RegisterPage() {
  return (
    <GameShell>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Account</p>
        <h1>Register</h1>
        <p className="lo-page-sub">Auth vertical slice — forms will connect to the command API next.</p>
      </div>
      <div className="lo-card" style={{ maxWidth: 420 }}>
        <p style={{ margin: "0 0 12px", color: "var(--color-text-muted)", fontSize: "0.88rem" }}>
          Registration endpoint is not wired yet. Schema and validation types exist in <code>@lorsain/types</code>.
        </p>
        <Link href="/" className="lo-btn lo-btn-ghost">← Back</Link>
      </div>
    </GameShell>
  );
}
`,
);

w(
  "apps/web/src/app/login/page.tsx",
  `import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";

export default function LoginPage() {
  return (
    <GameShell>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Account</p>
        <h1>Sign in</h1>
        <p className="lo-page-sub">Session auth is next in the Phase 1 auth vertical slice.</p>
      </div>
      <div className="lo-card" style={{ maxWidth: 420 }}>
        <Link href="/" className="lo-btn lo-btn-ghost">← Back</Link>
      </div>
    </GameShell>
  );
}
`,
);

console.log("web UI files written");
