"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { navFor, toolForLegacy, toolPath } from "@/lib/staff/panelRegistry";
import { AdminAlertsStrip } from "@/components/admin/nav/AdminAlertsStrip";
import { ClockDriftBanner } from "@/components/admin/system/ClockDriftBanner";
import { canWrite as roleCanWrite, type StaffRole } from "@/lib/staff/rules";
import { STAFF_ROLES } from "@/lib/staff/rules";
import { VIEW_AS_COOKIE, VIEW_AS_LABEL } from "@/lib/staff/viewAs";
import { ControlNav } from "./ControlNav";
import { ControlPalette } from "./ControlPalette";
import { ReadOnlyGuard } from "./ReadOnlyGuard";

const ROLE_LABEL: Record<StaffRole, string> = {
  admin: "Admin",
  moderator: "Moderator",
  junior_dev: "Junior dev (read-only)",
};

function setViewAs(role: StaffRole | null) {
  const base = `${VIEW_AS_COOKIE}=${role ?? ""}; path=/control; SameSite=Lax`;
  document.cookie = role ? base : `${base}; max-age=0`;
}

export function ControlShell({
  role,
  realRole = role,
  username,
  children,
}: {
  /** The role being rendered. Differs from `realRole` only while an admin previews. */
  role: StaffRole;
  realRole?: StaffRole;
  username: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const groups = useMemo(() => navFor(role), [role]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const previewing = role !== realRole;
  const switchView = (next: StaffRole | null) => {
    setViewAs(next);
    router.push("/control");
    router.refresh();
  };
  // Full admin write access is checked per tier on the server; the shell only
  // needs to know whether the role can write at all.
  const canWrite = roleCanWrite(role, "moderator") || roleCanWrite(role, "admin");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="lr-page min-h-screen">
      <header className="sticky top-[60px] z-30 border-b border-[var(--lr-divider)] bg-surface text-foreground">
        <div className="mx-auto flex min-h-[58px] max-w-[1440px] items-center gap-3 px-4 sm:px-6">
          <button
            type="button"
            className="lr-btn lr-btn-ghost lr-btn-sm lg:hidden"
            aria-expanded={drawerOpen}
            aria-controls="control-drawer"
            onClick={() => setDrawerOpen((v) => !v)}
          >
            Menu
          </button>
          <div className="min-w-0">
            <p className="lr-eyebrow hidden sm:block">Lorsain administration</p>
            <Link
              href="/control"
              className="block truncate text-[1.08rem] font-semibold leading-tight text-foreground hover:text-[var(--lr-accent-ink)]"
            >
              Control room
            </Link>
          </div>
          <span className="lr-pill shrink-0">{ROLE_LABEL[role]}</span>
          <span className="hidden truncate text-xs text-[var(--lr-muted)] md:inline">
            {username}
          </span>
          <div className="ml-auto flex items-center gap-2">
            {realRole === "admin" && (
              <label className="hidden items-center gap-1.5 text-xs font-semibold text-[var(--lr-muted)] sm:flex">
                View as
                <select
                  value={role}
                  onChange={(e) =>
                    switchView(e.target.value === "admin" ? null : (e.target.value as StaffRole))
                  }
                  className="rounded-md border border-[var(--lr-divider)] bg-surface px-2 py-1.5 text-xs font-medium text-foreground outline-none focus:border-[var(--lr-accent)]"
                >
                  {STAFF_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {VIEW_AS_LABEL[r]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button type="button" onClick={() => setPaletteOpen(true)} className="lr-btn lr-btn-sm">
              Jump to tool{" "}
              <kbd className="ml-1 font-mono text-[0.68rem] text-[var(--muted)]">Ctrl K</kbd>
            </button>
          </div>
        </div>
      </header>
      {previewing && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 border-b border-[var(--lr-accent-border)] bg-[var(--lr-accent-soft)] px-4 py-2 text-sm text-[var(--lr-accent-ink)] sm:px-6"
        >
          <span>
            Viewing as {VIEW_AS_LABEL[role]}. Your own {VIEW_AS_LABEL[realRole].toLowerCase()}{" "}
            access is unchanged.
          </span>
          <button type="button" onClick={() => switchView(null)} className="lr-btn lr-btn-sm">
            Back to {VIEW_AS_LABEL[realRole].toLowerCase()}
          </button>
        </div>
      )}
      {role === "moderator" ? (
        <ClockDriftBanner />
      ) : (
        <AdminAlertsStrip
          onNavigate={(tab, sub) => {
            const target = toolForLegacy("admin", tab, sub ?? null);
            router.push(target ? toolPath(target) : "/control");
          }}
        />
      )}
      <ReadOnlyGuard active={!canWrite} />
      <div className="mx-auto flex max-w-[1440px] items-start">
        <aside
          className="sticky top-[118px] hidden h-[calc(100vh-118px)] w-60 shrink-0 overflow-y-auto border-r border-[var(--card-border)] bg-[var(--card-muted)]/80 lg:block"
          aria-label="Tools"
        >
          <ControlNav groups={groups} />
        </aside>
        {drawerOpen && (
          <div
            id="control-drawer"
            className="fixed inset-x-0 top-[118px] bottom-0 z-30 overflow-y-auto border-b border-[var(--card-border)] bg-[var(--card)] shadow-2xl lg:hidden"
          >
            <ControlNav groups={groups} onNavigate={() => setDrawerOpen(false)} />
          </div>
        )}
        <main className="min-w-0 max-w-[110rem] flex-1 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
      <ControlPalette groups={groups} open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
