"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { NavGroup } from "./nav-config";

type Props = {
  groups: NavGroup[];
};

export function NavMegaMenu({ groups }: Props) {
  const pathname = usePathname();
  const [openId, setOpenId] = useState<string | null>(null);
  const rootRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    setOpenId(null);
  }, [pathname]);

  useEffect(() => {
    if (!openId) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpenId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenId(null);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [openId]);

  return (
    <ul className="lo-nav-links" ref={rootRef}>
      {groups.map((group) => {
        const items = group.items.filter((i) => i.available !== false);
        if (items.length === 0) return null;
        const groupActive = items.some(
          (item) => pathname === item.href || pathname.startsWith(item.href + "/"),
        );
        const panelId = `nav-panel-${group.id}`;
        const isOpen = openId === group.id;
        return (
          <li key={group.id} className="lo-nav-group">
            <button
              type="button"
              className="lo-nav-link lo-nav-group-btn"
              aria-expanded={isOpen}
              aria-controls={panelId}
              aria-current={groupActive ? "true" : undefined}
              onClick={() => setOpenId(isOpen ? null : group.id)}
            >
              {group.label}
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden style={{ opacity: 0.7 }}>
                <path d="M2 3.5 L5 6.5 L8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </button>
            {isOpen ? (
              <div className="lo-nav-mega" id={panelId} role="region" aria-label={group.label}>
                <p className="lo-nav-mega-title">{group.label}</p>
                <ul className="lo-nav-mega-list">
                  {items.map((item) => {
                    const current = pathname === item.href || pathname.startsWith(item.href + "/");
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          className="lo-nav-mega-link"
                          aria-current={current ? "page" : undefined}
                          onClick={() => setOpenId(null)}
                        >
                          <span className="lo-nav-mega-label">{item.label}</span>
                          {item.description ? (
                            <span className="lo-nav-mega-desc">{item.description}</span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
