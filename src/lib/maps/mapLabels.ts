import type { MapViewport } from "./mapViewport";

export interface MapLabelCandidate {
  id: string;
  /** Base-viewBox label anchor. */
  x: number;
  y: number;
  /** Base projected area in square px; compared against minArea at current zoom. */
  area: number;
  text: string;
  small?: boolean;
  /** Hovered, selected or keyboard-focused: shown regardless of density rules. */
  priority?: boolean;
  /** Lower ranks are placed first when priority labels collide (for example selection before hover). */
  priorityRank?: number;
}

export interface MapLabelLayoutOptions {
  viewport: MapViewport;
  /** Minimum on-screen area (square px) before a non-priority label is shown. */
  minArea?: number;
  baseFontSize?: number;
  smallFontSize?: number;
  /** Screen-pixel gap kept between labels. */
  padding?: number;
}

export interface MapLabelPlacement {
  id: string;
  text: string;
  /** Base-viewBox anchor. */
  x: number;
  y: number;
  /** On-screen font size in px; divide by viewport scale inside a scaled group. */
  fontSize: number;
  show: boolean;
}

const APPROX_CHAR_WIDTH = 0.58;

export function estimateLabelWidth(text: string, fontSize: number): number {
  return Math.max(1, text.length) * fontSize * APPROX_CHAR_WIDTH;
}

function overlaps(
  a: { x1: number; y1: number; x2: number; y2: number },
  b: { x1: number; y1: number; x2: number; y2: number }
): boolean {
  return !(a.x2 <= b.x1 || a.x1 >= b.x2 || a.y2 <= b.y1 || a.y1 >= b.y2);
}

/**
 * Decide which labels render without overlapping. Priority labels are placed
 * first by rank (selection, focus, then hover) and other labels follow
 * largest-first when they pass the zoom-dependent area threshold. A label is
 * shown only when it does not collide with an already placed label.
 */
export function layoutMapLabels(
  candidates: readonly MapLabelCandidate[],
  options: MapLabelLayoutOptions
): MapLabelPlacement[] {
  const { viewport, minArea = 0, baseFontSize = 10.5, smallFontSize = 7.5, padding = 2 } = options;
  const zoom = viewport.scale;
  const rank = (candidate: MapLabelCandidate): number => {
    if (typeof candidate.priorityRank === "number") return candidate.priorityRank;
    return candidate.priority ? 10 : Number.POSITIVE_INFINITY;
  };
  const ordered = candidates
    .map((candidate, index) => ({
      candidate,
      index,
      screenX: candidate.x * zoom + viewport.x,
      screenY: candidate.y * zoom + viewport.y,
    }))
    .sort(
      (a, b) =>
        rank(a.candidate) - rank(b.candidate) ||
        Number(Boolean(b.candidate.priority)) - Number(Boolean(a.candidate.priority)) ||
        b.candidate.area - a.candidate.area ||
        a.index - b.index
    );

  const placedRects: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const placements = new Map<string, MapLabelPlacement>();

  for (const { candidate, screenX, screenY } of ordered) {
    const fontSize = candidate.small ? smallFontSize : baseFontSize;
    const width = estimateLabelWidth(candidate.text, fontSize) + padding * 2;
    const height = fontSize + padding * 2;
    const rect = {
      x1: screenX - width / 2,
      y1: screenY - height / 2,
      x2: screenX + width / 2,
      y2: screenY + height / 2,
    };
    const priority = Boolean(candidate.priority);
    const passesArea = priority || candidate.area * zoom * zoom >= minArea;
    const collides = placedRects.some((other) => overlaps(rect, other));
    const show = passesArea && !collides;
    if (show) placedRects.push(rect);
    placements.set(candidate.id, {
      id: candidate.id,
      text: candidate.text,
      x: candidate.x,
      y: candidate.y,
      fontSize,
      show,
    });
  }

  return candidates.map((candidate) => placements.get(candidate.id)!);
}
