"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navGroupLinks, type LorsainNavLink } from "@/lib/navigation/lorsainNav";

export type SectionNavItem = { href: string; label: string; match?: string[] };

function fromGroup(
  groupId: string,
  options?: { overviewHref?: string; omit?: string[] }
): SectionNavItem[] {
  const links = navGroupLinks(groupId);
  const seen = new Set<string>();
  const items: SectionNavItem[] = [];
  for (const link of links) {
    if (options?.omit?.includes(link.href)) continue;
    if (seen.has(link.href)) continue;
    seen.add(link.href);
    const isOverview = options?.overviewHref === link.href;
    items.push({
      href: link.href,
      label: isOverview ? "Overview" : link.label,
      match: link.match,
    });
  }
  return items;
}

/** Section sub-navigation for Politics pages. Mirrors the global Politics menu. */
export const POLITICS_NAV: SectionNavItem[] = fromGroup("politics", {
  overviewHref: "/politics",
  omit: ["/history#elections"],
});

export const ELECTIONS_NAV: SectionNavItem[] = fromGroup("elections");

export const ECONOMY_NAV: SectionNavItem[] = fromGroup("economy", {
  overviewHref: "/economy",
});

export const CIVIL_SOCIETY_NAV: SectionNavItem[] = [
  { href: "/civil-society", label: "Organizations" },
  { href: "/unions", label: "Labour unions", match: ["/unions"] },
  { href: "/civil-society/opinion", label: "Public opinion" },
  { href: "/civil-society/events", label: "Civic events" },
  { href: "/civil-society/media", label: "Media" },
];

export const WORLD_NAV: SectionNavItem[] = [
  { href: "/atlas", label: "Atlas" },
  { href: "/history", label: "History and archive" },
];

function active(pathname: string, item: SectionNavItem, index: number): boolean {
  if (item.match?.length) {
    return item.match.some(
      (prefix) =>
        !prefix.includes("#") && (pathname === prefix || pathname.startsWith(`${prefix}/`))
    );
  }
  return index === 0 ? pathname === item.href : pathname === item.href;
}

export function SectionNav({ items, label }: { items: SectionNavItem[]; label: string }) {
  const pathname = usePathname() ?? "/";
  return (
    <nav className="lr-subnav" aria-label={label}>
      {items.map((item, index) => {
        const isActive = active(pathname, item, index);
        return (
          <Link
            key={item.href}
            href={item.href}
            className="lr-subnav-link"
            data-active={isActive}
            aria-current={isActive ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export type { LorsainNavLink };
