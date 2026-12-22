"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type SectionNavItem = { href: string; label: string; match?: string[] };

export const POLITICS_NAV: SectionNavItem[] = [
  { href: "/politics", label: "Overview" },
  {
    href: "/assembly",
    label: "Assembly",
    match: ["/assembly", "/country/ter/legislature", "/congress"],
  },
  { href: "/government", label: "Government", match: ["/government", "/country/ter/executive"] },
  { href: "/parties", label: "Parties", match: ["/parties", "/country/ter/parties"] },
  { href: "/civil-society", label: "Civil society" },
  { href: "/factions", label: "Factions", match: ["/factions"] },
  { href: "/elections", label: "Elections", match: ["/elections", "/contests"] },
  { href: "/constitution", label: "Constitution" },
  { href: "/court", label: "Court" },
  { href: "/provinces", label: "Provinces" },
];

export const ECONOMY_NAV: SectionNavItem[] = [
  { href: "/economy", label: "Overview" },
  {
    href: "/country/ter/economy",
    label: "National accounts",
    match: ["/country/ter/economy", "/country/ter/metrics"],
  },
  {
    href: "/country/ter/budget",
    label: "Government finances",
    match: ["/country/ter/budget", "/budget"],
  },
  { href: "/corporations", label: "Businesses", match: ["/corporations", "/corporation"] },
  {
    href: "/country/ter/stockmarket",
    label: "Markets",
    match: ["/country/ter/stockmarket", "/country/ter/forex"],
  },
  {
    href: "/country/ter/central-bank",
    label: "Banking",
    match: ["/country/ter/central-bank", "/banking", "/centralbank"],
  },
];

function active(pathname: string, item: SectionNavItem, index: number): boolean {
  if (item.match?.length) {
    return item.match.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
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
