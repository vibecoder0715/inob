import type { ObjectConfig } from "../schema/object-schema.js";

export type StateValue = number | string | boolean | Set<string>;

/** A Delayed_Entry that fired and waits for its `after` Event (Requirement 98.1). */
export interface PendingEntry {
  original: Record<string, unknown>;   // payload of the triggering Event, used for event.<field> (98.5)
  trigger: string;                     // triggering Event name, for logs
}

export interface ObjectState {
  vars: Record<string, StateValue>;
  /** Which guards were true after the previous event, by guard index (edge trigger). */
  guardsTrue: boolean[];
  /** Pending Delayed_Entries keyed by entry_ref ("on.<event>.<i>" | "when.<i>"), at most 16. */
  pending: Record<string, PendingEntry>;
}

export function initState(cfg: ObjectConfig): ObjectState {
  const vars: Record<string, StateValue> = {};
  for (const [name, def] of Object.entries(cfg.state ?? {})) {
    vars[name] = def.type === "set" ? new Set(def.start) : def.start;
  }
  return { vars, guardsTrue: (cfg.when ?? []).map(() => false), pending: {} };
}

export function cloneState(s: ObjectState): ObjectState {
  const vars: Record<string, StateValue> = {};
  for (const [k, v] of Object.entries(s.vars)) vars[k] = v instanceof Set ? new Set(v) : v;
  const pending: Record<string, PendingEntry> = {};
  for (const [k, p] of Object.entries(s.pending ?? {})) pending[k] = { original: { ...p.original }, trigger: p.trigger };
  return { vars, guardsTrue: [...s.guardsTrue], pending };
}

export function setVarNames(cfg: ObjectConfig): Set<string> {
  return new Set(Object.entries(cfg.state ?? {}).filter(([, d]) => d.type === "set").map(([k]) => k));
}

/** Plain-JSON view of state vars (sets become sorted arrays), for prompts, logs, and the bus. */
export function stateSnapshot(s: ObjectState): Record<string, number | string | boolean | string[]> {
  const out: Record<string, number | string | boolean | string[]> = {};
  for (const k of Object.keys(s.vars).sort()) {
    const v = s.vars[k]!;
    out[k] = v instanceof Set ? [...v].sort() : v;
  }
  return out;
}

/** Short one-line state summary for the LLM prompt, e.g. "hp=40, phase=angry, detached=[heart]". */
export function stateSummary(s: ObjectState): string {
  const snap = stateSnapshot(s);
  const parts = Object.entries(snap).map(([k, v]) => `${k}=${Array.isArray(v) ? `[${v.join(", ")}]` : String(v)}`);
  return parts.length ? parts.join(", ") : "(none)";
}
