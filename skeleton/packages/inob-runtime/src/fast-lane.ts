// Fast lane (Requirement 36): rules -> action + face + part + sounds + bark, plus tier-1 reply
// selection. No network. Target under 16 ms.
import {
  step, selectReply, makeRng, pickIndex, fanoutSkips, timerIntervals, changedTimers, stateSnapshot,
  type Decision, type InboundEvent, type ReplyChoice, type Issue,
} from "@inob/core";
import type { ObjectInstance } from "./object-instance.js";
import type { BusEvent, EventBus } from "./event-bus.js";
import type { Scheduler } from "./scheduler.js";

export type ReplyHook = (objectId: string, event: BusEvent, decisions: Record<string, Decision>) => "continue" | "handled";

export interface FastLaneDeps {
  bus: EventBus;
  scheduler: Scheduler;
  replyHook?: ReplyHook | undefined;
  playSound(inst: ObjectInstance, name: string): void;
  now(): number;
}

export interface FastResult {
  replyChoice: ReplyChoice;
  /** claimed: Claim or a "handled" Reply_Hook -> no reply, no fallback, no tier 3 (29.11, 29.12). */
  replied: "claimed" | "selected" | "not_text";
  barkText?: string;
  tier1Text?: string;
  askAi?: { prompt: string; fallback?: string[] };
  ms: number;
}

export function hashSeed(s: string, n: number): number {
  let h = 0x811c9dc5 ^ (n | 0);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export function pickLine(inst: ObjectInstance, key: string, lines: string[], seed: number): string {
  if (!lines.length) return "";
  const prev = inst.lastLineIndex.get(key) ?? -1;
  const idx = pickIndex(makeRng(seed ^ hashSeed(key, 0)), lines.length, prev);
  inst.lastLineIndex.set(key, idx);
  return lines[idx]!;
}

export function runFastLane(inst: ObjectInstance, e: BusEvent, deps: FastLaneDeps): FastResult {
  const t0 = deps.now();
  const event: InboundEvent = { name: e.name, payload: e.payload };
  const seed = hashSeed(inst.id, ++inst.seq);
  const res = step(inst.config, inst.state, event, seed);
  inst.state = res.state;
  forwardLog(inst, res.log, deps.bus);

  const r = res.reactions;
  const pub = (kind: string, value: unknown) => deps.bus.emitChannel("reaction", { object_id: inst.id, source: "rules", kind, value, ts: deps.now() });
  if (r.action) { inst.render.play(r.action, { hold: r.hold }); pub("action", r.action); }
  if (r.face) { inst.render.setExpression(r.face, 1); pub("face", r.face); }
  if (r.part) { inst.render.highlight(r.part, true); pub("part", r.part); }
  for (const s of r.sounds) { deps.playSound(inst, s); pub("sound", s); }
  for (const s of r.schedules) {                                    // 98.3: every schedule goes to the Scheduler
    deps.scheduler.scheduleEntry(inst.id, s, inst.state.pending[s.entry_ref]?.original ?? e.payload);
    pub("schedule", s);
  }

  let barkText: string | undefined;
  if (r.bark) { barkText = pickLine(inst, `bark:${r.bark}`, inst.config.barks?.[r.bark] ?? [], seed); pub("bark", r.bark); }
  if (r.askAi) pub("ask_ai", r.askAi.prompt);
  if (r.claim) pub("claim", true);

  let replyChoice: ReplyChoice = { tier: "none" };
  let replied: FastResult["replied"] = "not_text";
  let tier1Text: string | undefined;
  if (e.name === "text" || e.name === "voice") {
    const decisions = (e.payload["decisions"] as Record<string, Decision> | undefined) ?? {};
    let claimed = r.claim;
    if (!claimed && deps.replyHook) claimed = callReplyHook(deps, inst.id, e, decisions) === "handled";
    if (claimed) replied = "claimed";
    else {
      replied = "selected";
      replyChoice = selectReply(inst.config, decisions);
      if (replyChoice.tier === "tier1") {
        const idx = inst.config.replies?.indexOf(replyChoice.reply) ?? 0;
        tier1Text = pickLine(inst, `say:${idx}`, replyChoice.reply.say, seed);
        if (replyChoice.reply.action) { inst.render.play(replyChoice.reply.action, {}); pub("action", replyChoice.reply.action); }
        if (replyChoice.reply.face) { inst.render.setExpression(replyChoice.reply.face, 1); pub("face", replyChoice.reply.face); }
        if (replyChoice.reply.sound) { deps.playSound(inst, replyChoice.reply.sound); pub("sound", replyChoice.reply.sound); }
        for (const name of replyChoice.reply.emit ?? []) r.emit.push({ name, payload: {} });
      }
    }
  }

  for (const em of r.emit) pub("emit", em);
  deps.bus.fanOut(inst.id, e.name, fanoutSkips(inst.config, e.name), r.emit, e.payload, e.depth ?? 0);

  const next = timerIntervals(inst.config, inst.state);              // 98.13
  for (const name of changedTimers(inst.intervals, next)) deps.scheduler.setTimer(inst.id, name, next[name] ?? null);
  inst.intervals = next;

  deps.bus.emitChannel("state", { object_id: inst.id, vars: stateSnapshot(inst.state) });
  const out: FastResult = { replyChoice, replied, ms: deps.now() - t0 };
  if (barkText) out.barkText = barkText;
  if (tier1Text) out.tier1Text = tier1Text;
  if (r.askAi) out.askAi = r.askAi;
  return out;
}

function callReplyHook(deps: FastLaneDeps, id: string, e: BusEvent, d: Record<string, Decision>): "continue" | "handled" {
  try {
    const v = deps.replyHook!(id, e, d);
    if (v === "handled" || v === "continue") return v;
    deps.bus.emitChannel("error", { object_id: id, code: "E_REPLY_HOOK", message: `onBeforeReply returned ${String(v)}` });
    return "continue";
  } catch (err) {
    deps.bus.emitChannel("error", { object_id: id, code: "E_REPLY_HOOK", message: String(err) });
    return "continue";
  }
}

function forwardLog(inst: ObjectInstance, log: Issue[], bus: EventBus): void {
  for (const l of log) {
    if (l.code.startsWith("D_")) continue;                              // debug-only codes
    bus.emitChannel("error", { object_id: inst.id, code: l.code, message: l.message });
  }
}
