"use client";

import { useState } from "react";
import type { ProfileAction } from "./profileShared";

export function LeaderTitleForm({
  busy,
  postAction,
}: {
  busy: boolean;
  postAction: ProfileAction;
}) {
  const [title, setTitle] = useState("");
  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        if (title.trim().length < 3) return;
        const ok = await postAction(
          { action: "set_leader_title", title: title.trim() },
          "Leader title updated."
        );
        if (ok) setTitle("");
      }}
    >
      <label className="min-w-[160px] flex-1 text-xs text-[var(--lr-muted)]">
        Leader title
        <input
          className="lr-input mt-1 w-full"
          value={title}
          minLength={3}
          maxLength={60}
          placeholder="Example: Chair, President, General Secretary"
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <button type="submit" className="lr-btn lr-btn-sm" disabled={busy || title.trim().length < 3}>
        Update
      </button>
    </form>
  );
}
