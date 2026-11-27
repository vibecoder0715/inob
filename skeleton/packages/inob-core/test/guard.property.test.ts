// Feature: inob-skeleton, Property 3: guard printer/parser round trip | Validates: Requirements 20.8
// Feature: inob-skeleton, Property 4: guard parser robustness | Validates: Requirements 20.6, 84.11
// Feature: inob-skeleton, Property 5: guard type-mismatch is false | Validates: Requirements 20.7
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import type { Ast, CmpOp } from "../src/guard/ast.js";
import { parseGuard } from "../src/guard/parser.js";
import { printGuard } from "../src/guard/printer.js";
import { evalGuard, type EvalContext } from "../src/guard/evaluator.js";

const KW = new Set(["and", "or", "not", "in", "true", "false"]);
const arbIdentName = fc
  .array(fc.stringMatching(/^[A-Za-z_][A-Za-z0-9_]{0,5}$/), { minLength: 1, maxLength: 3 })
  .map((a) => a.join("."))
  .filter((s) => !KW.has(s));

const leaf: fc.Arbitrary<Ast> = fc.oneof(
  fc.integer({ min: -1000, max: 1000 }).map((v): Ast => ({ k: "num", v })),
  fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true }).filter((v) => !Object.is(v, -0)).map((v): Ast => ({ k: "num", v })),
  fc.string({ maxLength: 8 }).map((v): Ast => ({ k: "str", v })),
  fc.boolean().map((v): Ast => ({ k: "bool", v })),
  arbIdentName.map((v): Ast => ({ k: "ident", v })),
);
const op = fc.constantFrom<CmpOp>("==", "!=", "<", "<=", ">", ">=");

const { ast: arbAst } = fc.letrec<{ ast: Ast; val: Ast }>((tie) => ({
  val: fc.oneof({ depthSize: "small", withCrossShrink: true }, leaf, fc.array(leaf, { maxLength: 3 }).map((items): Ast => ({ k: "list", items }))),
  ast: fc.oneof(
    { depthSize: "small", withCrossShrink: true },
    tie("val"),
    fc.record({ l: tie("ast"), r: tie("ast") }).map(({ l, r }): Ast => ({ k: "and", l, r })),
    fc.record({ l: tie("ast"), r: tie("ast") }).map(({ l, r }): Ast => ({ k: "or", l, r })),
    tie("ast").map((e): Ast => ({ k: "not", e })),
    fc.record({ op, l: tie("ast"), r: tie("ast") }).map(({ op, l, r }): Ast => ({ k: "cmp", op, l, r })),
    fc.record({ l: tie("ast"), r: tie("val") }).map(({ l, r }): Ast => ({ k: "in", l, r })),
  ),
}));

describe("Property 3: guard printer/parser round trip", () => {
  it("parse(print(a)) equals a", () => {
    fc.assert(
      fc.property(arbAst, (a) => {
        const src = printGuard(a);
        fc.pre(src.length <= 256);
        const p = parseGuard(src);
        if (!p.ok && p.error.message.includes("nested")) return; // depth limit, valid rejection
        expect(p.ok).toBe(true);
        if (p.ok) expect(p.ast).toEqual(a);
      }),
    );
  });
});

describe("Property 4: guard parser robustness", () => {
  const guardish = fc.array(
    fc.constantFrom("hp", " ", "<=", "==", "!=", "and", "or", "not", "in", "(", ")", "[", "]", ",", '"x"', "'y", "1", "1.5", "-2", "event.part", "decide.q", "true", "!", "=", "@"),
    { maxLength: 40 },
  ).map((a) => a.join(" "));
  it("returns an AST or an error with a numeric pos, never throws", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 300 }), fc.fullUnicodeString({ maxLength: 80 }), guardish), (s) => {
        const p = parseGuard(s);
        if (!p.ok) expect(typeof p.error.pos).toBe("number");
      }),
    );
  });
});

describe("Property 5: guard type-mismatch is false", () => {
  const values = fc.oneof(
    fc.integer().map((v) => ({ ast: { k: "num", v } as Ast, type: "number" })),
    fc.string({ maxLength: 5 }).map((v) => ({ ast: { k: "str", v } as Ast, type: "string" })),
    fc.boolean().map((v) => ({ ast: { k: "bool", v } as Ast, type: "boolean" })),
  );
  it("cmp with different runtime types evaluates to false", () => {
    fc.assert(
      fc.property(values, values, op, (l, r, o) => {
        fc.pre(l.type !== r.type);
        const ctx: EvalContext = { state: {}, decide: {}, event: {}, setVars: new Set() };
        expect(evalGuard({ k: "cmp", op: o, l: l.ast, r: r.ast }, ctx)).toBe(false);
      }),
    );
  });
});
