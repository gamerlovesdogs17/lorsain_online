"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { POLICY_LEVERS } from "@lorsain/db/schema";

type Props = {
  billId: string;
  status: string;
  openVoteId?: string | null;
  canAct: boolean;
  isSitting: boolean;
  isSpeaker: boolean;
  isPresident: boolean;
  isAdmin: boolean;
  canWhip?: boolean;
  partyId?: string | null;
};

export function BillActions({
  billId,
  status,
  openVoteId,
  canAct,
  isSitting,
  isSpeaker,
  isPresident,
  isAdmin,
  canWhip = false,
  partyId = null,
}: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [debate, setDebate] = useState("");
  const [amendTitle, setAmendTitle] = useState("");
  const [lever, setLever] = useState<string>(POLICY_LEVERS[0]!);
  const [delta, setDelta] = useState(0.1);
  const [whipRec, setWhipRec] = useState<"yes" | "no" | "abstain" | "free">("yes");

  async function run(action: string, payload: Record<string, unknown> = {}) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/assembly/bills/${billId}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Action failed");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  if (!canAct) {
    return (
      <p className="lo-agenda-meta">
        Sign in with a politician to take legislative actions. Availability depends on office and
        membership.
      </p>
    );
  }

  const institutionalLocked = !isSpeaker && !isAdmin;
  const memberLocked = !isSitting;

  return (
    <div className="lo-bill-actions">
      {error ? <p className="lo-form-error">{error}</p> : null}

      {institutionalLocked && ["introduced", "committee_reported", "in_committee", "floor", "returned"].includes(status) ? (
        <p className="lo-agenda-meta">
          Floor scheduling, referrals and vote opening require the Speaker (or moderator).
        </p>
      ) : null}

      {(isSpeaker || isAdmin) && ["introduced", "committee_reported"].includes(status) ? (
        <button type="button" className="lo-btn lo-btn-ghost" disabled={busy} onClick={() => run("refer_committee")}>
          Refer to committee
        </button>
      ) : null}

      {(isSpeaker || isAdmin) && status === "in_committee" ? (
        <button
          type="button"
          className="lo-btn lo-btn-ghost"
          disabled={busy}
          onClick={() => run("committee_report", { recommendation: "advance", report: "Reported favourably" })}
        >
          Committee: advance
        </button>
      ) : null}

      {(isSpeaker || isAdmin) && ["introduced", "committee_reported", "in_committee"].includes(status) ? (
        <button type="button" className="lo-btn lo-btn-ghost" disabled={busy} onClick={() => run("schedule_floor")}>
          Schedule floor
        </button>
      ) : null}

      {(isSpeaker || isAdmin) && ["floor", "introduced", "committee_reported"].includes(status) ? (
        <button
          type="button"
          className="lo-btn lo-btn-primary"
          disabled={busy}
          onClick={() => run("open_vote", { purpose: "passage", hours: 24 })}
        >
          Open passage vote
        </button>
      ) : null}

      {(isSpeaker || isAdmin) && status === "returned" ? (
        <button
          type="button"
          className="lo-btn lo-btn-primary"
          disabled={busy}
          onClick={() => run("open_vote", { purpose: "override", hours: 24 })}
        >
          Open override vote
        </button>
      ) : null}

      {isSitting && openVoteId && ["voting", "override_voting"].includes(status) ? (
        <div className="lo-agenda-actions">
          <button type="button" className="lo-btn lo-btn-primary" disabled={busy} onClick={() => run("cast_vote", { voteId: openVoteId, vote: "yes" })}>
            Vote yes
          </button>
          <button type="button" className="lo-btn lo-btn-ghost" disabled={busy} onClick={() => run("cast_vote", { voteId: openVoteId, vote: "no" })}>
            Vote no
          </button>
          <button type="button" className="lo-btn lo-btn-ghost" disabled={busy} onClick={() => run("cast_vote", { voteId: openVoteId, vote: "abstain" })}>
            Abstain
          </button>
        </div>
      ) : null}

      {isSitting && !openVoteId && ["voting", "override_voting"].includes(status) ? (
        <p className="lo-agenda-meta">No open vote  -  wait for the Speaker to open the floor.</p>
      ) : null}

      {memberLocked && ["voting", "override_voting"].includes(status) ? (
        <p className="lo-agenda-meta">You are not a sitting Assembly member, so you cannot cast a ballot.</p>
      ) : null}

      {isPresident && status === "passed_assembly" ? (
        <div className="lo-agenda-actions">
          <button type="button" className="lo-btn lo-btn-primary" disabled={busy} onClick={() => run("presidential_review", { decision: "sign" })}>
            Sign into law
          </button>
          <button type="button" className="lo-btn lo-btn-ghost" disabled={busy} onClick={() => run("presidential_review", { decision: "return", note: "Returned with objections" })}>
            Return with objections
          </button>
        </div>
      ) : null}

      {!isPresident && status === "passed_assembly" ? (
        <p className="lo-agenda-meta">Awaiting presidential signature or return. Only the sitting President may act.</p>
      ) : null}

      {canWhip && partyId && openVoteId ? (
        <div style={{ marginTop: 12 }}>
          <h3 style={{ fontSize: "0.8rem", marginBottom: 6 }}>Whip recommendation</h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
            <select value={whipRec} onChange={(e) => setWhipRec(e.target.value as typeof whipRec)}>
              <option value="yes">Yes</option>
              <option value="no">No</option>
              <option value="abstain">Abstain</option>
              <option value="free">Free vote</option>
            </select>
            <button
              type="button"
              className="lo-btn lo-btn-ghost"
              disabled={busy}
              onClick={() => run("whip", { voteId: openVoteId, partyId, recommendation: whipRec })}
            >
              Issue whip
            </button>
          </div>
        </div>
      ) : null}

      {isSitting ? (
        <div style={{ marginTop: 12 }}>
          <h3 style={{ fontSize: "0.8rem", marginBottom: 6 }}>Propose amendment</h3>
          <input
            className="lo-field"
            style={{ display: "block", width: "100%", marginBottom: 6 }}
            placeholder="Amendment title"
            value={amendTitle}
            onChange={(e) => setAmendTitle(e.target.value)}
          />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
            <select value={lever} onChange={(e) => setLever(e.target.value)}>
              {POLICY_LEVERS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.05"
              min={-1}
              max={1}
              value={delta}
              onChange={(e) => setDelta(Number(e.target.value))}
            />
          </div>
          <button
            type="button"
            className="lo-btn lo-btn-ghost"
            disabled={busy || !amendTitle.trim()}
            onClick={() =>
              run("propose_amendment", {
                title: amendTitle,
                provisionsDelta: [{ lever, delta }],
              })
            }
          >
            File amendment
          </button>
        </div>
      ) : null}

      {isSitting ? (
        <div style={{ marginTop: 12 }}>
          <h3 style={{ fontSize: "0.8rem", marginBottom: 6 }}>Debate</h3>
          <textarea
            value={debate}
            onChange={(e) => setDebate(e.target.value)}
            rows={3}
            style={{ width: "100%", marginBottom: 6 }}
            placeholder="Argue the bill…"
          />
          <button
            type="button"
            className="lo-btn lo-btn-ghost"
            disabled={busy || !debate.trim()}
            onClick={() => run("debate", { body: debate })}
          >
            Post argument
          </button>
        </div>
      ) : null}

      {!isSitting && !isSpeaker && !isPresident && !isAdmin ? (
        <p className="lo-agenda-meta" style={{ marginTop: 8 }}>
          You are not a sitting member  -  legislative mutations are unavailable.
        </p>
      ) : null}
    </div>
  );
}
