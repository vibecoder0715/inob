// Hand-written guard tokenizer. No eval, no new Function, no third-party engine (Requirement 20.2).
export type Kw = "and" | "or" | "not" | "in" | "true" | "false";
export type Sym = "(" | ")" | "[" | "]" | ",";

export type Tok =
  | { t: "num"; v: number; pos: number }
  | { t: "str"; v: string; pos: number }
  | { t: "ident"; v: string; pos: number }
  | { t: "op"; v: string; pos: number }      // == != < <= > >=
  | { t: "sym"; v: Sym; pos: number }
  | { t: "kw"; v: Kw; pos: number };

export interface TokenizeError { pos: number; message: string; expected?: string }
export type TokenizeResult = { ok: true; toks: Tok[] } | { ok: false; error: TokenizeError };

export const MAX_GUARD_LENGTH = 256;
const KW = new Set<string>(["and", "or", "not", "in", "true", "false"]);
const NUM_RE = /^-?[0-9]+(\.[0-9]+)?([eE][+-]?[0-9]+)?/;
const IDENT_START = /[A-Za-z_]/;
const IDENT_CHAR = /[A-Za-z0-9_.]/;

export function tokenize(src: string): TokenizeResult {
  if (src.length > MAX_GUARD_LENGTH) {
    return { ok: false, error: { pos: MAX_GUARD_LENGTH, message: `guard longer than ${MAX_GUARD_LENGTH} characters` } };
  }
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (c === " " || c === "\t" || c === "\n" || c === "\r") { i++; continue; }
    const pos = i;
    if (c === "(" || c === ")" || c === "[" || c === "]" || c === ",") {
      toks.push({ t: "sym", v: c, pos }); i++; continue;
    }
    if (c === "=" || c === "!" || c === "<" || c === ">") {
      const two = src.slice(i, i + 2);
      if (two === "==" || two === "!=" || two === "<=" || two === ">=") { toks.push({ t: "op", v: two, pos }); i += 2; continue; }
      if (c === "<" || c === ">") { toks.push({ t: "op", v: c, pos }); i++; continue; }
      return { ok: false, error: { pos, message: `unexpected "${c}"`, expected: c === "=" ? "==" : "!=" } };
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let s = "";
      while (j < src.length && src[j] !== c) {
        if (src[j] === "\\" && j + 1 < src.length) { s += src[j + 1]; j += 2; } else { s += src[j]; j++; }
      }
      if (j >= src.length) return { ok: false, error: { pos, message: "unterminated string", expected: c } };
      toks.push({ t: "str", v: s, pos }); i = j + 1; continue;
    }
    if (/[0-9]/.test(c) || (c === "-" && /[0-9]/.test(src[i + 1] ?? ""))) {
      const m = NUM_RE.exec(src.slice(i));
      const text = m?.[0] ?? "";
      const after = src[i + text.length] ?? "";
      const num = Number(text);
      if (!text || /[0-9.A-Za-z_]/.test(after) || !Number.isFinite(num)) {
        return { ok: false, error: { pos, message: "bad number" } };
      }
      toks.push({ t: "num", v: num, pos }); i += text.length; continue;
    }
    if (IDENT_START.test(c)) {
      let j = i + 1;
      while (j < src.length && IDENT_CHAR.test(src[j]!)) j++;
      const w = src.slice(i, j);
      if (w.endsWith(".") || w.includes("..")) return { ok: false, error: { pos, message: `bad identifier "${w}"` } };
      if (KW.has(w)) toks.push({ t: "kw", v: w as Kw, pos });
      else toks.push({ t: "ident", v: w, pos });
      i = j; continue;
    }
    return { ok: false, error: { pos, message: `unexpected "${c}"` } };
  }
  return { ok: true, toks };
}
