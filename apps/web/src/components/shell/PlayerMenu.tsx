"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { PoliticianPortrait } from "@/components/ui/PoliticianPortrait";
import type { ShellPlayer } from "./shell-types";

type Props = {
  player: ShellPlayer;
};

export function PlayerMenu({ player }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function signOut() {
    setOpen(false);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    router.push("/");
    router.refresh();
  }

  return (
    <div className="lo-player-menu" ref={rootRef}>
      <button
        type="button"
        className="lo-player-pill lo-player-pill-btn"
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        title={player.fullName}
      >
        <PoliticianPortrait
          fullName={player.fullName}
          initials={player.initials}
          partyColor={player.partyColor}
          portraitUrl={player.portraitUrl}
          size={28}
        />
        <span style={{ minWidth: 0, display: "flex", flexDirection: "column", lineHeight: 1.15, textAlign: "left" }}>
          <span className="lo-player-name">{player.fullName}</span>
          <span className="lo-player-meta">
            {[player.partyShort, player.constituencyLabel].filter(Boolean).join(" · ") || "Account"}
          </span>
        </span>
      </button>
      {open ? (
        <div className="lo-player-dropdown" id={menuId} role="menu">
          {player.hasPolitician && player.slug ? (
            <>
              <Link href={`/politicians/${player.slug}`} role="menuitem" onClick={() => setOpen(false)}>
                My profile
              </Link>
              <Link
                href={`/politicians/${player.slug}/settings`}
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                Profile settings
              </Link>
              <Link href="/parties" role="menuitem" onClick={() => setOpen(false)}>
                {player.partyShort ? `Party (${player.partyShort})` : "Join a party"}
              </Link>
              <Link href={`/politicians/${player.slug}#home`} role="menuitem" onClick={() => setOpen(false)}>
                Home
                {player.constituencyLabel ? `: ${player.constituencyLabel}` : " constituency"}
              </Link>
            </>
          ) : (
            <Link href="/create" role="menuitem" onClick={() => setOpen(false)} className="lo-player-cta">
              Create your politician
            </Link>
          )}
          <Link href="/settings" role="menuitem" onClick={() => setOpen(false)}>
            Settings
          </Link>
          <button type="button" role="menuitem" className="lo-player-signout" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}
