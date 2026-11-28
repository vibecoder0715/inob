// Voice_Chain (Requirement 46): configured provider -> optional extras (e.g. Kokoro) -> Web Speech.
// A sentence that fails, or produces no audio within 3000 ms, falls to the next adapter.
// If every adapter fails the sentence is display-only and the next sentence continues.
import type { VoiceConfig } from "@inob/core";
import type { SpeakOptions, TtsAdapter, TtsChain } from "./tts-adapter.js";
import { WebSpeechTts } from "./webspeech-tts.js";
import { AudioTts, type AudioSource } from "./audio-tts.js";
import { resolveVoice } from "./voice-presets.js";

export const START_TIMEOUT_MS = 3000;

/** Proxy TTS body (POST /tts). The proxy adds the key named by `key` server-side. */
export interface ProxyTtsBody { provider: "elevenlabs" | "openai"; key: string; voiceId?: string; text: string }
export type ProxyTtsTransport = (body: ProxyTtsBody, signal?: AbortSignal) => Promise<ArrayBuffer>;

export interface VoiceChainOptions {
  /** Needed for elevenlabs/openai voices. */
  proxyTts?: ProxyTtsTransport;
  /** Extra adapters tried after the configured provider and before Web Speech (e.g. Kokoro, GPT-SoVITS). */
  extra?: TtsAdapter[];
  /** Adapter factory for gpt-sovits / alltalk / kokoro providers (see skeleton/recipes). */
  custom?: (voice: VoiceConfig) => TtsAdapter | null;
  /** Override Web Speech (tests). */
  webSpeech?: TtsAdapter;
}

/** An ordered chain of adapters; first one that starts within START_TIMEOUT_MS wins. */
export function chainOf(adapters: TtsAdapter[], startTimeoutMs = START_TIMEOUT_MS): TtsChain {
  let active: TtsAdapter | null = null;
  return {
    adapters: adapters.map((a) => a.name),
    async speakSentence(text: string, opts: SpeakOptions, signal?: AbortSignal) {
      for (const a of adapters) {
        if (signal?.aborted) return { displayOnly: true };
        if (!a.isAvailable()) continue;
        const ac = new AbortController();
        const onAbort = () => ac.abort();
        signal?.addEventListener("abort", onAbort, { once: true });
        let started = false;
        try {
          active = a;
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => { if (!started) { ac.abort(); reject(new Error(`${a.name}: no audio within ${startTimeoutMs} ms`)); } }, startTimeoutMs);
            a.speak(text, {
              ...opts,
              onStart: () => { started = true; clearTimeout(timer); opts.onStart?.(); },
              onEnd: () => { clearTimeout(timer); resolve(); },
              onError: (e) => { clearTimeout(timer); reject(e); },
            }, ac.signal).then(() => { clearTimeout(timer); resolve(); }, (e) => { clearTimeout(timer); reject(e); });
          });
          return { displayOnly: false, adapter: a.name };
        } catch (e) {
          a.stop();
          if (started) { opts.onError?.(e); return { displayOnly: false, adapter: a.name }; } // failed mid-sentence: do not repeat it
        } finally {
          signal?.removeEventListener("abort", onAbort);
          if (active === a) active = null;
        }
      }
      return { displayOnly: true };
    },
    stop() { for (const a of adapters) a.stop(); },
    pause() { active?.pause?.(); },
    resume() { active?.resume?.(); },
  };
}

/** Build one object's chain from its `voice` block. `voice: none` gives a silent, text-only chain. */
export function buildVoiceChain(voice: VoiceConfig | "none" | undefined, opts: VoiceChainOptions = {}): TtsChain {
  if (voice === "none") return chainOf([]);
  const fallback = resolveVoice(voice?.fallback);
  const list: TtsAdapter[] = [];
  if (voice && (voice.provider === "elevenlabs" || voice.provider === "openai") && opts.proxyTts && voice.key) {
    const tts = opts.proxyTts;
    const body = { provider: voice.provider, key: voice.key, ...(voice.voice_id ? { voiceId: voice.voice_id } : {}) };
    const source: AudioSource = (text, signal) => tts({ ...body, text }, signal);
    list.push(new AudioTts(voice.provider, source));
  } else if (voice && voice.provider !== "webspeech" && opts.custom) {
    const a = opts.custom(voice);
    if (a) list.push(a);
  }
  list.push(...(opts.extra ?? []));
  list.push(opts.webSpeech ?? new WebSpeechTts(fallback));
  return chainOf(list);
}
