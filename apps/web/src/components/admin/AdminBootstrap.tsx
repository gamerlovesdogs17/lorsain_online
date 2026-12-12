"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AdminBootstrap() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function claim() {
    setPending(true);
    setError(null);
    const res = await fetch("/api/admin/bootstrap", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Bootstrap failed");
      return;
    }
    router.refresh();
  }

  return (
    <div className="lo-card" style={{ maxWidth: 480 }}>
      <p style={{ margin: "0 0 12px", fontSize: "0.9rem" }}>
        This signed-in username matches <code>ADMIN_BOOTSTRAP_USERNAME</code>. Claim the admin role
        for this account only. A shared password cannot grant admin.
      </p>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="button" className="lo-btn lo-btn-primary" disabled={pending} onClick={() => void claim()}>
        {pending ? "Claiming…" : "Claim admin role"}
      </button>
    </div>
  );
}
