"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SectionNavItem } from "./sectionNavItems";

export type { SectionNavItem } from "./sectionNavItems";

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
