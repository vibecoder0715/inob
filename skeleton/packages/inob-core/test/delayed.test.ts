import { describe, it, expect } from "vitest";
import { step } from "../src/rules/engine.js";
import { initState } from "../src/rules/state.js";
import { lookupEntry } from "../src/rules/delayed.js";
import { BASE, cfgOf } from "./fixtures.js";

const ST = "state:\n  hp: { type: number, min: 0, max: 100, start: 100 }\n  phase: { type: enum, values: [calm, dead], start: calm }\n";

describe("delayed entries", () => {
  const cfg = cfgOf(BASE + ST + "on:\n  slash:\n    after_ms: 600\n    cancel_if: phase == dead\n    do: [ { dec: hp, by: event.damage } ]\n");

  it("schedules, defers effects, and records pending", () => {
    const r = step(cfg, initState(cfg), { name: "slash", payload: { damage: 7 } }, 1);
    expect(r.reactions.schedules[0]).toEqual({ entry_ref: "on.slash.0", after_ms: 600, replace: false });
    expect(r.state.vars["hp"]).toBe(100);
    expect(r.state.pending["on.slash.0"]).toBeDefined();
  });

  it("`after` applies the deferred ops against `original` and clears pending", () => {
    const r = step(cfg, initState(cfg), { name: "slash", payload: { damage: 7 } }, 1);
    const a = step(cfg, r.state, { name: "after", payload: { entry_ref: "on.slash.0", original: { damage: 7 } } }, 1);
    expect(a.state.vars["hp"]).toBe(93);
    expect(a.state.pending).toEqual({});
  });

  it("a true cancel_if gives no effects and D_CANCELLED", () => {
    const r = step(cfg, initState(cfg), { name: "slash", payload: { damage: 7 } }, 1);
    r.state.vars["phase"] = "dead";
    const a = step(cfg, r.state, { name: "after", payload: { entry_ref: "on.slash.0" } }, 1);
    expect(a.state.vars["hp"]).toBe(100);
    expect(a.log.some((l) => l.code === "D_CANCELLED")).toBe(true);
    expect(a.state.pending).toEqual({});
  });

  it("restart: false ignores a second trigger; restart: true replaces", () => {
    const r1 = step(cfg, initState(cfg), { name: "slash", payload: {} }, 1);
    const r2 = step(cfg, r1.state, { name: "slash", payload: {} }, 1);
    expect(r2.reactions.schedules).toEqual([]);
    const rc = cfgOf(BASE + ST + "on:\n  slash: { after_ms: 600, restart: true, do: [ { dec: hp } ] }\n");
    const a = step(rc, initState(rc), { name: "slash", payload: {} }, 1);
    const b = step(rc, a.state, { name: "slash", payload: {} }, 1);
    expect(b.reactions.schedules).toEqual([{ entry_ref: "on.slash.0", after_ms: 600, replace: true }]);
  });

  it("the 17th pending entry is ignored with W_PENDING_FULL", () => {
    const events = Array.from({ length: 17 }, (_, i) => `e${i}`);
    const on = events.map((e) => `  ${e}: { after_ms: 100, do: [ { dec: hp } ] }`).join("\n");
    const c = cfgOf(BASE + ST + "on:\n" + on + "\n");
    let s = initState(c);
    let last;
    for (const e of events) { last = step(c, s, { name: e, payload: {} }, 1); s = last.state; }
    expect(Object.keys(s.pending)).toHaveLength(16);
    expect(last!.log.some((l) => l.code === "W_PENDING_FULL")).toBe(true);
  });

  it("an unknown entry_ref leaves the state unchanged with W_AFTER_UNKNOWN", () => {
    const s = initState(cfg);
    const a = step(cfg, s, { name: "after", payload: { entry_ref: "when.9" } }, 1);
    expect(a.state).toBe(s);
    expect(a.log[0]?.code).toBe("W_AFTER_UNKNOWN");
  });

  it("a delayed guard schedules when.0", () => {
    const c = cfgOf(BASE + ST + "sounds: { die: d.ogg }\non: { hit: { do: [ { set: hp, to: 0 } ] } }\nwhen:\n  - if: hp <= 0\n    after_ms: 800\n    play: { sound: die }\n");
    const r = step(c, initState(c), { name: "hit", payload: {} }, 1);
    expect(r.reactions.schedules).toEqual([{ entry_ref: "when.0", after_ms: 800, replace: false }]);
    expect(r.reactions.sounds).toEqual([]);
    const a = step(c, r.state, { name: "after", payload: { entry_ref: "when.0" } }, 1);
    expect(a.reactions.sounds).toEqual(["die"]);
  });

  it("claim on on.text sets reactions.claim; on.click does not", () => {
    const c = cfgOf(BASE + "barks: { b: [x] }\non:\n  text: { claim: true, play: { bark: b } }\n  click: { claim: true, play: { bark: b } }\n");
    expect(step(c, initState(c), { name: "text", payload: { text: "hi" } }, 1).reactions.claim).toBe(true);
    expect(step(c, initState(c), { name: "click", payload: {} }, 1).reactions.claim).toBe(false);
  });

  it("a delayed claim appears at the trigger, not at `after`", () => {
    const c = cfgOf(BASE + "barks: { b: [x] }\non:\n  text: { claim: true, after_ms: 100, play: { bark: b } }\n");
    const r = step(c, initState(c), { name: "text", payload: {} }, 1);
    expect(r.reactions.claim).toBe(true);
    const a = step(c, r.state, { name: "after", payload: { entry_ref: "on.text.0" } }, 1);
    expect(a.reactions.claim).toBe(false);
    expect(a.reactions.bark).toBe("b");
  });

  it("looks up on.timer.attack.0 (event names with dots)", () => {
    const c = cfgOf(BASE + "barks: { b: [x] }\non:\n  timer.attack: { play: { bark: b } }\n");
    expect(lookupEntry(c, "on.timer.attack.0")?.event).toBe("timer.attack");
    expect(lookupEntry(c, "on.timer.attack.1")).toBeNull();
    expect(lookupEntry(c, "nonsense")).toBeNull();
  });
});
