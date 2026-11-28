// Event bus (Requirements 24, 35): per-object queues, object-to-object fan-out, typed channels.
import { MAX_FANOUT_DEPTH, RESERVED_EVENT_AFTER, type EmitOut } from "@inob/core";
import type { DisplaySpan } from "@inob/core";

export type EventSource = "text" | "voice" | "pointer" | "camera" | "timer" | "object" | "ai" | "app";

export interface BusEvent {
  name: string;
  source: EventSource;
  target: string;              // object id, or "*" for every object
  payload: Record<string, unknown>;
  ts: number;
  depth?: number;              // fan-out chain depth (24.4)
}

export interface ReactionMsg { object_id: string; source: "rules" | "ai"; kind: string; value: unknown; utterance_id?: string; ts: number }
export interface SpeechMsg {
  type: "speech_start" | "speech_end"; object_id: string; utterance_id: string;
  kind: "reply" | "ask_ai" | "bark"; reason?: "done" | "stopped" | "text_only" | "failed"; ts: number;
}
export interface SubtitleMsg { object_id: string; name: string; text: string; display: DisplaySpan[]; subtitle_only: boolean; utterance_id: string; ts: number }
export interface ObjectsMsg { change: "added" | "removed"; object_id: string; name: string; tags: string[] }
export interface LifecycleMsg { state: "paused" | "running"; reason: "app" | "hidden" }
export interface TierMsg { object_id: string; tier: "tier1" | "tier2" | "tier3" | "fallback" | "claimed"; provider?: string; source?: string }

export interface ChannelMap {
  event: BusEvent;                                  // every event as it is processed (debug)
  reaction: ReactionMsg;
  state: { object_id: string; vars: Record<string, unknown> };
  decision: { object_id: string; decisions: Record<string, unknown> };
  tier: TierMsg;
  error: { object_id?: string; code: string; message: string };
  speech: SpeechMsg;
  subtitle: SubtitleMsg;
  gesture: BusEvent;
  objects: ObjectsMsg;
  lifecycle: LifecycleMsg;
}
export type Channel = keyof ChannelMap;

export interface BusClock { now(): number }

export class EventBus {
  private queues = new Map<string, BusEvent[]>();
  private subs = new Map<Channel, Set<(m: unknown) => void>>();
  private ring: BusEvent[] = [];
  /** The runtime sets this to run the per-object processing loop when an event is queued. */
  onEnqueue: (objectId: string) => void = () => {};

  constructor(private clock: BusClock = { now: () => Date.now() }) {}

  register(id: string): void { if (!this.queues.has(id)) this.queues.set(id, []); }
  unregister(id: string): void { this.queues.delete(id); }
  ids(): string[] { return [...this.queues.keys()]; }
  has(id: string): boolean { return this.queues.has(id); }

  /** Subscribe to a channel; returns an unsubscribe function. A throwing subscriber is isolated (35.7). */
  on<C extends Channel>(channel: C, handler: (m: ChannelMap[C]) => void): () => void {
    let set = this.subs.get(channel);
    if (!set) { set = new Set(); this.subs.set(channel, set); }
    set.add(handler as (m: unknown) => void);
    return () => { set!.delete(handler as (m: unknown) => void); };
  }

  emitChannel<C extends Channel>(channel: C, msg: ChannelMap[C]): void {
    for (const h of [...(this.subs.get(channel) ?? [])]) {
      try { h(msg); } catch (e) {
        if (channel !== "error") this.emitChannel("error", { code: "E_SUBSCRIBER", message: String(e) });
        else console.error(e);
      }
    }
  }

  /** Publish an event. Apps may not publish `after` (98.10); unknown targets are dropped with a warning (35.5). */
  publish(e: BusEvent, opts: { internal?: boolean } = {}): void {
    if (e.name === RESERVED_EVENT_AFTER && !opts.internal) {
      this.emitChannel("error", { code: "W_RESERVED_EVENT", message: "apps may not publish the reserved event 'after'; dropped" });
      return;
    }
    this.ring.push(e);
    if (this.ring.length > 200) this.ring.shift();
    const targets = e.target === "*" ? this.ids() : this.queues.has(e.target) ? [e.target] : [];
    if (!targets.length) {
      this.emitChannel("error", { code: "W_UNKNOWN_TARGET", message: `event ${e.name} for unknown object ${e.target}` });
      return;
    }
    for (const id of targets) { this.queues.get(id)!.push({ ...e, target: id }); this.onEnqueue(id); }
  }

  take(id: string): BusEvent | undefined { return this.queues.get(id)?.shift(); }
  /** Number of queued events for one object (or all objects). */
  queued(id?: string): number {
    if (id !== undefined) return this.queues.get(id)?.length ?? 0;
    let n = 0;
    for (const q of this.queues.values()) n += q.length;
    return n;
  }
  requeueFront(id: string, events: BusEvent[]): void {
    const q = this.queues.get(id);
    if (q) this.queues.set(id, [...events, ...q]);
  }
  /** Last 200 published events (35.6). */
  snapshot(): BusEvent[] { return [...this.ring]; }

  /**
   * After `sourceId` handled `handledName`: publish `others.<handled>` (unless skipped) and every
   * resolved Emit_Entry as `others.<name>` to every other object, with `source_id` set last (24.1–24.9).
   */
  fanOut(sourceId: string, handledName: string, skipHandled: boolean, emit: EmitOut[], payload: Record<string, unknown>, depth: number): void {
    if (depth >= MAX_FANOUT_DEPTH) {
      if (emit.length || !skipHandled) this.emitChannel("error", { object_id: sourceId, code: "W_FANOUT_DEPTH", message: `event chain depth ${MAX_FANOUT_DEPTH} reached; ${handledName} not re-published` });
      return;
    }
    const send = (name: string, p: Record<string, unknown>) => {
      if (name.startsWith("others.")) return;
      for (const id of this.ids()) {
        if (id === sourceId) continue;
        this.queues.get(id)!.push({ name: `others.${name}`, source: "object", target: id, payload: { ...p, source_id: sourceId }, ts: this.clock.now(), depth: depth + 1 });
        this.onEnqueue(id);
      }
    };
    if (!skipHandled) {
      const { decide: _d, decisions: _ds, ...rest } = payload;
      send(handledName, rest);
    }
    for (const e of emit) send(e.name, e.payload ?? {});
  }
}
