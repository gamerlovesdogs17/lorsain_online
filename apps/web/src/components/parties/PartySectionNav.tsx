"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { PARTY_SECTIONS, type PartySectionId } from "./party-sections";

export type { PartySectionId } from "./party-sections";
export { parsePartySection } from "./party-sections";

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

  const items = PARTY_SECTIONS.filter((s) => {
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
