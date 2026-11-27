// Feature: inob-skeleton, Property 28: delayed entries replay deterministically and defer their effects | Validates: Requirements 84.12, 98.1, 98.5, 98.6, 23.2
// Feature: inob-skeleton, Property 29: a Claim appears exactly when a fired text/voice entry claims | Validates: Requirements 29.10, 98.11, 84.12, 11.10
// Feature: inob-skeleton, Property 30: the pending set obeys restart, cap, and unknown-ref rules | Validates: Requirements 98.7, 98.8, 98.9
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { step, type InboundEvent } from "../src/rules/engine.js";
import { initState, type ObjectState } from "../src/rules/state.js";
import type { ObjectConfig } from "../src/schema/object-schema.js";
import { MAX_PENDING } from "../src/schema/reserved.js";
import { BASE, cfgOf } from "./fixtures.js";

const CFG = cfgOf(BASE + `barks: { b: [x] }
state:
  hp: { type: number, min: 0, max: 100, start: 100 }
  phase: { type: enum, values: [calm, dead], start: calm }
on:
  slash:
    after_ms: 300
    cancel_if: phase == dead
    do: [ { dec: hp, by: event.damage } ]
  kill: { do: [ { set: phase, to: dead } ] }
  revive: { do: [ { set: phase, to: calm } ] }
  text:
    - if: event.text == "hi"
      claim: true
      play: { bark: b }
    - if: event.text == "later"
      claim: true
      after_ms: 100
      play: { bark: b }
`);

type Input = { at: number; ev: InboundEvent };
const arbInput: fc.Arbitrary<Input[]> = fc.array(
  fc.record({
    at: fc.integer({ min: 0, max: 2000 }),
    ev: fc.oneof(
      fc.integer({ min: 0, max: 30 }).map((damage) => ({ name: "slash", payload: { damage } })),
      fc.constant({ name: "kill", payload: {} }),
      fc.constant({ name: "revive", payload: {} }),
      fc.constantFrom("hi", "later", "x").map((text) => ({ name: "text", payload: { text } })),
    ),
  }),
  { maxLength: 25 },
).map((a) => a.sort((x, y) => x.at - y.at));

/** Model scheduler: delivers each schedule's `after` Event at its due time. */
function simulate(cfg: ObjectConfig, inputs: Input[]) {
  let s: ObjectState = initState(cfg);
  const due: { at: number; ref: string; seq: number }[] = [];
  const log: { at: number; name: string; hp: unknown; claim: boolean; bark?: string | undefined }[] = [];
  let seq = 0;
  const apply = (at: number, ev: InboundEvent) => {
    const r = step(cfg, s, ev, 7);
    s = r.state;
    for (const sc of r.reactions.schedules) {
      if (sc.replace) for (let i = due.length - 1; i >= 0; i--) if (due[i]!.ref === sc.entry_ref) due.splice(i, 1);
      due.push({ at: at + sc.after_ms, ref: sc.entry_ref, seq: seq++ });
    }
    log.push({ at, name: ev.name, hp: s.vars["hp"], claim: r.reactions.claim, bark: r.reactions.bark });
    return r;
  };
  for (const inp of inputs) {
    due.sort((a, b) => a.at - b.at || a.seq - b.seq);
    while (due.length && due[0]!.at <= inp.at) {
      const d = due.shift()!;
      apply(d.at, { name: "after", payload: { entry_ref: d.ref } });
    }
    apply(inp.at, inp.ev);
  }
  due.sort((a, b) => a.at - b.at || a.seq - b.seq);
  while (due.length) { const d = due.shift()!; apply(d.at, { name: "after", payload: { entry_ref: d.ref } }); }
  return { state: s, log };
}

describe("Property 28: delayed entries replay deterministically and defer their effects", () => {
  it("same inputs give equal logs; hp changes only on `after`", () => {
    fc.assert(
      fc.property(arbInput, (inputs) => {
        const a = simulate(CFG, inputs);
        const b = simulate(CFG, inputs);
        expect(a).toEqual(b);
        let prevHp: unknown = 100;
        for (const entry of a.log) {
          if (entry.name !== "after") expect(entry.hp).toBe(prevHp);
          prevHp = entry.hp;
        }
        expect(a.state.pending).toEqual({});
      }),
    );
  });
});

describe("Property 29: a Claim appears exactly when a fired text/voice entry claims", () => {
  it("claim is true only for text events whose claiming entry fired", () => {
    fc.assert(
      fc.property(arbInput, (inputs) => {
        let s = initState(CFG);
        for (const inp of inputs) {
          const r = step(CFG, s, inp.ev, 1);
          const shouldClaim = inp.ev.name === "text" && (inp.ev.payload["text"] === "hi" || inp.ev.payload["text"] === "later");
          expect(r.reactions.claim).toBe(shouldClaim);
          s = r.state;
        }
        const after = step(CFG, s, { name: "after", payload: { entry_ref: "on.text.1" } }, 1);
        expect(after.reactions.claim).toBe(false);
      }),
    );
  });
});

describe("Property 30: the pending set obeys restart, cap, and unknown-ref rules", () => {
  const N = 20;
  const on = Array.from({ length: N }, (_, i) => `  e${i}: { after_ms: 100, restart: ${i % 2 === 0}, do: [ { dec: hp } ] }`).join("\n");
  const cfg = cfgOf(BASE + "state: { hp: { type: number, min: 0, max: 100, start: 100 } }\non:\n" + on + "\n");
  it("never exceeds the cap; restart semantics hold; unknown refs change nothing", () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.integer({ min: 0, max: N - 1 }).map((i) => `e${i}`), fc.constant("after:bogus"), fc.integer({ min: 0, max: N - 1 }).map((i) => `after:on.e${i}.0`)), { maxLength: 60 }), (names) => {
        let s = initState(cfg);
        for (const n of names) {
          if (n.startsWith("after:")) {
            const ref = n.slice(6);
            const r = step(cfg, s, { name: "after", payload: { entry_ref: ref } }, 1);
            if (!s.pending[ref]) { expect(r.state).toBe(s); expect(r.log[0]?.code).toBe("W_AFTER_UNKNOWN"); }
            else expect(r.state.pending[ref]).toBeUndefined();
            s = r.state;
            continue;
          }
          const i = Number(n.slice(1));
          const ref = `on.${n}.0`;
          const wasPending = !!s.pending[ref];
          const full = Object.keys(s.pending).length >= MAX_PENDING;
          const r = step(cfg, s, { name: n, payload: {} }, 1);
          if (wasPending) {
            expect(r.reactions.schedules).toEqual(i % 2 === 0 ? [{ entry_ref: ref, after_ms: 100, replace: true }] : []);
          } else if (full) {
            expect(r.reactions.schedules).toEqual([]);
            expect(r.log.some((l) => l.code === "W_PENDING_FULL")).toBe(true);
          } else {
            expect(r.reactions.schedules).toEqual([{ entry_ref: ref, after_ms: 100, replace: false }]);
          }
          expect(Object.keys(r.state.pending).length).toBeLessThanOrEqual(MAX_PENDING);
          s = r.state;
        }
      }),
    );
  });
});
