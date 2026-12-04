// Slash It Out! voice pipeline:
// - Uses local GPT-SoVITS first (40 s start timeout + LRU ClipCache + background warm-up) with
//   browser Web Speech fallback when offline / on Render cloud mode.
// - Replaces every standalone "sss"/"zzzz" token in Viper's speech with the pregenerated serpent
//   hiss WAV (objects/viper/sounds/sss.wav) across BOTH GPT-SoVITS and Web Speech fallback.
// - Applies subtle cybernetic DSP to Aegis-X Form 1 & Form 2 so all 3 Local Legends and forms
//   sound unmistakably distinct.
import type { PublicVoiceConfig } from "@inob/core";
import { assetUrl, requestTts } from "@inob/proxy/client";
import {
  AudioTts, ClipCache, WebSpeechTts, audioContext, chainOf, resolveVoice,
  type SpeakOptions, type TtsAdapter, type TtsChain, type VoiceOverride,
} from "@inob/tools/tts";

/** GPT-SoVITS needs up to ~25-30 s on a cold first request (server gives it 30 s). */
export const VOICE_START_MS = 40_000;
const RETRY_COOLDOWN_MS = 30_000;
const SSS_RE = /\b(?:s{3,}|z{3,})(?:['’\-]?(?:s+|z+))*[.!?…,]*/gi;

export type VoiceSegment = { kind: "sss" } | { kind: "text"; text: string };

/** Split a sentence into alternating pregenerated serpent-hiss tokens and spoken text segments. */
export function splitSssSegments(text: string): VoiceSegment[] {
  const input = String(text ?? "");
  const raw: VoiceSegment[] = [];
  let last = 0;
  SSS_RE.lastIndex = 0;
  let m: RegExpExecArray | null;

  const pushText = (chunk: string) => {
    const cleaned = chunk.replace(/^[\s,;:\-]+/, "").trim();
    if (cleaned) raw.push({ kind: "text", text: cleaned });
  };

  while ((m = SSS_RE.exec(input))) {
    let before = input.slice(last, m.index);
    const token = m[0];
    const endPunct = /([.!?])$/.exec(token)?.[1] ?? "";
    if (before.trim()) {
      before = before.replace(/,\s*$/, endPunct || ".");
      pushText(before);
    }
    raw.push({ kind: "sss" });
    last = m.index + token.length;
  }
  pushText(input.slice(last));
  return raw;
}

/** Spoken text with standalone "sss"/"zzzz" tokens stripped (used for TTS prefetching). */
export function stripSssForTts(text: string): string {
  return splitSssSegments(text)
    .filter((s): s is { kind: "text"; text: string } => s.kind === "text")
    .map((s) => s.text)
    .join(" ")
    .trim();
}

export interface PcmWav {
  sampleRate: number;
  samples: Float32Array;
}

/** Decode a 16-bit PCM WAV buffer into mono float32 samples, or null if unsupported format. */
export function parsePcm16Wav(buf: ArrayBuffer): PcmWav | null {
  if (buf.byteLength < 44) return null;
  const view = new DataView(buf);
  const str = (off: number, len: number) =>
    String.fromCharCode(...new Uint8Array(buf, off, len));
  if (str(0, 4) !== "RIFF" || str(8, 4) !== "WAVE") return null;

  let off = 12;
  let format = 0;
  let channels = 0;
  let sampleRate = 0;
  let bits = 0;

  while (off + 8 <= buf.byteLength) {
    const id = str(off, 4);
    const size = view.getUint32(off + 4, true);
    const body = off + 8;
    if (body + size > buf.byteLength) break;
    if (id === "fmt " && size >= 16) {
      format = view.getUint16(body, true);
      channels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
    } else if (id === "data") {
      if (format !== 1 || bits !== 16 || channels < 1 || sampleRate <= 0) return null;
      const frames = Math.floor(size / (2 * channels));
      const samples = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += view.getInt16(body + (i * channels + c) * 2, true);
        samples[i] = sum / channels / 32768;
      }
      return { sampleRate, samples };
    }
    off = body + size + (size & 1);
  }
  return null;
}

/** Encode mono float32 samples into a standard 44-byte 16-bit PCM WAV ArrayBuffer. */
export function encodePcm16Wav(sampleRate: number, samples: Float32Array): ArrayBuffer {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  writeStr(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]!));
    v.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }
  return buf;
}

