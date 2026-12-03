// Test helpers: a headless runtime that serves the real dr-bonez object folder from disk.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseManifest, parseObjectYaml, sanitizePublicConfig, type Manifest, type ObjectConfig } from "@inob/core";
import { FakeClock, createRuntime, type Runtime } from "@inob/runtime";
import { chainOf } from "@inob/adapters/tts";
import type { LlmChunk, PublicObjectMeta } from "@inob/proxy/client";

export const OBJECT_DIR = join(import.meta.dirname, "..", "objects", "dr-bonez");

export function loadConfig(): ObjectConfig {
  const r = parseObjectYaml(readFileSync(join(OBJECT_DIR, "object.yaml"), "utf8"));
  if (!r.ok) throw new Error(`object.yaml: ${JSON.stringify(r.errors)}`);
  return r.value;
}
export function loadManifest(): Manifest {
  const r = parseManifest(JSON.parse(readFileSync(join(OBJECT_DIR, "manifest.json"), "utf8")));
  if (!r.ok) throw new Error(`manifest.json: ${JSON.stringify(r.errors)}`);
  return r.value;
}
export const persona = (): string => readFileSync(join(OBJECT_DIR, "persona.md"), "utf8");

export function meta(): PublicObjectMeta {
  return { id: "dr-bonez", folder: "dr-bonez", config: sanitizePublicConfig(loadConfig()), manifest: loadManifest(), persona: persona() };
}

export interface Harness {
  rt: Runtime;
  clock: FakeClock;
  sounds: string[];
  /** Replies the fake LLM streams, one per askAI call (raw text with tags). */
  replies: string[];
  llmCalls: number;
}

export function harness(opts: { ai?: boolean; fail?: boolean } = {}): Harness {
  const clock = new FakeClock();
  const h: Harness = { rt: null as unknown as Runtime, clock, sounds: [], replies: [], llmCalls: 0 };
  async function* reply(): AsyncGenerator<LlmChunk> {
    h.llmCalls++;
    if (opts.fail) {
      yield { kind: "error", code: "connection_refused", message: "no brain", retryable: true, attempts: [] };
      return;
    }
    yield { kind: "meta", provider: "ollama", model: "qwen3:8b" };
    yield { kind: "delta", delta: h.replies.shift() ?? "Hehehe gaga!" };
    yield { kind: "done", provider: "ollama", model: "qwen3:8b" };
  }
  h.rt = createRuntime({
    clock, pauseOnHidden: false, textOnlyMs: () => 20,
    features: { ai: opts.ai ?? true, tts: false },
    transports: {
      objects: { list: async () => ({ objects: [], errors: [] }), meta: async () => meta() },
      llm: () => reply(),
      tts: () => chainOf([]),
      audio: { preload() {}, play(url) { h.sounds.push(url); } },
    },
  });
  return h;
}

/** Let promises settle while fake time moves forward. */
export async function run(clock: FakeClock, ms: number, step = 10): Promise<void> {
  for (let t = 0; t < ms; t += step) {
    await new Promise((r) => setImmediate(r));
    clock.advance(step);
  }
  await new Promise((r) => setImmediate(r));
}
