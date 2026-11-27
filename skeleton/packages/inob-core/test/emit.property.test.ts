// Feature: inob-skeleton, Property 32: emit payloads hold only declared, resolved fields plus source_id | Validates: Requirements 24.6, 24.7, 84.15
// Feature: inob-skeleton, Property 33: fan-out respects skip patterns and built-ins | Validates: Requirements 24.3, 24.8, 24.9, 11.14
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { step } from "../src/rules/engine.js";
import { initState } from "../src/rules/state.js";
import { matchesPattern, fanoutSkips } from "../src/rules/fanout.js";
import { BASE, cfgOf } from "./fixtures.js";

const CFG = cfgOf(BASE + `state: { hp: { type: number, min: 0, max: 100, start: 100 } }
on:
  slash:
    do: [ { dec: hp, by: 10 } ]
    emit: [ hit, { name: hurt, payload: { hp: state.hp, damage: event.damage, part: event.part, loud: true, label: ouch } } ]
fanout: { skip: [timer.*, gesture] }
`);

describe("emit + fanout units", () => {
  it("emit sees state after the entry's ops", () => {
    const r = step(CFG, initState(CFG), { name: "slash", payload: { damage: 3, part: "arm" } }, 1);
    expect(r.reactions.emit).toEqual([
      { name: "hit", payload: {} },
      { name: "hurt", payload: { hp: 90, damage: 3, part: "arm", loud: true, label: "ouch" } },
    ]);
  });

  it("omits unresolved fields with W_EMIT_REF", () => {
    const r = step(CFG, initState(CFG), { name: "slash", payload: { damage: 3 } }, 1);
    expect(r.reactions.emit[1]?.payload).toEqual({ hp: 90, damage: 3, loud: true, label: "ouch" });
    expect(r.log.filter((l) => l.code === "W_EMIT_REF")).toHaveLength(1);
  });

  it("patterns and built-ins", () => {
    expect(matchesPattern("timer.*", "timer.tick")).toBe(true);
    expect(matchesPattern("timer.*", "timerx")).toBe(false);
    for (const n of ["after", "pause", "resume", "others.hit", "timer.tick", "gesture"]) expect(fanoutSkips(CFG, n)).toBe(true);
    for (const n of ["slash", "text", "hit", "gesture2"]) expect(fanoutSkips(CFG, n)).toBe(false);
  });
});

describe("Property 32: emit payloads hold only declared, resolved fields plus source_id", () => {
  const declared = ["hp", "damage", "part", "loud", "label"];
  it("published payload keys are declared fields that resolved, plus source_id", () => {
    fc.assert(
      fc.property(
        fc.record({ damage: fc.option(fc.integer(), { nil: undefined }), part: fc.option(fc.string(), { nil: undefined }), extra: fc.string() }),
        fc.stringMatching(/^[a-z][a-z0-9-]{0,8}$/),
        (payload, sourceId) => {
          const r = step(CFG, initState(CFG), { name: "slash", payload }, 1);
          const hurt = r.reactions.emit.find((e) => e.name === "hurt")!;
          const published = { source_id: sourceId, ...hurt.payload };   // runtime publish model
          for (const k of Object.keys(published)) expect(k === "source_id" || declared.includes(k)).toBe(true);
          expect("extra" in hurt.payload).toBe(false);
          expect("damage" in hurt.payload).toBe(payload.damage !== undefined);
          expect("part" in hurt.payload).toBe(payload.part !== undefined);
          const missing = (payload.damage === undefined ? 1 : 0) + (payload.part === undefined ? 1 : 0);
          expect(r.log.filter((l) => l.code === "W_EMIT_REF")).toHaveLength(missing);
        },
      ),
    );
  });
});

describe("Property 33: fan-out respects skip patterns and built-ins", () => {
  const seg = fc.stringMatching(/^[a-z][a-z0-9_]{0,5}$/);
  const name = fc.array(seg, { minLength: 1, maxLength: 3 }).map((a) => a.join("."));
  it("skips exactly others.*, built-ins, and names matching a pattern", () => {
    fc.assert(
      fc.property(name, fc.array(fc.oneof(name, name.map((n) => n + ".*")), { maxLength: 4 }), fc.boolean(), (n, skip, asOthers) => {
        const cfg = cfgOf(BASE + `fanout: { skip: [${skip.map((s) => JSON.stringify(s)).join(", ")}] }\n`);
        const ev = asOthers ? `others.${n}` : n;
        const expected = asOthers || ["after", "pause", "resume"].includes(ev) ||
          skip.some((p) => (p.endsWith(".*") ? ev.startsWith(p.slice(0, -1)) : p === ev));
        expect(fanoutSkips(cfg, ev)).toBe(expected);
      }),
    );
  });
});
