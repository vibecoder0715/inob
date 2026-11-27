import type { ObjectConfig } from "../schema/object-schema.js";
import type { ObjectState } from "./state.js";

/** Pure: interval in ms for each timer in the current state, or null when stopped (by_state value 0). */
export function timerIntervals(cfg: ObjectConfig, state: ObjectState): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const [name, t] of Object.entries(cfg.timers ?? {})) {
    let ms: number = t.every_ms;
    if (t.by_state) {
      const key = String(state.vars[t.by_state.var]);   // enum value or "true"/"false"
      const v = Object.prototype.hasOwnProperty.call(t.by_state.every_ms, key) ? t.by_state.every_ms[key] : undefined;
      if (v !== undefined) ms = v;                        // a value not listed keeps every_ms
    }
    out[name] = ms === 0 ? null : ms;
  }
  return out;
}

/** Names whose interval changed between two results; the Scheduler restarts or stops them (98.13). */
export function changedTimers(a: Record<string, number | null>, b: Record<string, number | null>): string[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => a[k] !== b[k]).sort();
}
