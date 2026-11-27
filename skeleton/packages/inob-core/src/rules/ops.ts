// Apply one op; clamp after every write (Requirement 21).
import type { ObjectConfig } from "../schema/object-schema.js";
import type { ObjectState } from "./state.js";
import type { Issue } from "../util/result.js";
import { resolveEventField } from "./refs.js";
import { EVENT_REF_RE } from "../schema/reserved.js";

export type OpRecord = Record<string, unknown>;

export function applyOp(
  cfg: ObjectConfig, state: ObjectState, op: OpRecord,
  event: Record<string, unknown>, log: Issue[],
): void {
  const def = (name: string) => (Object.prototype.hasOwnProperty.call(cfg.state ?? {}, name) ? cfg.state![name] : undefined);
  const resolveValue = (v: unknown): { ok: true; value: unknown } | { ok: false } => {
    if (typeof v === "string" && EVENT_REF_RE.test(v)) {
      const r = resolveEventField(event, v.slice(6));
      if (!r.ok) { log.push(warn("W_EVENT_FIELD", `${v} missing; op skipped`)); return { ok: false }; } // 21.7
      return r;
    }
    return { ok: true, value: v };
  };

  if ("set" in op) {
    const name = String(op["set"]); const d = def(name); if (!d) return;
    const r = resolveValue(op["to"]); if (!r.ok) return;
    const val = r.value;
    if (d.type === "number") {
      const n = typeof val === "number" ? val : Number(val);
      if (!Number.isFinite(n)) { log.push(warn("W_SET_NOT_FINITE", `set ${name} to non-number "${String(val)}" ignored`)); return; }
      state.vars[name] = clamp(n, d.min, d.max);
    } else if (d.type === "enum") {
      if (d.values.includes(String(val))) state.vars[name] = String(val);
      else log.push(warn("W_ENUM_SET", `set ${name} to invalid "${String(val)}" ignored`)); // 21.3
    } else if (d.type === "boolean") {
      state.vars[name] = val === true || val === "true";
    } else {
      log.push(warn("W_OP_TYPE", `set on set var ${name} ignored; use add/remove`));
    }
    return;
  }
  if ("inc" in op || "dec" in op) {
    const isInc = "inc" in op;
    const name = String(isInc ? op["inc"] : op["dec"]); const d = def(name);
    if (!d || d.type !== "number") return;
    let by = 1;                                              // default (11.7)
    const rawBy = op["by"];
    if (typeof rawBy === "number") by = rawBy;
    else if (typeof rawBy === "string") {                    // by: event.<field> (21.8)
      const r = resolveEventField(event, rawBy.slice(6));
      if (!r.ok) { log.push(warn("W_EVENT_FIELD", `${rawBy} missing; op skipped`)); return; }
      if (typeof r.value !== "number" || !Number.isFinite(r.value)) {
        log.push(warn("W_BY_NOT_FINITE", `${rawBy} is not a finite number; op skipped`)); return;
      }
      by = r.value;
    }
    if (!Number.isFinite(by)) return;
    const cur = state.vars[name] as number;
    state.vars[name] = clamp(isInc ? cur + by : cur - by, d.min, d.max); // 21.1
    return;
  }
  if ("add" in op) {
    const name = String(op["add"]); const d = def(name); if (!d || d.type !== "set") return;
    const r = resolveValue(op["value"]); if (!r.ok) return;
    const s = state.vars[name] as Set<string>;
    const v = String(r.value);
    if (s.has(v)) return;
    if (s.size >= d.max_size) { log.push(warn("W_SET_FULL", `set ${name} at max_size; add ignored`)); return; } // 21.4
    s.add(v);
    return;
  }
  if ("remove" in op) {
    const name = String(op["remove"]); const d = def(name); if (!d || d.type !== "set") return;
    const r = resolveValue(op["value"]); if (!r.ok) return;
    (state.vars[name] as Set<string>).delete(String(r.value));
    return;
  }
  if ("toggle" in op) {
    const name = String(op["toggle"]); const d = def(name); if (!d || d.type !== "boolean") return;
    state.vars[name] = !(state.vars[name] as boolean);      // 21.5
  }
}

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const warn = (code: string, message: string): Issue => ({ code, message, path: "", severity: "warning" });
