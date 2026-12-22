"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bell,
  ChevronDown,
  Lock,
  LogOut,
  Menu,
  Pencil,
  Settings,
  Shield,
  User,
  Vote,
  X,
} from "lucide-react";
import { useOptionalAuthMe } from "@/contexts/AuthDataContext";

type NavLeaf = { href: string; label: string; description?: string; match: string[] };

type NavEntry =
  | { kind: "link"; href: string; label: string; match: string[] }
  | { kind: "group"; label: string; href: string; match: string[]; children: NavLeaf[] };

const HOME: NavEntry = { kind: "link", href: "/", label: "Home", match: ["/"] };

const CHARACTER: NavEntry = {
  kind: "link",
  href: "/player",
  label: "My character",
  match: [
    "/player",
    "/profile",
    "/character",
    "/create-character",
    "/portfolio",
    "/actions",
    "/campaign",
    "/campaign-manager",
    "/contests",
  ],
};

const POLITICS: NavEntry = {
  kind: "group",
  label: "Politics",
  href: "/politics",
  match: [
    "/politics",
    "/assembly",
    "/government",
    "/parties",
    "/civil-society",
    "/elections",
    "/constitution",
    "/congress",
    "/approval",
    "/country/ter/legislature",
    "/country/ter/executive",
    "/country/ter/parties",
    "/country/ter/politicians",
    "/country/ter/policy",
    "/country/ter/referendums",
  ],
  children: [
    {
      href: "/politics",
      label: "Politics overview",
      description: "Institutions, parties and public records",
      match: ["/politics"],
    },
    {
      href: "/assembly",
      label: "National Assembly",
      description: "420 seats, legislation and voting record",
      match: ["/assembly"],
    },
    {
      href: "/government",
      label: "Government",
      description: "President, cabinet and ministries",
      match: ["/government"],
    },
    {
      href: "/parties",
      label: "Parties",
      description: "Six membership parties and headquarters",
      match: ["/parties"],
    },
    {
      href: "/civil-society",
      label: "Civil society",
      description: "Unions, associations, media and public opinion",
      match: ["/civil-society"],
    },
    {
      href: "/elections",
      label: "Elections",
      description: "Contests, candidates and results",
      match: ["/elections", "/contests"],
    },
    {
      href: "/constitution",
      label: "Constitution",
      description: "Operative text and amendment procedure",
      match: ["/constitution"],
    },
  ],
};

const ECONOMY: NavEntry = {
  kind: "group",
  label: "Economy",
  href: "/economy",
  match: [
    "/economy",
    "/banking",
    "/budget",
    "/corporations",
    "/corporation",
    "/centralbank",
    "/commodity",
    "/forex",
    "/country/ter/economy",
    "/country/ter/budget",
    "/country/ter/central-bank",
    "/country/ter/stockmarket",
    "/country/ter/state-ownership",
    "/country/ter/forex",
    "/country/ter/metrics",
  ],
  children: [
    {
      href: "/economy",
      label: "Economy overview",
      description: "Output, households and national market",
      match: ["/economy"],
    },
    {
      href: "/country/ter/economy",
      label: "National accounts",
      description: "GDP, labour and regional conditions",
      match: ["/country/ter/economy", "/country/ter/metrics"],
    },
    {
      href: "/country/ter/budget",
      label: "Government finances",
      description: "Revenue, spending and treasury position",
      match: ["/country/ter/budget", "/budget"],
    },
    {
      href: "/corporations",
      label: "Businesses",
      description: "Companies and state ownership",
      match: ["/corporations", "/corporation"],
    },
    {
      href: "/country/ter/stockmarket",
      label: "Markets",
      description: "Listings, exchange and commodities",
      match: ["/country/ter/stockmarket", "/country/ter/forex"],
    },
    {
      href: "/country/ter/central-bank",
      label: "Banking",
      description: "Central bank, rates and credit",
      match: ["/country/ter/central-bank", "/banking", "/centralbank"],
    },
  ],
};

const ATLAS: NavEntry = {
  kind: "link",
  href: "/atlas",
  label: "Atlas",
  match: ["/atlas", "/country/ter/map", "/country/ter/region"],
};

const CHRONICLE: NavEntry = {
  kind: "link",
  href: "/chronicle",
  label: "The Chronicle",
  match: ["/chronicle", "/news"],
};

const NAV_ENTRIES: NavEntry[] = [HOME, POLITICS, ECONOMY, ATLAS, CHRONICLE];

type GameClock = { currentTurn?: number; currentYear?: number; isActive?: boolean };

