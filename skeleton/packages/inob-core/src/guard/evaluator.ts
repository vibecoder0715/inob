import type { Ast } from "./ast.js";
import { resolveEventField, resolveStateVar } from "../rules/refs.js";
import type { StateValue } from "../rules/state.js";

export interface EvalContext {
  /** Identifier order: state var, state.<var>, decide.<q>, event.<field>, else string literal. */
  state: Record<string, StateValue>;
  decide: Record<string, string>;       // question name -> chosen label
  event: Record<string, unknown>;       // input payload, or `original` while applying a Delayed_Entry
  setVars: Set<string>;                 // names declared as `set` state vars
  onDebug?: (msg: string) => void;
}

type Val = number | string | boolean | Val[] | Set<string> | null | undefined | object;

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** Evaluate a parsed guard. Never throws; non-boolean results are false. */
export function evalGuard(ast: Ast, ctx: EvalContext): boolean {
  try {
    return truthy(ev(ast, ctx), ctx);
  } catch (e) {
    ctx.onDebug?.(`guard error: ${String(e)}`);
    return false;
  }
}

function truthy(v: Val, ctx: EvalContext): boolean {
  if (typeof v === "boolean") return v;
  ctx.onDebug?.(`guard value is not boolean: ${safeStr(v)}`);
  return false;
}

function ev(a: Ast, ctx: EvalContext): Val {
  switch (a.k) {
    case "num": return a.v;
    case "str": return a.v;
    case "bool": return a.v;
    case "list": return a.items.map((i) => ev(i, ctx));
    case "ident": return resolve(a.v, ctx);
    case "not": return !truthy(ev(a.e, ctx), ctx);
    case "and": return truthy(ev(a.l, ctx), ctx) && truthy(ev(a.r, ctx), ctx);
    case "or": return truthy(ev(a.l, ctx), ctx) || truthy(ev(a.r, ctx), ctx);
    case "cmp": return compare(a.op, ev(a.l, ctx), ev(a.r, ctx), ctx);
    case "in": return member(ev(a.l, ctx), ev(a.r, ctx), ctx);
  }
}

function resolve(name: string, ctx: EvalContext): Val {
  if (own(ctx.state, name)) return ctx.state[name] as Val;
  if (name.startsWith("state.")) {
    const r = resolveStateVar(ctx.state, name.slice(6));
    if (!r.ok) { ctx.onDebug?.(`unknown state var ${name}`); return undefined; }
    // keep sets as sets for `in`
    const raw = ctx.state[name.slice(6)];
    return (raw instanceof Set ? raw : r.value) as Val;
  }
  if (name.startsWith("decide.")) {
    const q = name.slice(7);
    return own(ctx.decide, q) ? ctx.decide[q] : "";
  }
  if (name.startsWith("event.")) {
    const r = resolveEventField(ctx.event, name.slice(6));
    if (!r.ok) { ctx.onDebug?.(`${name} missing`); return undefined; }
    return r.value as Val;
  }
  return name; // a bare word with no match is a string literal (Requirement 20.3)
}

function kind(v: Val): string {
  if (v instanceof Set) return "set";
  if (Array.isArray(v)) return "list";
  if (v === null) return "null";
  return typeof v;
}

function compare(op: string, l: Val, r: Val, ctx: EvalContext): boolean {
  const kl = kind(l);
  const kr = kind(r);
  // Requirement 20.7: different runtime types compare as false (with a debug log).
  if (kl !== kr) { ctx.onDebug?.(`type mismatch in ${op}: ${kl} vs ${kr}`); return false; }
  if (kl !== "number" && kl !== "string" && kl !== "boolean") {
    ctx.onDebug?.(`cannot compare ${kl} with ${op}`); return false;
  }
  switch (op) {
    case "==": return l === r;
    case "!=": return l !== r;
    case "<": return (l as number | string) < (r as number | string);
    case "<=": return (l as number | string) <= (r as number | string);
    case ">": return (l as number | string) > (r as number | string);
    case ">=": return (l as number | string) >= (r as number | string);
    default: return false;
  }
}

function member(l: Val, r: Val, ctx: EvalContext): boolean {
  // `x in s`: membership in a set var or a list literal (Requirement 20.4).
  if (r instanceof Set) return typeof l === "string" || typeof l === "number" ? r.has(String(l)) : false;
  if (Array.isArray(r)) return r.some((x) => kind(x) === kind(l) && x === l);
  ctx.onDebug?.("`in` right side is not a set or list");
  return false;
}

function safeStr(v: Val): string {
  try { return v instanceof Set ? `set(${[...v].join(",")})` : JSON.stringify(v) ?? String(v); } catch { return String(v); }
}
