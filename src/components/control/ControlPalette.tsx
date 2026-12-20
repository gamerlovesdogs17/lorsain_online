"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toolPath, type NavGroup } from "@/lib/staff/panelRegistry";

interface ControlPaletteProps {
  groups: NavGroup[];
  open: boolean;
  onClose: () => void;
}

export function ControlPalette({ groups, open, onClose }: ControlPaletteProps) {
  return open ? <PaletteDialog groups={groups} onClose={onClose} /> : null;
}

function PaletteDialog({ groups, onClose }: Omit<ControlPaletteProps, "open">) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const entries = useMemo(
    () =>
      groups.flatMap(({ area, tools }) =>
        tools.map((tool) => ({
          tool,
          area: area.label,
          haystack: `${tool.label} ${area.label} ${tool.keywords ?? ""}`.toLowerCase(),
        }))
      ),
    [groups]
  );

  const results = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    return entries.filter((e) => terms.every((t) => e.haystack.includes(t))).slice(0, 12);
  }, [entries, query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const go = (index: number) => {
    const hit = results[index];
    if (!hit) return;
    router.push(toolPath(hit.tool));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[15vh]"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label="Jump to tool"
        className="lr-card w-full max-w-lg overflow-hidden shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="border-b border-[var(--card-border)] px-4 py-2">
          <p className="lr-eyebrow text-[0.62rem]">Command palette</p>
        </div>
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setCursor((c) => Math.min(c + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setCursor((c) => Math.max(c - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              go(cursor);
            }
          }}
          placeholder="Jump to a tool"
          className="w-full border-b border-[var(--card-border)] bg-transparent px-4 py-3 text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]"
        />
        <ul role="listbox" className="max-h-80 overflow-y-auto py-1">
          {results.length === 0 && (
            <li className="px-4 py-3 text-sm text-[var(--muted)]">No match</li>
          )}
          {results.map((r, i) => (
            <li key={r.tool.id} role="option" aria-selected={i === cursor}>
              <button
                type="button"
                onMouseEnter={() => setCursor(i)}
                onClick={() => go(i)}
                className={`flex w-full items-center justify-between px-4 py-2 text-left text-sm ${
                  i === cursor
                    ? "bg-[var(--lr-accent-soft)] text-[var(--lr-accent-ink)]"
                    : "text-[var(--foreground)] hover:bg-[var(--card-elevated)]"
                }`}
              >
                <span>{r.tool.label}</span>
                <span className="text-xs text-[var(--muted)]">{r.area}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
