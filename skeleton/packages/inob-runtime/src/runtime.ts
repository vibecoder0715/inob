// Public runtime API (Requirement 39): load several objects, route events, run both lanes.
import {
  parseObjectYaml, parseManifest, objectId as defaultObjectId, isPersonaPath, KeywordDecider, decisionLabels,
  sanitize, toSpeech, resolveFallback, makeRng, type Decider, type Decision, type Manifest, type ObjectConfig, type Question,
} from "@inob/core";
import { createRenderer, type RenderAdapter, type StageContext } from "@inob/adapters/render";
import { buildVoiceChain, type TtsChain } from "@inob/adapters/tts";
import { WebSpeechStt, type SttAdapter } from "@inob/adapters/stt";
import { streamLlm, requestTts } from "@inob/proxy/client";
import { EventBus, type BusEvent, type Channel, type ChannelMap, type EventSource } from "./event-bus.js";
import { Scheduler, systemClock, type Clock } from "./scheduler.js";
import { makeInstance, type ObjectInstance } from "./object-instance.js";
import { runFastLane, hashSeed, type ReplyHook } from "./fast-lane.js";
import { runSlowLane } from "./slow-lane.js";
import { SpeechArbiter } from "./speech-arbiter.js";
import { HeadlessRenderer } from "./headless-renderer.js";
import { htmlAudioSink, type AudioSink, type LlmTransport, type RuntimeTransports, type TtsFactory } from "./transports.js";
import { findObjectsByTag } from "./object-loader.js";
import type { FrameScheduler } from "./lip-sync.js";

/** What a stage gives the runtime. `createStage` from @inob/adapters/render implements it. */
export interface StageHost {
  context(): StageContext;
  attachObject(id: string, render: RenderAdapter): void;
  detachObject(id: string): void;
  setFrozen(frozen: boolean): void;
  onClick?(fn: (c: { objectId: string; x: number; y: number; pick: { hit: boolean; part: string | null } }) => void): () => void;
}

export interface RuntimeOptions {
  /** Proxy base URL, e.g. http://127.0.0.1:8787. */
  proxyUrl?: string;
  /** Omit for a headless runtime (no drawing; reactions are still published). */
  stage?: StageHost;
  clock?: Clock;
  transports?: RuntimeTransports;
  /** Pause when the tab is hidden (97.9). Default true in a browser. */
  pauseOnHidden?: boolean;
  /** Reading time for display-only sentences (text-only objects). Default 45 ms per char, 0.7–4 s. */
  textOnlyMs?: (sentence: string) => number;
  frames?: FrameScheduler;
}

export interface AddedObject { id: string; config: ObjectConfig; manifest: Manifest }

export interface Runtime {
  readonly bus: EventBus;
  on<C extends Channel>(channel: C, fn: (m: ChannelMap[C]) => void): () => void;
  /** Publish an event to one object, or "*" for all. `after` is reserved and dropped. */
  publish(e: { name: string; target: string; payload?: Record<string, unknown>; source?: EventSource }): void;
  /** Shortcut: a `text` event (typed chat) for one object, or "*" for all. */
  say(text: string, target?: string): void;
  addObject(folderUrl: string): Promise<string>;
  /** Add from already-parsed data (in-memory objects, tests, generated sprites). */
  addObjectFromData(d: { config: ObjectConfig | string; manifest: Manifest | string; baseUrl?: string; id?: string; persona?: string }): Promise<string>;
  addObjectsByTag(indexUrl: string, tags: string[], opts?: { limit?: number }): Promise<{ loaded: string[]; failed: { folder: string; error: string }[] }>;
  removeObject(id: string): Promise<void>;
  getObject(id: string): ObjectInstance | undefined;
  listObjects(): { id: string; name: string; tags: string[] }[];
  onBeforeReply(fn: ReplyHook | null): void;
  pause(): void;
  resume(): void;
  isPaused(): boolean;
  /** Resolves when every object queue is empty and no lane is running (tests, scripted demos). */
  idle(): Promise<void>;
  readonly stt: SttAdapter;
  dispose(): Promise<void>;
}

