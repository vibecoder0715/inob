import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { FakeClock } from "@inob/runtime";
import { WALK_LIMIT, createMotionDirector, pickWanderMove, walkTarget, type DirectorScene } from "../src/motion-director.ts";

function setup(opts: { canWalk?: boolean; canWander?: boolean; random?: () => number } = {}) {
  const clock = new FakeClock();
  const log: string[] = [];
  let fx = 0;
  let slide: { to: number; done: (ok: boolean) => void } | null = null;
  const scene: DirectorScene = {
    offsetX: () => fx,
    walkRange: () => [-WALK_LIMIT, WALK_LIMIT],
    slideTo: (to, ms) => new Promise<boolean>((done) => {
      log.push(`slide ${to.toFixed(2)}`);
      slide = { to, done };
      clock.setTimeout(() => { if (slide?.done === done) { fx = to; slide = null; done(true); } }, ms);
    }),
    stopSlide: () => { if (slide) { const s = slide; slide = null; s.done(false); } },
    face: (r) => log.push(`face ${r === null ? "view" : r > 0 ? "right" : "left"}`),
  };
  const obj = {
    play: (a: string) => { log.push(`play ${a}`); return true; },
    isSpeaking: false, isThinking: false,
    manifest: { actions: [{ name: "Dance", duration_ms: 2000 }] },
  } as unknown as Parameters<typeof createMotionDirector>[0]["obj"];
  const turns: number[] = [];
  const d = createMotionDirector({
    scene, obj, clock, turnBy: (r) => turns.push(r),
    canWalk: () => opts.canWalk ?? true, canWander: () => opts.canWander ?? true, random: opts.random ?? (() => 0.9),
  });
  return { d, clock, log, turns, get fx() { return fx; } };
}
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe("walkTarget / pickWanderMove", () => {
  it("always picks a target inside the limits and away from where he stands", () => {
    fc.assert(fc.property(fc.double({ min: -WALK_LIMIT, max: WALK_LIMIT, noNaN: true }), fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), (from, r) => {
      const t = walkTarget(from, r);
      expect(Math.abs(walkTarget(from, r, [-0.05, 0.05]))).toBeLessThanOrEqual(0.05 + 1e-9);
      expect(Math.abs(t)).toBeLessThanOrEqual(WALK_LIMIT + 1e-9);
      expect(Math.abs(t - from)).toBeGreaterThanOrEqual(0.15);
    }), { numRuns: 300 });
  });
  it("mostly walks, and only comes home when he is away from home", () => {
    expect(pickWanderMove(0.1, 0)).toBe("walk");
    expect(pickWanderMove(0.99, 0.2)).toBe("home");
    expect(pickWanderMove(0.99, 0)).toBe("walk");
  });
});

describe("createMotionDirector", () => {
  it("walks: faces the way he goes, steps, slides, then faces the student again", async () => {
    const s = setup({ random: () => 1 });
    const done = s.d.run("walk");
    s.clock.advance(400);
    await flush();
    s.clock.advance(5000);
    await done;
    expect(s.log).toEqual(["face right", "play Walk", `slide ${WALK_LIMIT.toFixed(2)}`, "face view", "play Idle"]);
    expect(s.fx).toBeCloseTo(WALK_LIMIT);
    expect(s.d.busy).toBe(false);
  });
  it("stop() mid-walk leaves him where he is, back in Idle", async () => {
    const s = setup({ random: () => 0 });
    const done = s.d.run("walk");
    s.clock.advance(400);
    await flush();
    s.d.stop();
    await done;
    expect(s.log.slice(-2)).toEqual(["face view", "play Idle"]);
    expect(s.fx).toBe(0);
    expect(s.d.busy).toBe(false);
  });
  it("does not walk when walking is not allowed, but still dances", async () => {
    const s = setup({ canWalk: false });
    await s.d.run("walk");
    expect(s.log).toEqual([]);
    const dance = s.d.run("dance");
    s.clock.advance(2000);
    await dance;
    expect(s.log).toEqual(["play Dance"]);
  });
  it("turn around turns him half a turn with little steps", async () => {
    const s = setup();
    const t = s.d.run("turn");
    s.clock.advance(1000);
    await t;
    expect(s.turns).toEqual([Math.PI]);
    expect(s.log).toEqual(["play Walk", "play Idle"]);
  });
  it("wanders only when allowed, and holds off after activity", async () => {
    const s = setup({ canWander: false, random: () => 0.9 });
    s.d.setWander(true);
    s.clock.advance(60_000);
    await flush();
    expect(s.log).toEqual([]);
    const w = setup({ random: () => 0.8 });           // 0.8 -> dance
    w.d.noteActivity();
    w.d.setWander(true);
    w.clock.advance(8000);
    await flush();
    expect(w.log).toEqual([]);                         // still inside the quiet window
    w.clock.advance(20_000);
    await flush();
    expect(w.log).toContain("play Dance");
    w.d.dispose();
  });
});
