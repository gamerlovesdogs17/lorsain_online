import Link from "next/link";

type Props = {
  title?: string;
  reason: string;
  nextStepHref?: string | null;
  nextStepLabel?: string | null;
};

/** Consistent explanation when a political action cannot be taken. */
export function UnavailableAction({
  title = "Action unavailable",
  reason,
  nextStepHref = null,
  nextStepLabel = null,
}: Props) {
  return (
    <div className="lo-unavailable-action" role="status">
      <strong>{title}</strong>
      <p>{reason}</p>
      {nextStepHref && nextStepLabel ? (
        <p>
          <Link href={nextStepHref}>{nextStepLabel}</Link>
        </p>
      ) : null}
    </div>
  );
}
