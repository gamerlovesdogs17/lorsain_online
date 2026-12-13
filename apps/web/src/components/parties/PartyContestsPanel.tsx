"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { UnavailableAction } from "@/components/ui/UnavailableAction";
import { useWorldLifecycle } from "@/hooks/useWorldLifecycle";

type Contestant = { politicianId: string; fullName: string };
type LeadershipView = {
  id: string;
  status: string;
  reason: string;
  closesAt: string | null;
  resolvedAt: string | null;
  winnerPoliticianId: string | null;
  contestants: Contestant[];
  ballotCount: number;
  ballotsCastBy: string[];
} | null;

type NominationView = {
  id: string;
  electionId: string;
  status: string;
  method: string;
  closesAt: string | null;
  resolvedAt: string | null;
  winnerPoliticianId: string | null;
  contestants: Contestant[];
  ballotCount: number;
  ballotsCastBy: string[];
  result?: unknown;
};

function RankEditor({
  contestants,
  ranking,
  onChange,
}: {
  contestants: Contestant[];
  ranking: string[];
  onChange: (next: string[]) => void;
}) {
  function toggle(id: string) {
    if (ranking.includes(id)) onChange(ranking.filter((x) => x !== id));
    else onChange([...ranking, id]);
  }
  function move(id: string, dir: -1 | 1) {
    const i = ranking.indexOf(id);
    if (i < 0) return;
    const j = i + dir;
    if (j < 0 || j >= ranking.length) return;
    const next = [...ranking];
    const tmp = next[i]!;
    next[i] = next[j]!;
    next[j] = tmp;
    onChange(next);
  }
  const byId = useMemo(
    () => Object.fromEntries(contestants.map((c) => [c.politicianId, c.fullName])),
    [contestants],
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
        Tap names to add them to your ranked ballot. Order is first preference at the top. Ballot
        weight is set by party rules on the server.
      </p>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        {contestants.map((c) => {
          const selected = ranking.includes(c.politicianId);
          return (
            <li key={c.politicianId}>
              <button
                type="button"
                className={selected ? "lo-btn" : "lo-btn lo-btn-ghost"}
                onClick={() => toggle(c.politicianId)}
              >
                {selected ? `Ranked · ${c.fullName}` : c.fullName}
              </button>
            </li>
          );
        })}
      </ul>
      {ranking.length > 0 ? (
        <ol style={{ margin: "8px 0 0", paddingLeft: 20 }}>
          {ranking.map((id, idx) => (
            <li key={id} style={{ marginBottom: 4 }}>
              <span style={{ marginRight: 8 }}>
                {idx + 1}. {byId[id] ?? id.slice(0, 8)}
              </span>
              <button type="button" className="lo-btn lo-btn-ghost" onClick={() => move(id, -1)}>
                Up
              </button>{" "}
              <button type="button" className="lo-btn lo-btn-ghost" onClick={() => move(id, 1)}>
                Down
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

export function PartyContestsPanel({
  partyId,
  myPoliticianId,
  isMember,
}: {
  partyId: string;
  myPoliticianId: string | null;
  isMember: boolean;
}) {
  const router = useRouter();
  const { competitiveBlocked, awaitingLaunch } = useWorldLifecycle();
  const [leadership, setLeadership] = useState<LeadershipView>(null);
  const [nominations, setNominations] = useState<NominationView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [leadRank, setLeadRank] = useState<string[]>([]);
  const [nomRanks, setNomRanks] = useState<Record<string, string[]>>({});

  const load = useCallback(async () => {
    const res = await fetch(`/api/parties/${partyId}/contests`);
    if (!res.ok) {
      if (res.status === 401) return;
      setError("Could not load contests.");
      return;
    }
    const data = await res.json();
    setLeadership(data.leadership ?? null);
    setNominations(data.nominations ?? []);
  }, [partyId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function fileLeadership() {
    if (!leadership) return;
    setPending(true);
    setError(null);
    const res = await fetch("/api/commands/file-leadership-candidacy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contestId: leadership.id }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Could not file candidacy");
      return;
    }
    await load();
    router.refresh();
  }

  async function castLeadership() {
    if (!leadership || leadRank.length === 0) return;
    setPending(true);
    setError(null);
    const res = await fetch("/api/commands/cast-leadership-ballot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contestId: leadership.id, ranking: leadRank }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Could not cast ballot");
      return;
    }
    await load();
    router.refresh();
  }

  async function castNomination(contestId: string) {
    const ranking = nomRanks[contestId] ?? [];
    if (!ranking.length) return;
    setPending(true);
    setError(null);
    const res = await fetch("/api/commands/cast-nomination-ballot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contestId, ranking }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Could not cast nomination ballot");
      return;
    }
    await load();
    router.refresh();
  }

  if (!isMember || !myPoliticianId) {
    return (
      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Party contests</h2>
        <UnavailableAction
          title="Membership required"
          reason="Join this party to file for leadership, inspect nomination contests, and cast ranked ballots under party rules."
          nextStepHref="/parties"
          nextStepLabel="Browse parties"
        />
      </div>
    );
  }

  const alreadyFiledLead = leadership?.contestants.some((c) => c.politicianId === myPoliticianId);
  const alreadyVotedLead = leadership?.ballotsCastBy.includes(myPoliticianId);

  return (
    <div className="lo-card" style={{ marginBottom: 16 }}>
      <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Party contests</h2>
      <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
        Leadership and nomination ballots use the party&apos;s canonical selectorate. Deadlines and
        vote weights are enforced on the server.
      </p>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}

      <section style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: "0.95rem", margin: "0 0 8px" }}>Leadership contest</h3>
        {!leadership ? (
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            No leadership contest on record. Open one from Leadership &amp; nominations when the
            rules allow.
          </p>
        ) : (
          <>
            <p style={{ margin: "0 0 8px", fontSize: "0.85rem" }}>
              Status: <strong>{leadership.status}</strong>
              {leadership.reason ? ` · ${leadership.reason}` : ""}
              {leadership.closesAt
                ? ` · closes ${new Date(leadership.closesAt).toLocaleString()}`
                : ""}
              {` · ${leadership.ballotCount} ballot${leadership.ballotCount === 1 ? "" : "s"}`}
            </p>
            {leadership.status === "resolved" && leadership.winnerPoliticianId ? (
              <p style={{ margin: "0 0 8px", fontSize: "0.85rem" }}>
                Winner:{" "}
                {leadership.contestants.find((c) => c.politicianId === leadership.winnerPoliticianId)
                  ?.fullName ?? leadership.winnerPoliticianId.slice(0, 8)}
              </p>
            ) : null}
            <p style={{ margin: "0 0 6px", fontSize: "0.85rem", fontWeight: 600 }}>Contestants</p>
            <ul style={{ margin: "0 0 12px", paddingLeft: 18 }}>
              {leadership.contestants.length === 0 ? (
                <li style={{ color: "var(--color-text-muted)" }}>None filed yet.</li>
              ) : (
                leadership.contestants.map((c) => <li key={c.politicianId}>{c.fullName}</li>)
              )}
            </ul>
            {leadership.status === "open" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <button
                  type="button"
                  className="lo-btn lo-btn-ghost"
                  disabled={pending || Boolean(alreadyFiledLead)}
                  onClick={() => void fileLeadership()}
                >
                  {alreadyFiledLead ? "Candidacy filed" : "File for leadership"}
                </button>
                {leadership.contestants.length >= 1 ? (
                  competitiveBlocked ? (
                    <UnavailableAction
                      title="Ballots closed for now"
                      reason={
                        awaitingLaunch
                          ? "Leadership ballots stay closed until the world is officially launched. You may still file a candidacy while the contest is open."
                          : "Leadership ballots cannot be cast while the world is paused. Filing a candidacy remains available."
                      }
                      nextStepHref="/help#paused-world"
                      nextStepLabel="What you can do before launch"
                    />
                  ) : (
                    <>
                      <RankEditor
                        contestants={leadership.contestants}
                        ranking={leadRank}
                        onChange={setLeadRank}
                      />
                      <button
                        type="button"
                        className="lo-btn"
                        disabled={pending || leadRank.length === 0 || Boolean(alreadyVotedLead)}
                        onClick={() => void castLeadership()}
                      >
                        {alreadyVotedLead ? "Ballot recorded" : "Cast leadership ballot"}
                      </button>
                    </>
                  )
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </section>

      <section>
        <h3 style={{ fontSize: "0.95rem", margin: "0 0 8px" }}>Nomination contests</h3>
        {nominations.length === 0 ? (
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            No nomination contests yet. Filing a candidacy under membership or convention rules
            opens a contest for that election.
          </p>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 16 }}>
            {nominations.map((n) => {
              const voted = n.ballotsCastBy.includes(myPoliticianId);
              const ranking = nomRanks[n.id] ?? [];
              return (
                <li key={n.id} style={{ borderTop: "1px solid var(--color-border)", paddingTop: 12 }}>
                  <p style={{ margin: "0 0 6px", fontSize: "0.85rem" }}>
                    <strong>{n.status}</strong> · {n.method}
                    {n.closesAt ? ` · closes ${new Date(n.closesAt).toLocaleString()}` : ""}
                    {` · ${n.ballotCount} ballots`}
                  </p>
                  {n.status === "resolved" && n.winnerPoliticianId ? (
                    <p style={{ margin: "0 0 6px", fontSize: "0.85rem" }}>
                      Nominee:{" "}
                      {n.contestants.find((c) => c.politicianId === n.winnerPoliticianId)?.fullName ??
                        n.winnerPoliticianId.slice(0, 8)}
                      . Losing party candidacies are withdrawn from the electoral field.
                    </p>
                  ) : null}
                  <ul style={{ margin: "0 0 8px", paddingLeft: 18 }}>
                    {n.contestants.map((c) => (
                      <li key={c.politicianId}>{c.fullName}</li>
                    ))}
                  </ul>
                  {n.status === "open" && n.contestants.length > 0 ? (
                    competitiveBlocked ? (
                      <UnavailableAction
                        title="Nomination ballots deferred"
                        reason={
                          awaitingLaunch
                            ? "Nomination ballots open after world launch. Contest preparation can continue."
                            : "Nomination ballots are suspended while the world is paused."
                        }
                        nextStepHref="/calendar"
                        nextStepLabel="Open political calendar"
                      />
                    ) : (
                      <>
                        <RankEditor
                          contestants={n.contestants}
                          ranking={ranking}
                          onChange={(next) => setNomRanks((prev) => ({ ...prev, [n.id]: next }))}
                        />
                        <button
                          type="button"
                          className="lo-btn"
                          style={{ marginTop: 8 }}
                          disabled={pending || ranking.length === 0 || voted}
                          onClick={() => void castNomination(n.id)}
                        >
                          {voted ? "Nomination ballot recorded" : "Cast nomination ballot"}
                        </button>
                      </>
                    )
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