function matches(pathname: string, prefixes: string[]): boolean {
  if (prefixes.includes("/")) return pathname === "/";
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function isActiveEntry(pathname: string, entry: NavEntry): boolean {
  return matches(pathname, entry.match);
}

export function LorsainNavbar() {
  const pathname = usePathname() ?? "/";
  const auth = useOptionalAuthMe();
  const [open, setOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [clock, setClock] = useState<GameClock | null>(null);
  const headerRef = useRef<HTMLElement>(null);

  const user = auth?.user ?? null;
  const navData = auth?.navData ?? null;
  const loading = auth ? auth.loading : false;
  const hasSession = auth?.hasSession ?? false;

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      fetch("/api/game-time", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!cancelled && data) setClock(data);
        })
        .catch(() => {});
    };
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    setOpen(false);
    setOpenGroup(null);
  }, [pathname]);

  // Client-side navigation after sign-in updates the shared auth context, so a
  // stale signedOut flag must not hide the account once a user is present.
  useEffect(() => {
    if (user) setSignedOut(false);
  }, [user]);

  useEffect(() => {
    if (!openGroup) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setOpenGroup(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenGroup(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openGroup]);

  async function signOut() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // The session cookie is cleared by the server on the next request.
    }
    window.location.assign("/");
  }

  const character = navData?.user?.character ?? user?.character ?? null;
  const displayName = character?.name ?? user?.username ?? null;
  const actions = typeof navData?.actions === "number" ? navData.actions : null;
  const unread = navData?.unreadCount ?? 0;
  const clockLabel = clock?.currentTurn ? (
    <>
      <span aria-hidden="true" className="lr-nav-clock-dot" data-paused={!clock.isActive} />
      <span className="tabular-nums">
        Turn {clock.currentTurn}
        {clock.currentYear ? ` · ${clock.currentYear}` : ""}
      </span>
      <span>· {clock.isActive ? "In session" : "Paused"}</span>
    </>
  ) : null;

  return (
    <header className="lr-navbar" ref={headerRef}>
      <div className="lr-nav-shell">
        <Link href={user ? "/player" : "/"} className="lr-nav-brand" aria-label="Lorsain home">
          <Image src="/brand/lorsain-mark.svg" alt="" width={32} height={32} priority />
          <span className="lr-nav-brand-copy">
            <span className="lr-nav-brand-word">Lorsain</span>
            <span className="lr-nav-brand-sub">Republic of Terena</span>
          </span>
        </Link>

        <nav className="lr-nav-links" aria-label="Primary">
          {user ? (
            <Link
              href="/player"
              className="lr-nav-link"
              data-active={isActiveEntry(pathname, CHARACTER)}
              aria-current={isActiveEntry(pathname, CHARACTER) ? "page" : undefined}
            >
              My character
            </Link>
          ) : null}
          {NAV_ENTRIES.map((entry) => {
            if (entry.kind === "link") {
              const active = isActiveEntry(pathname, entry);
              return (
                <Link
                  key={entry.href}
                  href={entry.href}
                  className="lr-nav-link"
                  data-active={active}
                  aria-current={active ? "page" : undefined}
                >
                  {entry.label}
                </Link>
              );
            }
            const active = isActiveEntry(pathname, entry);
            const expanded = openGroup === entry.label;
            return (
              <div key={entry.label} className="lr-nav-dropdown">
                <button
                  type="button"
                  className="lr-nav-link"
                  data-active={active}
                  aria-expanded={expanded}
                  aria-haspopup="true"
                  aria-controls={`lr-nav-menu-${entry.label.toLowerCase()}`}
                  onClick={() => setOpenGroup(expanded ? null : entry.label)}
                >
                  {entry.label}
                  <ChevronDown
                    size={14}
                    strokeWidth={2.4}
                    className="lr-nav-caret"
                    aria-hidden="true"
                  />
                </button>
                {expanded ? (
                  <div
                    id={`lr-nav-menu-${entry.label.toLowerCase()}`}
                    className="lr-nav-menu"
                    role="menu"
                  >
                    {entry.children.map((child) => (
                      <Link
                        key={child.href}
                        href={child.href}
                        role="menuitem"
                        aria-current={pathname === child.href ? "page" : undefined}
                        onClick={() => setOpenGroup(null)}
                      >
                        {child.label}
                        {child.description ? <small>{child.description}</small> : null}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>

        <div className="lr-nav-actions">
          {clockLabel ? <span className="lr-nav-clock">{clockLabel}</span> : null}

          {loading && hasSession && !user ? (
            <span
              className="hidden h-6 w-20 rounded-full bg-[var(--lr-surface-muted)] sm:block"
              aria-hidden="true"
            />
          ) : user ? (
            <>
              {actions !== null ? (
                <Link
                  href="/actions"
                  className="lr-nav-pill lr-nav-pill-ghost hidden md:inline-flex"
                  title="Actions available"
                >
                  <Vote size={14} aria-hidden="true" />
                  <span className="tabular-nums font-extrabold">{actions}</span>
                  <span>actions</span>
                </Link>
              ) : null}
              <Link
                href="/notifications"
                className="lr-nav-icon"
                aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
                title="Notifications"
              >
                <Bell size={15} aria-hidden="true" />
                {unread > 0 ? (
                  <span className="lr-nav-badge">{unread > 99 ? "99+" : unread}</span>
                ) : null}
              </Link>
              <Link
                href="/settings"
                className="lr-nav-icon lr-nav-icon-ghost hidden md:inline-flex"
                aria-label="Settings"
                title="Settings"
              >
                <Settings size={15} aria-hidden="true" />
              </Link>
              {user.isAdmin ? (
                <Link
                  href="/control"
                  className="lr-nav-icon lr-nav-icon-ghost hidden md:inline-flex"
                  aria-label="Admin control panel"
                  title="Admin"
                >
                  <Shield size={15} aria-hidden="true" />
                </Link>
              ) : null}
              <Link
                href="/player"
                className="lr-nav-pill hidden sm:inline-flex"
                title={displayName ?? "My character"}
              >
                <User size={14} aria-hidden="true" />
                <span className="max-w-[110px] truncate">{displayName}</span>
              </Link>
              <button
                type="button"
                onClick={signOut}
                className="lr-nav-icon lr-nav-icon-ghost hidden sm:inline-flex"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={15} aria-hidden="true" />
              </button>
            </>
          ) : signedOut ? null : (
            <>
              <Link href="/login" className="lr-nav-pill" aria-label="Sign in">
                <Lock size={13} aria-hidden="true" />
                <span className="lr-nav-pill-label">Sign in</span>
              </Link>
              <Link
                href="/register"
                className="lr-nav-pill lr-nav-pill-primary"
                aria-label="Register"
              >
                <Pencil size={13} aria-hidden="true" />
                <span className="lr-nav-pill-label">Register</span>
              </Link>
            </>
          )}

          <button
            type="button"
            className="lr-nav-toggle"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="lr-mobile-menu"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open ? (
        <div id="lr-mobile-menu" className="lr-mobile-menu" data-open="true">
          <div className="lr-mobile-menu-group">
            <span className="lr-mobile-menu-heading">The Republic</span>
            <Link href="/" aria-current={pathname === "/" ? "page" : undefined}>
              Home
            </Link>
            {user ? (
              <Link
                href="/player"
                aria-current={isActiveEntry(pathname, CHARACTER) ? "page" : undefined}
              >
                My character
              </Link>
            ) : null}
          </div>

          {[POLITICS, ECONOMY].map((entry) =>
            entry.kind === "group" ? (
              <div key={entry.label} className="lr-mobile-menu-group">
                <span className="lr-mobile-menu-heading">{entry.label}</span>
                {entry.children.map((child) => (
                  <Link
                    key={child.href}
                    href={child.href}
                    aria-current={pathname === child.href ? "page" : undefined}
                  >
                    {child.label}
                  </Link>
                ))}
              </div>
            ) : null
          )}

          <div className="lr-mobile-menu-group">
            <Link href="/atlas" aria-current={isActiveEntry(pathname, ATLAS) ? "page" : undefined}>
              Atlas
            </Link>
            <Link
              href="/chronicle"
              aria-current={isActiveEntry(pathname, CHRONICLE) ? "page" : undefined}
            >
              The Chronicle
            </Link>
          </div>

          {user ? (
            <div className="lr-mobile-menu-meta">
              {clockLabel ? <span>{clockLabel}</span> : null}
              {actions !== null ? <Link href="/actions">{actions} actions</Link> : null}
              <Link href="/notifications">Notifications{unread > 0 ? ` (${unread})` : ""}</Link>
              <Link href="/settings">
                <Settings size={13} aria-hidden="true" /> Settings
              </Link>
              {user.isAdmin ? (
                <Link href="/control">
                  <Shield size={13} aria-hidden="true" /> Admin
                </Link>
              ) : null}
              <Link href="/player">
                <User size={13} aria-hidden="true" /> {displayName ?? "Account"}
              </Link>
              <button type="button" onClick={signOut}>
                <LogOut size={13} aria-hidden="true" /> Sign out
              </button>
            </div>
          ) : (
            <div className="lr-mobile-menu-meta">
              <Link href="/login">
                <Lock size={13} aria-hidden="true" /> Sign in
              </Link>
              <Link href="/register">
                <Pencil size={13} aria-hidden="true" /> Register
              </Link>
            </div>
          )}
        </div>
      ) : null}
    </header>
  );
}
