export interface SpeakOptions {
  onStart?(): void;
  /** Word boundary (Web Speech), used for boundary lip sync when there is no audio node. */
  onBoundary?(charIndex: number): void;
  onEnd?(): void;
  onError?(e: unknown): void;
  /** Audio node carrying the voice, for volume lip sync (null when the adapter has none). */
  onAudioNode?(n: AudioNode | null): void;
}

export interface TtsAdapter {
  readonly name: string;
  isAvailable(): boolean;
  /** Resolves when the sentence finished playing; rejects on failure. */
  speak(text: string, opts: SpeakOptions, signal?: AbortSignal): Promise<void>;
  stop(): void;
  pause?(): void;
  resume?(): void;
}

export interface TtsChain {
  /** Speak one sentence through the chain. displayOnly: every adapter failed (46.4). */
  speakSentence(text: string, opts: SpeakOptions, signal?: AbortSignal): Promise<{ displayOnly: boolean; adapter?: string }>;
  stop(): void;
  pause(): void;
  resume(): void;
  readonly adapters: readonly string[];
}
