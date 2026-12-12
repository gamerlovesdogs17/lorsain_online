import { formatElectionStage } from "@/lib/format-display";

const DEFAULT_STAGES = ["filing", "campaign", "voting", "resolved"] as const;

type Props = {
  status: string;
  stages?: readonly string[];
  label?: string;
};

export function ElectionStageTrack({
  status,
  stages = DEFAULT_STAGES,
  label = "Election stage",
}: Props) {
  const current = status.trim().toLowerCase();
  const activeIdx = Math.max(
    0,
    stages.findIndex((s) => s === current),
  );

  return (
    <div className="lo-stage-track" aria-label={label}>
      {stages.map((step, idx) => (
        <div
          key={step}
          className={
            idx < activeIdx
              ? "lo-stage-step is-done"
              : idx === activeIdx
                ? "lo-stage-step is-active"
                : "lo-stage-step"
          }
        >
          <span className="lo-stage-step-label">{formatElectionStage(step)}</span>
        </div>
      ))}
    </div>
  );
}
