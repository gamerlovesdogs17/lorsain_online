"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Delegate = {
  organizationId: string;
  partyId: string;
  identity: string | null;
  nppId: string | null;
  characterId?: string | null;
  weight: number;
};

type Assembly = {
  provinceId: string;
  delegates: Delegate[];
  seats: number;
  quorum: number;
  presidingOfficer?: {
    organizationId: string;
    partyId: string;
    identity: string;
    nppId: string | null;
    characterId?: string | null;
    weight: number;
    basis: string;
  };
};

type Motion = {
  id: string;
  provinceId: string;
  title: string;
  subject: string;
  kind: string;
  candidateIdentity?: string;
  sponsorIdentity: string | null;
  status: string;
  openedTurn: number;
  openedDate: string;
  closesTurn: number;
  ballots: Record<string, { vote: string; weight: number; identity: string }>;
  outcome?: { approved: boolean; yesWeight: number; noWeight: number; quorumMet: boolean };
  resolvedTurn?: number;
  resolvedDate?: string;
};

type Priority = {
  provinceId: string;
  motionId: string;
  subject: string;
  adoptedTurn: number;
  adoptedDate: string;
};

type Institutions = {
  assemblies: Assembly[];
  motions: Motion[];
  priorities: Record<string, Priority>;
};

const label = (value: string) => value.replaceAll("_", " ");

