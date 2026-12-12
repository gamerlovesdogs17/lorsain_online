import Link from "next/link";
import { desc } from "@lorsain/db/drizzle";
import { auditLog } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";

const TEMPLATES: Record<string, (payload: Record<string, unknown>) => string> = {
  "election.resolved": (p) =>
    `Election results recorded${p.title ? `: ${String(p.title)}` : ""}.`,
  "admin.staff_appointed": (p) =>
    `${String(p.username ?? "A player")} was appointed ${String(p.role ?? "staff")}.`,
  "admin.staff_revoked": (p) => `${String(p.username ?? "A staff member")} returned to player status.`,
  "admin.invite_created": () => "A registration invitation was issued.",
  "admin.world_paused": (p) =>
    `The political calendar was paused${p.reason ? ` (${String(p.reason)})` : ""}.`,
  "admin.world_resumed": (p) =>
    `The political calendar resumed${p.reason ? ` (${String(p.reason)})` : ""}.`,
  "admin.owner_bootstrap": (p) =>
    `Owner account established (${String(p.username ?? "owner")}).`,
  content_reported: () => "A content report was filed.",
  portrait_reported: () => "A portrait was reported for review.",
  "legislature.bill_introduced": (p) =>
    `Legislation introduced${p.title ? `: ${String(p.title)}` : ""}.`,
  "legislature.bill_enacted": (p) =>
    `Bill enacted${p.title ? `: ${String(p.title)}` : ""}.`,
  "executive.minister_appointed": (p) =>
    `Cabinet appointment${p.portfolio ? ` (${String(p.portfolio)})` : ""}.`,
  "party.leadership_changed": (p) =>
    `Party leadership change${p.party ? ` in ${String(p.party)}` : ""}.`,
  endorsement_created: () => "A public endorsement was recorded.",
  faction_joined: () => "A politician joined a party faction.",
  "constitution.amendment_enacted": (p) =>
    `Constitutional change recorded${p.title ? `: ${String(p.title)}` : ""}.`,
  "candidacy.filed": (p) =>
    `Candidacy filed${p.election ? ` for ${String(p.election)}` : ""}.`,
  statement_published: (p) =>
    `Political statement published${p.author ? ` by ${String(p.author)}` : ""}.`,
};

function headlineFor(eventType: string, payload: unknown): string | null {
  const fn = TEMPLATES[eventType];
  if (!fn) return null;
  const p =
    payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  return fn(p);
}

function formatWhen(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 16).replace("T", " ");
}

export async function PoliticalNewsFeed({ limit = 10 }: { limit?: number }) {
  const rows = await getDb()
    .select({
      id: auditLog.id,
      eventType: auditLog.eventType,
      payload: auditLog.payload,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .orderBy(desc(auditLog.createdAt))
    .limit(Math.max(limit * 4, 40));

  const items: { id: string; text: string; when: string }[] = [];
  for (const row of rows) {
    const text = headlineFor(row.eventType, row.payload);
    if (!text) continue;
    items.push({ id: String(row.id), text, when: formatWhen(row.createdAt) });
    if (items.length >= limit) break;
  }

  return (
    <section className="lo-card">
      <h2 style={{ fontSize: "1rem", marginBottom: 10 }}>Recent developments</h2>
      {items.length === 0 ? (
        <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          No recorded political developments yet.
        </p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {items.map((item) => (
            <li
              key={item.id}
              style={{
                padding: "8px 0",
                borderTop: "1px solid var(--color-border, rgba(0,0,0,0.08))",
                fontSize: "0.9rem",
              }}
            >
              <div>{item.text}</div>
              {item.when ? (
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                  Recorded {item.when} UTC
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <p style={{ margin: "12px 0 0", fontSize: "0.8rem" }}>
        Factual record only.{" "}
        <Link href="/assembly">Assembly</Link>
        {" · "}
        <Link href="/elections">Elections</Link>
        {" · "}
        <Link href="/history">History</Link>
        {" · "}
        <Link href="/messages">Statements</Link>
      </p>
    </section>
  );
}
