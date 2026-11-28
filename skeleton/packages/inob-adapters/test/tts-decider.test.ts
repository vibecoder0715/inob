import { describe, it, expect } from "vitest";
import { chainOf, buildVoiceChain } from "../src/tts/voice-chain.js";
import type { SpeakOptions, TtsAdapter } from "../src/tts/tts-adapter.js";
import { EmbeddingDecider, cosine, softmax, type Embedder } from "../src/decider/embedding-decider.js";

function fake(name: string, behavior: "ok" | "fail" | "silent" | "unavailable", log: string[]): TtsAdapter {
  return {
    name,
    isAvailable: () => behavior !== "unavailable",
    async speak(text: string, opts: SpeakOptions, signal?: AbortSignal) {
      log.push(`${name}:${text}`);
      if (behavior === "fail") throw new Error("boom");
      if (behavior === "silent") return new Promise<void>((res) => signal?.addEventListener("abort", () => res()));
      opts.onStart?.(); opts.onEnd?.();
    },
    stop() {},
  };
}

describe("voice chain", () => {
  it("falls through failing and unavailable adapters", async () => {
    const log: string[] = [];
    const c = chainOf([fake("eleven", "fail", log), fake("kokoro", "unavailable", log), fake("web", "ok", log)]);
    expect(await c.speakSentence("Hi.", {})).toEqual({ displayOnly: false, adapter: "web" });
    expect(log).toEqual(["eleven:Hi.", "web:Hi."]);
  });
  it("an adapter that never starts times out to the next one", async () => {
    const log: string[] = [];
    const c = chainOf([fake("slow", "silent", log), fake("web", "ok", log)], 30);
    expect((await c.speakSentence("Hi.", {})).adapter).toBe("web");
  });
  it("all failing gives displayOnly; voice: none is text-only", async () => {
    const log: string[] = [];
    expect(await chainOf([fake("a", "fail", log)]).speakSentence("x", {})).toEqual({ displayOnly: true });
    expect(await buildVoiceChain("none").speakSentence("x", {})).toEqual({ displayOnly: true });
  });
  it("cloud voices use the proxy transport before Web Speech", () => {
    const web = fake("web", "ok", []);
    const c = buildVoiceChain({ provider: "elevenlabs", key: "ELEVEN_KEY", voice_id: "v" }, { proxyTts: async () => new ArrayBuffer(0), webSpeech: web });
    expect(c.adapters).toEqual(["elevenlabs", "web"]);
    expect(buildVoiceChain({ provider: "webspeech" }, { webSpeech: web }).adapters).toEqual(["web"]);
  });
});

describe("embedding decider", () => {
  // Toy embedder: bag of known words.
  const vocab = ["hello", "hi", "greet", "weak", "loser", "taunt", "other", "food"];
  const embed: Embedder = async (texts) => texts.map((t) => vocab.map((w) => (t.toLowerCase().includes(w) ? 1 : 0)).concat([0.01]));
  it("falls back to keywords before ready(), then uses embeddings", async () => {
    const d = new EmbeddingDecider(embed);
    const q = { intent: { choice: ["greet", "taunt", "other"], examples: { greet: ["hello", "hi"], taunt: ["weak", "loser"] } } };
    expect(d.isReady()).toBe(false);
    expect((await d.decide("hello", q))["intent"]?.label).toBe("greet");
    await d.ready();
    const r = await d.decide("you are weak", q);
    expect(r["intent"]?.label).toBe("taunt");
    expect(r["intent"]!.confidence).toBeGreaterThan(0.5);
  });
  it("math helpers", () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(softmax([1, 1]).map((x) => x.toFixed(2))).toEqual(["0.50", "0.50"]);
  });
});
