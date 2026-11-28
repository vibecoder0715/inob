import type { Manifest } from "@inob/core";
import type { LlmChunk } from "@inob/proxy/client";
import type { TtsChain } from "@inob/adapters/tts";
import { createRuntime, FakeClock, type Runtime, type ChannelMap, type LlmTransport } from "../src/index.js";

export const GOBLIN = `name: Grub the Goblin
id: grub
model: model.glb
persona: A cowardly, sarcastic goblin. Short lines.
tags: [monster, goblin]
brain:
  - { provider: ollama, model: llama3.2 }
ai:
  mode: fallback
  timeout_ms: 2500
  actions: [Idle, Taunt, Roar]
  expressions: [happy, angry]
  events: [flee]
decide:
  intent: { choice: [greet, taunt, other], examples: { greet: [hello, hi there], taunt: [weak, loser] } }
replies:
  - when: { intent: greet }
    say: ["Oi! Who goes there?"]
    action: Taunt
  - when: { default: true }
    say: ["Bah."]
barks:
  hurt: ["Gah!"]
  mock: ["Ha! Did that hurt?"]
  idle: ["Grr."]
state:
  hp: { type: number, min: 0, max: 100, start: 100 }
  phase: { type: enum, values: [calm, angry, dead], start: calm }
  fled: { type: boolean, start: false }
on:
  slash:
    do: [ { dec: hp, by: event.damage } ]
    play: { action: Hit, bark: hurt }
    emit: [ { name: hurt, payload: { hp: state.hp } } ]
  others.hit:
    play: { action: Taunt, bark: mock }
  flee:
    do: [ { set: fled, to: true } ]
when:
  - if: "hp <= 40 and phase == calm"
    do: [ { set: phase, to: angry } ]
    play: { action: Roar }
    ask_ai: { prompt: "You are now enraged.", fallback: ["RAAAH!"] }
`;

export const SKELLY = `name: Skelly
id: skelly
model: model.glb
persona: A cheerful skeleton.
tags: [monster]
barks:
  laugh: ["Heh heh!"]
  idle: ["..."]
state:
  laughs: { type: number, min: 0, max: 99, start: 0 }
on:
  others.hurt:
    if: "event.hp < 50"
    do: [ { inc: laughs } ]
    play: { action: Taunt, bark: laugh }
    emit: [ hit ]
`;

export function manifest(id: string, actions: string[], extra: Partial<Manifest> = {}): Manifest {
  return {
    manifest_version: 1, scanner_version: "test", object_id: id, model_type: "glb", source_hashes: { "model.glb": "x" },
    actions: actions.map((name) => ({ name, source: "clip" as const, duration_ms: 500 })),
    expressions: ["happy", "angry"], parts: [], bones: [], mouth: [{ shape: "aa", meshes: [] }], sounds: [], has_voice_ref: false, warnings: [],
    ...extra,
  };
}

/** LLM transport that replays scripted chunks (or a function of the request). */
export function scriptedLlm(script: (body: Parameters<LlmTransport>[1]) => LlmChunk[] | "hang") {
  const calls: Parameters<LlmTransport>[1][] = [];
  const llm: LlmTransport = (_url, body, signal) => {
    calls.push(body);
    const s = script(body);
    return (async function* () {
      if (s === "hang") {
        await new Promise<void>((res) => signal?.addEventListener("abort", () => res(), { once: true }));
        throw new Error("aborted");
      }
      for (const c of s) { await Promise.resolve(); yield c; }
    })();
  };
  return { llm, calls };
}

/** TTS that "speaks" instantly and records sentences. */
export function recordingTts(spoken: { id: string; text: string }[]) {
  return (_voice: unknown, ctx: { objectId: string }): TtsChain => ({
    adapters: ["fake"],
    async speakSentence(text) { spoken.push({ id: ctx.objectId, text }); return { displayOnly: false, adapter: "fake" }; },
    stop() {}, pause() {}, resume() {},
  });
}

export interface Harness {
  rt: Runtime;
  clock: FakeClock;
  spoken: { id: string; text: string }[];
  log: { [C in keyof ChannelMap]: ChannelMap[C][] };
  settle(): Promise<void>;
  /** Flush microtasks and one macrotask without waiting for idle(). */
  flush(): Promise<void>;
}

export function harness(llm: LlmTransport): Harness {
  const clock = new FakeClock();
  const spoken: { id: string; text: string }[] = [];
  const rt = createRuntime({
    clock, pauseOnHidden: false, textOnlyMs: () => 0,
    transports: { llm, tts: recordingTts(spoken) as never, audio: { preload() {}, play() {} } },
  });
  const channels = ["event", "reaction", "state", "decision", "tier", "error", "speech", "subtitle", "gesture", "objects", "lifecycle"] as const;
  const log = Object.fromEntries(channels.map((c) => [c, []])) as unknown as Harness["log"];
  for (const c of channels) rt.on(c, (m) => (log[c] as unknown[]).push(m));
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      await rt.idle();
      for (let j = 0; j < 20; j++) await Promise.resolve();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  const flush = async () => {
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 20; j++) await Promise.resolve();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  return { rt, clock, spoken, log, settle, flush };
}
