"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PoliticianPicker, type PickedPolitician } from "@/components/politicians/PoliticianPicker";

type Props = {
  excludeId: string;
  initialRecipient?: PickedPolitician | null;
};

export function ComposeForm({ excludeId, initialRecipient = null }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [selected, setSelected] = useState<PickedPolitician[]>(
    initialRecipient ? [initialRecipient] : [],
  );

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const recipient = selected[0];
    if (!recipient) {
      setPending(false);
      setError("Choose a recipient");
      return;
    }
    const fd = new FormData(e.currentTarget);
    const res = await fetch("/api/messages/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipientPoliticianId: recipient.id,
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
      <div className="lo-field">
        <span>To</span>
        <PoliticianPicker
          selected={selected}
          onChange={(next) => setSelected(next.slice(-1))}
          excludeIds={[excludeId]}
          max={1}
        />
      </div>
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
      <button type="submit" className="lo-btn lo-btn-primary" disabled={pending || selected.length === 0}>
        {pending ? "Sending…" : "Send"}
      </button>
    </form>
  );
}
