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
import {
  LORSAIN_CHRONICLE_LINK,
  LORSAIN_NAV_GROUPS,
  isNavPathActive,
  type LorsainNavGroup,
} from "@/lib/navigation/lorsainNav";

const HOME_MATCH = ["/"];

type GameClock = { currentTurn?: number; currentYear?: number; isActive?: boolean };

function isLeafActive(pathname: string, linkHref: string, match: string[]): boolean {
  if (linkHref.includes("#")) return false;
  return isNavPathActive(pathname, match);
}

export function LorsainNavbar() {
  const pathname = usePathname() ?? "/";
  const auth = useOptionalAuthMe();
  const [open, setOpen] = useState(false);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [clock, setClock] = useState<GameClock | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const focusFirstLink = useRef(false);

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
    setOpenGroupId(null);
  }, [pathname]);

  // Client-side navigation after sign-in updates the shared auth context, so a
  // stale signedOut flag must not hide the account once a user is present.
  useEffect(() => {
    if (user) setSignedOut(false);
  }, [user]);

  useEffect(() => {
    if (!openGroupId) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setOpenGroupId(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const groupId = openGroupId;
      setOpenGroupId(null);
      buttonRefs.current[groupId]?.focus();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openGroupId]);

  useEffect(() => {
    if (!openGroupId || !focusFirstLink.current) return;
    focusFirstLink.current = false;
    panelRef.current?.querySelector<HTMLElement>("a")?.focus();
  }, [openGroupId]);

  async function signOut() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // The session cookie is cleared by the server on the next request.
    }
    window.location.assign("/");
  }

  function toggleGroup(groupId: string) {
    setOpenGroupId((current) => (current === groupId ? null : groupId));
  }

  function handleGroupKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, groupId: string) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusFirstLink.current = true;
      setOpenGroupId(groupId);
    }
  }

  const character = navData?.user?.character ?? user?.character ?? null;
  const displayName = character?.name ?? user?.username ?? null;
  const actions = typeof navData?.actions === "number" ? navData.actions : null;
  const unread = navData?.unreadCount ?? 0;
  const activeGroup: LorsainNavGroup | null =
    LORSAIN_NAV_GROUPS.find((group) => group.id === openGroupId) ?? null;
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
  const mobileMenuId = "lr-mobile-menu";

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
          <Link
            href="/"
            className="lr-nav-link"
            data-active={pathname === "/"}
            aria-current={pathname === "/" ? "page" : undefined}
          >
            Home
          </Link>
          {LORSAIN_NAV_GROUPS.map((group) => {
            const active = isNavPathActive(pathname, group.match);
            const expanded = openGroupId === group.id;
            return (
              <div
                key={group.id}
                className="lr-nav-dropdown"
                onMouseEnter={() => {
                  if (openGroupId && openGroupId !== group.id) setOpenGroupId(group.id);
                }}
              >
                <button
                  type="button"
                  ref={(node) => {
                    buttonRefs.current[group.id] = node;
                  }}
                  className="lr-nav-link"
                  data-active={active}
                  data-open={expanded}
                  aria-expanded={expanded}
                  aria-haspopup="true"
                  aria-controls="lr-nav-mega"
                  onClick={() => toggleGroup(group.id)}
                  onKeyDown={(event) => handleGroupKeyDown(event, group.id)}
                >
                  {group.label}
                  <ChevronDown
                    size={14}
                    strokeWidth={2.4}
                    className="lr-nav-caret"
                    aria-hidden="true"
                  />
                </button>
              </div>
            );
          })}
          <Link
            href={LORSAIN_CHRONICLE_LINK.href}
            className="lr-nav-link"
            data-active={isNavPathActive(pathname, LORSAIN_CHRONICLE_LINK.match)}
            aria-current={
              isNavPathActive(pathname, LORSAIN_CHRONICLE_LINK.match) ? "page" : undefined
            }
          >
            {LORSAIN_CHRONICLE_LINK.label}
          </Link>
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
              {user.isAdmin || user.isModerator || user.isJuniorDev ? (
                <Link
                  href="/control"
                  className="lr-nav-icon lr-nav-icon-ghost hidden md:inline-flex"
                  aria-label="Control panel"
                  title={user.isAdmin ? "Admin" : "Staff control panel"}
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
            aria-controls={mobileMenuId}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {activeGroup ? (
        <div
          id="lr-nav-mega"
          ref={panelRef}
          className="lr-nav-mega"
          data-group={activeGroup.id}
          role="region"
          aria-label={`${activeGroup.label} menu`}
        >
          <div className="lr-mega-columns">
            {activeGroup.columns.map((column) => (
              <div key={column.heading} className="lr-mega-col">
                <span className="lr-mega-heading">{column.heading}</span>
                {column.links.map((item) => {
                  const leafActive = isLeafActive(pathname, item.href, item.match);
                  return (
                    <Link
                      key={`${item.href}-${item.label}`}
                      href={item.href}
                      className="lr-mega-link"
                      data-active={leafActive}
                      aria-current={leafActive ? "page" : undefined}
                      onClick={() => setOpenGroupId(null)}
                    >
                      <strong>{item.label}</strong>
                      <span>{item.description}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="lr-mega-banner">
            <span className="lr-mega-eyebrow">{activeGroup.label}</span>
            <p>{activeGroup.tagline}</p>
            <Link href={activeGroup.href} onClick={() => setOpenGroupId(null)}>
              Open {activeGroup.label} overview
            </Link>
          </div>
        </div>
      ) : null}

      {open ? (
        <div id={mobileMenuId} className="lr-mobile-menu" data-open="true">
          <div className="lr-mobile-menu-group">
            <span className="lr-mobile-menu-heading">The Republic</span>
            <Link href="/" aria-current={pathname === "/" ? "page" : undefined}>
              Home
            </Link>
            {user ? (
              <Link
                href="/player"
                aria-current={
                  isNavPathActive(pathname, ["/player", "/profile", "/actions"])
                    ? "page"
                    : undefined
                }
              >
                My character
              </Link>
            ) : null}
            <Link
              href={LORSAIN_CHRONICLE_LINK.href}
              aria-current={
                isNavPathActive(pathname, LORSAIN_CHRONICLE_LINK.match) ? "page" : undefined
              }
            >
              {LORSAIN_CHRONICLE_LINK.label}
            </Link>
          </div>

          {LORSAIN_NAV_GROUPS.map((group) => (
            <div key={group.id} className="lr-mobile-menu-group">
              <span className="lr-mobile-menu-heading">{group.label}</span>
              {group.columns.map((column) => (
                <div key={column.heading} className="lr-mobile-menu-col">
                  <span className="lr-mobile-menu-subheading">{column.heading}</span>
                  {column.links.map((item) => (
                    <Link
                      key={`${item.href}-${item.label}`}
                      href={item.href}
                      aria-current={
                        isLeafActive(pathname, item.href, item.match) ? "page" : undefined
                      }
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              ))}
            </div>
          ))}

          {user ? (
            <div className="lr-mobile-menu-meta">
              {clockLabel ? <span>{clockLabel}</span> : null}
              {actions !== null ? <Link href="/actions">{actions} actions</Link> : null}
              <Link href="/notifications">Notifications{unread > 0 ? ` (${unread})` : ""}</Link>
              <Link href="/settings">
                <Settings size={13} aria-hidden="true" /> Settings
              </Link>
              {user.isAdmin || user.isModerator || user.isJuniorDev ? (
                <Link href="/control">
                  <Shield size={13} aria-hidden="true" /> Control panel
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

export { HOME_MATCH };
