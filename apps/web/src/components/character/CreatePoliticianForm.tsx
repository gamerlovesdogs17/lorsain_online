"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { CanonParty } from "@lorsain/content/parties";
import type { CanonConstituency } from "@lorsain/content/geography";
import { BACKGROUND_ARCHETYPES, GENDER_OPTIONS } from "@lorsain/types";
import { GeographyHomePicker } from "@/components/maps/GeographyHomePicker";
import { StanceEditor } from "@/components/ideology/StanceEditor";
import { OrientationSummary } from "@/components/ideology/OrientationSummary";

type Props = {
  parties: Array<Pick<CanonParty, "id" | "name" | "short" | "color" | "factions">>;
  constituencies: Array<
    Pick<CanonConstituency, "id" | "name" | "district_number" | "plurality_province_name" | "seats">
  >;
};

/** Stable empty map so StanceEditor does not reset drafts on every parent re-render. */
const EMPTY_INITIAL_POSITIONS: Record<string, number> = {};

export function CreatePoliticianForm({ parties, constituencies }: Props) {
  const router = useRouter();
  const [partyId, setPartyId] = useState(parties[0]?.id ?? "");
  const [fullName, setFullName] = useState("");
  const [homeConstituencyId, setHomeConstituencyId] = useState("");
  const [background, setBackground] = useState("");
  const [gender, setGender] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [ideologyDraft, setIdeologyDraft] = useState<Record<string, number | null>>({});
  const [partyPreset, setPartyPreset] = useState<Record<string, number> | null>(null);

  const selected = useMemo(() => parties.find((p) => p.id === partyId), [parties, partyId]);
  const factions = selected?.factions ?? [];
  const home = constituencies.find((c) => c.id === homeConstituencyId);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!partyId) {
        setPartyPreset(null);
        return;
      }
      try {
        const res = await fetch(`/api/parties/${partyId}/platform`);
        if (!res.ok) {
          if (!cancelled) setPartyPreset(null);
          return;
        }
        const data = await res.json();
        const preset: Record<string, number> = {};
        for (const row of data.platform ?? []) {
          if (row?.issueId != null && Number.isFinite(Number(row.position))) {
            preset[row.issueId] = Number(row.position);
          }
        }
        if (!cancelled) setPartyPreset(Object.keys(preset).length ? preset : null);
      } catch {
        if (!cancelled) setPartyPreset(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [partyId]);

  const onDraftChange = useCallback((draft: Record<string, number | null>) => {
    setIdeologyDraft(draft);
  }, []);

  const setPositionsCount = useMemo(
    () => Object.values(ideologyDraft).filter((v) => v != null && Number.isFinite(v)).length,
    [ideologyDraft],
  );

  const checklist = [
    { ok: fullName.trim().length >= 2, label: "Choose a name" },
    { ok: Boolean(gender), label: "Set demographics" },
    { ok: Boolean(homeConstituencyId), label: "Choose a home constituency" },
    { ok: Boolean(partyId), label: "Pick a party" },
    { ok: Boolean(background), label: "Select a background" },
    { ok: true, label: `Ideology (${setPositionsCount} positions — optional)` },
  ];
  const ready = checklist.slice(0, 5).every((c) => c.ok);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const fd = new FormData(e.currentTarget);
    const positions: Record<string, number> = {};
    for (const [id, v] of Object.entries(ideologyDraft)) {
      if (v == null || !Number.isFinite(v)) continue;
      positions[id] = v;
    }
    const payload = {
      fullName: String(fd.get("fullName") ?? "").trim(),
      birthYear: Number(fd.get("birthYear")),
      gender: String(fd.get("gender") ?? ""),
      partyId: String(fd.get("partyId") ?? ""),
      factionId: String(fd.get("factionId") ?? "") || undefined,
      homeConstituencyId: String(fd.get("homeConstituencyId") ?? ""),
      background: String(fd.get("background") ?? ""),
      bio: String(fd.get("bio") ?? "") || undefined,
      positions: Object.keys(positions).length ? positions : undefined,
    };

    try {
      const res = await fetch("/api/commands/create-politician", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Could not create politician");
        setPending(false);
        return;
      }
      const slug = data?.politician?.slug;
      if (typeof slug === "string" && slug) {
        router.push(`/politicians/${slug}`);
        router.refresh();
        return;
      }
      setError("Politician created, but the profile link was missing. Open Agenda to continue.");
      setPending(false);
    } catch {
      setError("Network error. Check that the service is available.");
      setPending(false);
    }
  }

  return (
    <div className="lo-create-layout">
      <form className="lo-form lo-create-form" onSubmit={onSubmit} noValidate>
        <section className="lo-create-section" id="create-identity">
          <h2 className="lo-create-step">1. Identity</h2>
          <p className="lo-create-lede">How you will appear on ballots and in the chamber.</p>
          <label className="lo-field">
            <span>Full name</span>
            <input
              name="fullName"
              required
              minLength={2}
              maxLength={80}
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </label>
          <div className="lo-form-row">
            <label className="lo-field">
              <span>Birth year</span>
              <input name="birthYear" type="number" required min={1940} max={2008} defaultValue={1978} />
            </label>
            <label className="lo-field">
              <span>Gender</span>
              <select
                name="gender"
                required
                value={gender}
                onChange={(e) => setGender(e.target.value)}
              >
                <option value="" disabled>
                  Select gender
                </option>
                {GENDER_OPTIONS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        <section className="lo-create-section" id="create-home">
          <h2 className="lo-create-step">2. Home constituency</h2>
          <p className="lo-create-lede">
            Your first constituency — its electorate decides early races. Explore all 48 districts on
            the map ({constituencies.length} listed).
          </p>
          <GeographyHomePicker value={homeConstituencyId} onChange={setHomeConstituencyId} />
          <input type="hidden" name="homeConstituencyId" value={homeConstituencyId} />
        </section>

        <section className="lo-create-section" id="create-party">
          <h2 className="lo-create-step">3. Party and faction</h2>
          <p className="lo-create-lede">Affiliation shapes nominations, caucus work, and messaging.</p>
          <label className="lo-field">
            <span>Party</span>
            <select
              name="partyId"
              value={partyId}
              onChange={(e) => setPartyId(e.target.value)}
              required
            >
              {parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.short})
                </option>
              ))}
            </select>
          </label>
          {factions.length > 0 ? (
            <label className="lo-field">
              <span>Faction</span>
              <select name="factionId" defaultValue="">
                <option value="">No faction yet</option>
                {factions.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </section>

        <section className="lo-create-section" id="create-background">
          <h2 className="lo-create-step">4. Background</h2>
          <p className="lo-create-lede">Where you came from before public life.</p>
          <label className="lo-field">
            <span>Background</span>
            <select
              name="background"
              required
              value={background}
              onChange={(e) => setBackground(e.target.value)}
            >
              <option value="" disabled>
                Select background
              </option>
              {BACKGROUND_ARCHETYPES.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </label>
          <label className="lo-field">
            <span>Short biography (optional)</span>
            <textarea name="bio" rows={3} maxLength={500} placeholder="A few lines voters might read." />
          </label>
        </section>

        <section className="lo-create-section" id="create-ideology">
          <h2 className="lo-create-step">5. Political ideology</h2>
          <p className="lo-create-lede">
            Establish broad orientations and detailed positions before entering the arena. Presets
            fill a draft you can edit. Leaving issues unset is allowed — they are not treated as
            neutral zero. Creation never triggers ideology-change penalties.
          </p>
          <div style={{ marginBottom: 12 }}>
            <OrientationSummary positions={ideologyDraft} compact />
          </div>
          <StanceEditor
            initialPositions={EMPTY_INITIAL_POSITIONS}
            onSave={async () => ({ ok: true })}
            partyPreset={partyPreset}
            draftOnly
            onDraftChange={onDraftChange}
            personalChangePenaltyEnabled={false}
            title="Your starting positions"
            description="Apply a party platform or broad preset, then customize individual issues. Nothing persists until you create the politician."
          />
        </section>

        {error ? (
          <p className="lo-form-error" role="alert">
            {error}
          </p>
        ) : null}

        <button type="submit" className="lo-btn lo-btn-primary" disabled={pending || !ready}>
          {pending ? "Creating…" : "Enter the arena"}
        </button>
      </form>

      <aside className="lo-create-preview" aria-live="polite">
        <h2 className="lo-create-preview-title">Candidate file</h2>
        <p className="lo-create-preview-name">{fullName.trim() || "Unnamed candidate"}</p>
        <dl className="lo-dl">
          <div>
            <dt>Party</dt>
            <dd>{selected ? `${selected.name} (${selected.short})` : " - "}</dd>
          </div>
          <div>
            <dt>Home</dt>
            <dd>{home ? `${home.name}` : "Choose a constituency"}</dd>
          </div>
          <div>
            <dt>Background</dt>
            <dd>
              {BACKGROUND_ARCHETYPES.find((b) => b.id === background)?.label ?? " - "}
            </dd>
          </div>
          <div>
            <dt>Positions set</dt>
            <dd>{setPositionsCount} of 16</dd>
          </div>
        </dl>
        <ul className="lo-create-checklist">
          {checklist.map((c) => (
            <li key={c.label} data-ok={c.ok ? "true" : "false"}>
              {c.ok ? "Done" : "Next"}: {c.label}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
