"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { SHELL_LOGO_URL } from "@/lib/images/cdnStaticUrls";
import { WORDMARK } from "@/components/Wordmark";

const LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/atlas", label: "Atlas" },
  { href: "/assembly", label: "Assembly" },
  { href: "/government", label: "Government" },
  { href: "/parties", label: "Parties" },
  { href: "/constitution", label: "Constitution" },
  { href: "/chronicle", label: "Chronicle" },
  { href: "/economy", label: "Economy" },
];

type MeResponse = {
  user?: {
    username?: string;
    isAdmin?: boolean;
    hasCharacter?: boolean;
    character?: { name?: string };
  };
};

function isActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`) || pathname.startsWith(`/country/ter/${href === "/atlas" ? "map" : href}`);
}

export function LorsainNavbar() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [clock, setClock] = useState<{ currentTurn?: number; currentYear?: number } | null>(null);
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) setMe(data);
      })
      .catch(() => {});
    fetch("/api/game-time", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) setClock(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const user = me?.user;
  const displayName = user?.character?.name ?? user?.username;

  async function signOut() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // The session cookie is cleared by the server on the next request.
    }
    window.location.assign("/");
  }

  return (
    <header className="sticky top-0 z-50 border-b border-[#24364c] bg-[#0b111c]/95 text-[#eef2f8] backdrop-blur-xl">
      <div className="mx-auto flex h-[60px] max-w-[1440px] items-center gap-4 px-4 sm:px-6">
        <Link href={user ? "/dashboard" : "/"} className="flex shrink-0 items-center gap-2.5" aria-label="Lorsain home">
          <Image src={SHELL_LOGO_URL} alt="" width={34} height={34} className="rounded-[7px]" priority />
          <span className="leading-none">
            <span className="block font-[family-name:var(--font-fraunces)] text-[1.25rem] font-semibold tracking-wide text-[#f1e4bd]">
              {WORDMARK}
            </span>
            <span className="mt-0.5 hidden text-[0.56rem] font-semibold uppercase tracking-[0.22em] text-[#8ea0b6] sm:block">
              Republic of Terena
            </span>
          </span>
        </Link>

        <nav className="ml-2 hidden min-w-0 flex-1 items-center overflow-x-auto lg:flex" aria-label="Primary">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="lr-nav-link"
              data-active={isActive(pathname, link.href)}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2.5">
          {clock?.currentTurn ? (
            <span className="hidden items-center gap-2 rounded-full border border-[#2d4158] bg-[#121f31] px-3 py-1.5 text-[0.7rem] font-semibold text-[#aab7c9] xl:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#c9a227]" aria-hidden />
              Turn {clock.currentTurn}
              {clock.currentYear ? ` · ${clock.currentYear}` : ""}
            </span>
          ) : null}
          {user ? (
            <>
              {user.isAdmin ? (
                <Link href="/control" className="hidden text-[0.78rem] font-semibold text-[#aab7c9] hover:text-white md:inline">
                  Admin
                </Link>
              ) : null}
              <Link
                href="/player"
                className="hidden max-w-[160px] truncate text-[0.82rem] font-semibold text-[#eef2f8] hover:text-[#f1e4bd] sm:inline"
              >
                {displayName}
              </Link>
              <button
                type="button"
                onClick={signOut}
                className="hidden rounded-md border border-[#2d4158] px-3 py-1.5 text-[0.76rem] font-semibold text-[#aab7c9] transition-colors hover:border-[#6f9bc9] hover:text-white sm:inline-flex"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="text-[0.82rem] font-semibold text-[#c5d0e0] hover:text-white" onClick={() => setSignedOut(true)}>
                Sign in
              </Link>
              <Link href="/register" className="lr-btn lr-btn-primary lr-btn-sm">
                Join the republic
              </Link>
            </>
          )}
          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#2d4158] text-[#eef2f8] lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8}>
              {open ? <path d="M6 18 18 6M6 6l12 12" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-[#24364c] bg-[#0b111c] px-4 py-3 lg:hidden">
          <nav className="grid grid-cols-2 gap-1.5" aria-label="Mobile">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-md px-3 py-2.5 text-sm font-semibold ${
                  isActive(pathname, link.href) ? "bg-[#1b2c43] text-[#f1e4bd]" : "text-[#c5d0e0]"
                }`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          {user ? (
            <div className="mt-3 flex items-center justify-between border-t border-[#24364c] pt-3 text-sm">
              <Link href="/player" className="font-semibold text-[#f1e4bd]">
                My dashboard · {displayName}
              </Link>
              <div className="flex items-center gap-3">
                {user.isAdmin ? <Link href="/control" className="text-[#aab7c9]">Admin</Link> : null}
                <button type="button" onClick={signOut} className="text-[#aab7c9]">
                  Sign out
                </button>
              </div>
            </div>
          ) : signedOut ? null : null}
        </div>
      ) : null}
    </header>
  );
}
