import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { WEAPON_IDS } from "../src/bosses/schema.ts";
import { COINS, LEGENDS, PLAYER_MAX_HP, STAGE_IDS } from "../src/legend-roster.ts";
import { LANES, NEGOTIATION_EVENTS, initGameState, potentialCoins, stepGame, type GameAction, type GameState, type Point } from "../src/game-engine.ts";

const pt = fc.record({ x: fc.double({ min: 0, max: 1, noNaN: true }), y: fc.double({ min: 0, max: 1, noNaN: true }) });
const rect = fc.option(fc.record({ x: fc.double({ min: 0, max: 0.7, noNaN: true }), y: fc.double({ min: 0, max: 0.5, noNaN: true }), w: fc.double({ min: 0.05, max: 0.4, noNaN: true }), h: fc.double({ min: 0.1, max: 0.6, noNaN: true }) }), { nil: null });
const action: fc.Arbitrary<GameAction> = fc.oneof(
  { weight: 6, arbitrary: fc.integer({ min: 1, max: 400 }).map((dtMs) => ({ type: "TICK" as const, dtMs })) },
  { weight: 4, arbitrary: fc.tuple(fc.array(pt, { minLength: 1, maxLength: 4 }), rect).map(([path, legendBounds]) => ({ type: "SLASH" as const, path, legendBounds })) },
  { weight: 1, arbitrary: fc.constantFrom(...WEAPON_IDS).map((weapon) => ({ type: "SELECT_WEAPON" as const, weapon })) },
  { weight: 1, arbitrary: fc.constantFrom(...LANES).map((lane) => ({ type: "SET_LANE" as const, lane })) },
  { weight: 1, arbitrary: fc.boolean().map((ducking) => ({ type: "SET_DUCK" as const, ducking })) },
  { weight: 1, arbitrary: fc.boolean().map((held) => ({ type: "SET_PEACE" as const, held })) },
  { weight: 3, arbitrary: fc.tuple(fc.constantFrom(...NEGOTIATION_EVENTS), fc.constantFrom("ai" as const, "offline" as const)).map(([event, source]) => ({ type: "NEGOTIATE" as const, event, source })) },
  { weight: 1, arbitrary: fc.constant({ type: "BEGIN_TASK" as const }) },
  { weight: 1, arbitrary: fc.constantFrom("obsidian", "lava", "volcano", "ice", "").map((text) => ({ type: "ANSWER_RIDDLE" as const, text })) },
  { weight: 1, arbitrary: fc.constantFrom(...STAGE_IDS).map((stage) => ({ type: "SWITCH_STAGE" as const, stage })) },
  { weight: 1, arbitrary: fc.constantFrom({ type: "PAUSE" as const }, { type: "RESUME" as const }, { type: "REPLAY" as const }) },
);
const run = (seed: number, actions: GameAction[], each: (prev: GameState, a: GameAction, next: GameState) => void) => {
  let s = stepGame(initGameState(seed), { type: "START" }).state;
  for (const a of actions) { const n = stepGame(s, a).state; each(s, a, n); s = n; }
  return s;
};
const sumAwarded = (s: GameState) => STAGE_IDS.reduce((n, id) => n + s.legends[id].totalCoinsAwarded, 0);
const seedArb = fc.integer({ min: 0, max: 2 ** 32 - 1 });
const actionsArb = fc.array(action, { maxLength: 120 });

