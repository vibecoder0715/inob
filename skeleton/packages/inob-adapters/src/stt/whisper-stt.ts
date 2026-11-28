// Whisper STT plug: a VAD finds speech segments, an injected ASR function transcribes them
// (e.g. Transformers.js "automatic-speech-recognition" in a worker; see skeleton/recipes/stt-vad.md).
import { Listeners, type SttAdapter, type VadAdapter } from "./stt-adapter.js";

/** 16 kHz mono PCM in, text out. */
export type Transcriber = (audio: Float32Array) => Promise<string>;

export class VadSegmentStt implements SttAdapter {
  readonly name = "whisper";
  private finalL = new Listeners<[string]>();
  private partialL = new Listeners<[string]>();
  private errL = new Listeners<[unknown]>();
  private offs: (() => void)[] = [];

  constructor(private vad: VadAdapter, private transcribe: Transcriber) {}

  isAvailable(): boolean { return true; }

  async start(): Promise<void> {
    this.offs.push(this.vad.onSpeechStart(() => this.partialL.emit("…")));
    this.offs.push(this.vad.onSpeechEnd(async (audio) => {
      try {
        const text = (await this.transcribe(audio)).trim();
        if (text) this.finalL.emit(text);
      } catch (e) { this.errL.emit(e); }
    }));
    await this.vad.start();
  }

  stop(): void { this.vad.stop(); this.offs.forEach((f) => f()); this.offs = []; }
  onPartial(cb: (t: string) => void) { return this.partialL.add(cb); }
  onFinal(cb: (t: string) => void) { return this.finalL.add(cb); }
  onError(cb: (e: unknown) => void) { return this.errL.add(cb); }
}
