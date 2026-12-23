/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMapViewport } from "./useMapViewport";
import type { MapViewport } from "@/lib/maps/mapViewport";

afterEach(cleanup);

function Harness({ onShapeClick }: { onShapeClick: () => void }) {
  const map = useMapViewport({ width: 200, height: 200, enabled: true, minZoom: 1, maxZoom: 4 });
  return (
    <div>
      <svg
        ref={map.svgRef}
        data-testid="svg"
        width={200}
        height={200}
        {...map.handlers}
        onWheel={undefined}
      >
        <rect data-testid="shape" x={10} y={10} width={180} height={180} onClick={onShapeClick} />
      </svg>
      <output data-testid="view">{JSON.stringify(map.viewport)}</output>
    </div>
  );
}

function viewport(): MapViewport {
  return JSON.parse(screen.getByTestId("view").textContent ?? "{}") as MapViewport;
}

function mockPointerCapture(svg: Element) {
  const setPointerCapture = vi.fn();
  const releasePointerCapture = vi.fn();
  Object.defineProperty(svg, "setPointerCapture", {
    value: setPointerCapture,
    configurable: true,
  });
  Object.defineProperty(svg, "releasePointerCapture", {
    value: releasePointerCapture,
    configurable: true,
  });
  return { setPointerCapture, releasePointerCapture };
}

describe("useMapViewport interactions", () => {
  it("leaves a plain click uncaptured so SVG shapes receive it, and captures once a drag starts", () => {
    const onShapeClick = vi.fn();
    render(<Harness onShapeClick={onShapeClick} />);
    const svg = screen.getByTestId("svg");
    const shape = screen.getByTestId("shape");
    const { setPointerCapture } = mockPointerCapture(svg);

    fireEvent.pointerDown(shape, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      clientX: 20,
      clientY: 20,
    });
    expect(setPointerCapture).not.toHaveBeenCalled();
    fireEvent.pointerUp(svg, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.click(shape);
    expect(onShapeClick).toHaveBeenCalledTimes(1);
    expect(viewport()).toEqual({ scale: 1, x: 0, y: 0 });

    fireEvent.pointerDown(shape, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerMove(svg, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      clientX: 22,
      clientY: 20,
    });
    expect(setPointerCapture).not.toHaveBeenCalled();
    fireEvent.pointerMove(svg, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      clientX: 60,
      clientY: 20,
    });
    expect(setPointerCapture).toHaveBeenCalledWith(1);
    fireEvent.pointerUp(svg, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      clientX: 60,
      clientY: 20,
    });
    expect(onShapeClick).toHaveBeenCalledTimes(1);
  });

  it("supports wheel zoom and pinch touch zoom", async () => {
    render(<Harness onShapeClick={() => {}} />);
    const svg = screen.getByTestId("svg");
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 200,
      height: 200,
      right: 200,
      bottom: 200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const { setPointerCapture } = mockPointerCapture(svg);

    fireEvent.wheel(svg, { deltaY: -100, clientX: 100, clientY: 100 });
    await waitFor(() => expect(viewport().scale).toBeGreaterThan(1));
    const wheelScale = viewport().scale;
    fireEvent.wheel(svg, { deltaY: 100, clientX: 100, clientY: 100 });
    await waitFor(() => expect(viewport().scale).toBeLessThan(wheelScale));

    const beforePinch = viewport().scale;
    fireEvent.pointerDown(svg, { pointerId: 10, pointerType: "touch", clientX: 150, clientY: 100 });
    fireEvent.pointerDown(svg, { pointerId: 11, pointerType: "touch", clientX: 250, clientY: 100 });
    expect(setPointerCapture).toHaveBeenCalledWith(10);
    expect(setPointerCapture).toHaveBeenCalledWith(11);
    fireEvent.pointerMove(svg, { pointerId: 11, pointerType: "touch", clientX: 330, clientY: 100 });
    await waitFor(() => expect(viewport().scale).toBeGreaterThan(beforePinch));
    fireEvent.pointerUp(svg, { pointerId: 10, pointerType: "touch", clientX: 150, clientY: 100 });
    fireEvent.pointerUp(svg, { pointerId: 11, pointerType: "touch", clientX: 330, clientY: 100 });
  });
});
