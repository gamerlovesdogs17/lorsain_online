/**
 * Agenda row with urgency stripe — adapted from AHD DueSoonBody
 * (`src/components/sidebarWidgets/bodies/DueSoonBody.tsx` @ 10b65b6c).
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 *
 * Styling uses Lorsain design tokens (navy/steel/gold Concept B), not AHD theme vars.
 */
import Link from "next/link";

export type AgendaUrgency = "now" | "soon" | "later";

export type AgendaDueItemProps = {
  kind: string;
  title: string;
  detail: string;
  href?: string;
  urgency?: AgendaUrgency;
};

export function agendaUrgencyFromFlags(urgent?: boolean): AgendaUrgency {
  return urgent ? "now" : "later";
}

export function AgendaDueItem({
  kind,
  title,
  detail,
  href,
  urgency = "later",
}: AgendaDueItemProps) {
  return (
    <li className={urgency === "now" ? "lo-agenda-item is-urgent" : "lo-agenda-item"}>
      <span
        aria-hidden="true"
        className={`lo-agenda-urgency-stripe is-${urgency}`}
      />
      <span className="lo-agenda-kind">{kind}</span>
      {href ? (
        <Link href={href} className="lo-agenda-title">
          {title}
        </Link>
      ) : (
        <span className="lo-agenda-title">{title}</span>
      )}
      <span className="lo-agenda-detail">{detail}</span>
    </li>
  );
}
