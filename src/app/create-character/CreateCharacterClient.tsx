"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { STAT_KEYS, STAT_MAX, STAT_MIN, STAT_POINT_BUDGET } from "@/lib/stats/statsConstants";

type Province = { _id: string; name: string; countryId?: string };
type PartyOption = { id: string; name: string; abbreviation?: string; color?: string };
type Me = { user?: { id?: string; hasCharacter?: boolean } };

const STAT_LABELS: Record<(typeof STAT_KEYS)[number], string> = {
  charisma: "Charisma",
  debate: "Debate",
  energy: "Energy",
  fundraising: "Fundraising",
  businessAcumen: "Business acumen",
  statecraft: "Statecraft",
  intellect: "Intellect",
};

const DEFAULT_STATS = Object.fromEntries(STAT_KEYS.map((key) => [key, 4])) as Record<
  (typeof STAT_KEYS)[number],
  number
>;

export default function CreateCharacterClient({ provinces }: { provinces: Province[] }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [parties, setParties] = useState<PartyOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [name, setName] = useState("");
  const [homeState, setHomeState] = useState("");
  const [party, setParty] = useState("independent");
  const [economic, setEconomic] = useState(0);
  const [social, setSocial] = useState(0);
  const [background, setBackground] = useState<"low" | "middle" | "high">("middle");
  const [education, setEducation] = useState<"no_college" | "college" | "graduate">("college");
  const [stats, setStats] = useState(DEFAULT_STATS);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/auth/me", { cache: "no-store" }).then((res) => (res.ok ? res.json() : null)),
      fetch("/api/country/ter/parties", { cache: "no-store" }).then((res) => (res.ok ? res.json() : null)),
    ])
      .then(([meData, partyData]) => {
        if (cancelled) return;
        setMe(meData as Me | null);
        const partyList = (partyData as { parties?: PartyOption[] } | null)?.parties ?? [];
        setParties(partyList.filter((row) => row.id && row.name));
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the character setup data. Reload the page to try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const spent = useMemo(() => STAT_KEYS.reduce((sum, key) => sum + stats[key], 0), [stats]);
  const remaining = STAT_POINT_BUDGET - spent;

  function adjustStat(key: (typeof STAT_KEYS)[number], delta: number) {
    setStats((prev) => {
      const next = Math.min(STAT_MAX, Math.max(STAT_MIN, prev[key] + delta));
      if (next === prev[key]) return prev;
      if (delta > 0 && remaining <= 0) return prev;
      if (delta < 0 && remaining >= 21) return prev;
      return { ...prev, [key]: next };
    });
  }

  function spreadEvenly() {
    setStats({ ...DEFAULT_STATS });
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (name.trim().length < 2) {
      setError("Enter a character name of at least two characters.");
      return;
    }
    if (!homeState) {
      setError("Choose a home province.");
      return;
    }
    if (remaining !== 0) {
      setError(`Allocate all ${STAT_POINT_BUDGET} stat points before continuing.`);
      return;
    }
    if (!me?.user?.id) {
      setError("Your session could not be confirmed. Sign in again.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/character", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedUserId: me.user.id,
          name: name.trim(),
          homeState,
          countryId: "TER",
          party,
          policies: { economic, social },
          demographics: {
            race: "other",
            gender: "nonbinary",
            education,
            wealth: background,
          },
          stats,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Character creation failed. Try again.");
        setSubmitting(false);
        return;
      }
      router.push("/player");
      router.refresh();
    } catch {
      setError("Network error. Your answers are still here. Try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="lr-page">
      <div className="lr-container max-w-4xl py-8 md:py-12">
        <header className="lr-banner lr-banner-pad">
          <p className="lr-eyebrow">Onboarding · Republic of Terena</p>
          <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[2.2rem] font-semibold leading-tight text-[#f4f7fb] md:text-[2.8rem]">
            Create your citizen
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#c5d0e0]">
            Terena is the only active country in Lorsain. Choose a name, a home province, a party
            and where you stand. You can change party and build your career in play.
          </p>
        </header>

        {loading ? (
          <div className="lr-empty mt-5 !p-10">Loading the citizen registry...</div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            {error ? (
              <div role="alert" className="rounded-lg border border-[#8a3d3d] bg-[#2a1515] px-4 py-3 text-sm text-[#f0c2c2]">
                {error}
              </div>
            ) : null}

            <section className="lr-card lr-card-pad">
              <p className="lr-eyebrow">Identity</p>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <label className="block">
                  <span className="lr-label">Character name</span>
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={50}
                    placeholder="e.g. Alina Voss"
                    className="mt-1.5 h-11 w-full rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] px-3 text-sm outline-none focus:border-[#6f9bc9]"
                  />
                </label>
                <label className="block">
                  <span className="lr-label">Home province</span>
                  <select
                    value={homeState}
                    onChange={(event) => setHomeState(event.target.value)}
                    className="mt-1.5 h-11 w-full rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] px-3 text-sm outline-none focus:border-[#6f9bc9]"
                  >
                    <option value="">Select a province</option>
                    {provinces.map((province) => (
                      <option key={province._id} value={province._id}>
                        {province.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="lr-label">Political party</span>
                  <select
                    value={party}
                    onChange={(event) => setParty(event.target.value)}
                    className="mt-1.5 h-11 w-full rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] px-3 text-sm outline-none focus:border-[#6f9bc9]"
                  >
                    <option value="independent">Independent</option>
                    {parties.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                        {option.abbreviation ? ` (${option.abbreviation})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="lr-label">Education</span>
                  <select
                    value={education}
                    onChange={(event) => setEducation(event.target.value as typeof education)}
                    className="mt-1.5 h-11 w-full rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] px-3 text-sm outline-none focus:border-[#6f9bc9]"
                  >
                    <option value="no_college">No university degree</option>
                    <option value="college">University degree</option>
                    <option value="graduate">Postgraduate degree</option>
                  </select>
                </label>
              </div>
            </section>

            <section className="lr-card lr-card-pad">
              <p className="lr-eyebrow">Where you stand</p>
              <h2 className="lr-section-title mt-1 !text-[1.3rem]">Political positions</h2>
              <div className="mt-4 grid gap-5 md:grid-cols-2">
                <label className="block">
                  <span className="flex items-center justify-between text-sm font-semibold">
                    <span>Economic</span>
                    <span className="tabular-nums text-[#c9a227]">{economic > 0 ? `+${economic}` : economic}</span>
                  </span>
                  <input
                    type="range"
                    min={-5}
                    max={5}
                    step={1}
                    value={economic}
                    onChange={(event) => setEconomic(Number(event.target.value))}
                    className="mt-3 w-full accent-[#c9a227]"
                  />
                  <span className="mt-1 flex justify-between text-[0.68rem] uppercase tracking-wide text-[var(--muted)]">
                    <span>Left</span>
                    <span>Right</span>
                  </span>
                </label>
                <label className="block">
                  <span className="flex items-center justify-between text-sm font-semibold">
                    <span>Social</span>
                    <span className="tabular-nums text-[#c9a227]">{social > 0 ? `+${social}` : social}</span>
                  </span>
                  <input
                    type="range"
                    min={-5}
                    max={5}
                    step={1}
                    value={social}
                    onChange={(event) => setSocial(Number(event.target.value))}
                    className="mt-3 w-full accent-[#c9a227]"
                  />
                  <span className="mt-1 flex justify-between text-[0.68rem] uppercase tracking-wide text-[var(--muted)]">
                    <span>Liberal</span>
                    <span>Traditional</span>
                  </span>
                </label>
              </div>
            </section>

            <section className="lr-card lr-card-pad">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="lr-eyebrow">Stats</p>
                  <h2 className="lr-section-title mt-1 !text-[1.3rem]">Your political strengths</h2>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-[#c9a227] tabular-nums">
                    {remaining} of 21 points remaining
                  </p>
                  <p className="lr-meta">Each stat starts at 1 and may rise to {STAT_MAX}.</p>
                </div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {STAT_KEYS.map((key) => (
                  <div key={key} className="flex items-center justify-between gap-3 rounded-lg border border-[var(--card-border)] bg-[var(--card-muted)] px-3.5 py-3">
                    <span className="text-sm font-semibold">{STAT_LABELS[key]}</span>
                    <span className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Decrease ${STAT_LABELS[key]}`}
                        onClick={() => adjustStat(key, -1)}
                        className="h-8 w-8 rounded-md border border-[var(--card-border)] text-base font-semibold hover:border-[#6f9bc9]"
                      >
                        −
                      </button>
                      <span className="w-6 text-center text-sm font-semibold tabular-nums">{stats[key]}</span>
                      <button
                        type="button"
                        aria-label={`Increase ${STAT_LABELS[key]}`}
                        onClick={() => adjustStat(key, 1)}
                        className="h-8 w-8 rounded-md border border-[var(--card-border)] text-base font-semibold hover:border-[#6f9bc9]"
                      >
                        +
                      </button>
                    </span>
                  </div>
                ))}
              </div>
              <button type="button" onClick={spreadEvenly} className="lr-btn lr-btn-ghost lr-btn-sm mt-3">
                Spread evenly
              </button>
            </section>

            <section className="lr-card lr-card-pad">
              <p className="lr-eyebrow">Starting background</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {[
                  { value: "low", label: "Modest", note: "Leaner campaign funds" },
                  { value: "middle", label: "Comfortable", note: "Moderate campaign funds" },
                  { value: "high", label: "Affluent", note: "Larger campaign funds" },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setBackground(option.value as typeof background)}
                    aria-pressed={background === option.value}
                    className={`rounded-lg border px-3.5 py-3 text-left text-sm transition-colors ${
                      background === option.value
                        ? "border-[#c9a227] bg-[color-mix(in_srgb,#c9a227_12%,transparent)]"
                        : "border-[var(--card-border)] bg-[var(--card-muted)] hover:border-[#6f9bc9]"
                    }`}
                  >
                    <span className="block font-semibold">{option.label}</span>
                    <span className="mt-0.5 block text-xs text-[var(--muted)]">{option.note}</span>
                  </button>
                ))}
              </div>
            </section>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--muted)]">
                Your home province and early choices shape your first campaign. Starting funds are in
                Terenan marks (Ŧ).
              </p>
              <button type="submit" disabled={submitting} className="lr-btn lr-btn-primary">
                {submitting ? "Creating your citizen..." : "Enter the Republic"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
