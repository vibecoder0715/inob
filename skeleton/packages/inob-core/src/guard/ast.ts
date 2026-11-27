export type CmpOp = "==" | "!=" | "<" | "<=" | ">" | ">=";

export type Ast =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "bool"; v: boolean }
  | { k: "ident"; v: string }          // dotted identifier, resolved at eval time
  | { k: "list"; items: Ast[] }
  | { k: "not"; e: Ast }
  | { k: "and"; l: Ast; r: Ast }
  | { k: "or"; l: Ast; r: Ast }
  | { k: "cmp"; op: CmpOp; l: Ast; r: Ast }
  | { k: "in"; l: Ast; r: Ast };

/** Every identifier in an AST, in source order (used by the Asset_Validator). */
export function collectIdentifiers(a: Ast, out: string[] = []): string[] {
  switch (a.k) {
    case "ident": out.push(a.v); break;
    case "list": a.items.forEach((i) => collectIdentifiers(i, out)); break;
    case "not": collectIdentifiers(a.e, out); break;
    case "and": case "or": case "cmp": case "in":
      collectIdentifiers(a.l, out); collectIdentifiers(a.r, out); break;
    default: break;
  }
  return out;
}
