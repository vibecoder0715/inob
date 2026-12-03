import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { HOME_PLACEMENT, ZOOM_MAX, ZOOM_MIN, nearestTurn, placedSlot, trayShiftedSlot, zoomPlacement } from "../src/scene-controller.ts";
import { clampWindow } from "../src/float-window.ts";

const W = 1200, H = 800;

describe("placement", () => {
  it("home placement is the plain tray slot", () => {
    expect(placedSlot(W, H, { ...HOME_PLACEMENT })).toEqual(trayShiftedSlot(W, H, 0));
  });
  it("zooming keeps the focal point still and stays inside the zoom limits", () => {
    fc.assert(fc.property(
      fc.double({ min: 0.5, max: 2, noNaN: true }), fc.double({ min: 300, max: 900, noNaN: true }), fc.double({ min: 250, max: 550, noNaN: true }),
      (factor, fxp, fyp) => {
        const p = zoomPlacement({ ...HOME_PLACEMENT }, factor, W, H, { x: fxp, y: fyp });
        expect(p.z).toBeGreaterThanOrEqual(ZOOM_MIN);
        expect(p.z).toBeLessThanOrEqual(ZOOM_MAX);
        // the slot point that was under the focal point is still under it (when not clamped)
        const a = placedSlot(W, H, HOME_PLACEMENT), b = placedSlot(W, H, p);
        const u = (fxp - a.x) / a.w, v = (fyp - a.y) / a.h;
        expect(b.x + u * b.w).toBeCloseTo(fxp, 6);
        expect(b.y + v * b.h).toBeCloseTo(fyp, 6);
      }), { numRuns: 300 });
  });
  it("zoom in then out by the same factor returns home", () => {
    const f = { x: 700, y: 300 };
    const p = zoomPlacement(zoomPlacement({ ...HOME_PLACEMENT }, 1.6, W, H, f), 1 / 1.6, W, H, f);
    expect(p.z).toBeCloseTo(1);
    expect(p.fx).toBeCloseTo(0);
    expect(p.fy).toBeCloseTo(0);
  });
  it("ignores bad factors", () => {
    const p = { ...HOME_PLACEMENT };
    for (const f of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(zoomPlacement(p, f, W, H)).toBe(p);
  });
  it("nearestTurn never turns more than half a circle", () => {
    fc.assert(fc.property(fc.double({ min: -20, max: 20, noNaN: true }), fc.double({ min: -20, max: 20, noNaN: true }), (t, ref) => {
      const n = nearestTurn(t, ref);
      expect(Math.abs(n - ref)).toBeLessThanOrEqual(Math.PI + 1e-9);
      expect(Math.abs(Math.sin(n) - Math.sin(t))).toBeLessThan(1e-9);
    }), { numRuns: 300 });
  });
});

describe("clampWindow", () => {
  it("keeps the window inside the viewport", () => {
    expect(clampWindow(-50, -50, 300, 200, 1000, 700)).toEqual({ x: 8, y: 8 });
    expect(clampWindow(990, 690, 300, 200, 1000, 700)).toEqual({ x: 692, y: 492 });
    expect(clampWindow(100, 120, 300, 200, 1000, 700)).toEqual({ x: 100, y: 120 });
  });
});
