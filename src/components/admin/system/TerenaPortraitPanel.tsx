"use client";

import { useCallback, useEffect, useState } from "react";

interface PortraitCoverage {
  totalActiveNpps: number;
  missing: number;
  legacyIllustrated: number;
  photographic: number;
  other: number;
  approvedPool: number;
  catalogueStatus: string;
  catalogueProblems: string[];
  reservePool: number;
  missingBeforeReplacement: number;
  qualifyingNpps?: number;
  qualifyingMissing?: number;
  portraitlessOrdinary?: number;
  photographicOrdinary?: number;
}

interface LeadershipPreview {
  holders: number;
  missingBefore: number;
  assigned: number;
  wouldAssign: number;
  alreadyPhotographic: number;
}

interface PortraitsOverview {
  coverage: PortraitCoverage;
  leadershipPreview: LeadershipPreview;
  catalogue: {
    version: string;
    status: string;
    approvedPool: number;
    licensingPolicy: string;
    illustrativeLikenessNotice: string | null;
    licenceCounts: Record<string, number>;
  };
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-card-border bg-background/40 px-3 py-2">
      <div className="text-body-sm text-muted">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}

export function TerenaPortraitPanel({ canWrite }: { canWrite: boolean }) {
  const [overview, setOverview] = useState<PortraitsOverview | null>(null);
  const [replaceIllustrated, setReplaceIllustrated] = useState(true);
  const [includeOrdinary, setIncludeOrdinary] = useState(false);
  const [nppId, setNppId] = useState("");
  const [portraitId, setPortraitId] = useState("TER-P-0001");
  const [lookupNppId, setLookupNppId] = useState("");
  const [lookupPortraitId, setLookupPortraitId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch("/api/admin/portraits", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
      setOverview(body as PortraitsOverview);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load portrait coverage.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/portraits", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? `Request failed (${response.status})`);
      setResult(payload);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Portrait action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function lookup(query: string) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/portraits?${query}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? `Request failed (${response.status})`);
      setResult(payload);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Lookup failed.");
    } finally {
      setBusy(false);
    }
  }

  const coverage = overview?.coverage;
  const preview = overview?.leadershipPreview;
  const catalogue = overview?.catalogue;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Terena portraits</h2>
        <p className="text-body-sm text-muted">
          Selective portrait coverage, leadership assignment and approved campaign-photo repair.
          Leaders and established figures get photographs; ordinary NPCs stay portraitless. Human
          character portraits are never changed.
        </p>
      </div>
      {error && (
        <div className="rounded-lg border border-negative/40 bg-negative/10 px-3 py-2 text-body-sm text-negative">
          {error}
        </div>
      )}
      {coverage && (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <Stat label="Active NPCs" value={coverage.totalActiveNpps} />
          <Stat label="Photographic" value={coverage.photographic} />
          <Stat label="Qualifying officeholders" value={coverage.qualifyingNpps ?? 0} />
          <Stat
            label="Qualifying missing"
            value={coverage.qualifyingMissing ?? coverage.missingBeforeReplacement}
          />
          <Stat
            label="Portraitless ordinary"
            value={coverage.portraitlessOrdinary ?? coverage.missing}
          />
          <Stat label="Illustrated" value={coverage.legacyIllustrated} />
          <Stat label="Approved pool" value={coverage.approvedPool} />
          <Stat label="Catalogue" value={coverage.catalogueStatus} />
          <Stat label="Reserve pool" value={coverage.reservePool} />
        </div>
      )}
      {catalogue && (
        <div className="rounded-lg border border-card-border bg-background/40 p-4 space-y-2">
          <div className="font-semibold">Approved photographs: {catalogue.approvedPool}</div>
          <div className="text-body-sm text-muted">
            {Object.entries(catalogue.licenceCounts)
              .map(([licence, count]) => `${licence} ${count}`)
              .join(", ")}
          </div>
          {catalogue.illustrativeLikenessNotice && (
            <p className="text-body-sm text-muted">{catalogue.illustrativeLikenessNotice}</p>
          )}
        </div>
      )}
      {preview && (
        <div className="rounded-lg border border-card-border bg-background/40 p-4">
          <div className="font-semibold">Leadership preview</div>
          <p className="text-body-sm text-muted">
            {preview.holders} seated NPC officeholders, {preview.missingBefore} without an approved
            photograph, {preview.alreadyPhotographic} already illustrated.
          </p>
        </div>
      )}
      {canWrite && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              className="rounded-md border border-card-border px-3 py-1.5 text-body-sm font-medium"
              onClick={() => run({ action: "preview-leadership" })}
            >
              Preview leadership repair
            </button>
            <button
              type="button"
              disabled={busy}
              className="rounded-md bg-accent px-3 py-1.5 text-body-sm font-semibold text-accent-foreground"
              onClick={() => run({ action: "reconcile-leadership" })}
            >
              Assign missing leader portraits
            </button>
            <label className="flex items-center gap-2 text-body-sm">
              <input
                type="checkbox"
                checked={replaceIllustrated}
                onChange={(event) => setReplaceIllustrated(event.target.checked)}
              />
              Include illustrated NPC avatars
            </label>
            <label className="flex items-center gap-2 text-body-sm">
              <input
                type="checkbox"
                checked={includeOrdinary}
                onChange={(event) => setIncludeOrdinary(event.target.checked)}
              />
              Include ordinary NPCs (not recommended)
            </label>
            <button
              type="button"
              disabled={busy}
              className="rounded-md border border-card-border px-3 py-1.5 text-body-sm font-medium"
              onClick={() => run({ action: "preview-repair", replaceIllustrated, includeOrdinary })}
            >
              Preview repair
            </button>
            <button
              type="button"
              disabled={busy}
              className="rounded-md border border-card-border px-3 py-1.5 text-body-sm font-medium"
              onClick={() => run({ action: "repair", replaceIllustrated, includeOrdinary })}
            >
              Run approved repair
            </button>
          </div>
          <div className="rounded-lg border border-card-border bg-background/40 p-4 space-y-3">
            <div className="font-semibold">Replace one NPC portrait</div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-body-sm">
                <span className="block text-muted">NPP id</span>
                <input
                  value={nppId}
                  onChange={(event) => setNppId(event.target.value)}
                  placeholder="24 character id"
                  className="mt-1 w-56 rounded-md border border-card-border bg-background px-2 py-1.5"
                />
              </label>
              <label className="text-body-sm">
                <span className="block text-muted">Portrait id</span>
                <input
                  value={portraitId}
                  onChange={(event) => setPortraitId(event.target.value)}
                  className="mt-1 w-36 rounded-md border border-card-border bg-background px-2 py-1.5"
                />
              </label>
              <button
                type="button"
                disabled={busy || !nppId.trim() || !portraitId.trim()}
                className="rounded-md border border-card-border px-3 py-1.5 text-body-sm font-medium"
                onClick={() =>
                  run({ action: "replace", nppId: nppId.trim(), portraitId: portraitId.trim() })
                }
              >
                Replace portrait
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="rounded-lg border border-card-border bg-background/40 p-4 space-y-3">
        <div className="font-semibold">Inspect provenance</div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-body-sm">
            <span className="block text-muted">Portrait id</span>
            <input
              value={lookupPortraitId}
              onChange={(event) => setLookupPortraitId(event.target.value)}
              placeholder="TER-P-0001"
              className="mt-1 w-36 rounded-md border border-card-border bg-background px-2 py-1.5"
            />
          </label>
          <button
            type="button"
            disabled={busy || !lookupPortraitId.trim()}
            className="rounded-md border border-card-border px-3 py-1.5 text-body-sm font-medium"
            onClick={() => lookup(`portraitId=${encodeURIComponent(lookupPortraitId.trim())}`)}
          >
            Show photo
          </button>
          <label className="text-body-sm">
            <span className="block text-muted">NPP id</span>
            <input
              value={lookupNppId}
              onChange={(event) => setLookupNppId(event.target.value)}
              placeholder="24 character id"
              className="mt-1 w-56 rounded-md border border-card-border bg-background px-2 py-1.5"
            />
          </label>
          <button
            type="button"
            disabled={busy || !lookupNppId.trim()}
            className="rounded-md border border-card-border px-3 py-1.5 text-body-sm font-medium"
            onClick={() => lookup(`nppId=${encodeURIComponent(lookupNppId.trim())}`)}
          >
            Show NPC
          </button>
        </div>
      </div>
      {result !== null && (
        <pre className="max-h-80 overflow-auto rounded-lg border border-card-border bg-background/40 p-3 text-xs">
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </div>
  );
}
