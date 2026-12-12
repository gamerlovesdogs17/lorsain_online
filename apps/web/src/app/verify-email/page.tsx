"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { GameShell } from "@/components/shell/GameShell";

function VerifyInner() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token") ?? "";
  const [status, setStatus] = useState<"pending" | "ok" | "error">("pending");
  const [message, setMessage] = useState("Verifying…");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Missing verification token.");
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (cancelled) return;
      if (!res.ok) {
        setStatus("error");
        setMessage("Invalid or expired verification link.");
        return;
      }
      setStatus("ok");
      setMessage("Email verified. Redirecting…");
      setTimeout(() => router.push("/agenda"), 1200);
    })();
    return () => {
      cancelled = true;
    };
  }, [token, router]);

  return (
    <GameShell>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Account</p>
        <h1>Email verification</h1>
      </div>
      <div className="lo-card" style={{ maxWidth: 420 }}>
        <p role="status" style={{ margin: 0, color: status === "error" ? "var(--color-danger)" : "var(--color-text-muted)" }}>
          {message}
        </p>
      </div>
    </GameShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<GameShell><p>Loading…</p></GameShell>}>
      <VerifyInner />
    </Suspense>
  );
}
