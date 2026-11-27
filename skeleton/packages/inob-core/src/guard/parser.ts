// Recursive-descent guard parser (Requirement 20.1). Grammar:
//   expr := or
//   or   := and ("or" and)*
//   and  := not ("and" not)*
//   not  := "not" not | cmp
//   cmp  := value (op value | "in" value)?
//   value:= number | string | "true" | "false" | ident | list | "(" expr ")"
//   list := "[" (value ("," value)*)? "]"
import { tokenize, type Tok } from "./tokenizer.js";
import type { Ast, CmpOp } from "./ast.js";

export interface ParseError { pos: number; message: string; expected?: string }
export type ParseResult = { ok: true; ast: Ast } | { ok: false; error: ParseError };

export const MAX_GUARD_DEPTH = 16;

export function parseGuard(src: string): ParseResult {
  if (typeof src !== "string") return { ok: false, error: { pos: 0, message: "guard must be a string" } };
  const t = tokenize(src);
  if (!t.ok) return { ok: false, error: t.error };
  const toks = t.toks;
  if (toks.length === 0) return { ok: false, error: { pos: 0, message: "empty guard", expected: "a value" } };
  let p = 0;
  let depth = 0;

  const peek = (): Tok | undefined => toks[p];
  const isKw = (v: string) => { const tk = peek(); return tk?.t === "kw" && tk.v === v; };
  const isSym = (v: string) => { const tk = peek(); return tk?.t === "sym" && tk.v === v; };
  const fail = (pos: number, message: string, expected?: string): ParseResult =>
    ({ ok: false, error: expected === undefined ? { pos, message } : { pos, message, expected } });

  function orExpr(): ParseResult {
    let l = andExpr(); if (!l.ok) return l;
    while (isKw("or")) {
      p++;
      const r = andExpr(); if (!r.ok) return r;
      l = { ok: true, ast: { k: "or", l: l.ast, r: r.ast } };
    }
    return l;
  }
  function andExpr(): ParseResult {
    let l = notExpr(); if (!l.ok) return l;
    while (isKw("and")) {
      p++;
      const r = notExpr(); if (!r.ok) return r;
      l = { ok: true, ast: { k: "and", l: l.ast, r: r.ast } };
    }
    return l;
  }
  function notExpr(): ParseResult {
    if (isKw("not")) {
      p++;
      const e = notExpr(); if (!e.ok) return e;
      return { ok: true, ast: { k: "not", e: e.ast } };
    }
    return cmpExpr();
  }
  function cmpExpr(): ParseResult {
    const l = value(); if (!l.ok) return l;
    const tk = peek();
    if (tk?.t === "op") {
      p++;
      const r = value(); if (!r.ok) return r;
      return { ok: true, ast: { k: "cmp", op: tk.v as CmpOp, l: l.ast, r: r.ast } };
    }
    if (tk?.t === "kw" && tk.v === "in") {
      p++;
      const r = value(); if (!r.ok) return r;
      return { ok: true, ast: { k: "in", l: l.ast, r: r.ast } };
    }
    return l;
  }
  // Enter "(" or "[": depth counts bracket nesting only.
  function nested(body: () => ParseResult): ParseResult {
    const pos = peek()?.pos ?? src.length;
    if (++depth > MAX_GUARD_DEPTH) return fail(pos, `guard nested deeper than ${MAX_GUARD_DEPTH}`);
    p++; // consume the opening symbol
    const r = body();
    depth--;
    return r;
  }
  function value(): ParseResult {
    const tk = peek();
    if (!tk) return fail(src.length, "unexpected end of guard", "a value");
    if (tk.t === "num") { p++; return { ok: true, ast: { k: "num", v: tk.v } }; }
    if (tk.t === "str") { p++; return { ok: true, ast: { k: "str", v: tk.v } }; }
    if (tk.t === "kw" && (tk.v === "true" || tk.v === "false")) { p++; return { ok: true, ast: { k: "bool", v: tk.v === "true" } }; }
    if (tk.t === "ident") { p++; return { ok: true, ast: { k: "ident", v: tk.v } }; }
    if (tk.t === "sym" && tk.v === "(") {
      return nested(() => {
        const e = orExpr(); if (!e.ok) return e;
        if (!isSym(")")) return fail(peek()?.pos ?? src.length, "missing closing parenthesis", ")");
        p++;
        return e;
      });
    }
    if (tk.t === "sym" && tk.v === "[") {
      return nested(() => {
        const items: Ast[] = [];
        if (!isSym("]")) {
          for (;;) {
            const v = value(); if (!v.ok) return v;
            items.push(v.ast);
            if (isSym(",")) { p++; continue; }
            break;
          }
        }
        if (!isSym("]")) return fail(peek()?.pos ?? src.length, "missing closing bracket", "] or ,");
        p++;
        return { ok: true, ast: { k: "list", items } };
      });
    }
    return fail(tk.pos, "unexpected token", "a number, string, true, false, name, list, or (");
  }

  const res = orExpr();
  if (!res.ok) return res;
  if (p !== toks.length) return fail(peek()?.pos ?? src.length, "trailing tokens", "and, or, or end of guard");
  return res;
}
