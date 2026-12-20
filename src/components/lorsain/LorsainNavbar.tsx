"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useOptionalAuthMe } from "@/contexts/AuthDataContext";

type NavItem = { href: string; label: string; match: string[]; className?: string };

const PUBLIC_LINKS: NavItem[] = [
  { href: "/", label: "Home", match: ["/"] },
  {
    href: "/politics",
    label: "Politics",
    match: [
      "/politics",
      "/assembly",
      "/government",
      "/parties",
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
  },
  {
    href: "/economy",
    label: "Economy",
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
  },
  { href: "/atlas", label: "Atlas", match: ["/atlas", "/country/ter/map", "/country/ter/region"] },
  {
    href: "/chronicle",
    label: "The Chronicle",
    match: ["/chronicle", "/news"],
    className: "lr-serif !text-[0.98rem]",
  },
];

const CHARACTER_MATCH = [
  "/player",
  "/profile",
  "/character",
  "/create-character",
  "/portfolio",
  "/actions",
  "/campaign",
  "/campaign-manager",
  "/contests",
];

type GameClock = { currentTurn?: number; currentYear?: number; isActive?: boolean };

function matches(pathname: string, prefixes: string[]): boolean {
  if (prefixes.includes("/")) return pathname === "/";
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function LorsainNavbar() {
  const pathname = usePathname() ?? "/";
  const auth = useOptionalAuthMe();
  const [open, setOpen] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [clock, setClock] = useState<GameClock | null>(null);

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
  }, [pathname]);

  const refetchAuth = auth?.refetch;
  const previousPath = useRef(pathname);
  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (user && refetchAuth) refetchAuth();
  }, [pathname, user, refetchAuth]);

  useEffect(() => {
    const onRefresh = () => {
      if (user && refetchAuth) refetchAuth();
    };
    window.addEventListener("lorsain:nav-refresh", onRefresh);
    return () => window.removeEventListener("lorsain:nav-refresh", onRefresh);
  }, [user, refetchAuth]);

  // Client-side navigation after sign-in updates the shared auth context, so a
  // stale signedOut flag must not hide the account once a user is present.
  useEffect(() => {
    if (user) setSignedOut(false);
  }, [user]);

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
  const links: NavItem[] = user
    ? [
        PUBLIC_LINKS[0],
        { href: "/player", label: "My character", match: CHARACTER_MATCH },
        ...PUBLIC_LINKS.slice(1),
      ]
    : PUBLIC_LINKS;

  const isActive = (item: NavItem) => matches(pathname, item.match);

  return (
    <header className="sticky top-0 z-50 border-b border-[var(--lr-divider)] bg-[var(--lr-surface)]/95 text-[var(--lr-ink)] backdrop-blur">
      <div className="mx-auto flex h-[56px] max-w-[1400px] items-center gap-2 px-4 sm:px-6 lg:px-8">
        <Link
          href={user ? "/player" : "/"}
          className="flex shrink-0 items-baseline gap-2"
          aria-label="Lorsain home"
        >
          <span className="lr-serif text-[1.35rem] font-bold leading-none tracking-tight">
            Lorsain
          </span>
          <span className="hidden text-[0.7rem] font-medium text-[var(--lr-muted)] 2xl:inline">
            Republic of Terena
          </span>
        </Link>

        <nav
          className="ml-2 hidden min-w-0 flex-1 items-center overflow-x-auto whitespace-nowrap lg:flex"
          aria-label="Primary"
        >
          {links.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`lr-nav-link ${item.className ?? ""}`}
              data-active={isActive(item)}
              aria-current={isActive(item) ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5">
          {clock?.currentTurn ? (
            <span
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap text-[0.74rem] font-medium text-[var(--lr-muted)] xl:inline-flex"
              title="Fictional world clock"
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  clock.isActive ? "bg-[var(--lr-positive)]" : "bg-[var(--lr-warning)]"
                }`}
              />
              <span className="tabular-nums">
                Turn {clock.currentTurn}
                {clock.currentYear ? ` · ${clock.currentYear}` : ""}
              </span>
              <span>· {clock.isActive ? "In session" : "Paused"}</span>
            </span>
          ) : null}

          {loading && hasSession && !user ? (
            <span
              className="hidden h-6 w-24 rounded bg-[var(--lr-surface-muted)] sm:block"
              aria-hidden="true"
            />
          ) : user ? (
            <>
              {actions !== null ? (
                <Link
                  href="/actions"
                  className="hidden shrink-0 items-baseline gap-1 whitespace-nowrap text-[0.76rem] text-[var(--lr-muted)] hover:text-[var(--lr-ink)] md:inline-flex"
                  title="Actions available"
                >
                  <span className="font-semibold tabular-nums text-[var(--lr-ink)]">{actions}</span>
                  actions
                </Link>
              ) : null}
              <Link
                href="/notifications"
                className="relative hidden shrink-0 whitespace-nowrap rounded px-1.5 py-1 text-[0.78rem] font-medium text-[var(--lr-muted)] hover:text-[var(--lr-ink)] md:inline-flex"
                aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
              >
                Notifications
                {unread > 0 ? (
                  <span className="ml-1 rounded-full bg-[var(--lr-accent)] px-1.5 text-[0.68rem] font-semibold tabular-nums text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                ) : null}
              </Link>
              <Link
                href="/settings"
                className="hidden shrink-0 whitespace-nowrap rounded px-1.5 py-1 text-[0.78rem] font-medium text-[var(--lr-muted)] hover:text-[var(--lr-ink)] md:inline-flex"
              >
                Settings
              </Link>
              {user.isAdmin ? (
                <Link
                  href="/control"
                  className="hidden shrink-0 whitespace-nowrap rounded px-1.5 py-1 text-[0.78rem] font-medium text-[var(--lr-muted)] hover:text-[var(--lr-ink)] md:inline-flex"
                >
                  Admin
                </Link>
              ) : null}
              <Link
                href="/player"
                className="hidden max-w-[120px] shrink-0 truncate text-[0.82rem] font-semibold text-[var(--lr-ink)] hover:text-[var(--lr-accent-ink)] sm:inline"
              >
                {displayName}
              </Link>
              <button
                type="button"
                onClick={signOut}
                className="lr-btn lr-btn-sm lr-btn-ghost hidden shrink-0 whitespace-nowrap sm:inline-flex"
              >
                Sign out
              </button>
            </>
          ) : signedOut ? null : (
            <>
              <Link
                href="/login"
                className="px-2 py-1 text-[0.84rem] font-medium text-[var(--lr-ink)] hover:text-[var(--lr-accent-ink)]"
              >
                Sign in
              </Link>
              <Link href="/register" className="lr-btn lr-btn-primary lr-btn-sm">
                Register
              </Link>
            </>
          )}

          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded border border-[var(--lr-divider)] text-[var(--lr-ink)] lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
            >
              {open ? <path d="M6 18 18 6M6 6l12 12" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-[var(--lr-divider)] bg-[var(--lr-surface)] px-4 py-3 lg:hidden">
          <nav className="grid grid-cols-2 gap-1" aria-label="Mobile">
            {links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded px-3 py-2.5 text-sm ${
                  isActive(item)
                    ? "bg-[var(--lr-accent-soft)] font-semibold text-[var(--lr-accent-ink)]"
                    : "text-[var(--lr-ink)]"
                } ${item.className ?? ""}`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          {user ? (
            <div className="mt-3 space-y-2 border-t border-[var(--lr-divider)] pt-3 text-sm">
              {clock?.currentTurn ? (
                <p className="text-xs text-[var(--lr-muted)]">
                  Turn {clock.currentTurn}
                  {clock.currentYear ? ` · ${clock.currentYear}` : ""} ·{" "}
                  {clock.isActive ? "In session" : "Paused"}
                  {actions !== null ? ` · ${actions} actions` : ""}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Link href="/player" className="font-semibold text-[var(--lr-accent-ink)]">
                  {displayName ?? "My character"}
                </Link>
                <Link href="/notifications" className="text-[var(--lr-muted)]">
                  Notifications{unread > 0 ? ` (${unread})` : ""}
                </Link>
                <Link href="/settings" className="text-[var(--lr-muted)]">
                  Settings
                </Link>
                {user.isAdmin ? (
                  <Link href="/control" className="text-[var(--lr-muted)]">
                    Admin
                  </Link>
                ) : null}
                <button type="button" onClick={signOut} className="text-[var(--lr-muted)]">
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3 flex items-center gap-4 border-t border-[var(--lr-divider)] pt-3 text-sm">
              <Link href="/login" className="font-semibold text-[var(--lr-ink)]">
                Sign in
              </Link>
              <Link href="/register" className="text-[var(--lr-accent-ink)]">
                Register
              </Link>
            </div>
          )}
        </div>
      ) : null}
    </header>
  );
}