export function resampleMono(samples: Float32Array, fromSr: number, toSr: number): Float32Array {
  if (fromSr === toSr || samples.length === 0) return samples;
  const outLen = Math.max(1, Math.round((samples.length * toSr) / fromSr));
  const out = new Float32Array(outLen);
  const ratio = (samples.length - 1) / Math.max(1, outLen - 1);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const frac = pos - i0;
    out[i] = samples[i0]! * (1 - frac) + samples[i1]! * frac;
  }
  return out;
}

export function stitchPcmClips(clips: PcmWav[], gapSec = 0.05): ArrayBuffer | null {
  if (!clips.length) return null;
  const targetSr = clips.reduce((max, c) => Math.max(max, c.sampleRate), 0);
  const gapLen = Math.round(targetSr * gapSec);
  const parts = clips.map((c) => resampleMono(c.samples, c.sampleRate, targetSr));
  const totalLen = parts.reduce((n, p) => n + p.length, 0) + Math.max(0, parts.length - 1) * gapLen;
  const out = new Float32Array(totalLen);
  let at = 0;
  parts.forEach((p, idx) => {
    if (idx > 0) at += gapLen;
    out.set(p, at);
    at += p.length;
  });
  return encodePcm16Wav(targetSr, out);
}

/** Lightweight metallic comb + tactical ring-mod DSP for Aegis-X robotic differentiation. */
export function applyRobotDsp(wavBuf: ArrayBuffer, overdrive: boolean): ArrayBuffer {
  const parsed = parsePcm16Wav(wavBuf);
  if (!parsed) return wavBuf;
  const { sampleRate, samples } = parsed;
  const delaySamples = Math.max(1, Math.round(sampleRate * (overdrive ? 0.011 : 0.0075)));
  const fb = overdrive ? 0.34 : 0.22;
  const wet = overdrive ? 0.38 : 0.24;
  const ringHz = overdrive ? 56 : 36;
  const ringDepth = overdrive ? 0.18 : 0.09;
  const buf = new Float32Array(delaySamples);
  const out = new Float32Array(samples.length);
  const tau2 = Math.PI * 2;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i]!;
    const d = buf[i % delaySamples]!;
    buf[i % delaySamples] = x + d * fb;
    const mod = 1 - ringDepth * 0.5 * (1 - Math.sin((tau2 * ringHz * i) / sampleRate));
    let y = (x + d * wet) * mod;
    if (overdrive) y = Math.tanh(y * 1.35) / Math.tanh(1.35);
    out[i] = Math.max(-0.98, Math.min(0.98, y));
  }
  return encodePcm16Wav(sampleRate, out);
}

class SssWebSpeechTts implements TtsAdapter {
  readonly name = "webspeech";
  readonly startTimeoutMs = 4500;
  private activeSrc: AudioBufferSourceNode | null = null;
  private activeGain: GainNode | null = null;
  private paused = false;

  constructor(
    private inner: WebSpeechTts,
    private loadSssBuffer: (signal?: AbortSignal) => Promise<AudioBuffer | null>,
  ) {}

  isAvailable(): boolean {
    return this.inner.isAvailable();
  }

