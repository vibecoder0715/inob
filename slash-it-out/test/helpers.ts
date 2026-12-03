// Test helpers: a headless runtime serving the real slash-it-out object folders from disk.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseManifest, parseObjectYaml, sanitizePublicConfig, type Manifest, type ObjectConfig } from "@inob/core";
import { FakeClock, createRuntime, type Runtime } from "@inob/runtime";
import { chainOf } from "@inob/adapters/tts";
import type { LlmChunk, PublicObjectMeta } from "@inob/proxy/client";

export const OBJECTS_DIR = join(import.meta.dirname, "..", "objects");
export const OBJECT_IDS = ["viper", "lavars-normal", "lavars-rage", "aegis-normal", "aegis-weaponized"] as const;

export function loadConfig(id: string): ObjectConfig {
  const r = parseObjectYaml(readFileSync(join(OBJECTS_DIR, id, "object.yaml"), "utf8"));
  if (!r.ok) throw new Error(`${id}/object.yaml: ${JSON.stringify(r.errors)}`);
  return r.value;
}
export function loadManifest(id: string): Manifest {
  const r = parseManifest(JSON.parse(readFileSync(join(OBJECTS_DIR, id, "manifest.json"), "utf8")));
  if (!r.ok) throw new Error(`${id}/manifest.json: ${JSON.stringify(r.errors)}`);
  return r.value;
}
const meta = (id: string): PublicObjectMeta => {
  const cfg = loadConfig(id);
  return { id, folder: id, config: sanitizePublicConfig(cfg), manifest: loadManifest(id), persona: typeof cfg.persona === "string" ? cfg.persona : "" };
};

export interface Harness { rt: Runtime; clock: FakeClock; sounds: string[]; replies: string[]; calls: { n: number }; loads: string[] }

export function harness(opts: { ai?: boolean; fail?: boolean } = {}): Harness {
  const clock = new FakeClock();
  const h: Harness = { rt: null as unknown as Runtime, clock, sounds: [], replies: [], calls: { n: 0 }, loads: [] };
  async function* reply(): AsyncGenerator<LlmChunk> {
    h.calls.n++;
    if (opts.fail) { yield { kind: "error", code: "connection_refused", message: "no brain", retryable: true, attempts: [] }; return; }
    yield { kind: "meta", provider: "ollama", model: "qwen3:8b" };
    yield { kind: "delta", delta: h.replies.shift() ?? "Sss." };
    yield { kind: "done", provider: "ollama", model: "qwen3:8b" };
  }
  h.rt = createRuntime({
    clock, pauseOnHidden: false, textOnlyMs: () => 20,
    features: { ai: opts.ai ?? true, tts: false },
    transports: {
      objects: { list: async () => ({ objects: [], errors: [] }), meta: async (_u, id) => { h.loads.push(id); return meta(id); } },
      llm: () => reply(),
      tts: () => chainOf([]),
      audio: { preload() {}, play(url) { h.sounds.push(url); } },
    },
  });
  return h;
}

export async function run(clock: FakeClock, ms: number, step = 16): Promise<void> {
  for (let t = 0; t < ms; t += step) {
    await new Promise((r) => setImmediate(r));
    clock.advance(step);
  }
  await new Promise((r) => setImmediate(r));
}