export function createRuntime(opts: RuntimeOptions = {}): Runtime {
  const clock = opts.clock ?? systemClock;
  const proxyUrl = opts.proxyUrl ?? "http://127.0.0.1:8787";
  const bus = new EventBus({ now: () => clock.now() });
  const objects = new Map<string, ObjectInstance>();
  const scheduler = new Scheduler(clock, (e) => bus.publish(e, { internal: true }));
  const t = opts.transports ?? {};
  const llm: LlmTransport = t.llm ?? ((url, body, signal) => streamLlm(url, body, signal));
  const ttsFactory: TtsFactory = t.tts ?? ((voice, ctx) => buildVoiceChain(voice, { proxyTts: (b, signal) => requestTts(ctx.proxyUrl, b, signal) }));
  const audio: AudioSink = t.audio ?? htmlAudioSink();
  const fetchFn = t.fetch ?? ((u: string) => fetch(u));
  const keyword = new KeywordDecider();
  const deciderFor = (inst: ObjectInstance): Decider => t.deciders?.[inst.config.decider] ?? keyword;
  let stt: SttAdapter | undefined = t.stt;

  const chains = new Map<string, TtsChain>();
  const ttsFor = (inst: ObjectInstance): TtsChain => {
    let c = chains.get(inst.id);
    if (!c) { c = ttsFactory(inst.config.voice, { objectId: inst.id, proxyUrl }); chains.set(inst.id, c); }
    return c;
  };
  const textOnlyMs = opts.textOnlyMs ?? ((s: string) => Math.min(4000, Math.max(700, s.length * 45)));
  const arb = new SpeechArbiter({
    ttsFor, bus, now: () => clock.now(),
    textOnlyDelay: (s) => new Promise((res) => { const ms = textOnlyMs(s); if (ms <= 0) res(); else clock.setTimeout(res, ms); }),
    ...(opts.frames ? { frames: opts.frames } : {}),
  });

  let pausedReason: "app" | "hidden" | null = null;
  const frozen = new Set<string>();
  let replyHook: ReplyHook | undefined;
  let running = 0;                       // active pumps + slow lanes (for idle())
  let idleWaiters: (() => void)[] = [];
  const checkIdle = () => {
    if (running > 0) return;
    for (const id of objects.keys()) if (bus.queued(id) && !frozen.has(id)) return;
    const w = idleWaiters; idleWaiters = []; w.forEach((f) => f());
  };
  const track = <T>(p: Promise<T>): Promise<T> => { running++; return p.finally(() => { running--; checkIdle(); }); };

  bus.onEnqueue = (id) => { void track(pump(id)); };

  async function pump(id: string): Promise<void> {
    const inst = objects.get(id);
    if (!inst || inst.busy) return;
    inst.busy = true;
    try {
      for (let e = bus.take(id); e; e = bus.take(id)) {
        if (!objects.has(id)) break;
        if (frozen.has(id) && e.name !== "resume") {                 // 97.4: hold while paused
          const dropped = inst.held.push(e);
          if (dropped) bus.emitChannel("error", { object_id: id, code: "W_HELD_DROPPED", message: `dropped held event ${dropped.name}` });
          continue;
        }
        try { await processEvent(inst, e); } catch (err) {
          bus.emitChannel("error", { object_id: id, code: "E_EVENT", message: `${e.name}: ${String(err)}` });
        }
        if (e.name === "pause") frozen.add(id);
      }
    } finally { inst.busy = false; }
  }

  const playSound = (inst: ObjectInstance, name: string) => {
    const rel = inst.config.sounds?.[name];
    if (rel) audio.play(inst.resolve(rel));
  };

  const speakLine = (inst: ObjectInstance, text: string, kind: "reply" | "bark") => {
    if (!text.trim()) return;
    const u = arb.newUtterance(inst.id, kind);
    arb.speak(inst, toSpeech(text), sanitize(text).display, kind === "bark" ? "bark" : "user", u, true);
  };

  const slowDeps = () => ({
    llm, proxyUrl, arb, bus, clock,
    scene: (inst: ObjectInstance) => {
      const others = [...objects.values()].filter((o) => o.id !== inst.id).map((o) => o.config.name);
      return others.length ? `Also here: ${others.join(", ")}.` : "";
    },
    emitAiEvent: (inst: ObjectInstance, name: string) => bus.publish({ name, source: "ai", target: inst.id, payload: {}, ts: clock.now() }),
  });

  async function processEvent(inst: ObjectInstance, e: BusEvent): Promise<void> {
    bus.emitChannel("event", e);
    if (e.name === "text" || e.name === "voice") {
      const text = String(e.payload["text"] ?? "");
      inst.abort?.abort();                                          // new input cancels the slow lane (37.4)
      arb.stopObject(inst.id);
      const questions = (inst.config.decide ?? {}) as Record<string, Question>;
      let decisions: Record<string, Decision> = {};
      if (Object.keys(questions).length) {
        try { decisions = await deciderFor(inst).decide(text, questions); } catch (err) {
          bus.emitChannel("error", { object_id: inst.id, code: "E_DECIDER", message: String(err) });
          decisions = await keyword.decide(text, questions);
        }
      }
      bus.emitChannel("decision", { object_id: inst.id, decisions });
      e = { ...e, payload: { ...e.payload, decisions, decide: decisionLabels(decisions) } };
    }
    const r = runFastLane(inst, e, { bus, scheduler, replyHook, playSound, now: () => clock.now() });
    if (r.barkText) { speakLine(inst, r.barkText, "bark"); bus.emitChannel("tier", { object_id: inst.id, tier: "tier2" }); }
    if (r.replied === "claimed") bus.emitChannel("tier", { object_id: inst.id, tier: "claimed" });
    const text = String(e.payload["text"] ?? "");
    if (r.replied === "selected") {
      if (r.replyChoice.tier === "tier1") { speakLine(inst, r.tier1Text ?? "", "reply"); bus.emitChannel("tier", { object_id: inst.id, tier: "tier1" }); }
      else if (r.replyChoice.tier === "tier3") { void track(runSlowLane(inst, text, r.askAi, slowDeps())); return; }
      else {                                                          // 29.9: never silent
        const fb = resolveFallback({ cfg: inst.config, decisions: (e.payload["decisions"] as Record<string, Decision>) ?? {}, askAi: r.askAi, rng: makeRng(hashSeed(inst.id, ++inst.seq)) });
        speakLine(inst, fb.text, "reply");
        bus.emitChannel("tier", { object_id: inst.id, tier: "fallback", source: fb.source });
      }
    }
    if (r.askAi) void track(runSlowLane(inst, "", r.askAi, slowDeps()));   // 29.7: still runs when claimed
  }

  async function finishAdd(id: string, config: ObjectConfig, manifest: Manifest, resolve: (rel: string) => string, personaText?: string): Promise<string> {
    if (objects.has(id)) throw new Error(`object id "${id}" is already loaded`);
    let persona = personaText ?? config.persona;
    if (personaText === undefined && isPersonaPath(config.persona)) {
      try { persona = await (await fetchFn(resolve(config.persona.trim()))).text(); } catch (err) {
        bus.emitChannel("error", { object_id: id, code: "W_PERSONA", message: `could not load ${config.persona}: ${String(err)}` });
      }
    }
    const render = opts.stage ? createRenderer(manifest.model_type) : new HeadlessRenderer();
    const loadOpts = opts.stage ? { stage: opts.stage.context(), resolve } : { resolve };
    await render.load(resolve(""), manifest, loadOpts);
    const inst = makeInstance(id, config, manifest, persona, render, resolve);
    for (const rel of Object.values(config.sounds ?? {})) audio.preload(resolve(rel));          // 36.5
    objects.set(id, inst);
    bus.register(id);
    opts.stage?.attachObject(id, render);
    for (const [name, ms] of Object.entries(inst.intervals)) scheduler.setTimer(id, name, ms);
    if (pausedReason) { frozen.add(id); scheduler.pause(); }
    bus.emitChannel("objects", { change: "added", object_id: id, name: config.name, tags: config.tags ?? [] });
    bus.publish({ name: "spawn", source: "app", target: id, payload: {}, ts: clock.now() });
    return id;
  }

  const folderName = (base: string) => decodeURIComponent(base.replace(/\/+$/, "").split("/").pop() ?? "object");

  const rt: Runtime = {
    bus,
    on: (c, fn) => bus.on(c, fn),
    publish: (e) => bus.publish({ name: e.name, target: e.target, payload: e.payload ?? {}, source: e.source ?? "app", ts: clock.now() }),
    say: (text, target) => {
      const to = target ?? [...objects.keys()][0];
      if (!to) { bus.emitChannel("error", { code: "W_NO_OBJECT", message: "say(): no object loaded" }); return; }
      bus.publish({ name: "text", source: "text", target: to, payload: { text }, ts: clock.now() });
    },

    async addObject(folderUrl) {
      const base = folderUrl.endsWith("/") ? folderUrl : folderUrl + "/";
      const get = async (rel: string) => {
        const res = await fetchFn(new URL(rel, base).href);
        if (!res.ok) throw new Error(`${base}${rel}: HTTP ${res.status}`);
        return res.text();
      };
      const [yamlText, manText] = await Promise.all([get("object.yaml"), get("manifest.json")]);
      const cfg = parseObjectYaml(yamlText);
      const man = parseManifest(manText);
      const errs = [
        ...(cfg.ok ? [] : cfg.errors.map((i) => `object.yaml:${i.line ?? 0} ${i.path} ${i.message}`)),
        ...(man.ok ? [] : man.errors.map((i) => `manifest.json ${i.path} ${i.message}`)),
      ];
      if (!cfg.ok || !man.ok) throw new Error(`${base}\n${errs.join("\n")}`);
      return finishAdd(defaultObjectId(cfg.value, folderName(base)), cfg.value, man.value, (rel) => new URL(rel, base).href);
    },

    async addObjectFromData(d) {
      const cfg = typeof d.config === "string" ? parseObjectYaml(d.config) : { ok: true as const, value: d.config, warnings: [] };
      const man = typeof d.manifest === "string" ? parseManifest(d.manifest) : { ok: true as const, value: d.manifest, warnings: [] };
      if (!cfg.ok) throw new Error(cfg.errors.map((i) => `object.yaml:${i.line ?? 0} ${i.path} ${i.message}`).join("\n"));
      if (!man.ok) throw new Error(man.errors.map((i) => `manifest.json ${i.path} ${i.message}`).join("\n"));
      const base = d.baseUrl ?? "memory:/";
      const id = d.id ?? cfg.value.id ?? man.value.object_id;
      return finishAdd(id, cfg.value, man.value, (rel) => (base.startsWith("memory:") ? rel : new URL(rel, base).href), d.persona);
    },

    async addObjectsByTag(indexUrl, tags, o = {}) {
      const found = await findObjectsByTag(indexUrl, tags, { ...o, fetch: fetchFn });
      const loaded: string[] = [];
      const failed: { folder: string; error: string }[] = [];
      for (const f of found) {
        try { loaded.push(await rt.addObject(f.folderUrl)); } catch (err) {         // 73.5: keep loading the rest
          failed.push({ folder: f.folderUrl, error: String(err) });
          bus.emitChannel("error", { code: "E_LOAD", message: `${f.folderUrl}: ${String(err)}` });
        }
      }
      return { loaded, failed };
    },

    async removeObject(id) {
      const inst = objects.get(id);
      if (!inst) return;
      scheduler.cancelObject(id);
      inst.abort?.abort();
      arb.stopObject(id);
      opts.stage?.detachObject(id);
      inst.render.dispose();
      bus.unregister(id);
      objects.delete(id);
      frozen.delete(id);
      chains.delete(id);
      bus.emitChannel("objects", { change: "removed", object_id: id, name: inst.config.name, tags: inst.config.tags ?? [] });
      checkIdle();
    },

    getObject: (id) => objects.get(id),
    listObjects: () => [...objects.values()].map((i) => ({ id: i.id, name: i.config.name, tags: i.config.tags ?? [] })),
    onBeforeReply(fn) { replyHook = fn ?? undefined; },
    pause() { doPause("app"); },
    resume() { doResume("app"); },
    isPaused: () => pausedReason !== null,
    idle: () => new Promise<void>((res) => { idleWaiters.push(res); checkIdle(); }),
    get stt() { return (stt ??= new WebSpeechStt()); },
    async dispose() {
      for (const id of [...objects.keys()]) await rt.removeObject(id);
      audio.dispose?.();
      unClick?.();
      if (onVisibility) globalThis.document?.removeEventListener("visibilitychange", onVisibility);
    },
  };

  function doPause(reason: "app" | "hidden"): void {
    if (pausedReason) return;                                         // 97.7 idempotent
    pausedReason = reason;
    for (const id of objects.keys()) bus.publish({ name: "pause", source: "app", target: id, payload: { reason }, ts: clock.now() });
    scheduler.pause();
    arb.pause();
    opts.stage?.setFrozen(true);
    bus.emitChannel("lifecycle", { state: "paused", reason });
  }
  function doResume(reason: "app" | "hidden"): void {
    if (!pausedReason) return;
    if (reason === "hidden" && pausedReason !== "hidden") return;       // only undo a hidden pause
    pausedReason = null;
    opts.stage?.setFrozen(false);
    arb.resume();
    scheduler.resume();
    for (const inst of objects.values()) {
      frozen.delete(inst.id);
      bus.requeueFront(inst.id, [{ name: "resume", source: "app", target: inst.id, payload: { reason }, ts: clock.now() }, ...inst.held.drainAll()]);
      void track(pump(inst.id));
    }
    bus.emitChannel("lifecycle", { state: "running", reason });
  }

  // Stage clicks -> click / part_click events (40.6).
  const unClick = opts.stage?.onClick?.((c) => {
    bus.publish({ name: "click", source: "pointer", target: c.objectId, payload: { x: c.x, y: c.y, part: c.pick.part }, ts: clock.now() });
    if (c.pick.part) bus.publish({ name: "part_click", source: "pointer", target: c.objectId, payload: { part: c.pick.part, x: c.x, y: c.y }, ts: clock.now() });
  });

  let onVisibility: (() => void) | null = null;
  const doc = globalThis.document;
  if (doc && (opts.pauseOnHidden ?? true)) {
    onVisibility = () => { if (doc.visibilityState === "hidden") doPause("hidden"); else doResume("hidden"); };
    doc.addEventListener("visibilitychange", onVisibility);
  }
  return rt;
}
