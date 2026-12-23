"use client";

import { useState } from "react";
import Link from "next/link";
import { displayDomesticCurrencyText, formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import { modeLabel, type ProfileAction, type ProfileResponse } from "./profileShared";

export function MediaDeskPanel({
  data,
  busy,
  postAction,
}: {
  data: ProfileResponse;
  busy: boolean;
  postAction: ProfileAction;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [billId, setBillId] = useState("");
  const outlet = data.outletState;
  if (!outlet) return null;
  const editorialBillOptions = data.billOptions.filter((bill) => bill.relevant).slice(0, 8);

  return (
    <section className="lr-card lr-card-pad">
      <h2 className="lr-section-title">Newsroom</h2>
      <p className="lr-meta mt-1">
        {outlet.ownership} · {formatLorsainNumber(outlet.audienceSize)} readers · Credibility{" "}
        {formatLorsainNumber(outlet.credibility)} / 100 · Licence {modeLabel(outlet.licenseStatus)}
      </p>
      <p className="mt-1 text-xs text-[var(--lr-muted)]">
        Reach: {outlet.reach.join(", ") || "Nationwide"} · Reports per turn {outlet.reportsPerTurn}{" "}
        · Editorials this turn {outlet.editorialPostsThisTurn} of {outlet.allowedEditorialsThisTurn}{" "}
        · Editorial capacity {formatLorsainNumber(outlet.editorialCapacity)} / 100
      </p>

      {data.viewer?.isLeader ? (
        outlet.canPublishEditorial ? (
          <form
            className="mt-3 rounded border border-[var(--lr-divider)] p-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const ok = await postAction(
                {
                  action: "editorial",
                  title,
                  body,
                  billId: billId || undefined,
                },
                "Editorial published to the Chronicle."
              );
              if (ok) {
                setTitle("");
                setBody("");
                setBillId("");
              }
            }}
          >
            <h3 className="text-sm font-semibold">Publish an editorial</h3>
            <p className="mt-1 text-xs text-[var(--lr-muted)]">
              Editorials are labeled as the outlet&apos;s view, not factual reporting. Each costs 2
              actions, 25 editorial capacity and is limited per turn. Money cannot buy extra
              editorials.
            </p>
            <label className="mt-2 block text-xs text-[var(--lr-muted)]">
              Headline
              <input
                className="lr-input mt-1 w-full"
                value={title}
                minLength={5}
                maxLength={140}
                required
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="mt-2 block text-xs text-[var(--lr-muted)]">
              Editorial text
              <textarea
                className="lr-textarea mt-1 min-h-24 w-full"
                value={body}
                minLength={40}
                maxLength={1400}
                required
                onChange={(event) => setBody(event.target.value)}
              />
            </label>
            {editorialBillOptions.length > 0 ? (
              <label className="mt-2 block text-xs text-[var(--lr-muted)]">
                Respond to a recorded bill (optional)
                <select
                  className="lr-select mt-1 w-full"
                  value={billId}
                  onChange={(event) => setBillId(event.target.value)}
                >
                  <option value="">No specific bill</option>
                  {editorialBillOptions.map((bill) => (
                    <option key={bill.id} value={bill.id}>
                      {displayDomesticCurrencyText(bill.title, "TER")}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button
              type="submit"
              className="lr-btn lr-btn-primary lr-btn-sm mt-2"
              disabled={busy || title.trim().length < 5 || body.trim().length < 40}
            >
              Publish editorial (2 actions)
            </button>
          </form>
        ) : (
          <p className="mt-3 text-xs text-[var(--lr-muted)]">
            {outlet.blockedReason ??
              "An editorial can be published when the outlet is active, you lead it, newsroom capacity is at least 25 and the per-turn editorial limit is not reached."}
          </p>
        )
      ) : null}

      {!data.viewer?.isLeader ? (
        <p className="mt-3 text-xs text-[var(--lr-muted)]">
          Only the outlet&apos;s designated leader can publish editorials. Reporting is produced
          from persisted simulation records each turn.
        </p>
      ) : null}

      {data.mediaPosts.length > 0 ? (
        <div className="mt-4 border-t border-[var(--lr-divider)] pt-3">
          <p className="lr-label">Recent published work</p>
          <div className="mt-2 divide-y divide-[var(--lr-divider)]">
            {data.mediaPosts.slice(0, 10).map((post) => (
              <article key={post.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`lr-status ${post.newsKind === "editorial" ? "lr-status-warning" : "lr-status-accent"}`}
                  >
                    {post.newsKind === "editorial" ? "Editorial" : "Report"}
                  </span>
                  {post.turn ? (
                    <span className="text-xs text-[var(--lr-muted)]">Turn {post.turn}</span>
                  ) : null}
                </div>
                <h3 className="mt-1.5 text-base font-semibold leading-snug">
                  <Link href={`/news/${post.id}`} className="hover:text-[var(--lr-accent-ink)]">
                    {post.title}
                  </Link>
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[var(--lr-muted)]">
                  {post.content}
                </p>
              </article>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
