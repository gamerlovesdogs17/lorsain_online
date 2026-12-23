import Link from "next/link";

export interface GettingStartedStep {
  id: string;
  title: string;
  body: string;
  link: string;
  done: boolean;
  optional?: boolean;
}

/**
 * Compact getting-started card for the player dashboard.
 *
 * New characters land on /player immediately after creation, so this surface
 * must show the canonical onboarding steps without depending on analytics
 * consent or a feature-flag assignment. The full checklist with the reward
 * claim lives on the profile page.
 */
export function GettingStartedCard({
  steps,
  completedCount,
  total,
}: {
  steps: GettingStartedStep[];
  completedCount: number;
  total: number;
}) {
  const pct = total > 0 ? Math.round((completedCount / total) * 100) : 0;
  return (
    <section className="lr-card lr-card-pad" aria-labelledby="getting-started-heading">
      <div className="lr-row flex-wrap items-start gap-3">
        <div>
          <p className="lr-kicker">Getting started</p>
          <h2 id="getting-started-heading" className="lr-section-title mt-1">
            Your first steps in Terena
          </h2>
          <p className="lr-meta mt-1">
            {completedCount} of {total} required steps done. Follow a step to learn how political
            action works. The full checklist and completion reward are on your profile.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="tabular text-sm font-semibold text-[var(--lr-muted)]">{pct}%</span>
          <Link href="/profile" className="lr-btn lr-btn-sm">
            Full checklist
          </Link>
        </div>
      </div>
      <div
        className="lr-bar-track mt-3"
        role="progressbar"
        aria-label="Getting started progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="lr-bar-fill" style={{ width: `${pct}%` }} />
      </div>
      <ol className="mt-4 grid gap-2 md:grid-cols-2">
        {steps.map((step) => (
          <li
            key={step.id}
            className="flex items-start justify-between gap-3 rounded-lg border border-[var(--lr-card-border)] px-3 py-2"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-xs ${
                    step.done
                      ? "border-[var(--lr-accent)] bg-[var(--lr-accent)] text-white"
                      : "border-[var(--lr-card-border)] text-[var(--lr-muted)]"
                  }`}
                >
                  {step.done ? "✓" : ""}
                </span>
                <span className="text-sm font-medium">{step.title}</span>
                {step.done ? <span className="sr-only">(completed)</span> : null}
                {step.optional ? (
                  <span className="text-xs text-[var(--lr-muted)]">optional</span>
                ) : null}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--lr-muted)]">{step.body}</p>
            </div>
            {step.done ? (
              <span className="shrink-0 text-xs text-[var(--lr-muted)]">Done</span>
            ) : (
              <Link
                href={step.link}
                className="lr-link shrink-0 text-xs font-semibold"
                aria-label={`Open step: ${step.title}`}
              >
                Open
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
