"use client";

export function MapZoomControls({
  scale,
  minZoom = 1,
  maxZoom = 6,
  onZoomIn,
  onZoomOut,
  onReset,
}: {
  scale: number;
  minZoom?: number;
  maxZoom?: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
}) {
  const atMin = scale <= minZoom + 1e-6;
  const atMax = scale >= maxZoom - 1e-6;
  return (
    <div
      className="pointer-events-auto flex flex-col items-stretch gap-1 rounded-lg border border-[var(--lr-card-border)] bg-[var(--lr-card)]/95 p-1 text-[var(--lr-ink)] shadow-sm backdrop-blur-sm"
      role="group"
      aria-label="Map zoom controls"
    >
      <button
        type="button"
        className="flex h-7 w-9 items-center justify-center rounded-md text-base font-semibold leading-none transition-colors hover:bg-[var(--lr-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
        onClick={onZoomIn}
        disabled={atMax}
        aria-label="Zoom in"
        title="Zoom in"
      >
        +
      </button>
      <span
        className="min-w-9 text-center text-[0.68rem] font-medium tabular-nums text-[var(--lr-muted)]"
        aria-live="polite"
      >
        {Math.round(scale * 100)}%
      </span>
      <button
        type="button"
        className="flex h-7 w-9 items-center justify-center rounded-md text-base font-semibold leading-none transition-colors hover:bg-[var(--lr-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
        onClick={onZoomOut}
        disabled={atMin}
        aria-label="Zoom out"
        title="Zoom out"
      >
        −
      </button>
      <button
        type="button"
        className="rounded-md px-1 py-1 text-[0.68rem] font-medium transition-colors hover:bg-[var(--lr-surface-subtle)]"
        onClick={onReset}
        aria-label="Reset map view"
        title="Reset view"
      >
        Reset
      </button>
    </div>
  );
}