  async speak(text: string, opts: SpeakOptions, signal?: AbortSignal): Promise<void> {
    const segs = splitSssSegments(text);
    const hasSss = segs.some((s) => s.kind === "sss");
    if (!hasSss) return this.inner.speak(text, opts, signal);

    let started = false;
    const notifyStart = () => {
      if (started) return;
      started = true;
      opts.onStart?.();
    };

    for (const seg of segs) {
      if (signal?.aborted) break;
      if (seg.kind === "sss") {
        const sssBuf = await this.loadSssBuffer(signal);
        if (signal?.aborted) break;
        if (sssBuf) {
          await this.playBuffer(sssBuf, opts, notifyStart, signal);
          continue;
        }
        // If sss.wav couldn't be decoded (e.g. headless test), skip raw "sss" pronunciation.
        continue;
      }
      const segOpts: SpeakOptions = { ...opts, onStart: notifyStart };
      delete segOpts.onEnd;
      await this.inner.speak(seg.text, segOpts, signal);
    }
    if (!signal?.aborted) {
      notifyStart();
      opts.onEnd?.();
    }
  }

  private async playBuffer(
    buffer: AudioBuffer,
    opts: SpeakOptions,
    notifyStart: () => void,
    signal?: AbortSignal,
  ): Promise<void> {
    if (typeof AudioContext === "undefined") return;
    const ctx = audioContext();
    if (ctx.state === "suspended") {
      await Promise.race([ctx.resume().catch(() => {}), new Promise<void>((r) => setTimeout(r, 250))]);
      if (ctx.state === "suspended") return;
    }
    await new Promise<void>((resolve) => {
      const gain = ctx.createGain();
      gain.connect(ctx.destination);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(gain);
      this.activeGain = gain;
      this.activeSrc = src;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (this.activeSrc === src) this.activeSrc = null;
        if (this.activeGain === gain) this.activeGain = null;
        try { gain.disconnect(); } catch { /* gone */ }
        resolve();
      };
      const onAbort = () => {
        try { src.stop(); } catch { /* ignore */ }
        finish();
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      src.onended = () => {
        signal?.removeEventListener("abort", onAbort);
        finish();
      };
      opts.onAudioNode?.(gain);
      notifyStart();
      src.start();
    });
  }

  stop(): void {
    this.paused = false;
    try { this.activeSrc?.stop(); } catch { /* ignore */ }
    this.activeSrc = null;
    try { this.activeGain?.disconnect(); } catch { /* ignore */ }
    this.activeGain = null;
    this.inner.stop();
  }

  pause(): void {
    this.paused = true;
    this.inner.pause();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.inner.resume();
  }
}

export interface LegendVoice {
  tts: (voice: PublicVoiceConfig | "none" | undefined, ctx: { objectId: string; serverUrl: string }) => TtsChain;
  warm(objectId: string, lines: readonly string[]): Promise<void>;
}

