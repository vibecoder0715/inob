import type { Ast } from "./ast.js";

/** Print an AST so that parseGuard(printGuard(a)) is structurally equal to a (Requirement 20.8). */
export function printGuard(a: Ast): string {
  switch (a.k) {
    case "num": return String(a.v);
    case "str": return '"' + a.v.replace(/[\\"]/g, (c) => "\\" + c) + '"';
    case "bool": return String(a.v);
    case "ident": return a.v;
    case "list": return "[" + a.items.map(wrap).join(", ") + "]";
    case "not": return "not " + wrap(a.e);
    case "and": return wrap(a.l) + " and " + wrap(a.r);
    case "or": return wrap(a.l) + " or " + wrap(a.r);
    case "cmp": return wrap(a.l) + " " + a.op + " " + wrap(a.r);
    case "in": return wrap(a.l) + " in " + wrap(a.r);
  }
}

// Parenthesize compound children so precedence is preserved exactly.
function wrap(a: Ast): string {
  return a.k === "and" || a.k === "or" || a.k === "cmp" || a.k === "in" || a.k === "not"
    ? "(" + printGuard(a) + ")"
    : printGuard(a);
}
