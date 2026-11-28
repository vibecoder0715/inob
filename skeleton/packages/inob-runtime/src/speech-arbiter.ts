// Speech arbitration (Requirements 38.4–38.10): one object speaks at a time; a reply to the user
// preempts lower priorities; lower-priority speech from another object becomes subtitle-only.
import type { DisplaySpan } from "@inob/core";
import type { TtsChain } from "@inob/adapters/tts";
import type { EventBus, SpeechMsg } from "./event-bus.js";
import type { ObjectInstance } from "./object-instance.js";
import { UtteranceTracker } from "./utterance-tracker.js";
import { startLipSync, browserFrames, type FrameScheduler } from "./lip-sync.js";

export type SpeechPriority = "user" | "ask_ai" | "bark";
const RANK: Record<SpeechPriority, number> = { user: 3, ask_ai: 2, bark: 1 };

interface Job { inst: ObjectInstance; sentence: string; display: DisplaySpan[]; prio: SpeechPriority; utteranceId: string; last: boolean }

export interface ArbiterOptions {
  ttsFor: (inst: ObjectInstance) => TtsChain;
  bus: EventBus;
  now: () => number;
  /** Wait before the next sentence when a sentence was display-only (reading time). */
  textOnlyDelay?: (sentence: string) => Promise<void>;
  frames?: FrameScheduler;
}

export class SpeechArbiter {
  readonly utterances: UtteranceTracker;
  private queue: Job[] = [];
  private playing: Job | null = null;
  private speakingId: string | null = null;
  private rank = 0;
  private ac: AbortController | null = null;
  private paused = false;
  private held: Job[] = [];
  private finishPending = new Set<string>();

  constructor(private o: ArbiterOptions) {
    this.utterances = new UtteranceTracker((m: SpeechMsg) => o.bus.emitChannel("speech", m), o.now);
  }

  newUtterance(objectId: string, kind: SpeechMsg["kind"]): string { return this.utterances.create(objectId, kind); }

  /** Speak one sentence of an utterance. `last` marks the final sentence. */
  speak(inst: ObjectInstance, sentence: string, display: DisplaySpan[], prio: SpeechPriority, utteranceId: string, last = false): void {
    const job: Job = { inst, sentence, display, prio, utteranceId, last };
    if (this.paused) { this.held.push(job); return; }
    const rank = RANK[prio];
    if (this.speakingId && this.speakingId !== inst.id && rank <= this.rank) {        // 38.6 subtitle only
      this.subtitle(job, true);
      this.utterances.started(utteranceId);
      if (last) this.utterances.ended(utteranceId, "text_only");
      return;
    }
    if (this.speakingId && this.speakingId !== inst.id && rank > this.rank) this.stopCurrent();   // 38.7 preempt
    this.speakingId = inst.id;
    this.rank = Math.max(this.rank, rank);
    this.queue.push(job);
    if (!this.playing) void this.next();
  }

  /** No more sentences will come for this utterance. */
  finish(utteranceId: string): void {
    const busy = this.playing?.utteranceId === utteranceId || this.queue.some((j) => j.utteranceId === utteranceId) || this.held.some((j) => j.utteranceId === utteranceId);
    if (busy) this.finishPending.add(utteranceId);
    else this.utterances.ended(utteranceId, "done");
  }

  /** Barge-in or new input for this object (37.4, 37.5). */
  stopObject(objectId: string): void {
    if (this.speakingId === objectId) this.stopCurrent();
    this.queue = this.queue.filter((j) => j.inst.id !== objectId);
    this.held = this.held.filter((j) => j.inst.id !== objectId);
    this.utterances.endAllFor(objectId, "stopped");
  }

  stopAll(): void { this.stopCurrent(); this.held = []; }
  isSpeaking(objectId?: string): boolean { return objectId ? this.speakingId === objectId : this.speakingId !== null; }

  pause(): void {
    if (this.paused) return;
    this.paused = true;
    if (this.playing) this.o.ttsFor(this.playing.inst).pause();
  }
  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    if (this.playing) this.o.ttsFor(this.playing.inst).resume();
    const held = this.held;
    this.held = [];
    for (const j of held) this.speak(j.inst, j.sentence, j.display, j.prio, j.utteranceId, j.last);
  }

  private subtitle(job: Job, subtitleOnly: boolean): void {
    this.o.bus.emitChannel("subtitle", {
      object_id: job.inst.id, name: job.inst.config.name, text: job.sentence, display: job.display,
      subtitle_only: subtitleOnly, utterance_id: job.utteranceId, ts: this.o.now(),
    });
  }

  private async next(): Promise<void> {
    const job = this.queue.shift();
    if (!job) { this.playing = null; this.speakingId = null; this.rank = 0; return; }
    this.playing = job;
    this.subtitle(job, false);
    this.utterances.started(job.utteranceId);
    const ac = new AbortController();
    this.ac = ac;
    let stopLip = () => {};
    let res: { displayOnly: boolean };
    try {
      res = await this.o.ttsFor(job.inst).speakSentence(job.sentence, {
        onAudioNode: (n) => { stopLip(); stopLip = startLipSync(job.inst, n, this.o.frames ?? browserFrames); },
      }, ac.signal);
    } catch {
      res = { displayOnly: true };
    }
    stopLip();
    if (ac.signal.aborted || this.playing !== job) return;
    if (res.displayOnly && this.o.textOnlyDelay) await this.o.textOnlyDelay(job.sentence);
    if (ac.signal.aborted || this.playing !== job) return;
    const more = this.queue.some((j) => j.utteranceId === job.utteranceId);
    if (job.last || (!more && this.finishPending.delete(job.utteranceId))) {
      this.utterances.ended(job.utteranceId, res.displayOnly ? "text_only" : "done");
    }
    this.playing = null;
    void this.next();
  }

  private stopCurrent(): void {
    this.ac?.abort();
    const ids = new Set<string>();
    if (this.playing) { this.o.ttsFor(this.playing.inst).stop(); ids.add(this.playing.utteranceId); }
    for (const j of this.queue) if (j.inst.id === this.speakingId) ids.add(j.utteranceId);
    this.queue = this.queue.filter((j) => j.inst.id !== this.speakingId);
    for (const id of ids) { this.utterances.ended(id, "stopped"); this.finishPending.delete(id); }
    this.playing = null;
    this.speakingId = null;
    this.rank = 0;
    if (this.queue.length) void this.next();
  }
}
