/**
 * Shared diverging colour scale for the Atlas economy layer.
 *
 * Index 100 is the reference baseline. Values from 92 to 100 move from orange
 * to yellow; values from 100 to 106 move from teal to dark green.
 */
export const ECONOMY_SCALE_MIN = 92;
export const ECONOMY_BASELINE = 100;
export const ECONOMY_SCALE_MAX = 106;

const UNAVAILABLE_COLOR = "var(--lr-surface-muted, #2b3035)";

export const ECONOMY_LEGEND_GRADIENT =
  "linear-gradient(90deg, hsl(18 68% 58%) 0%, hsl(45 68% 50%) 57%, hsl(160 46% 54%) 58%, hsl(164 58% 38%) 100%)";

export function economyColor(index: number | null | undefined): string {
  if (index == null || !Number.isFinite(index)) return UNAVAILABLE_COLOR;
  const clamped = Math.max(ECONOMY_SCALE_MIN, Math.min(ECONOMY_SCALE_MAX, index));
  if (clamped <= ECONOMY_BASELINE) {
    const ratio = (clamped - ECONOMY_SCALE_MIN) / (ECONOMY_BASELINE - ECONOMY_SCALE_MIN);
    return `hsl(${Math.round(18 + ratio * 27)} 68% ${Math.round(58 - ratio * 8)}%)`;
  }
  const ratio = (clamped - ECONOMY_BASELINE) / (ECONOMY_SCALE_MAX - ECONOMY_BASELINE);
  return `hsl(${Math.round(160 + ratio * 4)} ${Math.round(46 + ratio * 12)}% ${Math.round(54 - ratio * 16)}%)`;
}
