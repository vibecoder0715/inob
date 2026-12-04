// Web Speech API TTS with presets (Requirement 47). Handles Chromium GC, cancel-then-speak races,
// async getVoices() loading, paused-queue recovery, and stuck-utterance watchdogs.
import type { SpeakOptions, TtsAdapter } from "./tts-adapter.js";
import { rankVoice, type ResolvedVoice } from "./voice-presets.js";

export const isWebSpeechTtsSupported = (): boolean =>
  typeof globalThis.speechSynthesis !== "undefined" && typeof globalThis.SpeechSynthesisUtterance !== "undefined";

// Hold active utterances at module scope so Chromium does not GC them before `onend` fires.
const activeUtterances = new Set<SpeechSynthesisUtterance>();
let lastCancelAt = 0;

/** Call from a user gesture (click/keydown) to wake speechSynthesis and trigger async voice loading. */
export function unlockWebSpeech(): void {
  if (!isWebSpeechTtsSupported()) return;
  try {
    const synth = globalThis.speechSynthesis;
    synth.getVoices();
    if (synth.paused) synth.resume();
  } catch { /* ignore */ }
}

function loadVoices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const existing = synth.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener?.("voiceschanged", onChange);
      resolve(synth.getVoices());
    };
    const onChange = () => { if (synth.getVoices().length > 0) finish(); };
    synth.addEventListener?.("voiceschanged", onChange);
    setTimeout(finish, 150);
  });
}

export class WebSpeechTts implements TtsAdapter {
  readonly name = "webspeech";
  readonly startTimeoutMs = 4500;
  constructor(private voice: ResolvedVoice) {}

  isAvailable(): boolean { return isWebSpeechTtsSupported(); }

  speak(text: string, opts: SpeakOptions, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.resolve();
    const synth = globalThis.speechSynthesis;
    return new Promise((resolve, reject) => {
      let done = false;
      let started = false;
      let startTimer: ReturnType<typeof setTimeout> | null = null;
      let maxTimer: ReturnType<typeof setTimeout> | null = null;
      let delayTimer: ReturnType<typeof setTimeout> | null = null;
      let utt: SpeechSynthesisUtterance | null = null;

      const cleanup = () => {
        if (startTimer) { clearTimeout(startTimer); startTimer = null; }
        if (maxTimer) { clearTimeout(maxTimer); maxTimer = null; }
        if (delayTimer) { clearTimeout(delayTimer); delayTimer = null; }
        if (utt) {
          utt.onstart = utt.onend = utt.onerror = utt.onboundary = null;
          activeUtterances.delete(utt);
          utt = null;
        }
        signal?.removeEventListener("abort", onAbort);
      };
      const finishOk = () => {
        if (done) return;
        done = true;
        cleanup();
        opts.onEnd?.();
        resolve();
      };
      const finishErr = (err: Error) => {
        if (done) return;
        done = true;
        cleanup();
        reject(err);
      };
      const onAbort = () => {
        if (done) return;
        if (synth.speaking || synth.pending) {
          lastCancelAt = Date.now();
          try { synth.cancel(); } catch { /* ignore */ }
        }
        finishOk();
      };
      signal?.addEventListener("abort", onAbort, { once: true });

      const begin = (voices: SpeechSynthesisVoice[]) => {
        if (done || signal?.aborted) { finishOk(); return; }
        const u = new SpeechSynthesisUtterance(text);
        utt = u;
        activeUtterances.add(u);
        u.pitch = this.voice.pitch;
        u.rate = this.voice.rate;
        u.lang = this.voice.lang;
        const i = rankVoice(voices, this.voice.lang, this.voice.hints);
        if (i >= 0) u.voice = voices[i]!;

        const maxMs = Math.max(12_000, Math.min(45_000, text.length * 140 + 4000));
        u.onstart = () => {
          if (done) return;
          started = true;
          if (startTimer) { clearTimeout(startTimer); startTimer = null; }
          maxTimer = setTimeout(() => {
            if (!done) {
              lastCancelAt = Date.now();
              try { synth.cancel(); } catch { /* ignore */ }
              finishOk();
            }
          }, maxMs);
          opts.onAudioNode?.(null);
          opts.onStart?.();
        };
        u.onboundary = (e) => { if (!done) opts.onBoundary?.(e.charIndex); };
        u.onend = () => finishOk();
        u.onerror = (e) => {
          if (done) return;
          if (e.error === "interrupted" || e.error === "canceled") { finishOk(); return; }
          opts.onError?.(e);
          finishErr(new Error(`speech synthesis: ${e.error}`));
        };

        try {
          if (synth.paused) synth.resume();
          synth.speak(u);
        } catch (e) {
          finishErr(new Error(`speech synthesis: ${String((e as Error)?.message ?? e)}`));
          return;
        }
        // Fail fast if onstart never fires (stuck Chromium queue or missing OS voices).
        startTimer = setTimeout(() => {
          if (!done && !started) {
            if (synth.speaking || synth.pending) {
              lastCancelAt = Date.now();
              try { synth.cancel(); } catch { /* ignore */ }
            }
            finishErr(new Error("speech synthesis did not start"));
          }
        }, 3500);
      };

      const startAfterCancel = (voices: SpeechSynthesisVoice[]) => {
        const waitMs = Math.max(0, 50 - (Date.now() - lastCancelAt));
        if (waitMs > 0) {
          delayTimer = setTimeout(() => begin(voices), waitMs);
        } else {
          begin(voices);
        }
      };

      const quickVoices = synth.getVoices();
      if (quickVoices.length > 0) {
        startAfterCancel(quickVoices);
      } else {
        void loadVoices(synth).then((v) => startAfterCancel(v));
      }
    });
  }

  stop(): void {
    if (!this.isAvailable()) return;
    const synth = globalThis.speechSynthesis;
    if (synth.speaking || synth.pending) {
      lastCancelAt = Date.now();
      try { synth.cancel(); } catch { /* ignore */ }
    }
  }
  pause(): void { if (this.isAvailable()) globalThis.speechSynthesis.pause(); }
  resume(): void { if (this.isAvailable()) globalThis.speechSynthesis.resume(); }
}
