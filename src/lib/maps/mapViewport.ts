/**
 * Pure viewport math for interactive SVG maps. A viewport maps base viewBox
 * coordinates to screen coordinates as `x' = viewport.x + x * viewport.scale`.
 */
export type MapBounds = [[number, number], [number, number]];

export interface MapViewport {
  scale: number;
  x: number;
  y: number;
}

export interface MapViewportOptions {
  width: number;
  height: number;
  minZoom?: number;
  maxZoom?: number;
}

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const IDENTITY_VIEWPORT: MapViewport = { scale: 1, x: 0, y: 0 };
export const DEFAULT_MIN_ZOOM = 1;
export const DEFAULT_MAX_ZOOM = 6;
export const ZOOM_BUTTON_FACTOR = 1.6;
export const WHEEL_ZOOM_SENSITIVITY = 0.0015;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function zoomLimits(options: MapViewportOptions): { minZoom: number; maxZoom: number } {
  const minZoom = Math.max(0.25, options.minZoom ?? DEFAULT_MIN_ZOOM);
  const maxZoom = Math.max(minZoom, options.maxZoom ?? DEFAULT_MAX_ZOOM);
  return { minZoom, maxZoom };
}

/** Clamp zoom and keep the scaled map covering the whole viewBox. */
export function boundedViewport(view: MapViewport, options: MapViewportOptions): MapViewport {
  const { minZoom, maxZoom } = zoomLimits(options);
  const scale = clamp(Number.isFinite(view.scale) ? view.scale : 1, minZoom, maxZoom);
  const minX = options.width - options.width * scale;
  const minY = options.height - options.height * scale;
  return {
    scale,
    x: clamp(Number.isFinite(view.x) ? view.x : 0, minX, 0),
    y: clamp(Number.isFinite(view.y) ? view.y : 0, minY, 0),
  };
}

export function panViewport(
  view: MapViewport,
  dx: number,
  dy: number,
  options: MapViewportOptions
): MapViewport {
  return boundedViewport({ scale: view.scale, x: view.x + dx, y: view.y + dy }, options);
}

/** Zoom while keeping the base-viewBox point under `anchor` fixed on screen. */
export function zoomViewportAt(
  view: MapViewport,
  nextScale: number,
  anchor: { x: number; y: number },
  options: MapViewportOptions
): MapViewport {
  const { minZoom, maxZoom } = zoomLimits(options);
  const scale = clamp(nextScale, minZoom, maxZoom);
  if (Math.abs(scale - view.scale) < 1e-6) return boundedViewport(view, options);
  const ratio = scale / view.scale;
  return boundedViewport(
    {
      scale,
      x: anchor.x - (anchor.x - view.x) * ratio,
      y: anchor.y - (anchor.y - view.y) * ratio,
    },
    options
  );
}

export function wheelZoomFactor(deltaY: number): number {
  const clamped = clamp(Number.isFinite(deltaY) ? deltaY : 0, -600, 600);
  return Math.exp(-clamped * WHEEL_ZOOM_SENSITIVITY);
}

/** Fit a base-viewBox bounds box in the viewport with screen-pixel padding. */
export function fitViewportToBounds(
  bounds: MapBounds,
  padding: number,
  options: MapViewportOptions
): MapViewport {
  const { minZoom, maxZoom } = zoomLimits(options);
  const [[minX, minY], [maxX, maxY]] = bounds;
  const boundsWidth = Math.max(1, maxX - minX);
  const boundsHeight = Math.max(1, maxY - minY);
  const availableWidth = Math.max(1, options.width - Math.max(0, padding) * 2);
  const availableHeight = Math.max(1, options.height - Math.max(0, padding) * 2);
  const scale = clamp(
    Math.min(availableWidth / boundsWidth, availableHeight / boundsHeight),
    minZoom,
    maxZoom
  );
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  return boundedViewport(
    {
      scale,
      x: options.width / 2 - centerX * scale,
      y: options.height / 2 - centerY * scale,
    },
    options
  );
}

/**
 * Map a client point into base viewBox coordinates, accounting for the
 * letterboxing of SVG `preserveAspectRatio="xMidYMid meet"`.
 */
export function clientToViewBox(
  clientX: number,
  clientY: number,
  rect: RectLike,
  width: number,
  height: number
): { x: number; y: number } {
  const widthScale = rect.width > 0 ? rect.width / width : 1;
  const heightScale = rect.height > 0 ? rect.height / height : 1;
  const unit = Math.min(widthScale, heightScale) || 1;
  const offsetX = (rect.width - width * unit) / 2;
  const offsetY = (rect.height - height * unit) / 2;
  return {
    x: (clientX - rect.left - offsetX) / unit,
    y: (clientY - rect.top - offsetY) / unit,
  };
}

export function clientDeltaToViewBox(
  dx: number,
  dy: number,
  rect: RectLike,
  width: number,
  height: number
): { x: number; y: number } {
  const widthScale = rect.width > 0 ? rect.width / width : 1;
  const heightScale = rect.height > 0 ? rect.height / height : 1;
  const unit = Math.min(widthScale, heightScale) || 1;
  return { x: dx / unit, y: dy / unit };
}
