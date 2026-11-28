// Injectable transports and sinks (Requirements 39.9–39.11). Defaults talk to the proxy and the browser;
// tests and apps pass their own.
import type { Decider, VoiceConfig } from "@inob/core";
import type { LlmChunk, LlmRequestBody } from "@inob/proxy/client";
import type { TtsChain } from "@inob/adapters/tts";
import type { SttAdapter, VadAdapter } from "@inob/adapters/stt";

/** Same signature as `streamLlm` from `@inob/proxy/client`. */
export type LlmTransport = (proxyUrl: string, body: LlmRequestBody, signal?: AbortSignal) => AsyncIterable<LlmChunk>;
export interface TtsContext { objectId: string; proxyUrl: string }
/** Builds one object's voice chain. Default: buildVoiceChain with the proxy /tts route. */
export type TtsFactory = (voice: VoiceConfig | "none" | undefined, ctx: TtsContext) => TtsChain;

/** Plays a sound file URL (preloaded on add, 36.5). */
export interface AudioSink { preload(url: string): void; play(url: string): void; dispose?(): void }

export interface RuntimeTransports {
  llm?: LlmTransport;
  tts?: TtsFactory;
  stt?: SttAdapter;
  vad?: VadAdapter;
  audio?: AudioSink;
  /** Deciders by object.yaml `decider` value; missing ones fall back to the keyword decider. */
  deciders?: Partial<Record<"local" | "jev" | "keyword", Decider>>;
  /** fetch used to load object folders. */
  fetch?: (url: string) => Promise<Response>;
}

export const htmlAudioSink = (): AudioSink => {
  const cache = new Map<string, HTMLAudioElement>();
  return {
    preload(url) {
      if (typeof Audio === "undefined" || cache.has(url)) return;
      const a = new Audio(url);
      a.preload = "auto";
      cache.set(url, a);
    },
    play(url) {
      if (typeof Audio === "undefined") return;
      const base = cache.get(url) ?? new Audio(url);
      const a = base.cloneNode(true) as HTMLAudioElement;
      void a.play().catch(() => {});
    },
    dispose() { cache.clear(); },
  };
};
