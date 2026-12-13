"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

export type PartySectionId =
  | "overview"
  | "leadership"
  | "platform"
  | "elections"
  | "caucuses"
  | "members"
  | "management";

const SECTIONS: Array<{ id: PartySectionId; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "leadership", label: "Leadership" },
  { id: "platform", label: "Platform" },
  { id: "elections", label: "Elections" },
  { id: "caucuses", label: "Caucuses" },
  { id: "members", label: "Members" },
  { id: "management", label: "Management" },
];

export function PartySectionNav({
  showManagement,
  showCaucuses,
}: {
  showManagement: boolean;
  showCaucuses: boolean;
}) {
  const pathname = usePathname();
  const search = useSearchParams();
  const current = (search.get("section") as PartySectionId | null) ?? "overview";

  const items = SECTIONS.filter((s) => {
    if (s.id === "management") return showManagement;
    if (s.id === "caucuses") return showCaucuses;
    return true;
  });

  return (
    <nav className="lo-party-section-nav" aria-label="Party sections">
      {items.map((s) => {
        const href = s.id === "overview" ? pathname : `${pathname}?section=${s.id}`;
        const active = current === s.id || (s.id === "overview" && !search.get("section"));
        return (
          <Link
            key={s.id}
            href={href}
            className={active ? "lo-party-section-link is-active" : "lo-party-section-link"}
            aria-current={active ? "page" : undefined}
          >
            {s.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function parsePartySection(raw: string | string[] | undefined): PartySectionId {
  const v = Array.isArray(raw) ? raw[0] : raw;
  const allowed: PartySectionId[] = [
    "overview",
    "leadership",
    "platform",
    "elections",
    "caucuses",
    "members",
    "management",
  ];
  if (v && allowed.includes(v as PartySectionId)) return v as PartySectionId;
  return "overview";
}
