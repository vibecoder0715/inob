// The pure `step` function (Requirements 21–24, 98). No clock, no random, no I/O.
import type { ObjectConfig } from "../schema/object-schema.js";
import { cloneState, setVarNames, type ObjectState } from "./state.js";
import { applyOp, type OpRecord } from "./ops.js";
import { emptyReaction, mergeInto, type Reaction } from "./reactions.js";
import { resolveEmits } from "./emit.js";
import { handlerRef, guardRef, handlersFor, lookupEntry, type EntryLike } from "./delayed.js";
import { parseGuard, type ParseResult } from "../guard/parser.js";
import { evalGuard, type EvalContext } from "../guard/evaluator.js";
import { RESERVED_EVENT_AFTER, CLAIMABLE_EVENTS, MAX_PENDING } from "../schema/reserved.js";
import type { Issue } from "../util/result.js";

export interface InboundEvent {
  /** e.g. "slash", "text", "others.hit", "timer.tick", "after" */
  name: string;
  /** Event payload. Decider answers live under payload.decide (question -> label). */
  payload: Record<string, unknown>;
}

export interface StepResult {
  state: ObjectState;
  reactions: Reaction;
  log: Issue[];
}

export function step(cfg: ObjectConfig, prev: ObjectState, event: InboundEvent, _seed: number): StepResult {
  const log: Issue[] = [];
  try {
    if (event.name === RESERVED_EVENT_AFTER) return stepAfter(cfg, prev, event, log);

    const state = cloneState(prev);                       // 23.3: never mutate input
    const acc = emptyReaction();
    const payload = event.payload ?? {};
    const g = guardTester(cfg, state, payload, log);

    // (a) matching on.<event> handler entries, top to bottom
    handlersFor(cfg, event.name).forEach((h, i) => {
      if (!g(h.if)) return;
      const ref = handlerRef(event.name, i);
      // Claim is added at the triggering Event, also for Delayed_Entries (29.10, 98.11).
      if (h.claim && CLAIMABLE_EVENTS.has(event.name)) mergeInto(acc, { claim: true });
      if (h.after_ms !== undefined) { schedule(state, acc, h, ref, event, log); return; }
      applyEntry(cfg, state, acc, h, ref, payload, log);
    });

    // (b) when guards, top to bottom, after all updates are clamped (22.1, 22.2)
    runGuards(cfg, prev, state, acc, payload, log);
    return { state, reactions: acc, log };
  } catch (e) {
    // 23.4: never throw; return the input unchanged plus an error log.
    return { state: prev, reactions: emptyReaction(), log: [{ code: "E_ENGINE", message: String(e), path: "", severity: "error" }] };
  }
}

// ---- guard compile cache (pure: the same text always gives the same AST) ----
const guardCache = new Map<string, ParseResult>();
function compiled(src: string): ParseResult {
  let r = guardCache.get(src);
  if (!r) {
    r = parseGuard(src);
    if (guardCache.size > 1024) guardCache.clear();
    guardCache.set(src, r);
  }
  return r;
}

function guardTester(cfg: ObjectConfig, state: ObjectState, payload: Record<string, unknown>, log: Issue[]) {
  const setVars = setVarNames(cfg);
  const rawDecide = payload["decide"];
  const decide: Record<string, string> = {};
  if (rawDecide && typeof rawDecide === "object") {
    for (const [k, v] of Object.entries(rawDecide as Record<string, unknown>)) {
      // accept either a label string or a Decision object
      if (typeof v === "string") decide[k] = v;
      else if (v && typeof v === "object" && typeof (v as { label?: unknown }).label === "string") decide[k] = (v as { label: string }).label;
    }
  }
  return (src: string | undefined): boolean => {
    if (!src) return true;
    const p = compiled(src);
    if (!p.ok) { log.push({ code: "E_GUARD", message: `${src}: ${p.error.message} at ${p.error.pos}`, path: "", severity: "error" }); return false; }
    const ctx: EvalContext = {
      state: state.vars, decide, event: payload, setVars,
      onDebug: (m) => log.push({ code: "D_GUARD", message: m, path: "", severity: "warning" }),
    };
    return evalGuard(p.ast, ctx);
  };
}

/** Apply ops, then collect play/ask_ai/emit. Emits see the state after this entry's ops (24.6). */
function applyEntry(
  cfg: ObjectConfig, state: ObjectState, acc: Reaction, h: EntryLike, ref: string,
  payload: Record<string, unknown>, log: Issue[],
): void {
  for (const op of (h.do ?? []) as OpRecord[]) applyOp(cfg, state, op, payload, log);
  collect(acc, h);
  const emit = resolveEmits(h.emit, state.vars, payload, ref, log);
  if (emit.length) mergeInto(acc, { emit });
}

