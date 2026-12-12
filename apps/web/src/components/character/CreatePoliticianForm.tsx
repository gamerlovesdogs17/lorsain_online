"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { CanonParty } from "@lorsain/content/parties";
import type { CanonConstituency } from "@lorsain/content/geography";

const BACKGROUNDS = [
  { id: "trade_union_organiser", label: "Trade union organiser" },
  { id: "local_council_veteran", label: "Local council veteran" },
  { id: "academic_adviser", label: "Academic adviser" },
  { id: "journalist_communicator", label: "Journalist / communicator" },
] as const;

type Props = {
  parties: Array<Pick<CanonParty, "id" | "name" | "short" | "color" | "factions">>;
  constituencies: Array<Pick<CanonConstituency, "id" | "district_number" | "plurality_province_name" | "seats">>;
};

export function CreatePoliticianForm({ parties, constituencies }: Props) {
  const router = useRouter();
  const [partyId, setPartyId] = useState(parties[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const selected = useMemo(() => parties.find((p) => p.id === partyId), [parties, partyId]);
  const factions = selected?.factions ?? [];

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const fd = new FormData(e.currentTarget);
    const payload = {
      fullName: String(fd.get("fullName") ?? "").trim(),
      birthYear: Number(fd.get("birthYear")),
      gender: String(fd.get("gender") ?? "") || undefined,
      partyId: String(fd.get("partyId") ?? ""),
      factionId: String(fd.get("factionId") ?? "") || undefined,
      homeConstituencyId: String(fd.get("homeConstituencyId") ?? ""),
      background: String(fd.get("background") ?? ""),
      bio: String(fd.get("bio") ?? "") || undefined,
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
      router.push(`/politicians/${data.politician.slug}`);
      router.refresh();
    } catch {
      setError("Network error  -  is the database running?");
      setPending(false);
    }
  }

  return (
    <form className="lo-form" onSubmit={onSubmit} noValidate>
      <label className="lo-field">
        <span>Full name</span>
        <input name="fullName" required minLength={2} maxLength={80} autoComplete="name" />
      </label>

      <div className="lo-form-row">
        <label className="lo-field">
          <span>Birth year</span>
          <input name="birthYear" type="number" required min={1940} max={2008} defaultValue={1978} />
        </label>
        <label className="lo-field">
          <span>Gender (optional)</span>
          <input name="gender" maxLength={40} />
        </label>
      </div>

      <label className="lo-field">
        <span>Party</span>
        <select name="partyId" value={partyId} onChange={(e) => setPartyId(e.target.value)} required>
          {parties.map((p) => (
            <option key={p.id} value={p.id}>{p.name} ({p.short})</option>
          ))}
        </select>
      </label>

      {factions.length > 0 ? (
        <label className="lo-field">
          <span>Faction (optional)</span>
          <select name="factionId" defaultValue="">
            <option value=""> - </option>
            {factions.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
        </label>
      ) : null}

      <label className="lo-field">
        <span>Home constituency</span>
        <select name="homeConstituencyId" required defaultValue="">
          <option value="" disabled>Select constituency</option>
          {constituencies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id} · District {c.district_number} · {c.plurality_province_name} · {c.seats} seats
            </option>
          ))}
        </select>
      </label>

      <label className="lo-field">
        <span>Background</span>
        <select name="background" required defaultValue={BACKGROUNDS[0].id}>
          {BACKGROUNDS.map((b) => (
            <option key={b.id} value={b.id}>{b.label}</option>
          ))}
        </select>
      </label>

      <label className="lo-field">
        <span>Short bio (optional)</span>
        <textarea name="bio" maxLength={500} rows={3} />
      </label>

      {error ? <p className="lo-form-error" role="alert">{error}</p> : null}
      <button type="submit" className="lo-btn lo-btn-primary" disabled={pending}>
        {pending ? "Creating…" : "Enter politics"}
      </button>
    </form>
  );
}
