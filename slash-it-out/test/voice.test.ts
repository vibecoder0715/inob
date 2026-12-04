import { describe, expect, it } from "vitest";
import {
  VOICE_START_MS, applyRobotDsp, createLegendVoice, encodePcm16Wav, parsePcm16Wav,
  splitSssSegments, stitchPcmClips, stripSssForTts,
} from "../src/legend-voice.ts";

describe("sss serpent hiss replacement", () => {
  it("splits standalone sss/zzzz tokens while leaving normal English words untouched", () => {
    expect(splitSssSegments("Sss... you trespass in the Snake Temple.")).toEqual([
      { kind: "sss" },
      { kind: "text", text: "you trespass in the Snake Temple." },
    ]);
    expect(splitSssSegments("You scratch my scales, sss!")).toEqual([
      { kind: "text", text: "You scratch my scales!" },
      { kind: "sss" },
    ]);
    expect(splitSssSegments("Sss.")).toEqual([{ kind: "sss" }]);
    expect(splitSssSegments("You trespass in stillness and grass.")).toEqual([
      { kind: "text", text: "You trespass in stillness and grass." },
    ]);
    expect(stripSssForTts("Sss, my grandma coils faster than your swing!")).toBe(
      "my grandma coils faster than your swing!",
    );
  });

  it("stitches PCM WAV segments cleanly into valid 16-bit mono WAV", () => {
    const a = new Float32Array(2205).fill(0.25);
    const b = new Float32Array(3200).fill(-0.25);
    const stitched = stitchPcmClips([{ sampleRate: 22050, samples: a }, { sampleRate: 32000, samples: b }], 0.05);
    expect(stitched).not.toBeNull();
    const parsed = parsePcm16Wav(stitched!);
    expect(parsed).not.toBeNull();
    expect(parsed!.sampleRate).toBe(32000);
    expect(parsed!.samples.length).toBeGreaterThan(3200 + 3200);
  });

  it("applies distinct robotic DSP for Aegis-X normal vs overdrive", () => {
    const raw = new Float32Array(3200);
    for (let i = 0; i < raw.length; i++) raw[i] = 0.5 * Math.sin((2 * Math.PI * 220 * i) / 32000);
    const srcWav = encodePcm16Wav(32000, raw);
    const normWav = parsePcm16Wav(applyRobotDsp(srcWav, false))!;
    const overWav = parsePcm16Wav(applyRobotDsp(srcWav, true))!;
    expect(normWav.samples.length).toBe(raw.length);
    expect(overWav.samples.length).toBe(raw.length);
    let diff = 0;
    for (let i = 0; i < raw.length; i++) diff += Math.abs(normWav.samples[i]! - overWav.samples[i]!);
    expect(diff / raw.length).toBeGreaterThan(0.02);
  });
});

describe("createLegendVoice", () => {
  it("uses 40s GPT-SoVITS timeout and keeps Web Speech fallback", () => {
    expect(VOICE_START_MS).toBe(40_000);
    const voice = createLegendVoice("/api");
    const chain = voice.tts(
      { provider: "gpt-sovits", has_key: false, has_base_url: true, fallback: { preset: "old", pitch: 0.72, rate: 0.85, lang: "en-US" } },
      { objectId: "lavars-normal", serverUrl: "/api" },
    );
    expect(chain.adapters).toEqual(["gpt-sovits", "webspeech"]);
  });
});
