"use client";

import { useState } from "react";

type SearchHit = {
  id: string;
  fullName: string;
  slug: string;
  isNpc: boolean;
  homeConstituencyId: string | null;
  username: string | null;
  partyShort: string | null;
};

type Snapshot = {
  politician: {
    id: string;
    fullName: string;
    slug: string;
    isNpc: boolean;
    homeConstituencyId: string | null;
  };
  account: { accountId: string; username: string } | null;
  membership: {
    partyId: string;
    partyName: string;
    partyShort: string;
    role: string;
  } | null;
  assemblySeats: Array<{
    seatId: string;
    constituencyId: string;
    seatIndex: number;
  }>;
  constitutionalOffices: Array<{ officeType: string; officeName: string }>;
  cabinet: Array<{ appointmentId: string; portfolioId: string; portfolioName: string }>;
  portfolios: Array<{ id: string; name: string }>;
};

export function AdminOfficeManager() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [vacantSeats, setVacantSeats] = useState<
    Array<{ seatId: string; constituencyId: string; seatIndex: number }>
  >([]);
  const [kind, setKind] = useState<
    "assembly_seat" | "president" | "assembly_speaker" | "cabinet" | "party_role"
  >("cabinet");
  const [seatId, setSeatId] = useState("");
  const [portfolioId, setPortfolioId] = useState("");
  const [partyRole, setPartyRole] = useState<"leader" | "deputy" | "whip" | "spokesperson" | "member">(
    "member",
  );
  const [reason, setReason] = useState("");
  const [overrideIncompatibility, setOverrideIncompatibility] = useState(false);
  const [confirmDisplace, setConfirmDisplace] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runSearch() {
    setError(null);
    const res = await fetch(`/api/admin/offices/search?q=${encodeURIComponent(q)}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Search failed");
      return;
    }
    setHits(data.results ?? []);
  }

  async function loadPolitician(id: string) {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/admin/offices/politician/${id}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Load failed");
      return;
    }
    setSnapshot(data.snapshot);
    setVacantSeats(data.vacantSeats ?? []);
    setPortfolioId(data.snapshot?.portfolios?.[0]?.id ?? "");
    setSeatId(data.vacantSeats?.[0]?.seatId ?? data.snapshot?.assemblySeats?.[0]?.seatId ?? "");
    setConfirmDisplace(false);
  }

  async function assign() {
    if (!snapshot) return;
    setPending(true);
    setError(null);
    setMessage(null);
    const body: Record<string, unknown> = {
      kind,
      politicianId: snapshot.politician.id,
      reason,
      confirmDisplace: true,
      overrideIncompatibility,
    };
    if (kind === "assembly_seat") body.seatId = seatId;
    if (kind === "cabinet") body.portfolioId = portfolioId;
    if (kind === "party_role") {
      body.partyId = snapshot.membership?.partyId;
      body.role = partyRole;
    }
    const res = await fetch("/api/admin/offices/assign", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Assign failed");
      return;
    }
    setMessage(
      `Assigned. Displaced: ${
        Array.isArray(data.displaced) && data.displaced.length
          ? data.displaced.map((d: { detail: string }) => d.detail).join("; ")
          : "none"
      }`,
    );
    await loadPolitician(snapshot.politician.id);
  }

  async function removeCurrent(kindRemove: "assembly_seat" | "cabinet" | "president" | "assembly_speaker") {
    if (!snapshot) return;
    setPending(true);
    setError(null);
    const body: Record<string, unknown> = {
      kind: kindRemove,
      politicianId: snapshot.politician.id,
      reason: reason || "Admin removal",
      confirmDisplace: true,
    };
    if (kindRemove === "assembly_seat") body.seatId = seatId || snapshot.assemblySeats[0]?.seatId;
    if (kindRemove === "cabinet") body.portfolioId = portfolioId || snapshot.cabinet[0]?.portfolioId;
    const res = await fetch("/api/admin/offices/remove", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Remove failed");
      return;
    }
    setMessage("Removed.");
    await loadPolitician(snapshot.politician.id);
  }

  return (
    <div className="lo-card">
      <h2 style={{ marginTop: 0 }}>Political office management</h2>
      <p className="lo-muted">
        Correct in-game offices for politicians (Assembly, Presidency, Speaker, cabinet, party roles).
        Does not change account authorization. Home constituency is never relocated by seat
        assignment. Requires explicit confirmation.
      </p>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <input
          className="lo-input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, account, party, constituency…"
          style={{ minWidth: 240, flex: 1 }}
        />
        <button type="button" className="lo-btn lo-btn-primary" onClick={() => void runSearch()}>
          Search
        </button>
      </div>

      {hits.length > 0 ? (
        <ul className="lo-rel-list" style={{ marginBottom: 16 }}>
          {hits.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                className="lo-btn lo-btn-ghost"
                onClick={() => void loadPolitician(h.id)}
              >
                {h.fullName}
                {h.partyShort ? ` · ${h.partyShort}` : ""}
                {h.username ? ` · @${h.username}` : h.isNpc ? " · NPC" : ""}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {snapshot ? (
        <div style={{ display: "grid", gap: 12 }}>
          <div>
            <strong>{snapshot.politician.fullName}</strong>
            <span className="lo-muted">
              {" "}
              · {snapshot.politician.slug}
              {snapshot.account ? ` · @${snapshot.account.username}` : " · no account"}
              {snapshot.membership
                ? ` · ${snapshot.membership.partyShort} (${snapshot.membership.role})`
                : " · independent / unaffiliated"}
              {snapshot.politician.homeConstituencyId
                ? ` · home ${snapshot.politician.homeConstituencyId}`
                : ""}
            </span>
          </div>

          <div className="lo-muted" style={{ fontSize: "0.85rem" }}>
            <div>
              Offices:{" "}
              {snapshot.constitutionalOffices.map((o) => o.officeName).join(", ") || "none"}
            </div>
            <div>
              Cabinet:{" "}
              {snapshot.cabinet.map((c) => c.portfolioName).join(", ") || "none"}
            </div>
            <div>
              Assembly seats:{" "}
              {snapshot.assemblySeats.map((s) => s.seatId).join(", ") || "none"}
            </div>
          </div>

          <label>
            Assignment type
            <select
              className="lo-input"
              value={kind}
              onChange={(e) => setKind(e.target.value as typeof kind)}
            >
              <option value="cabinet">Cabinet portfolio</option>
              <option value="assembly_seat">Assembly seat</option>
              <option value="president">Presidency</option>
              <option value="assembly_speaker">Assembly Speaker</option>
              <option value="party_role">Party leadership role</option>
            </select>
          </label>

          {kind === "cabinet" ? (
            <label>
              Portfolio
              <select
                className="lo-input"
                value={portfolioId}
                onChange={(e) => setPortfolioId(e.target.value)}
              >
                {snapshot.portfolios.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {kind === "assembly_seat" ? (
            <label>
              Seat (vacant near home listed first)
              <select className="lo-input" value={seatId} onChange={(e) => setSeatId(e.target.value)}>
                {[...snapshot.assemblySeats.map((s) => ({
                  seatId: s.seatId,
                  constituencyId: s.constituencyId,
                  seatIndex: s.seatIndex,
                })), ...vacantSeats].map((s) => (
                  <option key={s.seatId} value={s.seatId}>
                    {s.seatId} ({s.constituencyId})
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {kind === "party_role" ? (
            <label>
              Role
              <select
                className="lo-input"
                value={partyRole}
                onChange={(e) => setPartyRole(e.target.value as typeof partyRole)}
              >
                {["leader", "deputy", "whip", "spokesperson", "member"].map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <label>
            Reason (audit log)
            <input
              className="lo-input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Prelaunch correction of vacant Environment seat"
            />
          </label>

          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              type="checkbox"
              checked={confirmDisplace}
              onChange={(e) => setConfirmDisplace(e.target.checked)}
            />
            I understand this may displace existing officeholders
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              type="checkbox"
              checked={overrideIncompatibility}
              onChange={(e) => setOverrideIncompatibility(e.target.checked)}
            />
            Override President/minister incompatibility (explicit)
          </label>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="lo-btn lo-btn-primary"
              disabled={pending || !confirmDisplace || reason.trim().length < 3}
              onClick={() => void assign()}
            >
              Assign office
            </button>
            {kind !== "party_role" ? (
              <button
                type="button"
                className="lo-btn lo-btn-ghost"
                disabled={pending || !confirmDisplace}
                onClick={() => void removeCurrent(kind)}
              >
                Remove selected kind
              </button>
            ) : (
              <span className="lo-muted">Demote party roles by assigning role “member”.</span>
            )}
          </div>
        </div>
      ) : null}

      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="lo-muted" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
