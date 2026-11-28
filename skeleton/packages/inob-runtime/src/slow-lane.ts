// Slow lane (Requirement 37): stream the LLM through the proxy, validate tags, chunk sentences, and
// start speech on the first sentence while the model is still writing. On timeout, error, or empty
// reply the object falls back to a lower tier and never goes silent (30).
import {
  buildPrompt, effectiveAi, resolveFallback, makeRng, sanitize, stateSummary, ReplyStream, toSpeech,
  type ValidatedItem,
} from "@inob/core";
import type { ObjectInstance } from "./object-instance.js";
import type { SpeechArbiter } from "./speech-arbiter.js";
import type { EventBus } from "./event-bus.js";
import type { LlmTransport } from "./transports.js";
import type { Clock } from "./scheduler.js";
import { hashSeed } from "./fast-lane.js";

export interface SlowLaneDeps {
  llm: LlmTransport;
  proxyUrl: string;
  arb: SpeechArbiter;
  bus: EventBus;
  clock: Clock;
  /** Names of the other objects on stage, for a one-line scene description. */
  scene: (inst: ObjectInstance) => string;
  /** Publish an AI-suggested event back into this object's rules (24.5). */
  emitAiEvent: (inst: ObjectInstance, name: string) => void;
}

export const QUOTA_BACKOFF_MS = 60_000;

export async function runSlowLane(inst: ObjectInstance, userText: string, askAi: { prompt: string; fallback?: string[] } | undefined, deps: SlowLaneDeps): Promise<void> {
  const ai = effectiveAi(inst.config);
  const kind = askAi && !userText ? "ask_ai" : "reply";
  const prio = kind === "ask_ai" ? "ask_ai" : "user";
  const tier = (t: "tier3" | "fallback", extra: Record<string, string> = {}) => deps.bus.emitChannel("tier", { object_id: inst.id, tier: t, ...extra });

  const fallback = (why: string) => {
    const decisions = {};
    const r = resolveFallback({ cfg: inst.config, decisions, askAi, rng: makeRng(hashSeed(inst.id, ++inst.seq)), prevIndex: inst.lastLineIndex.get("fallback") ?? -1 });
    inst.lastLineIndex.set("fallback", r.index);
    tier("fallback", { source: `${r.source}:${why}` });
    const u = deps.arb.newUtterance(inst.id, kind);
    deps.arb.speak(inst, toSpeech(r.text), sanitize(r.text).display, prio, u, true);
  };

  if (!inst.config.brain?.length || ai.mode === "off") { fallback("no_brain"); return; }
  if (deps.clock.now() < inst.quotaUntil) { fallback("quota"); return; }                  // 30.5

  inst.abort?.abort();
  const ac = new AbortController();
  inst.abort = ac;

  const { messages } = buildPrompt({
    name: inst.config.name, persona: inst.persona, menu: inst.menu, stateSummary: stateSummary(inst.state),
    history: inst.history.slice(-ai.history), askAi: askAi?.prompt, scene: deps.scene(inst),
    userText: userText || "(No user message. Follow the instruction.)",
  });

  const stream = new ReplyStream(inst.config, inst.manifest, inst.menu);
  const utteranceId = deps.arb.newUtterance(inst.id, kind);
  let gotText = false;
  let pendingAction: string | null = null;
  let timedOut = false;
  const timer = deps.clock.setTimeout(() => { if (!gotText) { timedOut = true; ac.abort(); } }, ai.timeout_ms);  // 30.1

  const applyTags = (tags: ValidatedItem[]) => {
    for (const t of tags) {
      const pubAi = () => deps.bus.emitChannel("reaction", { object_id: inst.id, source: "ai", kind: t.type, value: t.value, utterance_id: utteranceId, ts: deps.clock.now() });
      if (t.type === "action") pendingAction = t.value;                                       // applied at sentence start
      else if (t.type === "face") { inst.render.setExpression(t.value, 1); pubAi(); }
      else if (t.type === "part") { inst.render.highlight(t.value, true); pubAi(); }
      else if (t.type === "event") { pubAi(); deps.emitAiEvent(inst, t.value); }
    }
  };
  const speak = (sentences: { speech: string; display: import("@inob/core").DisplaySpan[] }[], final: boolean) => {
    sentences.forEach((s, i) => {
      if (pendingAction) {
        inst.render.play(pendingAction, {});
        deps.bus.emitChannel("reaction", { object_id: inst.id, source: "ai", kind: "action", value: pendingAction, utterance_id: utteranceId, ts: deps.clock.now() });
        pendingAction = null;
      }
      deps.arb.speak(inst, s.speech, s.display, prio, utteranceId, final && i === sentences.length - 1);
    });
  };

  let provider = "";
  try {
    for await (const chunk of deps.llm(deps.proxyUrl, {
      objectId: inst.id, brain: inst.config.brain, messages, max_tokens: ai.max_tokens,
    }, ac.signal)) {
      if (ac.signal.aborted) break;
      if (chunk.kind === "meta") { provider = `${chunk.provider}/${chunk.model}`; continue; }
      if (chunk.kind === "error") {
        if (chunk.error === "quota_exhausted") inst.quotaUntil = deps.clock.now() + QUOTA_BACKOFF_MS;
        throw new Error(chunk.error);
      }
      if (chunk.kind === "done") break;
      const step = stream.push(chunk.delta);
      if (stream.text.trim()) { gotText = true; deps.clock.clearTimeout(timer); }
      applyTags(step.tags);
      speak(step.sentences, false);
    }
    deps.clock.clearTimeout(timer);
    if (ac.signal.aborted) {
      if (timedOut) { deps.arb.utterances.ended(utteranceId, "stopped"); fallback("timeout"); }
      else deps.arb.utterances.ended(utteranceId, "stopped");
      return;
    }
    const end = stream.end();
    applyTags(end.tags);
    if (pendingAction && !end.sentences.length) {                    // a tag with no text still plays
      inst.render.play(pendingAction, {});
      pendingAction = null;
    }
    speak(end.sentences, true);
    if (!end.sentences.length) deps.arb.finish(utteranceId);
    if (!stream.text.trim()) { deps.arb.utterances.ended(utteranceId, "stopped"); fallback("empty"); return; } // 33.7
    tier("tier3", { provider });
    inst.history.push({ user: userText || `(${askAi?.prompt ?? ""})`, assistant: toSpeech(stream.text) });
    if (inst.history.length > 20) inst.history.splice(0, inst.history.length - 20);
  } catch (e) {
    deps.clock.clearTimeout(timer);
    if (gotText && !ac.signal.aborted) { deps.arb.finish(utteranceId); return; }   // keep what was already said
    deps.arb.utterances.ended(utteranceId, "stopped");
    if (ac.signal.aborted && !timedOut) return;                        // superseded by newer input
    fallback(timedOut ? "timeout" : String((e as Error).message ?? e));
  } finally {
    if (inst.abort === ac) inst.abort = undefined;
  }
}