export function ProvincesClient({
  initialInstitutions,
  provinces,
  turn,
  date,
  signedIn,
  playerDelegate,
}: {
  initialInstitutions: Institutions | null;
  provinces: Array<{ id: string; name: string }>;
  turn: number;
  date: string;
  signedIn: boolean;
  playerDelegate: { provinceId: string; organizationId: string; identity: string } | null;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(playerDelegate?.provinceId ?? provinces[0]?.id ?? "P01");
  const [kind, setKind] = useState("priority");
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [candidateIdentity, setCandidateIdentity] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  if (!initialInstitutions) {
    return (
      <div className="lr-page">
        <div className="lr-container py-10">
          <div className="lr-alert lr-alert-error">The provincial records could not be read.</div>
        </div>
      </div>
    );
  }
  const data = initialInstitutions;
  const provinceName = (id: string) => provinces.find((row) => row.id === id)?.name ?? id;
  const assembly = data.assemblies.find((row) => row.provinceId === selected);
  const motionList = data.motions.filter((motion) => motion.provinceId === selected);
  const openMotions = motionList.filter((motion) => motion.status === "open");
  const closedMotions = motionList
    .filter((motion) => motion.status !== "open")
    .sort((a, b) => (b.resolvedTurn ?? 0) - (a.resolvedTurn ?? 0));
  const priority = data.priorities[selected];
  const isDelegateHere = playerDelegate?.provinceId === selected;
  const seatedDelegates = assembly?.delegates.filter((row) => row.identity !== null) ?? [];

  async function post(key: string, body: Record<string, unknown>, success: string) {
    setBusy(key);
    setNotice(null);
    try {
      const res = await fetch("/api/country/ter/provinces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(payload.error ?? `Request failed (${res.status})`);
      setNotice({ tone: "success", text: success });
      router.refresh();
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "The provincial action failed.",
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="lr-page">
      <div className="lr-container py-8">
        <header className="lr-header">
          <p className="lr-kicker">Republic of Terena</p>
          <h1 className="lr-title mt-1">Provincial Assemblies</h1>
          <p className="mt-2 max-w-3xl text-sm text-[var(--lr-ink-muted)]">
            Each province seats one delegate per registered provincial party organization, weighted
            by its organization units. Delegates may voice priorities, petitions, intergovernmental
            requests, constitutional memorials and elect their presiding officer, within the
            operative division of powers.
          </p>
          <p className="mt-2 text-xs text-[var(--lr-ink-muted)]">
            Turn {turn} · {date}
            {playerDelegate
              ? ` · You are a seated delegate for ${provinceName(playerDelegate.provinceId)}.`
              : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/assembly" className="lr-btn lr-btn-sm">
              National Assembly
            </Link>
            <Link href="/court" className="lr-btn lr-btn-sm">
              Constitutional Court
            </Link>
            <Link href="/constitution" className="lr-btn lr-btn-sm">
              Constitution
            </Link>
          </div>
        </header>

        {notice ? (
          <div
            className={`lr-alert mt-4 ${
              notice.tone === "error" ? "lr-alert-error" : "lr-alert-success"
            }`}
            role="status"
          >
            {notice.text}
          </div>
        ) : null}

        <div className="mt-6 grid gap-6 lg:grid-cols-[240px_1fr]">
          <aside>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--lr-ink-muted)]">
              Provinces
            </h2>
            <ul className="mt-2 grid max-h-[70vh] gap-1 overflow-auto pr-1">
              {provinces.map((province) => (
                <li key={province.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(province.id)}
                    aria-pressed={selected === province.id}
                    className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm ${
                      selected === province.id
                        ? "bg-[var(--lr-accent-soft)] font-medium text-[var(--lr-accent-ink)]"
                        : "hover:bg-[var(--lr-surface-subtle)]"
                    }`}
                  >
                    <span>{province.name}</span>
                    <span className="text-xs text-[var(--lr-ink-muted)]">
                      {data.motions.filter(
                        (motion) => motion.provinceId === province.id && motion.status === "open"
                      ).length > 0
                        ? "open"
                        : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>

          <main className="grid gap-6">
            {assembly ? (
              <>
                <section className="lr-card p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-lg font-semibold">
                      {provinceName(assembly.provinceId)} Provincial Assembly
                    </h2>
                    <span className="text-xs text-[var(--lr-ink-muted)]">
                      {assembly.seats} seated {assembly.seats === 1 ? "delegate" : "delegates"} ·
                      quorum {assembly.quorum}
                    </span>
                  </div>
                  <p className="mt-2 text-sm">
                    Presiding officer:{" "}
                    {assembly.presidingOfficer ? (
                      <>
                        <strong>
                          {assembly.presidingOfficer.partyId
                            ? `Party ${assembly.presidingOfficer.partyId}`
                            : "Delegate"}
                        </strong>{" "}
                        (
                        {assembly.presidingOfficer.basis === "elected"
                          ? "elected"
                          : "senior delegate"}
                        )
                      </>
                    ) : (
                      "none seated"
                    )}
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {assembly.delegates.map((delegate) => (
                      <div
                        key={delegate.organizationId}
                        className="rounded border border-[var(--lr-border)] p-2 text-sm"
                      >
                        <p className="font-medium">
                          Party {delegate.partyId} · weight {delegate.weight}
                        </p>
                        <p className="text-xs text-[var(--lr-ink-muted)]">
                          {delegate.identity
                            ? delegate.characterId
                              ? "Player delegate"
                              : `NPC delegate (${delegate.nppId})`
                            : "No seated delegate"}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="lr-card p-4">
                  <h2 className="text-lg font-semibold">Provincial priority</h2>
                  {priority ? (
                    <p className="mt-2 text-sm">
                      {priority.subject}{" "}
                      <span className="text-xs text-[var(--lr-ink-muted)]">
                        (adopted turn {priority.adoptedTurn}, {priority.adoptedDate})
                      </span>
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-[var(--lr-ink-muted)]">
                      No adopted provincial priority is recorded for this province.
                    </p>
                  )}
                </section>

                <section className="lr-card p-4">
                  <h2 className="text-lg font-semibold">Open motions</h2>
                  {openMotions.length === 0 ? (
                    <p className="mt-2 text-sm text-[var(--lr-ink-muted)]">
                      No provincial motion is open.
                    </p>
                  ) : (
                    <div className="mt-3 grid gap-3">
                      {openMotions.map((motion) => {
                        const playerBallot = playerDelegate
                          ? Object.values(motion.ballots).find(
                              (ballot) => ballot.identity === playerDelegate.identity
                            )
                          : null;
                        const yes = Object.values(motion.ballots)
                          .filter((ballot) => ballot.vote === "for")
                          .reduce((sum, ballot) => sum + ballot.weight, 0);
                        const no = Object.values(motion.ballots)
                          .filter((ballot) => ballot.vote === "against")
                          .reduce((sum, ballot) => sum + ballot.weight, 0);
                        return (
                          <article
                            key={motion.id}
                            className="rounded border border-[var(--lr-border)] p-3"
                          >
                            <p className="text-xs uppercase tracking-wide text-[var(--lr-ink-muted)]">
                              {label(motion.kind)} · closes turn {motion.closesTurn} · For {yes} ·
                              Against {no}
                            </p>
                            <h3 className="mt-1 font-semibold">{motion.title}</h3>
                            <p className="mt-1 text-sm">{motion.subject}</p>
                            <div className="mt-2 flex flex-wrap gap-2">
                              {isDelegateHere && playerDelegate && !playerBallot
                                ? (
                                    [
                                      ["for", "Vote for"],
                                      ["against", "Vote against"],
                                      ["abstain", "Abstain"],
                                    ] as const
                                  ).map(([vote, text]) => (
                                    <button
                                      key={vote}
                                      type="button"
                                      className="lr-btn lr-btn-sm"
                                      disabled={busy !== null}
                                      onClick={() =>
                                        post(
                                          `vote-${motion.id}-${vote}`,
                                          {
                                            action: "cast_ballot",
                                            motionId: motion.id,
                                            organizationId: playerDelegate.organizationId,
                                            vote,
                                          },
                                          "Your provincial ballot was recorded."
                                        )
                                      }
                                    >
                                      {text}
                                    </button>
                                  ))
                                : null}
                              {playerBallot ? (
                                <span className="text-xs text-[var(--lr-ink-muted)]">
                                  You voted: {playerBallot.vote}
                                </span>
                              ) : null}
                              <button
                                type="button"
                                className="lr-btn lr-btn-sm lr-btn-primary"
                                disabled={busy !== null}
                                onClick={() =>
                                  post(
                                    `resolve-${motion.id}`,
                                    { action: "resolve_motion", motionId: motion.id },
                                    "The provincial motion was resolved."
                                  )
                                }
                              >
                                Resolve at close
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="lr-card p-4">
                  <h2 className="text-lg font-semibold">Open a provincial motion</h2>
                  {!signedIn ? (
                    <p className="mt-2 text-sm text-[var(--lr-ink-muted)]">Sign in to act.</p>
                  ) : !isDelegateHere ? (
                    <p className="mt-2 text-sm text-[var(--lr-ink-muted)]">
                      Only a seated delegate of {provinceName(selected)} may sponsor a motion here.
                      A resident party member of a provincial party organization is seated as that
                      organization&apos;s delegate when the assembly is composed.
                    </p>
                  ) : (
                    <form
                      className="mt-3 grid gap-3 sm:grid-cols-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void post(
                          "open_motion",
                          {
                            action: "open_motion",
                            provinceId: selected,
                            title,
                            subject,
                            kind,
                            ...(kind === "leadership" && candidateIdentity
                              ? { candidateIdentity }
                              : {}),
                          },
                          "The provincial motion was opened."
                        );
                      }}
                    >
                      <label className="text-sm">
                        <span className="block font-medium">Motion type</span>
                        <select
                          className="lr-input mt-1 w-full"
                          value={kind}
                          onChange={(event) => setKind(event.target.value)}
                        >
                          <option value="priority">Provincial priority</option>
                          <option value="petition">Petition</option>
                          <option value="intergovernmental_request">
                            Intergovernmental request
                          </option>
                          <option value="constitutional_memorial">Constitutional memorial</option>
                          <option value="leadership">Presiding officer</option>
                        </select>
                      </label>
                      {kind === "leadership" ? (
                        <label className="text-sm">
                          <span className="block font-medium">Candidate delegate</span>
                          <select
                            className="lr-input mt-1 w-full"
                            required
                            value={candidateIdentity}
                            onChange={(event) => setCandidateIdentity(event.target.value)}
                          >
                            <option value="">Select a seated delegate</option>
                            {seatedDelegates.map((delegate) => (
                              <option key={delegate.identity!} value={delegate.identity!}>
                                Party {delegate.partyId} ({delegate.identity})
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : null}
                      <label className="text-sm sm:col-span-2">
                        <span className="block font-medium">Title</span>
                        <input
                          className="lr-input mt-1 w-full"
                          required
                          minLength={4}
                          value={title}
                          onChange={(event) => setTitle(event.target.value)}
                        />
                      </label>
                      <label className="text-sm sm:col-span-2">
                        <span className="block font-medium">Subject</span>
                        <input
                          className="lr-input mt-1 w-full"
                          required
                          minLength={4}
                          value={subject}
                          onChange={(event) => setSubject(event.target.value)}
                        />
                      </label>
                      <div className="sm:col-span-2">
                        <button
                          className="lr-btn lr-btn-primary"
                          disabled={busy !== null}
                          type="submit"
                        >
                          Open motion
                        </button>
                      </div>
                    </form>
                  )}
                </section>

                <section className="lr-card p-4">
                  <h2 className="text-lg font-semibold">Decided motions</h2>
                  {closedMotions.length === 0 ? (
                    <p className="mt-2 text-sm text-[var(--lr-ink-muted)]">
                      No provincial motion has been decided in this province.
                    </p>
                  ) : (
                    <ul className="mt-3 grid gap-2">
                      {closedMotions.slice(0, 8).map((motion) => (
                        <li
                          key={motion.id}
                          className="rounded border border-[var(--lr-border)] p-2 text-sm"
                        >
                          <span className="text-xs uppercase tracking-wide text-[var(--lr-ink-muted)]">
                            {label(motion.kind)} · {motion.status} · turn{" "}
                            {motion.resolvedTurn ?? "—"}
                          </span>
                          <p className="font-medium">{motion.title}</p>
                          <p className="text-xs text-[var(--lr-ink-muted)]">
                            {motion.subject}
                            {motion.outcome
                              ? ` · For ${motion.outcome.yesWeight}, Against ${motion.outcome.noWeight}`
                              : ""}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            ) : (
              <p className="text-sm text-[var(--lr-ink-muted)]">Unknown province.</p>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
