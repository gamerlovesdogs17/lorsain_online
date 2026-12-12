"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { GeographyHomePicker } from "@/components/maps/GeographyHomePicker";

export function RelocateHome({
  currentId,
  penaltyEnabled,
}: {
  currentId: string | null;
  options?: { id: string; name: string; province: string }[];
  penaltyEnabled?: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(currentId ?? "");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function relocate() {
    if (!value || value === currentId) return;
    const penaltyNote = penaltyEnabled
      ? " A temporary local support penalty will apply to your next contest in the new home constituency."
      : " No electoral support penalty will be applied under current world settings.";
    if (
      !window.confirm(
        `Relocate your political home? This does not move an Assembly seat, change active candidacies, or alter offices.${penaltyNote}`,
      )
    ) {
      return;
    }
    setPending(true);
    setMessage(null);
    const res = await fetch("/api/politicians/me/relocate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ homeConstituencyId: value }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setMessage(typeof data.error === "string" ? data.error : "Relocation failed");
      return;
    }
    setMessage(
      data.penaltyApplied
        ? "Home updated. A bounded local support penalty is active for your next contest there."
        : "Home constituency updated.",
    );
    router.refresh();
  }

  return (
    <div id="home" style={{ marginTop: 16 }}>
      <h3 style={{ fontSize: "0.95rem", margin: "0 0 8px" }}>Home constituency</h3>
      <p style={{ margin: "0 0 8px", fontSize: "0.82rem", color: "var(--color-text-muted)" }}>
        Relocation updates where your career is based. Sitting offices and open candidacies are
        preserved. Dual seats and eligibility bypasses are not created.
        {penaltyEnabled
          ? " World setting: temporary local support penalty is ON for the next contest in the new home."
          : " World setting: relocation penalty is OFF."}
      </p>
      <GeographyHomePicker value={value} onChange={setValue} excludeId={currentId} />
      <button
        type="button"
        className="lo-btn lo-btn-ghost lo-btn-compact"
        style={{ marginTop: 12 }}
        disabled={pending || !value || value === currentId}
        onClick={() => void relocate()}
      >
        {pending ? "Updating…" : "Confirm relocation"}
      </button>
      {message ? (
        <p style={{ margin: "8px 0 0", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>{message}</p>
      ) : null}
    </div>
  );
}
