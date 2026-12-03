import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { nearestTurn } from "../src/scene-controller.ts";
import { HOME_PLACEMENT, ZOOM_MIN, bodyRect, fitPlacement, keepInside, maxFitZoom, safeRect, slotFor, spotBeside, zoomAround, type Placement } from "../src/stage-fit.ts";
import { clampWindow } from "../src/float-window.ts";

// PC landscape, phone portrait, phone landscape, tablet
const SCREENS = [
  { w: 1400, h: 860, bottom: 80 }, { w: 390, h: 760, bottom: 70 }, { w: 760, h: 360, bottom: 60 }, { w: 820, h: 1180, bottom: 80 },
];
const inside = (r: { x: number; y: number; w: number; h: number }, s: { x: number; y: number; w: number; h: number }) =>
  r.x >= s.x - 1e-6 && r.y >= s.y - 1e-6 && r.x + r.w <= s.x + s.w + 1e-6 && r.y + r.h <= s.y + s.h + 1e-6;
const placement = fc.record({ z: fc.double({ min: -5, max: 20, noNaN: true }), fx: fc.double({ min: -5, max: 5, noNaN: true }), fy: fc.double({ min: -5, max: 5, noNaN: true }) });

describe("stage fit: his whole body stays on screen", () => {
  it("any placement, once fitted, keeps the body (with raised hands) inside the safe area on every screen", () => {
    fc.assert(fc.property(fc.constantFrom(...SCREENS), placement, (sc, p) => {
      const safe = safeRect(sc.w, sc.h, { top: 10, right: 10, bottom: sc.bottom, left: 10 });
      const f = fitPlacement(p, safe);
      expect(inside(bodyRect(f, safe), safe)).toBe(true);
      expect(fitPlacement(f, safe)).toEqual(f);                       // idempotent
    }), { numRuns: 400 });
  });
  it("zooming in and out never pushes him off screen, and stays within the size limits", () => {
    fc.assert(fc.property(fc.constantFrom(...SCREENS), fc.array(fc.double({ min: 0.2, max: 5, noNaN: true }), { maxLength: 12 }),
      fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (sc, factors, u, v) => {
        const safe = safeRect(sc.w, sc.h, { top: 10, right: 10, bottom: sc.bottom, left: 10 });
        let p: Placement = fitPlacement({ ...HOME_PLACEMENT }, safe);
        for (const f of factors) {
          p = zoomAround(p, f, safe, { x: u * sc.w, y: v * sc.h });
          expect(p.z).toBeGreaterThanOrEqual(ZOOM_MIN - 1e-9);
          expect(p.z).toBeLessThanOrEqual(maxFitZoom(safe) + 1e-9);
          expect(inside(bodyRect(p, safe), safe)).toBe(true);
        }
      }), { numRuns: 300 });
  });
  it("the slot draws the body box: feet just above the box bottom, body 85% of the slot height", () => {
    const safe = safeRect(1400, 860, { top: 10, right: 10, bottom: 80, left: 10 });
    const p = fitPlacement({ z: 1.3, fx: 0.1, fy: -0.05 }, safe);
    const s = slotFor(p, safe), b = bodyRect(p, safe);
    expect(s.y + 0.95 * s.h + 0.02 * 0.85 * s.h).toBeCloseTo(b.y + b.h, 6);
    expect(0.85 * s.h * (1 + 0.14)).toBeCloseTo(b.h, 6);
  });
  it("ignores bad zoom factors", () => {
    const safe = safeRect(1400, 860, { top: 10, right: 10, bottom: 80, left: 10 });
    const p = fitPlacement({ ...HOME_PLACEMENT }, safe);
    for (const f of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(zoomAround(p, f, safe)).toBe(p);
  });
  it("parts popped out from the list land beside him, on screen", () => {
    fc.assert(fc.property(fc.constantFrom(...SCREENS), fc.integer({ min: 0, max: 20 }), (sc, slot) => {
      const safe = safeRect(sc.w, sc.h, { top: 10, right: 10, bottom: sc.bottom, left: 10 });
      const body = bodyRect(fitPlacement({ ...HOME_PLACEMENT }, safe), safe);
      const p = spotBeside(body, slot, safe);
      expect(inside({ x: p.x - 25, y: p.y - 25, w: 50, h: 50 }, safe)).toBe(true);
    }), { numRuns: 200 });
    expect(keepInside({ x: -100, y: 5000 }, 40, 40, { x: 0, y: 0, w: 300, h: 300 })).toEqual({ x: 20, y: 280 });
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
