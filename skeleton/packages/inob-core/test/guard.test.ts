import { describe, it, expect } from "vitest";
import { parseGuard } from "../src/guard/parser.js";
import { evalGuard, type EvalContext } from "../src/guard/evaluator.js";
import { collectIdentifiers } from "../src/guard/ast.js";
import { resolveRef } from "../src/rules/refs.js";

const ctx = (over: Partial<EvalContext> = {}): EvalContext => ({
  state: { hp: 30, phase: "calm", detached: new Set(["heart"]), alive: true },
  decide: { intent: "greet" },
  event: { part: "heart", damage: 5 },
  setVars: new Set(["detached"]),
  ...over,
});
const run = (src: string, c = ctx()) => {
  const p = parseGuard(src);
  if (!p.ok) throw new Error(p.error.message);
  return evalGuard(p.ast, c);
};

describe("guard parser", () => {
  it("parses and/cmp", () => {
    const p = parseGuard("hp<=40 and phase==calm");
    expect(p.ok && p.ast).toEqual({
      k: "and",
      l: { k: "cmp", op: "<=", l: { k: "ident", v: "hp" }, r: { k: "num", v: 40 } },
      r: { k: "cmp", op: "==", l: { k: "ident", v: "phase" }, r: { k: "ident", v: "calm" } },
    });
  });

  it("follows precedence: not a == b or c", () => {
    const p = parseGuard("not a == b or c");
    expect(p.ok && p.ast).toEqual({
      k: "or",
      l: { k: "not", e: { k: "cmp", op: "==", l: { k: "ident", v: "a" }, r: { k: "ident", v: "b" } } },
      r: { k: "ident", v: "c" },
    });
  });

  it("parses list literals", () => {
    const p = parseGuard("x in [1, 2]");
    expect(p.ok && p.ast).toEqual({ k: "in", l: { k: "ident", v: "x" }, r: { k: "list", items: [{ k: "num", v: 1 }, { k: "num", v: 2 }] } });
  });

  it("rejects input over 256 characters", () => {
    expect(parseGuard("a == " + "1".repeat(260)).ok).toBe(false);
  });

  it("rejects nesting depth 17 and accepts 16", () => {
    expect(parseGuard("(".repeat(16) + "a" + ")".repeat(16)).ok).toBe(true);
    expect(parseGuard("(".repeat(17) + "a" + ")".repeat(17)).ok).toBe(false);
  });

  it("returns a position and an expected token on error", () => {
    const p = parseGuard("hp <");
    expect(p.ok).toBe(false);
    if (!p.ok) {
      expect(p.error.pos).toBe(4);
      expect(p.error.expected).toBeDefined();
    }
  });

  it("rejects numbers with two dots and stray symbols", () => {
    expect(parseGuard("hp == 1.2.3").ok).toBe(false);
    expect(parseGuard("hp = 1").ok).toBe(false);
    expect(parseGuard("hp == 1;").ok).toBe(false);
  });

  it("collects identifiers", () => {
    const p = parseGuard("hp <= 0 and (decide.intent == greet or event.part in detached)");
    expect(p.ok && collectIdentifiers(p.ast)).toEqual(["hp", "decide.intent", "greet", "event.part", "detached"]);
  });
});

describe("guard evaluator", () => {
  it("set membership", () => {
    expect(run("heart in detached")).toBe(true);
    expect(run("lung in detached")).toBe(false);
    expect(run("event.part in detached")).toBe(true);
  });

  it("resolves decide.<question>", () => {
    expect(run('decide.intent == "greet"')).toBe(true);
    expect(run("decide.intent == taunt")).toBe(false);
  });

  it("identifier order: state var shadows a bare word, unknown bare word is a literal", () => {
    expect(run("phase == calm")).toBe(true);
    expect(run("hp == 30", ctx({ state: { hp: 30 } }))).toBe(true);
    expect(run("calm == calm")).toBe(true);
  });

  it("state.<var> equals the bare name", () => {
    expect(run("state.hp <= 30")).toBe(run("hp <= 30"));
    expect(run("state.hp == hp")).toBe(true);
  });

  it("event.part resolves", () => {
    expect(run("event.part == heart")).toBe(true);
    expect(run("event.damage > 4")).toBe(true);
  });

  it("type mismatch is false and logs a debug message", () => {
    const logs: string[] = [];
    expect(run('hp == "5"', ctx({ onDebug: (m) => logs.push(m) }))).toBe(false);
    expect(logs.some((l) => l.includes("type mismatch"))).toBe(true);
  });

  it("prototype keys never resolve", () => {
    expect(run("event.toString == x")).toBe(false);
    expect(run("toString == toString")).toBe(true); // bare word literal
  });

  it("not / or / boolean state", () => {
    expect(run("alive and not (hp > 50)")).toBe(true);
    expect(run("hp > 50 or alive == false")).toBe(false);
  });
});

describe("reference resolver", () => {
  const vars = { hp: 9, s: new Set(["b", "a"]) };
  it("resolves event fields and state vars", () => {
    expect(resolveRef("event.damage", { vars, event: { damage: 5 } })).toEqual({ ok: true, value: 5 });
    expect(resolveRef("event.damage", { vars, event: { damage: undefined } })).toEqual({ ok: false });
    expect(resolveRef("event.tostring", { vars, event: {} })).toEqual({ ok: false });
    expect(resolveRef("event.toString", { vars, event: {} })).toEqual({ ok: true, value: "event.toString" }); // not a ref (uppercase)
    expect(resolveRef("state.s", { vars, event: {} })).toEqual({ ok: true, value: ["a", "b"] });
    expect(resolveRef("hello", { vars, event: {} })).toEqual({ ok: true, value: "hello" });
  });
});
