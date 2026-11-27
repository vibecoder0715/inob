// Feature: inob-skeleton, Property 6: numeric state clamp invariant | Validates: Requirements 21.1, 21.2, 21.6, 22.2, 22.3, 84.2, 84.3
// Feature: inob-skeleton, Property 7: guards are edge-triggered unless repeat | Validates: Requirements 22.4, 22.5, 22.6
// Feature: inob-skeleton, Property 8: step is deterministic and non-mutating | Validates: Requirements 23.2, 23.3, 84.4
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { step, type InboundEvent } from "../src/rules/engine.js";
import { initState, cloneState } from "../src/rules/state.js";
import { BASE, cfgOf } from "./fixtures.js";
import { arbObjectConfig } from "./arbitraries.js";

const CLAMP_CFG = cfgOf(BASE + `state:
  hp: { type: number, min: 0, max: 100, start: 100 }
  rage: { type: number, min: 0, max: 5, start: 0 }
  phase: { type: enum, values: [calm, angry, dead], start: calm }
on:
  hit: { do: [ { dec: hp, by: event.damage } ] }
  heal: { do: [ { inc: hp, by: event.amount } ] }
when:
  - if: "hp <= 0"
    do: [ { set: phase, to: dead } ]
    play: { action: Death }
  - if: "hp < 50"
    repeat: true
    do: [ { inc: rage, by: 3 } ]
    play: { action: Roar }
`);

const arbEvent: fc.Arbitrary<InboundEvent> = fc.oneof(
  fc.integer({ min: -500, max: 500 }).map((damage) => ({ name: "hit", payload: { damage } })),
  fc.integer({ min: -500, max: 500 }).map((amount) => ({ name: "heal", payload: { amount } })),
  fc.constant({ name: "hit", payload: {} }),
);

describe("Property 6: numeric state clamp invariant", () => {
  it("every number var stays in range; guards only see clamped values", () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 40 }), (events) => {
        let s = initState(CLAMP_CFG);
        for (const e of events) {
          const r = step(CLAMP_CFG, s, e, 1);
          const hp = r.state.vars["hp"] as number;
          const rage = r.state.vars["rage"] as number;
          expect(hp).toBeGreaterThanOrEqual(0);
          expect(hp).toBeLessThanOrEqual(100);
          expect(rage).toBeGreaterThanOrEqual(0);
          expect(rage).toBeLessThanOrEqual(5);
          if (r.reactions.action === "Death") expect(hp).toBe(0);
          s = r.state;
        }
      }),
    );
  });
});

describe("Property 7: guards are edge-triggered unless repeat", () => {
  const cfg = cfgOf(BASE + `barks: { e: [x], r: [y] }
state: { n: { type: number, min: 0, max: 10, start: 0 } }
on: { set: { do: [ { set: n, to: event.v } ] } }
when:
  - if: "n >= 5"
    emit: [ edge ]
  - if: "n >= 5"
    repeat: true
    emit: [ rep ]
`);
  it("fires on false->true edges, or every true event with repeat", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 10 }), { maxLength: 30 }), (vals) => {
        let s = initState(cfg);
        let was = false;
        for (const v of vals) {
          const r = step(cfg, s, { name: "set", payload: { v } }, 1);
          const now = v >= 5;
          const names = r.reactions.emit.map((e) => e.name);
          expect(names.includes("edge")).toBe(now && !was);
          expect(names.includes("rep")).toBe(now);
          was = now;
          s = r.state;
        }
      }),
    );
  });
});

describe("Property 8: step is deterministic and non-mutating", () => {
  const arbEv: fc.Arbitrary<InboundEvent> = fc.oneof(
    fc.record({ damage: fc.oneof(fc.integer({ min: -20, max: 20 }), fc.constant(Number.NaN), fc.string()) }).map((payload) => ({ name: "slash", payload })),
    fc.string({ maxLength: 10 }).map((text) => ({ name: "text", payload: { text } })),
    fc.constant({ name: "after", payload: { entry_ref: "on.slash.0" } }),
    fc.constant({ name: "others.hit", payload: {} }),
  );
  it("same inputs give deep-equal outputs and leave the input unchanged", () => {
    fc.assert(
      fc.property(arbObjectConfig, fc.array(arbEv, { maxLength: 6 }), arbEv, fc.integer(), (cfg, warmup, e, seed) => {
        let s = initState(cfg);
        for (const w of warmup) s = step(cfg, s, w, seed).state;
        const snapshot = cloneState(s);
        const a = step(cfg, s, e, seed);
        const b = step(cfg, s, e, seed);
        expect(a).toEqual(b);
        expect(s).toEqual(snapshot);
      }),
    );
  });
});
