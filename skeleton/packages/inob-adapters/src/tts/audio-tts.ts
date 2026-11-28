// Generic "bytes in, audio out" TTS adapter: ElevenLabs/OpenAI via the proxy, GPT-SoVITS/AllTalk
// via a local server, or Kokoro in a worker. Playback goes through an AudioContext so lip sync
// gets an AudioNode and pause/resume use ctx.suspend()/resume().
import type { SpeakOptions, TtsAdapter } from "./tts-adapter.js";

/** Returns encoded audio (mp3/wav/ogg) for one sentence. */
export type AudioSource = (text: string, signal?: AbortSignal) => Promise<ArrayBuffer>;

let sharedCtx: AudioContext | null = null;
export function audioContext(): AudioContext {
  sharedCtx ??= new AudioContext();
  return sharedCtx;
}

export class AudioTts implements TtsAdapter {
  private current: AudioBufferSourceNode | null = null;
  constructor(readonly name: string, private source: AudioSource, private available: () => boolean = () => true) {}

  isAvailable(): boolean { return typeof AudioContext !== "undefined" && this.available(); }

  async speak(text: string, opts: SpeakOptions, signal?: AbortSignal): Promise<void> {
    const ctx = audioContext();
    if (ctx.state === "suspended") await ctx.resume().catch(() => {});
    const bytes = await this.source(text, signal);
    if (signal?.aborted) return;
    if (!bytes.byteLength) throw new Error(`${this.name}: empty audio`);
    const buffer = await ctx.decodeAudioData(bytes.slice(0));
    await new Promise<void>((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      src.connect(gain).connect(ctx.destination);
      this.current = src;
      src.onended = () => { if (this.current === src) this.current = null; opts.onEnd?.(); resolve(); };
      signal?.addEventListener("abort", () => { try { src.stop(); } catch { /* already stopped */ } }, { once: true });
      opts.onAudioNode?.(gain);
      opts.onStart?.();
      src.start();
    });
  }

  stop(): void { try { this.current?.stop(); } catch { /* not started */ } this.current = null; }
  pause(): void { void sharedCtx?.suspend(); }
  resume(): void { void sharedCtx?.resume(); }
}
