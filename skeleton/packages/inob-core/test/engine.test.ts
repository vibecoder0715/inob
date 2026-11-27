import { describe, it, expect } from "vitest";
import { step, type InboundEvent } from "../src/rules/engine.js";
import { initState, cloneState, type ObjectState } from "../src/rules/state.js";
import { BASE, cfgOf, goblin } from "./fixtures.js";

const ev = (name: string, payload: Record<string, unknown> = {}): InboundEvent => ({ name, payload });

function runAll(cfg: ReturnType<typeof goblin>, events: InboundEvent[], s0?: ObjectState) {
  let s = s0 ?? initState(cfg);
  const all = [];
  for (const e of events) {
    const r = step(cfg, s, e, 1);
    all.push(r);
    s = r.state;
  }
  return { state: s, results: all };
}

describe("rules engine", () => {
  it("Example A: one slash", () => {
    const g = goblin();
    const r = step(g, initState(g), ev("slash"), 1);
    expect(r.state.vars["hp"]).toBe(90);
    expect(r.state.vars["combo"]).toBe(1);
    expect(r.reactions.action).toBe("Hit");
    expect(r.reactions.sounds).toEqual(["hit"]);
    expect(r.reactions.bark).toBe("hurt");
    expect(r.reactions.emit).toEqual([{ name: "hit", payload: {} }]);
  });

  it("Example B: six slashes enrage the goblin exactly once", () => {
    const g = goblin();
    const { state, results } = runAll(g, Array.from({ length: 6 }, () => ev("slash")));
    expect(state.vars["hp"]).toBe(40);
    expect(state.vars["phase"]).toBe("angry");
    const last = results[5]!.reactions;
    expect(last.action).toBe("Roar");
    expect(last.askAi?.prompt).toBe("You are now enraged.");
    expect(results.slice(0, 5).every((r) => r.reactions.askAi === undefined)).toBe(true);
  });

  it("clamps at the minimum and the death guard fires once", () => {
    const g = goblin();
    const s = initState(g);
    s.vars["hp"] = 5;
    const { results } = runAll(g, [ev("slash"), ev("slash"), ev("slash")], s);
    expect(results[0]!.state.vars["hp"]).toBe(0);
    expect(results[0]!.reactions.action).toBe("Death");
    expect(results[0]!.state.vars["phase"]).toBe("dead");
    expect(results[1]!.reactions.action).toBe("Hit");
    expect(results[1]!.reactions.askAi).toBeUndefined();
  });

  it("merge rule keeps the last action and all sounds", () => {
    const g = goblin();
    const s = initState(g);
    s.vars["hp"] = 10;
    const r = step(g, s, ev("slash"), 1);
    expect(r.reactions.action).toBe("Death");
    expect(r.reactions.sounds).toEqual(["hit", "die"]);
  });

  it("repeat: true fires on every true event", () => {
    const c = cfgOf(BASE + "barks: { b: [x] }\nstate: { n: { type: number, min: 0, max: 9, start: 0 } }\non: { tick: { do: [ { inc: n } ] } }\nwhen:\n  - if: n >= 1\n    repeat: true\n    play: { bark: b }\n");
    const { results } = runAll(c, [ev("tick"), ev("tick"), ev("tick")]);
    expect(results.map((r) => r.reactions.bark)).toEqual(["b", "b", "b"]);
  });

  it("handler list entries with if: event.part == heart", () => {
    const c = cfgOf(BASE + "state: { detached: { type: set, start: [] } }\non:\n  part_click:\n    - if: event.part == heart\n      do: [ { add: detached, value: event.part } ]\n    - if: event.part != heart\n      play: { action: Shake }\n");
    const a = step(c, initState(c), ev("part_click", { part: "heart" }), 1);
    expect([...(a.state.vars["detached"] as Set<string>)]).toEqual(["heart"]);
    const b = step(c, initState(c), ev("part_click", { part: "lung" }), 1);
    expect(b.reactions.action).toBe("Shake");
  });

  it("invalid enum set keeps the old value, full set ignores add, toggle flips", () => {
    const c = cfgOf(BASE + "state:\n  p: { type: enum, values: [a, b], start: a }\n  s: { type: set, start: [x], max_size: 1 }\n  f: { type: boolean, start: false }\non: { go: { do: [ { set: p, to: zzz }, { add: s, value: y }, { toggle: f } ] } }\n");
    const r = step(c, initState(c), ev("go"), 1);
    expect(r.state.vars["p"]).toBe("a");
    expect([...(r.state.vars["s"] as Set<string>)]).toEqual(["x"]);
    expect(r.state.vars["f"]).toBe(true);
    expect(r.log.map((l) => l.code)).toEqual(expect.arrayContaining(["W_ENUM_SET", "W_SET_FULL"]));
  });

  it("a missing event field skips the op with a warning", () => {
    const c = cfgOf(BASE + "state: { hp: { type: number, min: 0, max: 100, start: 100 } }\non: { hit: { do: [ { dec: hp, by: event.damage } ] } }\n");
    const r = step(c, initState(c), ev("hit"), 1);
    expect(r.state.vars["hp"]).toBe(100);
    expect(r.log.some((l) => l.code === "W_EVENT_FIELD")).toBe(true);
    const r2 = step(c, initState(c), ev("hit", { damage: 7 }), 1);
    expect(r2.state.vars["hp"]).toBe(93);
  });

  it("does not mutate the input state", () => {
    const g = goblin();
    const s = initState(g);
    const before = cloneState(s);
    step(g, s, ev("slash"), 1);
    expect(s).toEqual(before);
  });

  it("returns E_ENGINE on an internal error instead of throwing", () => {
    const g = goblin();
    const broken = { ...g, on: { slash: { do: [{ dec: "hp" }] } } } as unknown as typeof g;
    const s = initState(g);
    // Force an internal error: vars getter that throws
    const evil = { ...s, vars: new Proxy(s.vars, { ownKeys() { throw new Error("boom"); } }) };
    const r = step(broken, evil, ev("slash"), 1);
    expect(r.log[0]?.code).toBe("E_ENGINE");
    expect(r.state).toBe(evil);
  });

  it("ignores events with no handler", () => {
    const g = goblin();
    const r = step(g, initState(g), ev("unknown_event"), 1);
    expect(r.reactions.action).toBeUndefined();
    expect(r.state.vars["hp"]).toBe(100);
  });
});
