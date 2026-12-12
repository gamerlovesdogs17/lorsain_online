"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "./nav-config";

type Props = {
  items: NavItem[];
  label?: string;
};

export function InstitutionalSubnav({ items, label = "Section" }: Props) {
  const pathname = usePathname();
  const visible = items.filter((i) => i.available !== false);
  return (
    <nav className="lo-inst-subnav" aria-label={label}>
      <ul>
        {visible.map((item) => {
          const current =
            item.href === "/assembly" || item.href === "/executive"
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={current ? "page" : undefined}>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
