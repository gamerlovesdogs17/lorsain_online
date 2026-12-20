"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { toolPath, type NavGroup } from "@/lib/staff/panelRegistry";

interface ControlNavProps {
  groups: NavGroup[];
  onNavigate?: () => void;
}

/** Grouped tool list. The caller has already filtered it for the viewer's role. */
export function ControlNav({ groups, onNavigate }: ControlNavProps) {
  const pathname = usePathname();
  return (
    <nav aria-label="Control panel" className="flex flex-col gap-5 px-3 py-4">
      {groups.map(({ area, tools }) => (
        <div key={area.id} className="flex flex-col gap-0.5">
          <div className="lr-eyebrow px-2.5 pb-1.5 text-[0.64rem]">{area.label}</div>
          {tools.map((tool) => {
            const href = toolPath(tool);
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={tool.id}
                href={href}
                prefetch={false}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={`rounded-md border px-2.5 py-1.5 text-[0.84rem] font-medium transition-colors ${
                  active
                    ? "border-[var(--lr-accent-border)] bg-[var(--lr-accent-soft)] text-[var(--lr-accent-ink)]"
                    : "border-transparent text-[var(--muted)] hover:border-[var(--card-border)] hover:bg-[var(--card-elevated)] hover:text-[var(--foreground)]"
                }`}
              >
                {tool.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
