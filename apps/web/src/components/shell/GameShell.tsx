"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useAuthSessionOptional } from "./AuthSessionProvider";
import { GlobalSearch } from "./GlobalSearch";
import { NavMegaMenu } from "./NavMegaMenu";
import { NotificationBell } from "./NotificationBell";
import { PlayerMenu } from "./PlayerMenu";
import { ThemeToggle } from "./ThemeToggle";
import { WorldStatusBanner } from "./WorldStatusBanner";
import { NAV_GROUPS, PUBLIC_NAV } from "./nav-config";
import { normalizeShellPlayer, type ShellPlayer } from "./shell-types";

export type { ShellPlayer };

type Props = {
  children: React.ReactNode;
  player?: ShellPlayer | null;
  gameDateLabel?: string | null;
};

export function GameShell({ children, player, gameDateLabel }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const auth = useAuthSessionOptional();
  const hydrateFromServer = auth?.hydrateFromServer;
  const drawerId = useId();

  useEffect(() => {
    hydrateFromServer?.(player);
  }, [hydrateFromServer, player]);

  const effectivePlayer = useMemo(() => {
    if (auth?.player) return normalizeShellPlayer(auth.player);
    if (player) return normalizeShellPlayer(player);
    return null;
  }, [auth?.player, player]);

  const authStatus = auth?.status ?? (effectivePlayer ? "authenticated" : "loading");
  const showSignedOutChrome = authStatus === "unauthenticated";
  const showAuthLoading =
    !effectivePlayer && (authStatus === "loading" || authStatus === "unavailable");

  const close = useCallback(() => setOpen(false), []);

  const navGroups = useMemo(() => {
    if (!effectivePlayer) {
      return NAV_GROUPS.filter((g) => !g.requiresAuth).map((g) => ({
        ...g,
        items: g.items.filter((i) => i.available !== false),
      }));
    }
    return NAV_GROUPS.map((g) => {
      let items = g.items.filter((i) => i.available !== false);
      if (g.id === "my-politician") {
        if (effectivePlayer.hasPolitician) {
          items = items.filter((i) => i.href !== "/create");
        } else {
          items = items.filter((i) => !i.requiresPolitician || i.href === "/create");
        }
      } else {
        items = items.filter((i) => !i.requiresPolitician || effectivePlayer.hasPolitician);
      }
      return { ...g, items };
    }).filter((g) => g.items.length > 0);
  }, [effectivePlayer]);

  const drawerItems = effectivePlayer
    ? navGroups.flatMap((g) => g.items)
    : PUBLIC_NAV.filter((i) => i.available !== false);

  useEffect(() => {
    close();
  }, [pathname, close]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, close]);

  const brandHref = effectivePlayer?.hasPolitician ? "/agenda" : effectivePlayer ? "/create" : "/";

  return (
    <div className="lo-shell">
      <a href="#main-content" className="lo-skip-link">
        Skip to main content
      </a>
      <header className="lo-nav">
        <div className="lo-nav-inner">
          <Link className="lo-brand" href={brandHref}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/lorsain-mark.svg"
              width={22}
              height={22}
              alt=""
              aria-hidden
              className="lo-brand-mark"
            />
            <span className="lo-brand-name">Lorsain</span>
          </Link>
          <nav aria-label="Primary" style={{ flex: 1, minWidth: 0 }}>
            <NavMegaMenu groups={navGroups} />
          </nav>
          <div className="lo-nav-tools">
            <GlobalSearch />
            <ThemeToggle />
            {effectivePlayer?.hasPolitician ? <NotificationBell /> : null}
            {effectivePlayer ? (
              <PlayerMenu player={effectivePlayer} />
            ) : showSignedOutChrome ? (
              <div className="lo-nav-auth">
                <Link href="/login" className="lo-btn lo-btn-ghost lo-btn-compact">
                  Sign in
                </Link>
                <Link href="/register" className="lo-btn lo-btn-primary lo-btn-compact">
                  Register
                </Link>
              </div>
            ) : showAuthLoading ? (
              <div
                className="lo-player-pill lo-player-pill-pending"
                aria-busy="true"
                aria-label="Checking sign-in status"
              >
                <span className="lo-player-pill-skeleton" />
              </div>
            ) : (
              <div className="lo-nav-auth">
                <Link href="/login" className="lo-btn lo-btn-ghost lo-btn-compact">
                  Sign in
                </Link>
                <Link href="/register" className="lo-btn lo-btn-primary lo-btn-compact">
                  Register
                </Link>
              </div>
            )}
            <button
              type="button"
              className="lo-nav-toggle"
              aria-expanded={open}
              aria-controls={drawerId}
              onClick={() => setOpen((v) => !v)}
            >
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
        </div>
        <div className="lo-nav-drawer" data-open={open ? "true" : "false"} id={drawerId}>
          {open ? (
            <>
              <button type="button" className="lo-nav-drawer-backdrop" aria-label="Close menu" onClick={close} />
              <div className="lo-nav-drawer-panel" role="dialog" aria-modal="true" aria-label="Navigation">
                <div className="lo-nav-drawer-header">
                  <strong style={{ fontFamily: "var(--font-serif)" }}>Menu</strong>
                  <button type="button" className="lo-nav-toggle" onClick={close} aria-label="Close menu">
                    ×
                  </button>
                </div>
                {gameDateLabel ? (
                  <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: "0 0 8px" }}>
                    {gameDateLabel}
                  </p>
                ) : null}
                <div style={{ marginBottom: 12 }}>
                  <GlobalSearch compact />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <ThemeToggle />
                </div>
                {drawerItems.map((item) => {
                  const current = pathname === item.href || pathname.startsWith(item.href + "/");
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="lo-nav-drawer-link"
                      aria-current={current ? "page" : undefined}
                      onClick={close}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </>
          ) : null}
        </div>
      </header>
      <div className="lo-main" style={{ paddingBottom: 0, paddingTop: 0 }}>
        <WorldStatusBanner />
      </div>
      <main id="main-content" className="lo-main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
