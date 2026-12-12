"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Recipient = { id: string; fullName: string; slug: string };

export function ComposeForm({ recipients }: { recipients: Recipient[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const res = await fetch("/api/messages/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipientPoliticianId: String(fd.get("recipientPoliticianId") ?? ""),
        subject: String(fd.get("subject") ?? "") || null,
        body: String(fd.get("body") ?? ""),
        channel: String(fd.get("channel") ?? "ic"),
      }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Send failed");
      return;
    }
    router.push("/messages");
    router.refresh();
  }

  return (
    <form className="lo-form" onSubmit={onSubmit}>
      <label className="lo-field">
        <span>To</span>
        <select name="recipientPoliticianId" required defaultValue="">
          <option value="" disabled>
            Select politician
          </option>
          {recipients.map((r) => (
            <option key={r.id} value={r.id}>
              {r.fullName}
            </option>
          ))}
        </select>
      </label>
      <label className="lo-field">
        <span>Channel</span>
        <select name="channel" defaultValue="ic">
          <option value="ic">In-character (political)</option>
          <option value="ooc">Out-of-character</option>
        </select>
      </label>
      <label className="lo-field">
        <span>Subject</span>
        <input name="subject" maxLength={120} />
      </label>
      <label className="lo-field">
        <span>Message</span>
        <textarea name="body" required rows={6} maxLength={4000} />
      </label>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="lo-btn lo-btn-primary" disabled={pending}>
        {pending ? "Sending…" : "Send"}
      </button>
    </form>
  );
}
