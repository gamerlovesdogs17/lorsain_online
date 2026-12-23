"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LorsainNavLink } from "@/lib/navigation/lorsainNav";

export type SectionNavItem = { href: string; label: string; match?: string[]; exact?: boolean };

function isActive(pathname: string, item: SectionNavItem): boolean {
  const target = item.href.split("#")[0].split("?")[0];
  if (item.exact) return pathname === target;
  const prefixes = item.match?.length ? item.match : [target];
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function SectionNav({ items, label }: { items: SectionNavItem[]; label: string }) {
  const pathname = usePathname() ?? "/";
  return (
    <nav className="lr-subnav" aria-label={label}>
      {items.map((item) => {
        const active = isActive(pathname, item);
        return (
          <Link
            key={item.href}
            href={item.href}
            className="lr-subnav-link"
            data-active={active}
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Hub directory shown only on the Politics overview page. */
export const POLITICS_NAV: SectionNavItem[] = [
  { href: "/politics", label: "Overview", exact: true },
  { href: "/assembly", label: "National Assembly" },
  { href: "/government", label: "Presidency" },
  { href: "/provinces", label: "Provincial Assemblies" },
  { href: "/provinces/governors", label: "Provincial Governors" },
  { href: "/court", label: "Constitutional Court" },
  { href: "/constitution", label: "Constitution" },
  { href: "/parties", label: "Political Parties" },
  { href: "/factions", label: "Factions" },
  { href: "/politicians", label: "Politicians" },
];

/** Contextual navigation for the National Assembly page family. */
export const ASSEMBLY_NAV: SectionNavItem[] = [
  { href: "/assembly", label: "Overview", exact: true },
  { href: "/country/ter/legislature", label: "Legislation" },
  { href: "/assembly/committees", label: "Committees", exact: true },
  { href: "/assembly/leadership", label: "Leadership", exact: true },
  { href: "/assembly/leadership/elections", label: "Leadership elections", exact: true },
  { href: "/assembly/office", label: "My office", exact: true },
  { href: "/assembly/ballot", label: "Ballot", exact: true },
  { href: "/assembly/accountability", label: "Accountability", exact: true },
  { href: "/assembly/censure", label: "Censure", exact: true },
];

/** Contextual navigation for executive pages. */
export const GOVERNMENT_NAV: SectionNavItem[] = [
  { href: "/government", label: "Presidency", exact: true },
  { href: "/government/executive", label: "Cabinet and ministries", exact: true },
  { href: "/country/ter/executive", label: "Executive record", exact: true },
  { href: "/assembly/censure", label: "Ministerial censure", exact: true },
];

/** Provincial institution navigation. */
export const PROVINCES_NAV: SectionNavItem[] = [
  { href: "/provinces", label: "Provincial Assemblies", exact: true },
  { href: "/provinces/governors", label: "Provincial Governors", exact: true },
];

export const PARTIES_NAV: SectionNavItem[] = [
  { href: "/parties", label: "Political parties" },
  { href: "/factions", label: "Factions" },
  { href: "/politicians", label: "Politicians" },
];

export const FACTIONS_NAV: SectionNavItem[] = [
  { href: "/factions", label: "Factions" },
  { href: "/parties", label: "Political parties" },
  { href: "/politicians", label: "Politicians" },
];

export const ELECTIONS_NAV: SectionNavItem[] = [
  { href: "/elections", label: "Races" },
  { href: "/campaign-manager", label: "Campaign manager" },
  { href: "/campaign", label: "Campaign actions" },
  { href: "/political-operations", label: "Political operations" },
  { href: "/history#elections", label: "Results archive" },
];

export const ECONOMY_NAV: SectionNavItem[] = [
  { href: "/economy", label: "Overview", exact: true },
  { href: "/country/ter/economy", label: "National accounts" },
  { href: "/budget", label: "Government finances" },
  { href: "/country/ter/central-bank", label: "Central bank and banking" },
  { href: "/corporations", label: "Businesses" },
  { href: "/country/ter/stockmarket", label: "Markets" },
  { href: "/sectors", label: "Industries and sectors" },
];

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

export type { LorsainNavLink };
