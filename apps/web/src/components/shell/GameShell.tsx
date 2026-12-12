"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useState } from "react";
import { DefaultPortrait } from "@/components/ui/DefaultPortrait";
import { NotificationBell } from "./NotificationBell";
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
  const navItems = (player ? PRIMARY_NAV : PUBLIC_NAV).filter((item) => item.available !== false);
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
            <>
              <NotificationBell />
              <Link href="/settings" className="lo-player-pill" title={player.fullName}>
                <DefaultPortrait initials={player.initials} partyColor={player.partyColor} size={28} label={player.fullName + " portrait"} />
                <span style={{ minWidth: 0, display: "flex", flexDirection: "column", lineHeight: 1.15 }}>
                  <span className="lo-player-name">{player.fullName}</span>
                  <span className="lo-player-meta">{[player.partyShort, player.constituencyLabel].filter(Boolean).join(" · ")}</span>
                </span>
              </Link>
            </>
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
