import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { gateStep, resampleTo16k, type Gate } from "../src/energy-vad.ts";
import { ClipCache, createBonezVoice } from "../src/bonez-voice.ts";
import { createVoiceInput, type MicStatus } from "../src/voice-input.ts";

describe("energy gate", () => {
  const quiet: Gate = { speaking: false, noise: 0.004, loud: 0, quiet: 0 };
  it("starts after ~120 ms of loud audio and ends after the hang time", () => {
    let g = quiet;
    let started = 0, ended = 0;
    for (let i = 0; i < 6; i++) { const s = gateStep(g, 0.1, 46, 750); g = s.gate; if (s.started) started++; }
    expect(started).toBe(1);
    expect(g.speaking).toBe(true);
    for (let i = 0; i < 20; i++) { const s = gateStep(g, 0.001, 46, 750); g = s.gate; if (s.ended) ended++; }
    expect(ended).toBe(1);
    expect(g.speaking).toBe(false);
  });
  it("room noise alone never counts as speech", () => {
    fc.assert(fc.property(fc.array(fc.double({ min: 0, max: 0.008, noNaN: true }), { maxLength: 200 }), (frames) => {
      let g = quiet;
      for (const f of frames) { const s = gateStep(g, f, 46, 750); g = s.gate; expect(s.started).toBe(false); }
    }), { numRuns: 200 });
  });
  it("resamples to 16 kHz", () => {
    expect(resampleTo16k(new Float32Array(48000), 48000).length).toBe(16000);
    expect(resampleTo16k(new Float32Array(16000), 16000).length).toBe(16000);
  });
});

describe("ClipCache", () => {
  it("hands out copies and evicts the oldest", () => {
    const c = new ClipCache(2);
    c.set("a", new Uint8Array([1]).buffer); c.set("b", new Uint8Array([2]).buffer); c.get("a"); c.set("c", new Uint8Array([3]).buffer);
    expect(c.get("b")).toBeUndefined();
    const a = c.get("a")!;
    expect(new Uint8Array(a)[0]).toBe(1);
    expect(c.get("a")).not.toBe(a);
  });
});

describe("createBonezVoice fallback", () => {
  it("includes gpt-sovits first and webspeech fallback when fallback is enabled", () => {
    const v = createBonezVoice("/api", "dr-bonez");
    const chain = v.tts({ provider: "gpt-sovits", has_key: false, has_base_url: true, fallback: { preset: "woman", pitch: 0.85, rate: 1, lang: "en-US" } }, { objectId: "dr-bonez", serverUrl: "/api" });
    expect(chain.adapters).toEqual(["gpt-sovits", "webspeech"]);
  });

  it("omits webspeech when fallback is false and returns empty chain for voice: none", () => {
    const v = createBonezVoice("/api", "dr-bonez");
    expect(v.tts("none", { objectId: "dr-bonez", serverUrl: "/api" }).adapters).toEqual([]);
    expect(v.tts({ provider: "gpt-sovits", has_key: false, has_base_url: true, fallback: false }, { objectId: "dr-bonez", serverUrl: "/api" }).adapters).toEqual(["gpt-sovits"]);
  });
});

describe("voice input", () => {
  function rig(opts: { attach?: (name: string) => Promise<() => void>; whisper?: boolean } = {}) {
    const handlers = new Map<string, ((m: never) => void)[]>();
    const used: string[] = [];
    const rt = {
      attachMic: async (stt: { name: string }) => { used.push(stt.name); return (opts.attach ?? (async () => () => {}))(stt.name); },
      on: (name: string, fn: (m: never) => void) => { handlers.set(name, [...(handlers.get(name) ?? []), fn]); return () => {}; },
    };
    const emit = (name: string, m: unknown) => (handlers.get(name) ?? []).forEach((f) => f(m as never));
    const statuses: MicStatus[] = [];
    const partials: string[] = [];
    const fetch = async () => ({ ok: !!opts.whisper }) as Response;
    const vi = createVoiceInput({ rt: rt as never, target: "dr-bonez", onStatus: (s) => statuses.push(s), onPartial: (t) => partials.push(t), fetch: fetch as never });
    return { vi, used, emit, statuses, partials };
  }
  it("uses the browser engine and puts live words in the text bar", async () => {
    (globalThis as Record<string, unknown>)["webkitSpeechRecognition"] = class {};
    const r = rig();
    await r.vi.setOn(true);
    expect(r.used).toEqual(["webspeech"]);
    expect(r.statuses.at(-1)).toMatchObject({ on: true, engine: "browser" });
    r.emit("user_voice_partial", { text: "how many" });
    expect(r.partials.at(-1)).toBe("how many");
    delete (globalThis as Record<string, unknown>)["webkitSpeechRecognition"];
  });
  it("switches to local Whisper when the browser's speech service fails", async () => {
    (globalThis as Record<string, unknown>)["webkitSpeechRecognition"] = class {};
    const r = rig({ whisper: true });
    await r.vi.setOn(true);
    r.emit("error", { code: "stt_network", message: "no service" });
    await new Promise((res) => setTimeout(res, 0));
    await new Promise((res) => setTimeout(res, 0));
    expect(r.used).toEqual(["webspeech", "whisper"]);
    expect(r.statuses.at(-1)).toMatchObject({ on: true, engine: "whisper" });
    delete (globalThis as Record<string, unknown>)["webkitSpeechRecognition"];
  });
  it("says clearly when no engine is available", async () => {
    const r = rig({ whisper: false });
    await r.vi.setOn(true);
    expect(r.used).toEqual([]);
    expect(r.statuses.at(-1)?.on).toBe(false);
    expect(r.statuses.at(-1)?.note).toMatch(/not available/);
  });
  it("ignores HTML 200 on /whisper/health and falls back to /api/stt when available", async () => {
    const handlers = new Map<string, ((m: never) => void)[]>();
    const used: string[] = [];
    const rt = {
      attachMic: async (stt: { name: string }) => { used.push(stt.name); return () => {}; },
      on: (name: string, fn: (m: never) => void) => { handlers.set(name, [...(handlers.get(name) ?? []), fn]); return () => {}; },
    };
    const statuses: MicStatus[] = [];
    const mockFetch = async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.includes("/whisper/health")) {
        return new Response("<!doctype html><html></html>", { status: 200, headers: { "content-type": "text/html" } });
      }
      if (u.includes("/api/health")) {
        return new Response(JSON.stringify({ ok: true, stt: true }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("{}", { status: 404 });
    };
    const vi = createVoiceInput({ rt: rt as never, target: "dr-bonez", onStatus: (s) => statuses.push(s), onPartial: () => {}, fetch: mockFetch as never });
    await vi.setOn(true);
    expect(used).toEqual(["whisper"]);
    expect(statuses.at(-1)).toMatchObject({ on: true, engine: "server" });
  });
});