/** 98.1, 98.7, 98.8: record the pending entry and return a schedule Reaction; defer effects. */
function schedule(state: ObjectState, acc: Reaction, h: EntryLike, ref: string, event: InboundEvent, log: Issue[]): void {
  const after_ms = h.after_ms!;
  const entry = { original: { ...(event.payload ?? {}) }, trigger: event.name };
  if (state.pending[ref]) {
    if (!h.restart) return;                                     // restart: false ignores the trigger
    state.pending[ref] = entry;
    mergeInto(acc, { schedules: [{ entry_ref: ref, after_ms, replace: true }] });
    return;
  }
  if (Object.keys(state.pending).length >= MAX_PENDING) {
    log.push({ code: "W_PENDING_FULL", message: `${ref} ignored: ${MAX_PENDING} Delayed_Entries pending`, path: ref, severity: "warning" });
    return;
  }
  state.pending[ref] = entry;
  mergeInto(acc, { schedules: [{ entry_ref: ref, after_ms, replace: false }] });
}

function runGuards(
  cfg: ObjectConfig, prev: ObjectState, state: ObjectState, acc: Reaction,
  payload: Record<string, unknown>, log: Issue[],
): void {
  const g = guardTester(cfg, state, payload, log);
  const guards = (cfg.when ?? []) as EntryLike[];
  const next = guards.map((_, i) => state.guardsTrue[i] ?? false);
  for (let i = 0; i < guards.length; i++) {
    const guard = guards[i]!;
    const nowTrue = g(guard.if);                                // evaluated once per event
    const wasTrue = prev.guardsTrue[i] ?? false;
    next[i] = nowTrue;
    const fire = guard.repeat ? nowTrue : nowTrue && !wasTrue;  // 22.4 / 22.5
    if (!fire) continue;
    const ref = guardRef(i);
    if (guard.after_ms !== undefined) { schedule(state, acc, guard, ref, { name: "when", payload }, log); continue; }
    applyEntry(cfg, state, acc, guard, ref, payload, log);
  }
  state.guardsTrue = next;
}

/** Event `after { entry_ref, original }` (Requirement 98.5, 98.6, 98.9). */
function stepAfter(cfg: ObjectConfig, prev: ObjectState, event: InboundEvent, log: Issue[]): StepResult {
  const ref = String(event.payload?.["entry_ref"] ?? "");
  const found = lookupEntry(cfg, ref);
  const pending = prev.pending[ref];
  if (!found || !pending) {
    log.push({ code: "W_AFTER_UNKNOWN", message: `after for unknown or not pending entry "${ref}"`, path: ref, severity: "warning" });
    return { state: prev, reactions: emptyReaction(), log };   // 98.9: state unchanged
  }
  const state = cloneState(prev);
  const acc = emptyReaction();
  const rawOriginal = event.payload["original"];
  const original = rawOriginal && typeof rawOriginal === "object" ? (rawOriginal as Record<string, unknown>) : pending.original;
  delete state.pending[ref];
  const g = guardTester(cfg, state, original, log);
  if (found.entry.cancel_if && g(found.entry.cancel_if)) {
    log.push({ code: "D_CANCELLED", message: `${ref} cancelled by cancel_if`, path: ref, severity: "warning" }); // 98.6
    return { state, reactions: acc, log };
  }
  applyEntry(cfg, state, acc, found.entry, ref, original, log);   // event.<field> -> original
  runGuards(cfg, prev, state, acc, original, log);                // then when-guards (22.1)
  return { state, reactions: acc, log };
}

function collect(acc: Reaction, h: EntryLike): void {
  const play = h.play as { action?: string; face?: string; part?: string; hold?: boolean; sound?: string; bark?: string } | undefined;
  if (play) {
    mergeInto(acc, {
      action: play.action, face: play.face, part: play.part, hold: play.hold,
      sounds: play.sound ? [play.sound] : [],
      bark: play.bark,
    });
  }
  if (h.ask_ai) {
    const a = typeof h.ask_ai === "string" ? { prompt: h.ask_ai } : h.ask_ai;
    const askAi: { prompt: string; fallback?: string[] } = { prompt: a.prompt };
    if (a.fallback) askAi.fallback = [...a.fallback];
    mergeInto(acc, { askAi });
  }
}
