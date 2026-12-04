// Lightweight loudness-based voice activity detector (VAD): opens the microphone in start(),
// detects speech start/end with pre-roll + hang time, and emits 16 kHz mono Float32 PCM segments.
import type { VadAdapter } from "./stt-adapter.js";

export interface EnergyVadOptions {
  /** Silence duration (ms) that ends a spoken phrase. */
  hangMs?: number;
  /** Audio kept from just before speech crossed the threshold. */
  preRollMs?: number;
  minSpeechMs?: number;
  maxSpeechMs?: number;
}

/** Linear resample to 16 kHz. Pure. */
export function resampleTo16k(input: Float32Array, rate: number): Float32Array {
  if (rate === 16000) return input.slice();
  const n = Math.max(1, Math.floor((input.length * 16000) / rate));
  const out = new Float32Array(n);
  const k = rate / 16000;
  for (let i = 0; i < n; i++) {
    const p = i * k, i0 = Math.floor(p), f = p - i0;
    out[i] = (input[i0] ?? 0) * (1 - f) + (input[i0 + 1] ?? input[i0] ?? 0) * f;
  }
  return out;
}

export interface Gate { speaking: boolean; noise: number; loud: number; quiet: number }

/**
 * One step of the speech gate for a frame of `rms` loudness lasting `ms`: speech starts after
 * ~120 ms above threshold and ends after `hangMs` below it. The noise floor adapts while quiet. Pure.
 */
export function gateStep(g: Gate, rms: number, ms: number, hangMs: number): { gate: Gate; started: boolean; ended: boolean } {
  const threshold = Math.max(0.012, g.noise * 3.2);
  const above = rms > threshold;
  const noise = g.speaking ? g.noise : g.noise + (Math.min(rms, 0.05) - g.noise) * Math.min(1, ms / 1500);
  const loud = above ? g.loud + ms : 0;
  const quiet = above ? 0 : g.quiet + ms;
  if (!g.speaking && loud >= 120) return { gate: { speaking: true, noise, loud, quiet: 0 }, started: true, ended: false };
  if (g.speaking && quiet >= hangMs) return { gate: { speaking: false, noise, loud: 0, quiet }, started: false, ended: true };
  return { gate: { speaking: g.speaking, noise, loud, quiet }, started: false, ended: false };
}

/** Encode arbitrary bytes to base64 safely without argument-list stack overflow. */
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function createEnergyVad(o: EnergyVadOptions = {}): VadAdapter {
  const hangMs = o.hangMs ?? 750, preRollMs = o.preRollMs ?? 350, minMs = o.minSpeechMs ?? 350, maxMs = o.maxSpeechMs ?? 15000;
  const startFns = new Set<() => void>();
  const endFns = new Set<(a: Float32Array) => void>();
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let node: ScriptProcessorNode | null = null;
  let silentGain: GainNode | null = null;
  let gate: Gate = { speaking: false, noise: 0.004, loud: 0, quiet: 0 };
  let pre: Float32Array[] = [];
  let cur: Float32Array[] = [];
  let curMs = 0;

  const flush = (rate: number) => {
    const chunks = cur;
    cur = [];
    const ms = curMs;
    curMs = 0;
    if (ms < minMs) return;
    const len = chunks.reduce((n, c) => n + c.length, 0);
    const all = new Float32Array(len);
    let at = 0;
    for (const c of chunks) { all.set(c, at); at += c.length; }
    const audio = resampleTo16k(all, rate);
    for (const fn of [...endFns]) fn(audio);
  };

  return {
    async start() {
      if (stream) return;
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Microphone API is unavailable (requires HTTPS or localhost).");
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      const AC = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
      if (ctx.state === "suspended") await ctx.resume();
      const src = ctx.createMediaStreamSource(stream);
      node = ctx.createScriptProcessor(2048, 1, 1);
      silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      const rate = ctx.sampleRate;
      node.onaudioprocess = (e) => {
        const frame = new Float32Array(e.inputBuffer.getChannelData(0));
        let sum = 0;
        for (let i = 0; i < frame.length; i++) sum += frame[i]! * frame[i]!;
        const rms = Math.sqrt(sum / frame.length);
        const ms = (frame.length / rate) * 1000;
        const step = gateStep(gate, rms, ms, hangMs);
        gate = step.gate;
        if (step.started) { cur = pre; curMs = pre.length * ms; pre = []; for (const fn of [...startFns]) fn(); }
        if (gate.speaking || step.ended) {
          cur.push(frame);
          curMs += ms;
          if (step.ended || curMs >= maxMs) { if (curMs >= maxMs) gate = { ...gate, speaking: false, loud: 0 }; flush(rate); }
        } else {
          pre.push(frame);
          while (pre.length * ms > preRollMs) pre.shift();
        }
      };
      src.connect(node);
      node.connect(silentGain);
      silentGain.connect(ctx.destination);
    },
    stop() {
      node?.disconnect();
      node = null;
      silentGain?.disconnect();
      silentGain = null;
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      void ctx?.close();
      ctx = null;
      gate = { speaking: false, noise: 0.004, loud: 0, quiet: 0 };
      pre = []; cur = []; curMs = 0;
    },
    onSpeechStart(cb) { startFns.add(cb); return () => startFns.delete(cb); },
    onSpeechEnd(cb) { endFns.add(cb); return () => endFns.delete(cb); },
  };
}
