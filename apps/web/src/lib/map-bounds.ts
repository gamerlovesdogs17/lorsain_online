export type PathBounds = { minX: number; minY: number; maxX: number; maxY: number };

/**
 * Approximate SVG path bounding box from path `d` numeric coordinates.
 * Sufficient for national fit and constituency focus; not a full SVG path parser.
 */
export function pathApproxBounds(d: string): PathBounds | null {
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

/** Union bounding box across many path `d` strings. */
export function unionPathBounds(paths: ReadonlyArray<{ d: string }>): PathBounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let any = false;
  for (const p of paths) {
    const b = pathApproxBounds(p.d);
    if (!b) continue;
    any = true;
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  if (!any) return null;
  return { minX, minY, maxX, maxY };
}

/**
 * Fit a viewBox around geometry with consistent proportional padding.
 * Optionally force a target aspect ratio by expanding the shorter axis so
 * maps stay centered inside fixed-aspect map frames.
 */
export function paddedViewBox(
  bounds: PathBounds,
  paddingRatio = 0.18,
  opts?: { aspectRatio?: number },
): string {
  let minX = bounds.minX;
  let minY = bounds.minY;
  let w = Math.max(1, bounds.maxX - bounds.minX);
  let h = Math.max(1, bounds.maxY - bounds.minY);

  const aspect = opts?.aspectRatio;
  if (aspect && aspect > 0) {
    const current = w / h;
    if (current > aspect) {
      const targetH = w / aspect;
      const grow = targetH - h;
      minY -= grow / 2;
      h = targetH;
    } else if (current < aspect) {
      const targetW = h * aspect;
      const grow = targetW - w;
      minX -= grow / 2;
      w = targetW;
    }
  }

  const padX = w * paddingRatio;
  const padY = h * paddingRatio;
  return `${minX - padX} ${minY - padY} ${w + padX * 2} ${h + padY * 2}`;
}

/** Geometry-fitted national viewBox for a path set. */
export function fittedNationalViewBox(
  paths: ReadonlyArray<{ d: string }>,
  paddingRatio = 0.08,
  aspectRatio = 1.35,
): string | null {
  const bounds = unionPathBounds(paths);
  if (!bounds) return null;
  return paddedViewBox(bounds, paddingRatio, { aspectRatio });
}
