import { SectionLabel } from "@/components/ui";
import type { classifyConfidenceBand } from "@/lib/onePartyState/rulingPartyConfidence";
import { MAX_CONFIDENCE } from "@/lib/onePartyState/rulingPartyConfidence";

export type ConfidenceBand = ReturnType<typeof classifyConfidenceBand>;

function confidenceBandBadgeClasses(band: ConfidenceBand): string {
  switch (band) {
    case "secure":
      return "bg-success/15 text-success";
    case "stable":
      return "bg-primary/15 text-primary";
    case "watchful":
      return "bg-card-muted text-foreground";
    case "strained":
      return "bg-warning/15 text-warning";
    case "crisis":
      return "bg-error/15 text-error";
    case "critical":
      return "bg-error/30 text-error";
  }
}

function confidenceBandBarClasses(band: ConfidenceBand): string {
  switch (band) {
    case "secure":
      return "bg-success";
    case "stable":
      return "bg-primary";
    case "watchful":
      return "bg-foreground/40";
    case "strained":
      return "bg-warning";
    case "crisis":
    case "critical":
      return "bg-error";
  }
}

export interface ConfidencePanelData {
  confidence: number;
  band: ConfidenceBand;
  consequenceDescription: string;
  history: ReadonlyArray<{ turn: number; reason: string; delta: number }>;
}

export function ConfidencePanelCard({
  title,
  description,
  panel,
}: {
  title: string;
  description: string;
  panel: ConfidencePanelData;
}) {
  return (
    <div className="rounded-2xl border border-card-border bg-card p-6 shadow-card">
      <SectionLabel as="h3">{title}</SectionLabel>
      <p className="-mt-2 mb-4 text-body-sm text-muted">{description}</p>

      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <div className="text-display font-bold tabular-nums text-foreground">
            {panel.confidence}
            <span className="ml-1 text-body-sm font-normal text-muted">/ {MAX_CONFIDENCE}</span>
          </div>
        </div>
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-body-sm font-semibold uppercase tracking-wide ${confidenceBandBadgeClasses(panel.band)}`}
        >
          {panel.band}
        </span>
      </div>

      <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-card-muted ring-1 ring-card-border">
        <div
          className={`h-full transition-all ${confidenceBandBarClasses(panel.band)}`}
          style={{
            width: `${Math.max(0, Math.min(100, (panel.confidence / MAX_CONFIDENCE) * 100))}%`,
          }}
          aria-label={`Confidence ${panel.confidence} of ${MAX_CONFIDENCE}`}
        />
      </div>

      <p className="mb-4 text-body-sm text-muted leading-relaxed">{panel.consequenceDescription}</p>

      {panel.history.length > 0 && (
        <div className="border-t border-card-border pt-3">
          <p className="mb-2 text-body-sm font-medium text-muted">Recent drift</p>
          <ul className="space-y-1.5 text-body-sm">
            {panel.history.map((entry, idx) => (
              <li
                key={`${entry.turn}-${idx}`}
                className="flex items-baseline justify-between gap-3"
              >
                <span className="min-w-0 flex-1 truncate text-muted">{entry.reason}</span>
                <span
                  className={`shrink-0 tabular-nums font-semibold ${entry.delta >= 0 ? "text-success" : "text-error"}`}
                >
                  {entry.delta >= 0 ? "+" : ""}
                  {entry.delta}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
