"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ElectoralMap } from "./ElectoralMap";
import { CANON_CONSTITUENCIES } from "@lorsain/content/geography";
import { listNamedProvinces } from "@lorsain/content/geographic-names";

type SeatHolder = {
  seatIndex: number;
  fullName: string | null;
  slug: string | null;
  partyShort: string | null;
  partyColor: string | null;
};

type Preview = {
  id: string;
  name: string;
  seats: number;
  population: number;
  pluralityProvinceName: string;
  crossesProvinceBoundaries: boolean;
  description: string;
  representatives: SeatHolder[];
  vacantSeats: number;
  openRace: { id: string; status: string; filingClosesAt: string | null } | null;
  provinceShares: { id: string; name: string; share: number }[];
};

type Props = {
  value: string;
  onChange: (constituencyId: string) => void;
  name?: string;
  excludeId?: string | null;
};

export function GeographyHomePicker({ value, onChange, name = "homeConstituencyId", excludeId }: Props) {
  const [provinceFilter, setProvinceFilter] = useState<string>("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);

  const provinces = useMemo(() => listNamedProvinces(), []);
  const list = useMemo(() => {
    let rows = CANON_CONSTITUENCIES;
    if (provinceFilter) {
      rows = rows.filter((c) => c.plurality_province_id === provinceFilter);
    }
    return rows;
  }, [provinceFilter]);

  useEffect(() => {
    if (!value) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(`/api/geography/constituency/${encodeURIComponent(value)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  return (
    <div className="lo-geo-picker">
      <input type="hidden" name={name} value={value} required />
      <div className="lo-geo-picker-toolbar">
        <label className="lo-field" style={{ flex: "1 1 160px" }}>
          <span>Filter by home province</span>
          <select value={provinceFilter} onChange={(e) => setProvinceFilter(e.target.value)}>
            <option value="">All {provinces.length} geographic units</option>
            {provinces.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="lo-field" style={{ flex: "1 1 200px" }}>
          <span>Or search the list</span>
          <select
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-label="Constituency list"
          >
            <option value="" disabled>
              Choose a constituency
            </option>
            {list.map((c) => (
              <option key={c.id} value={c.id} disabled={c.id === excludeId}>
                {c.name} · {c.plurality_province_name} ({c.seats} seats)
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="lo-geo-picker-grid">
        <ElectoralMap
          lockMode="constituencies"
          selectedId={value || null}
          compact
          onSelect={(id) => {
            if (id !== excludeId) onChange(id);
          }}
          onHover={(id) => {
            if (!id || id === value) return;
            // Soft prefetch on hover without committing selection
            fetch(`/api/geography/constituency/${encodeURIComponent(id)}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((data) => {
                if (data && !value) setPreview(data);
              })
              .catch(() => null);
          }}
        />

        <aside className="lo-geo-preview lo-card" aria-live="polite">
          {loading && !preview ? <p className="lo-field-hint">Loading district…</p> : null}
          {!preview ? (
            <p className="lo-field-hint" style={{ margin: 0 }}>
              Hover or select a constituency on the map. All 48 STV districts across 21 geographic
              units are available.
            </p>
          ) : (
            <>
              <h3 style={{ fontSize: "1.05rem", margin: "0 0 6px" }}>{preview.name}</h3>
              <p style={{ margin: "0 0 10px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
                {preview.pluralityProvinceName} · {preview.seats} seats · pop.{" "}
                {preview.population.toLocaleString()}
                {preview.crossesProvinceBoundaries ? " · cross-province" : ""}
              </p>
              <p style={{ margin: "0 0 12px", fontSize: "0.88rem" }}>{preview.description}</p>
              {preview.provinceShares?.length ? (
                <p style={{ margin: "0 0 12px", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                  Electorate shares:{" "}
                  {preview.provinceShares
                    .slice(0, 3)
                    .map((s) => `${s.name} ${(s.share * 100).toFixed(0)}%`)
                    .join(" · ")}
                </p>
              ) : null}
              <h4 style={{ fontSize: "0.85rem", margin: "0 0 6px" }}>Current representatives</h4>
              {preview.representatives.length === 0 ? (
                <p className="lo-field-hint">No sitting members recorded for this district.</p>
              ) : (
                <ul style={{ margin: "0 0 12px", paddingLeft: 18, fontSize: "0.85rem" }}>
                  {preview.representatives.map((r) => (
                    <li key={`${r.seatIndex}-${r.slug}`}>
                      {r.slug ? <Link href={`/politicians/${r.slug}`}>{r.fullName}</Link> : r.fullName}{" "}
                      {r.partyShort ? `(${r.partyShort})` : ""}
                    </li>
                  ))}
                </ul>
              )}
              {preview.vacantSeats > 0 ? (
                <p className="lo-field-hint">{preview.vacantSeats} vacant seat(s).</p>
              ) : null}
              {preview.openRace ? (
                <p style={{ margin: "8px 0 0", fontSize: "0.85rem" }}>
                  Open race:{" "}
                  <Link href={`/campaign/${preview.openRace.id}`}>
                    {preview.openRace.status.replaceAll("_", " ")}
                  </Link>
                  {preview.openRace.filingClosesAt
                    ? ` · filing closes ${preview.openRace.filingClosesAt.slice(0, 16).replace("T", " ")} UTC`
                    : ""}
                </p>
              ) : (
                <p className="lo-field-hint">No open constituency contest right now.</p>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