export function createLegendVoice(serverUrl: string): LegendVoice {
  const cache = new ClipCache(120);
  const key = (objectId: string, text: string, o?: VoiceOverride) =>
    `${objectId}\u0000${text}\u0000${o ? JSON.stringify(o) : ""}`;
  let globalCloudDisabled = false;
  const cooldownByObject = new Map<string, number>();

  const serverAvailable = (objectId: string) =>
    !globalCloudDisabled && Date.now() >= (cooldownByObject.get(objectId) ?? 0);

  let sssBytesPromise: Promise<ArrayBuffer | null> | null = null;
  let sssAudioBufPromise: Promise<AudioBuffer | null> | null = null;

  const loadSssBytes = (): Promise<ArrayBuffer | null> => {
    if (sssBytesPromise) return sssBytesPromise;
    if (typeof fetch === "undefined") return Promise.resolve(null);
    const url = assetUrl(serverUrl, "viper", "sounds/sss.wav");
    sssBytesPromise = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null);
    return sssBytesPromise;
  };

  const loadSssBuffer = async (): Promise<AudioBuffer | null> => {
    if (sssAudioBufPromise) return sssAudioBufPromise;
    if (typeof AudioContext === "undefined") return null;
    sssAudioBufPromise = loadSssBytes().then(async (bytes) => {
      if (!bytes) return null;
      try {
        return await audioContext().decodeAudioData(bytes.slice(0));
      } catch {
        return null;
      }
    });
    return sssAudioBufPromise;
  };

  const fetchSingleClip = async (
    objectId: string,
    text: string,
    signal?: AbortSignal,
    voiceOverride?: VoiceOverride,
  ): Promise<ArrayBuffer> => {
    const k = key(objectId, text, voiceOverride);
    const hit = cache.get(k);
    if (hit) return hit;
    try {
      let bytes = await requestTts(serverUrl, { objectId, text, voiceOverride }, signal);
      if (objectId === "aegis-normal") bytes = applyRobotDsp(bytes, false);
      else if (objectId === "aegis-weaponized") bytes = applyRobotDsp(bytes, true);
      cache.set(k, bytes);
      return bytes.slice(0);
    } catch (e) {
      const code = (e as { code?: string })?.code ?? "";
      const msg = String((e as Error)?.message ?? e);
      if (code === "no_server_voice" || /no_server_voice|cloud mode|409/i.test(msg)) {
        globalCloudDisabled = true;
      } else if (
        code === "tts_unreachable" ||
        code === "timeout" ||
        code === "network" ||
        /unreachable|not_found|404|502|ECONNREFUSED|Failed to fetch|timeout/i.test(msg)
      ) {
        cooldownByObject.set(objectId, Date.now() + RETRY_COOLDOWN_MS);
      }
      throw e;
    }
  };

  const fetchSentenceAudio = async (
    objectId: string,
    text: string,
    signal?: AbortSignal,
    voiceOverride?: VoiceOverride,
  ): Promise<ArrayBuffer> => {
    const segs = splitSssSegments(text);
    const hasSss = segs.some((s) => s.kind === "sss");
    if (!hasSss) return fetchSingleClip(objectId, text, signal, voiceOverride);

    const sssBytes = await loadSssBytes();
    const sssPcm = sssBytes ? parsePcm16Wav(sssBytes) : null;
    if (!sssPcm) {
      const stripped = stripSssForTts(text);
      if (!stripped) throw new Error("sss audio missing");
      return fetchSingleClip(objectId, stripped, signal, voiceOverride);
    }

    const clips: PcmWav[] = [];
    for (const seg of segs) {
      if (signal?.aborted) throw new Error("aborted");
      if (seg.kind === "sss") {
        clips.push(sssPcm);
      } else {
        const bytes = await fetchSingleClip(objectId, seg.text, signal, voiceOverride);
        const pcm = parsePcm16Wav(bytes);
        if (!pcm) return bytes;
        clips.push(pcm);
      }
    }
    const stitched = stitchPcmClips(clips, 0.055);
    if (!stitched) throw new Error("empty stitched clip");
    return stitched;
  };

  return {
    tts(voice, ctx) {
      if (voice === "none" || voice?.provider === "none") return chainOf([]);
      const adapters: TtsAdapter[] = [
        new AudioTts(
          "gpt-sovits",
          (text, signal, override) => fetchSentenceAudio(ctx.objectId, text, signal, override),
          { startTimeoutMs: VOICE_START_MS, available: () => serverAvailable(ctx.objectId) },
        ),
      ];
      if (voice?.fallback !== false) {
        const web = new WebSpeechTts(resolveVoice(voice?.fallback));
        adapters.push(new SssWebSpeechTts(web, () => loadSssBuffer()));
      }
      return chainOf(adapters);
    },

    async warm(objectId, lines) {
      if (objectId === "viper") void loadSssBytes();
      for (const line of lines) {
        if (!serverAvailable(objectId)) return;
        const spoken = stripSssForTts(line);
        if (!spoken) continue;
        if (cache.get(key(objectId, spoken))) continue;
        try {
          await fetchSingleClip(objectId, spoken, AbortSignal.timeout(VOICE_START_MS));
        } catch {
          return;
        }
      }
    },
  };
}
