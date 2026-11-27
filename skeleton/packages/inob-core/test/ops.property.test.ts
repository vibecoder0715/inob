// Feature: inob-skeleton, Property 34: event references in ops apply finite numbers only | Validates: Requirements 21.7, 21.8, 11.7, 11.8
// Feature: inob-skeleton, Property 35: guard references resolve consistently | Validates: Requirements 20.3, 98.5
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { step } from "../src/rules/engine.js";
import { initState } from "../src/rules/state.js";
import { parseGuard } from "../src/guard/parser.js";
import { evalGuard } from "../src/guard/evaluator.js";
import { BASE, cfgOf } from "./fixtures.js";

const CFG = cfgOf(BASE + `state: { hp: { type: number, min: 0, max: 100, start: 50 } }
on: { hit: { do: [ { dec: hp, by: event.damage } ] } }
`);

describe("event references in ops", () => {
  it("unit cases", () => {
    const nan = step(CFG, initState(CFG), { name: "hit", payload: { damage: Number.NaN } }, 1);
    expect(nan.state.vars["hp"]).toBe(50);
    expect(nan.log.some((l) => l.code === "W_BY_NOT_FINITE")).toBe(true);
    const str = step(CFG, initState(CFG), { name: "hit", payload: { damage: "5" } }, 1);
    expect(str.state.vars["hp"]).toBe(50);
    const miss = step(CFG, initState(CFG), { name: "hit", payload: {} }, 1);
    expect(miss.log.some((l) => l.code === "W_EVENT_FIELD")).toBe(true);
  });
});

describe("Property 34: event references in ops apply finite numbers only", () => {
  it("hp changes by the clamped amount only for finite numbers", () => {
    fc.assert(
      fc.property(fc.oneof(fc.double(), fc.integer({ min: -200, max: 200 }), fc.string(), fc.boolean(), fc.constant(undefined), fc.constant(null)), (damage) => {
        const payload: Record<string, unknown> = damage === undefined ? {} : { damage };
        const r = step(CFG, initState(CFG), { name: "hit", payload }, 1);
        const hp = r.state.vars["hp"] as number;
        if (typeof damage === "number" && Number.isFinite(damage)) expect(hp).toBe(Math.min(100, Math.max(0, 50 - damage)));
        else expect(hp).toBe(50);
        expect(Number.isFinite(hp)).toBe(true);
      }),
    );
  });
});

describe("Property 35: guard references resolve consistently", () => {
  it("state.<var> equals the bare name; event.<field> reads the payload", () => {
    fc.assert(
      fc.property(fc.integer({ min: -100, max: 100 }), fc.integer({ min: -100, max: 100 }), fc.string({ maxLength: 6 }), (hp, k, part) => {
        const ctx = { state: { hp }, decide: {}, event: { part, n: k }, setVars: new Set<string>() };
        const a = parseGuard(`state.hp <= ${k}`);
        const b = parseGuard(`hp <= ${k}`);
        const c = parseGuard(`event.n == ${k}`);
        if (!a.ok || !b.ok || !c.ok) throw new Error("parse");
        expect(evalGuard(a.ast, ctx)).toBe(evalGuard(b.ast, ctx));
        expect(evalGuard(b.ast, ctx)).toBe(hp <= k);
        expect(evalGuard(c.ast, ctx)).toBe(true);
      }),
    );
  });
});