describe("game engine properties", () => {
  it("P1: per-legend coins stay in [0, 200], coins equal the sum while alive, and 500+ means victory", () => {
    fc.assert(fc.property(seedArb, actionsArb, (seed, actions) => {
      run(seed, actions, (_p, _a, s) => {
        for (const id of STAGE_IDS) {
          const l = s.legends[id];
          expect(l.totalCoinsAwarded).toBeGreaterThanOrEqual(0);
          expect(l.totalCoinsAwarded).toBeLessThanOrEqual(COINS.PER_LEGEND);
          expect(l.talkCoinsAwarded).toBeLessThanOrEqual(COINS.TALK_CAP);
        }
        expect(s.coins).toBeGreaterThanOrEqual(0);
        expect(s.coins).toBeLessThanOrEqual(600);
        if (s.screen !== "defeat") expect(s.coins).toBe(sumAwarded(s));
        if (s.coins >= COINS.WIN) expect(s.screen).toBe("victory");
      });
    }), { numRuns: 200 });
  });

  it("P2: HP reaching 0 means coins 0 and defeat; Replay restores a fresh run", () => {
    fc.assert(fc.property(seedArb, actionsArb, (seed, actions) => {
      run(seed, actions, (p, a, s) => {
        expect(s.playerHp).toBeGreaterThanOrEqual(0);
        expect(s.playerHp).toBeLessThanOrEqual(PLAYER_MAX_HP);
        if (s.playerHp === 0) { expect(s.coins).toBe(0); expect(s.screen).toBe("defeat"); }
        if (a.type === "REPLAY" && (p.screen === "defeat" || p.screen === "victory")) {
          expect(s).toMatchObject({ playerHp: 100, coins: 0, screen: "playing", currentStage: "forest" });
          for (const id of STAGE_IDS) expect(s.legends[id]).toMatchObject({ form: 1, status: "neutral" });
        }
      });
    }), { numRuns: 200 });
  });

  it("P3: Form 2 never reverts within a run, and the active object always matches the form", () => {
    fc.assert(fc.property(seedArb, actionsArb, (seed, actions) => {
      run(seed, actions, (p, a, s) => {
        for (const id of STAGE_IDS) {
          const spec = LEGENDS[id];
          const l = s.legends[id];
          expect(l.activeObjectId).toBe(l.form === 2 ? spec.form2!.objectId : spec.form1.objectId);
          if (!spec.form2) expect(l.form).toBe(1);
          if (p.legends[id].form === 2 && a.type !== "REPLAY") expect(l.form).toBe(2);
        }
      });
    }), { numRuns: 200 });
  });

  it("P4: slashed projectiles, dodged lanes/spreads, and ducked lasers deal 0 damage", () => {
    fc.assert(fc.property(seedArb, fc.boolean(), fc.array(fc.integer({ min: 10, max: 200 }), { minLength: 1, maxLength: 80 }), (seed, relaxed, dts) => {
      let s = stepGame(initGameState(seed, relaxed), { type: "START" }).state;
      s = stepGame(s, { type: "SWITCH_STAGE", stage: "tech" }).state;
      s = stepGame(s, { type: "SLASH", path: [{ x: 0.3, y: 0.4 }, { x: 0.7, y: 0.5 }], legendBounds: { x: 0.35, y: 0.1, w: 0.3, h: 0.7 } }).state;
      for (const dt of dts) {
        for (let o = s.attacks.find((a) => a.kind === "destructible_orb" || a.kind === "bullet_spray"); o; o = s.attacks.find((a) => a.kind === "destructible_orb" || a.kind === "bullet_spray")) {
          const path: Point[] = [{ x: o.x - 0.03, y: o.y }, { x: o.x + 0.03, y: o.y }];
          s = stepGame(s, { type: "SLASH", path, legendBounds: null }).state;
        }
        const spread = s.attacks.find((a) => a.kind === "lava_spread")?.targetLanes;
        const lane = s.attacks.find((a) => a.kind === "dodge_lane")?.targetLane;
        if (spread) {
          const safe = LANES.find((l) => !spread.includes(l)) ?? "center";
          s = stepGame(s, { type: "SET_LANE", lane: safe }).state;
        } else if (lane) {
          s = stepGame(s, { type: "SET_LANE", lane: lane === "left" ? "right" : "left" }).state;
        }
        s = stepGame(s, { type: "SET_DUCK", ducking: s.attacks.some((a) => a.kind === "dodge_overhead") }).state;
        const hp = s.playerHp;
        const r = stepGame(s, { type: "TICK", dtMs: dt });
        s = r.state;
        expect(s.playerHp).toBe(hp);
        expect(r.events.some((e) => e.type === "PLAYER_HIT")).toBe(false);
      }
    }), { numRuns: 150 });
  });

  it("P5: no soft-lock: while playing, at least one unresolved legend remains or victory was already reached", () => {
    fc.assert(fc.property(seedArb, actionsArb, (seed, actions) => {
      run(seed, actions, (_p, _a, s) => {
        if (s.screen === "playing" || s.screen === "paused") {
          expect(STAGE_IDS.some((id) => s.legends[id].status !== "tamed" && s.legends[id].status !== "slain")).toBe(true);
          expect(potentialCoins(s)).toBeGreaterThanOrEqual(0);
        }
      });
    }), { numRuns: 200 });
  });
});
