export interface SttAdapter {
  readonly name: string;
  isAvailable(): boolean;
  /** Starts listening. The microphone is touched only here, never in the constructor (45.7, 62.1). */
  start(): Promise<void>;
  stop(): void;
  onPartial(cb: (text: string) => void): () => void;
  onFinal(cb: (text: string) => void): () => void;
  onError(cb: (e: unknown) => void): () => void;
}

/** Voice activity detection (default plug: Silero via @ricky0123/vad-web, see recipes/stt-vad.md). */
export interface VadAdapter {
  start(): Promise<void>;
  stop(): void;
  onSpeechStart(cb: () => void): () => void;
  onSpeechEnd(cb: (audio: Float32Array) => void): () => void;
}

/** Tiny listener set used by adapters. */
export class Listeners<T extends unknown[]> {
  private fns = new Set<(...a: T) => void>();
  add(fn: (...a: T) => void): () => void { this.fns.add(fn); return () => this.fns.delete(fn); }
  emit(...a: T): void { for (const fn of [...this.fns]) { try { fn(...a); } catch (e) { console.error(e); } } }
}
