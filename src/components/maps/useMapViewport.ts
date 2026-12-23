"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_MAX_ZOOM,
  DEFAULT_MIN_ZOOM,
  IDENTITY_VIEWPORT,
  ZOOM_BUTTON_FACTOR,
  clientDeltaToViewBox,
  clientToViewBox,
  fitViewportToBounds,
  panViewport,
  wheelZoomFactor,
  zoomViewportAt,
  type MapBounds,
  type MapViewport,
} from "@/lib/maps/mapViewport";

export interface UseMapViewportOptions {
  width: number;
  height: number;
  enabled?: boolean;
  minZoom?: number;
  maxZoom?: number;
}

export interface FocusBoundsOptions {
  padding?: number;
  maxZoom?: number;
}

const DRAG_THRESHOLD_PX = 4;

/**
 * Shared zoom, pan, pinch and focus state for SVG maps. One implementation is
 * used by both RegionMapPaths and the Assembly roster map.
 */
export function useMapViewport({
  width,
  height,
  enabled = true,
  minZoom = DEFAULT_MIN_ZOOM,
  maxZoom = DEFAULT_MAX_ZOOM,
}: UseMapViewportOptions) {
  const options = useMemo(
    () => ({ width, height, minZoom, maxZoom }),
    [width, height, minZoom, maxZoom]
  );
  const [svgEl, setSvgEl] = useState<SVGSVGElement | null>(null);
  const svgRef = useCallback((node: SVGSVGElement | null) => setSvgEl(node), []);
  const [viewport, setViewport] = useState<MapViewport>(IDENTITY_VIEWPORT);
  const [dragging, setDragging] = useState(false);

  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);
  const pinchRef = useRef<{ distance: number; midX: number; midY: number } | null>(null);
  const suppressClickRef = useRef(false);

  const resetView = useCallback(() => {
    suppressClickRef.current = false;
    pointersRef.current.clear();
    dragRef.current = null;
    pinchRef.current = null;
    setDragging(false);
    setViewport(IDENTITY_VIEWPORT);
  }, []);

  useEffect(() => {
    if (!svgEl || !enabled) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svgEl.getBoundingClientRect();
      const anchor = clientToViewBox(event.clientX, event.clientY, rect, width, height);
      const factor = wheelZoomFactor(event.deltaY);
      if (factor === 1) return;
      setViewport((current) => zoomViewportAt(current, current.scale * factor, anchor, options));
    };
    svgEl.addEventListener("wheel", onWheel, { passive: false });
    return () => svgEl.removeEventListener("wheel", onWheel);
  }, [svgEl, enabled, width, height, options]);

  const zoomBy = useCallback(
    (factor: number) => {
      setViewport((current) =>
        zoomViewportAt(current, current.scale * factor, { x: width / 2, y: height / 2 }, options)
      );
    },
    [width, height, options]
  );
  const zoomIn = useCallback(() => zoomBy(ZOOM_BUTTON_FACTOR), [zoomBy]);
  const zoomOut = useCallback(() => zoomBy(1 / ZOOM_BUTTON_FACTOR), [zoomBy]);

  const focusBounds = useCallback(
    (bounds: MapBounds, focusOptions?: FocusBoundsOptions) => {
      setViewport(
        fitViewportToBounds(bounds, focusOptions?.padding ?? 36, {
          ...options,
          maxZoom: focusOptions?.maxZoom ?? options.maxZoom,
        })
      );
    },
    [options]
  );

  const onPointerDown = useCallback(
    (event: React.PointerEvent<SVGSVGElement>) => {
      if (!enabled) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointersRef.current.size === 1) {
        suppressClickRef.current = false;
        dragRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          lastX: event.clientX,
          lastY: event.clientY,
          moved: false,
        };
        pinchRef.current = null;
      } else if (pointersRef.current.size === 2) {
        const [a, b] = Array.from(pointersRef.current.values());
        pinchRef.current = {
          distance: Math.hypot(b.x - a.x, b.y - a.y),
          midX: (a.x + b.x) / 2,
          midY: (a.y + b.y) / 2,
        };
        // Capture only after a gesture starts so a plain click still reaches SVG shapes.
        for (const pointerId of pointersRef.current.keys()) {
          try {
            event.currentTarget.setPointerCapture(pointerId);
          } catch {
            // Synthetic pointers in tests and older engines may not support capture.
          }
        }
        suppressClickRef.current = true;
        if (dragRef.current) dragRef.current.moved = true;
        setDragging(true);
      }
    },
    [enabled]
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<SVGSVGElement>) => {
      if (!enabled) return;
      if (!pointersRef.current.has(event.pointerId)) return;
      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const rect = event.currentTarget.getBoundingClientRect();
      if (pointersRef.current.size >= 2) {
        const [a, b] = Array.from(pointersRef.current.values());
        const distance = Math.hypot(b.x - a.x, b.y - a.y);
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const previous = pinchRef.current;
        if (previous && previous.distance > 0) {
          const factor = distance / previous.distance;
          const anchor = clientToViewBox(midX, midY, rect, width, height);
          const delta = clientDeltaToViewBox(
            midX - previous.midX,
            midY - previous.midY,
            rect,
            width,
            height
          );
          setViewport((current) => {
            let next = zoomViewportAt(current, current.scale * factor, anchor, options);
            if (delta.x !== 0 || delta.y !== 0) {
              next = panViewport(next, delta.x, delta.y, options);
            }
            return next;
          });
        }
        pinchRef.current = { distance, midX, midY };
        suppressClickRef.current = true;
        return;
      }
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (!drag.moved) {
        const travelled = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
        if (travelled < DRAG_THRESHOLD_PX) return;
        drag.moved = true;
        suppressClickRef.current = true;
        setDragging(true);
        // Capture only once a drag is recognized; capturing on pointerdown
        // retargets the click event away from the shape under the pointer.
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic pointers in tests and older engines may not support capture.
        }
      }
      const delta = clientDeltaToViewBox(
        event.clientX - drag.lastX,
        event.clientY - drag.lastY,
        rect,
        width,
        height
      );
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
      if (delta.x !== 0 || delta.y !== 0) {
        setViewport((current) => panViewport(current, delta.x, delta.y, options));
      }
    },
    [enabled, width, height, options]
  );

  const endPointer = useCallback(
    (event: React.PointerEvent<SVGSVGElement>) => {
      if (!enabled) return;
      if (!pointersRef.current.has(event.pointerId)) return;
      pointersRef.current.delete(event.pointerId);
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore pointers that were never captured.
      }
      if (pointersRef.current.size === 0) {
        if (dragRef.current?.moved) suppressClickRef.current = true;
        dragRef.current = null;
        pinchRef.current = null;
        setDragging(false);
      } else if (pointersRef.current.size === 1) {
        const [pointerId, position] = Array.from(pointersRef.current.entries())[0];
        dragRef.current = {
          pointerId,
          startX: position.x,
          startY: position.y,
          lastX: position.x,
          lastY: position.y,
          moved: true,
        };
        pinchRef.current = null;
        suppressClickRef.current = true;
      } else {
        pinchRef.current = null;
      }
    },
    [enabled]
  );

  /** True when the click that just fired ended a pan or pinch gesture. */
  const wasDrag = useCallback(() => suppressClickRef.current, []);

  return {
    svgRef,
    viewport,
    scale: viewport.scale,
    dragging,
    resetView,
    zoomIn,
    zoomOut,
    focusBounds,
    wasDrag,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endPointer,
      onPointerCancel: endPointer,
    },
  };
}
