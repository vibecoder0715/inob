// One resolver for `event.<field>` and `state.<var>`, shared by ops, emits, and guards,
// so the three can never disagree (Requirements 11.8, 21.7, 24.6, 24.7).
import type { StateValue } from "./state.js";
import { EVENT_REF_RE, STATE_REF_RE } from "../schema/reserved.js";

export type RefResult = { ok: true; value: unknown } | { ok: false };

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** event.<field>: an own property of the payload with a defined value. Prototype keys never resolve. */
export function resolveEventField(payload: Record<string, unknown>, field: string): RefResult {
  if (!payload || !own(payload, field)) return { ok: false };
  const v = payload[field];
  return v === undefined ? { ok: false } : { ok: true, value: v };
}

/** state.<var>: a Set becomes a sorted array so payloads are plain JSON and deterministic. */
export function resolveStateVar(vars: Record<string, StateValue>, name: string): RefResult {
  if (!own(vars, name)) return { ok: false };
  const v = vars[name]!;
  return { ok: true, value: v instanceof Set ? [...v].sort() : v };
}

/** Resolve a reference string, or pass a literal through unchanged. */
export function resolveRef(
  v: unknown, ctx: { vars: Record<string, StateValue>; event: Record<string, unknown> },
): RefResult {
  if (typeof v === "string" && STATE_REF_RE.test(v)) return resolveStateVar(ctx.vars, v.slice(6));
  if (typeof v === "string" && EVENT_REF_RE.test(v)) return resolveEventField(ctx.event, v.slice(6));
  return { ok: true, value: v };
}

/** A value from an Emit_Entry payload: a reference string, or a literal. */
export function resolvePayloadValue(
  v: unknown, vars: Record<string, StateValue>, event: Record<string, unknown>,
): RefResult {
  return resolveRef(v, { vars, event });
}
