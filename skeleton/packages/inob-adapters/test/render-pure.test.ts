// Feature: inob-skeleton, Property 25: procedural transform is pure and self-restoring | Validates: Requirements 44.2, 44.5
// Feature: inob-skeleton, Property 26: gesture detector respects cooldown and is deterministic | Validates: Requirements 51.3, 51.4
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { proceduralTransform, IDENTITY, PROCEDURAL_DURATIONS, ProceduralPlayer } from "../src/render/procedural-animator.js";
import { layoutSlots, toPixels, toNormalized, boundsOf, trayPosition } from "../src/render/geometry.js";
import { frameSequence, frameAt, readFrames } from "../src/render/sprite-frames.js";
import { detectSwipes, DEFAULT_SWIPE, mapLandmark, type TrackPoint } from "../src/vision/gesture-detector.js";
import { rankVoice, resolveVoice, VOICE_PRESET_DEFS } from "../src/tts/voice-presets.js";
import { manifestModelPath } from "../src/render/render-adapter.js";

const ACTIONS = Object.keys(PROCEDURAL_DURATIONS);

describe("Property 25: procedural transform is pure and self-restoring", () => {
  it("same input same output; one-shots return IDENTITY at the end; reduced motion is smaller", () => {
    fc.assert(fc.property(fc.constantFrom(...ACTIONS), fc.double({ min: 0, max: 5000, noNaN: true }), (a, t) => {
      expect(proceduralTransform(a, t)).toEqual(proceduralTransform(a, t));
      if (a !== "idle-bob") expect(proceduralTransform(a, PROCEDURAL_DURATIONS[a]! + t)).toEqual(IDENTITY);
      const full = proceduralTransform(a, t);
      const reduced = proceduralTransform(a, t, true);
      const mag = (x: typeof full) => Math.abs(x.px) + Math.abs(x.py) + Math.abs(x.pz) + Math.abs(x.ry) + Math.abs(x.sx - 1) + Math.abs(x.sy - 1);
      expect(mag(reduced)).toBeLessThanOrEqual(mag(full) + 1e-12);
    }));
  });
  it("unknown actions and bad time are identity; the player stops one-shots", () => {
    expect(proceduralTransform("dance", 100)).toEqual(IDENTITY);
    expect(proceduralTransform("hop", Number.NaN)).toEqual(IDENTITY);
    const p = new ProceduralPlayer();
    p.play("hop");
    expect(p.update(0.2)?.py).toBeGreaterThan(0);
    p.update(0.3);
    expect(p.current).toBeNull();
  });
});

describe("stage geometry", () => {
  it("slots split the width and coordinates round trip", () => {
    const s = layoutSlots(3, { w: 1000, h: 500 });
    expect(s).toHaveLength(3);
    expect(s[0]!.x).toBeCloseTo(50);
    expect(s[2]!.x + s[2]!.w).toBeCloseTo(950);
    fc.assert(fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), fc.integer({ min: 1, max: 4000 }), fc.integer({ min: 1, max: 4000 }), (nx, ny, w, h) => {
      const p = toPixels(nx, ny, { w, h });
      const n = toNormalized(p.x, p.y, { w, h });
      expect(n.x).toBeCloseTo(nx, 9);
      expect(n.y).toBeCloseTo(ny, 9);
    }));
  });
  it("bounds clip to the stage and tray slots stack", () => {
    expect(boundsOf([{ x: -10, y: 10 }, { x: 50, y: 60 }], { w: 100, h: 100 })).toEqual({ x: 0, y: 10, w: 50, h: 50 });
    expect(boundsOf([{ x: 200, y: 200 }, { x: 300, y: 300 }], { w: 100, h: 100 })).toBeNull();
    const box = { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 2, z: 1 } };
    expect(trayPosition(box, 0).y).toBeGreaterThan(trayPosition(box, 1).y);
  });
});

