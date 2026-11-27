import type { ObjectConfig, EmitEntryConfig } from "../schema/object-schema.js";

export { MAX_PENDING } from "../schema/reserved.js";

/** Common shape of a handler entry and a Guard. */
export interface EntryLike {
  if?: string | undefined;
  do?: Record<string, unknown>[] | undefined;
  play?: Record<string, unknown> | undefined;
  ask_ai?: string | { prompt: string; fallback?: string[] | undefined } | undefined;
  emit?: EmitEntryConfig[] | undefined;
  claim?: boolean | undefined;
  after_ms?: number | undefined;
  restart?: boolean | undefined;
  cancel_if?: string | undefined;
  repeat?: boolean | undefined;
}

export const handlerRef = (event: string, i: number) => `on.${event}.${i}`;
export const guardRef = (i: number) => `when.${i}`;

/** entryRef("on", "slash", 0) -> "on.slash.0"; entryRef("when", 2) -> "when.2". */
export function entryRef(kind: "on", event: string, i: number): string;
export function entryRef(kind: "when", i: number): string;
export function entryRef(kind: "on" | "when", a: string | number, b?: number): string {
  return kind === "on" ? handlerRef(String(a), b ?? 0) : guardRef(Number(a));
}

/** Handler entries for an Event name, always as a list. */
export function handlersFor(cfg: ObjectConfig, event: string): EntryLike[] {
  if (!cfg.on || !Object.prototype.hasOwnProperty.call(cfg.on, event)) return [];
  const h = cfg.on[event];
  return (h ? (Array.isArray(h) ? h : [h]) : []) as EntryLike[];
}

/** Parse "on.<event>.<i>" (split at the LAST dot, event names may contain dots) or "when.<i>". */
export function lookupEntry(cfg: ObjectConfig, ref: string): { entry: EntryLike; kind: "on" | "when"; event?: string } | null {
  if (ref.startsWith("when.")) {
    const s = ref.slice(5);
    const i = /^\d+$/.test(s) ? Number(s) : NaN;
    const g = Number.isInteger(i) ? cfg.when?.[i] : undefined;
    return g ? { entry: g as EntryLike, kind: "when" } : null;
  }
  if (ref.startsWith("on.")) {
    const rest = ref.slice(3);
    const dot = rest.lastIndexOf(".");
    if (dot < 1) return null;
    const event = rest.slice(0, dot);
    const s = rest.slice(dot + 1);
    const i = /^\d+$/.test(s) ? Number(s) : NaN;
    const e = Number.isInteger(i) ? handlersFor(cfg, event)[i] : undefined;
    return e ? { entry: e, kind: "on", event } : null;
  }
  return null;
}
