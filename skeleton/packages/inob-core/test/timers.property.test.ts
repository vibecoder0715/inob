// Feature: inob-skeleton, Property 31: timer intervals follow the state | Validates: Requirements 98.12, 11.12
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { timerIntervals, changedTimers } from "../src/rules/timers.js";
import { initState } from "../src/rules/state.js";
import { BASE, cfgOf } from "./fixtures.js";

const CFG = cfgOf(BASE + `state:
  phase: { type: enum, values: [calm, angry, dead], start: calm }
  awake: { type: boolean, start: true }
timers:
  attack: { every_ms: 3000, by_state: { var: phase, every_ms: { angry: 1200, dead: 0 } } }
  snore: { every_ms: 5000, by_state: { var: awake, every_ms: { "true": 0 } } }
  tick: { every_ms: 1000 }
`);

describe("timer intervals", () => {
  it("unit cases", () => {
    const s = initState(CFG);
    expect(timerIntervals(CFG, s)).toEqual({ attack: 3000, snore: null, tick: 1000 });
    s.vars["phase"] = "angry";
    expect(timerIntervals(CFG, s)["attack"]).toBe(1200);
    s.vars["phase"] = "dead";
    expect(timerIntervals(CFG, s)["attack"]).toBeNull();
    expect(changedTimers({ a: 1000 }, { a: null })).toEqual(["a"]);
    expect(changedTimers({ a: 1000 }, { a: 1000 })).toEqual([]);
  });
});

describe("Property 31: timer intervals follow the state", () => {
  it("each interval is the by_state value for the current state, else every_ms; 0 means stopped", () => {
    fc.assert(
      fc.property(fc.constantFrom("calm", "angry", "dead"), fc.boolean(), (phase, awake) => {
        const s = initState(CFG);
        s.vars["phase"] = phase;
        s.vars["awake"] = awake;
        const t = timerIntervals(CFG, s);
        expect(t["attack"]).toBe(phase === "angry" ? 1200 : phase === "dead" ? null : 3000);
        expect(t["snore"]).toBe(awake ? null : 5000);
        expect(t["tick"]).toBe(1000);
        const again = timerIntervals(CFG, s);
        expect(changedTimers(t, again)).toEqual([]);
      }),
    );
  });
});
