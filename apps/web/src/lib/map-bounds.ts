/**
 * Approximate SVG path bounding box from path `d` numeric coordinates.
 * Sufficient for constituency focus viewBox; not a full SVG path parser.
 */
export function pathApproxBounds(d: string): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const nums = d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
  if (!nums || nums.length < 4) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = Number(nums[i]);
    const y = Number(nums[i + 1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return { minX, minY, maxX, maxY };
}

export function paddedViewBox(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  paddingRatio = 0.18,
): string {
  const w = Math.max(1, bounds.maxX - bounds.minX);
  const h = Math.max(1, bounds.maxY - bounds.minY);
  const padX = w * paddingRatio;
  const padY = h * paddingRatio;
  const x = bounds.minX - padX;
  const y = bounds.minY - padY;
  return `${x} ${y} ${w + padX * 2} ${h + padY * 2}`;
}