describe("sprite frames", () => {
  const frames = readFrames({ frames: [0, 1, 2, 3].map((i) => ({ filename: `f${i}`, frame: { x: i, y: 0, w: 1, h: 1 }, duration: 100 })) });
  it("forward, reverse, pingpong sequences", () => {
    expect(frameSequence({ from: 0, to: 3, direction: "forward" })).toEqual([0, 1, 2, 3]);
    expect(frameSequence({ from: 0, to: 3, direction: "reverse" })).toEqual([3, 2, 1, 0]);
    expect(frameSequence({ from: 0, to: 3, direction: "pingpong" })).toEqual([0, 1, 2, 3, 2, 1]);
  });
  it("frameAt follows durations and loops", () => {
    const seq = [0, 1, 2];
    expect(frameAt(seq, frames, 150, false)).toEqual({ index: 1, done: false });
    expect(frameAt(seq, frames, 300, false)).toEqual({ index: 2, done: true });
    expect(frameAt(seq, frames, 350, true)).toEqual({ index: 0, done: false });
    expect(readFrames({ frames: { a: { frame: { x: 1, y: 2, w: 3, h: 4 } } } })[0]).toMatchObject({ name: "a", x: 1, duration: 100 });
  });
  it("manifestModelPath picks the model file", () => {
    expect(manifestModelPath({ model_type: "sprite", source_hashes: { "s.png": "", "s.json": "" } } as never)).toBe("s.json");
    expect(manifestModelPath({ model_type: "vrm", source_hashes: { "animations/a.vrma": "", "m.vrm": "" } } as never)).toBe("m.vrm");
  });
});

describe("Property 26: gesture detector respects cooldown and is deterministic", () => {
  const arbPoints = fc.array(fc.record({ x: fc.double({ min: 0, max: 1, noNaN: true }), y: fc.double({ min: 0, max: 1, noNaN: true }), dt: fc.integer({ min: 1, max: 60 }) }), { maxLength: 60 })
    .map((a) => { let t = 0; return a.map((p): TrackPoint => ({ x: p.x, y: p.y, t: (t += p.dt) })); });
  it("same points give the same swipes; swipes are at least cooldownMs apart and fast enough", () => {
    fc.assert(fc.property(arbPoints, (pts) => {
      const a = detectSwipes(pts);
      expect(detectSwipes(pts)).toEqual(a);
      for (let i = 1; i < a.length; i++) expect(a[i]!.ts - a[i - 1]!.ts).toBeGreaterThanOrEqual(DEFAULT_SWIPE.cooldownMs);
      for (const g of a) { expect(Math.hypot(g.dx, g.dy)).toBeGreaterThanOrEqual(DEFAULT_SWIPE.minDistance); expect(g.speed).toBeGreaterThanOrEqual(DEFAULT_SWIPE.minSpeed); }
    }));
  });
  it("a fast horizontal stroke is one swipe; a slow one is none", () => {
    const fast = Array.from({ length: 6 }, (_, i) => ({ x: 0.2 + i * 0.08, y: 0.5, t: i * 16 }));
    expect(detectSwipes(fast)).toHaveLength(1);
    const slow = Array.from({ length: 6 }, (_, i) => ({ x: 0.2 + i * 0.01, y: 0.5, t: i * 100 }));
    expect(detectSwipes(slow)).toHaveLength(0);
  });
  it("mapLandmark mirrors for a selfie view", () => {
    expect(mapLandmark({ x: 0.25, y: 0.5, z: 0 }, { w: 640, h: 480 }, { w: 640, h: 480 }, true).x).toBeCloseTo(0.75);
  });
});

describe("voice presets", () => {
  const voices = [{ name: "Microsoft David", lang: "en-US" }, { name: "Microsoft Zira", lang: "en-US" }, { name: "Thomas", lang: "fr-FR" }];
  it("ranks by language then name hints; -1 with no language match", () => {
    expect(rankVoice(voices, "en-US", VOICE_PRESET_DEFS["woman"]!.nameHints)).toBe(1);
    expect(rankVoice(voices, "en-US", VOICE_PRESET_DEFS["man"]!.nameHints)).toBe(0);
    expect(rankVoice(voices, "ja-JP", [])).toBe(-1);
  });
  it("explicit fields win over the preset", () => {
    expect(resolveVoice({ preset: "boy", pitch: 0.8 })).toMatchObject({ pitch: 0.8, rate: 1.1, lang: "en-US" });
    expect(resolveVoice(undefined)).toMatchObject({ pitch: 1, rate: 1 });
  });
});
