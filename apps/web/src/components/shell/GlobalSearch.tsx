"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";

type Hit = {
  type: string;
  id: string;
  label: string;
  href: string;
  meta?: string | null;
};

type Props = {
  compact?: boolean;
};

export function GlobalSearch({ compact = false }: Props) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<Hit[]>([]);
  const [pending, setPending] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const router = useRouter();

  const runSearch = useCallback(async (query: string) => {
    if (query.trim().length < 2) {
      setHits([]);
      return;
    }
    setPending(true);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
      const data = await res.json().catch(() => ({ results: [] }));
      setHits(Array.isArray(data.results) ? data.results : []);
      setActive(0);
    } finally {
      setPending(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => runSearch(q), 220);
    return () => clearTimeout(t);
  }, [q, runSearch]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  function go(href: string) {
    setOpen(false);
    setQ("");
    router.push(href);
  }

  return (
    <div className={`lo-global-search${compact ? " is-compact" : ""}`} ref={rootRef}>
      <label className="sr-only" htmlFor={`${listId}-input`}>
        Search Terena
      </label>
      <input
        id={`${listId}-input`}
        ref={inputRef}
        className="lo-global-search-input"
        type="search"
        placeholder={compact ? "Search…" : "Search politicians, parties, bills…"}
        value={q}
        autoComplete="off"
        aria-autocomplete="list"
        aria-controls={listId}
        aria-expanded={open && (hits.length > 0 || pending)}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, Math.max(0, hits.length - 1)));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && hits[active]) {
            e.preventDefault();
            go(hits[active]!.href);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      <kbd className="lo-global-search-kbd" aria-hidden>
        ⌘K
      </kbd>
      {open && q.trim().length >= 2 ? (
        <div className="lo-global-search-panel" id={listId} role="listbox">
          {pending && hits.length === 0 ? (
            <p className="lo-global-search-empty">Searching…</p>
          ) : hits.length === 0 ? (
            <p className="lo-global-search-empty">No matches.</p>
          ) : (
            <ul>
              {hits.map((hit, i) => (
                <li key={`${hit.type}-${hit.id}`}>
                  <Link
                    href={hit.href}
                    role="option"
                    aria-selected={i === active}
                    className={i === active ? "is-active" : undefined}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => {
                      setOpen(false);
                      setQ("");
                    }}
                  >
                    <span className="lo-global-search-type">{hit.type}</span>
                    <span className="lo-global-search-label">{hit.label}</span>
                    {hit.meta ? <span className="lo-global-search-meta">{hit.meta}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
