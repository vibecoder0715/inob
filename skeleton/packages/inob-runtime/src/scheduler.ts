// Scheduler (Requirements 11.1, 97, 98): the only runtime part that owns time for rules.
// Injectable clock so tests drive it with fake time.
import type { ScheduleReaction } from "@inob/core";
import type { BusEvent } from "./event-bus.js";

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const systemClock: Clock = {
  now: () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
};

interface Item {
  objectId: string; kind: "delay" | "timer"; key: string;
  due: number; remaining: number; handle: unknown | null;
  interval?: number;
  original?: Record<string, unknown>;
}

export class Scheduler {
  private items = new Map<string, Item>();
  private paused = false;

  constructor(private clock: Clock, private deliver: (e: BusEvent) => void) {}

  private id(objectId: string, kind: Item["kind"], key: string) { return `${objectId}\u0000${kind}\u0000${key}`; }

  /** schedule Reaction from the fast lane (98.3). replace: true restarts the delay (98.7). */
  scheduleEntry(objectId: string, s: ScheduleReaction, original: Record<string, unknown>): void {
    const k = this.id(objectId, "delay", s.entry_ref);
    const old = this.items.get(k);
    if (old && !s.replace) return;
    if (old) this.disarm(old);
    const item: Item = { objectId, kind: "delay", key: s.entry_ref, due: this.clock.now() + s.after_ms, remaining: s.after_ms, handle: null, original };
    this.items.set(k, item);
    if (!this.paused) this.arm(k, item);
  }

  /** Start, restart, or stop (null) a repeating timer (11.1, 98.13). */
  setTimer(objectId: string, name: string, intervalMs: number | null): void {
    const k = this.id(objectId, "timer", name);
    const old = this.items.get(k);
    if (old) { this.disarm(old); this.items.delete(k); }
    if (intervalMs === null) return;
    const item: Item = { objectId, kind: "timer", key: name, due: this.clock.now() + intervalMs, remaining: intervalMs, handle: null, interval: intervalMs };
    this.items.set(k, item);
    if (!this.paused) this.arm(k, item);
  }

  cancelObject(objectId: string): void {
    for (const [k, it] of [...this.items]) if (it.objectId === objectId) { this.disarm(it); this.items.delete(k); }
  }

  /** Hold every timer and delay with its remaining time (97.2). */
  pause(): void {
    if (this.paused) return;
    this.paused = true;
    const now = this.clock.now();
    for (const it of this.items.values()) { it.remaining = Math.max(0, it.due - now); this.disarm(it); }
  }

  /** Continue with the remaining time (97.6). */
  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    const now = this.clock.now();
    for (const [k, it] of this.items) { it.due = now + it.remaining; this.arm(k, it); }
  }

  isPaused(): boolean { return this.paused; }
  pendingCount(objectId: string): number {
    let n = 0;
    for (const it of this.items.values()) if (it.objectId === objectId && it.kind === "delay") n++;
    return n;
  }
  timerNames(objectId: string): string[] {
    return [...this.items.values()].filter((i) => i.objectId === objectId && i.kind === "timer").map((i) => i.key).sort();
  }

  private arm(k: string, it: Item): void {
    it.handle = this.clock.setTimeout(() => this.fire(k), Math.max(0, it.due - this.clock.now()));
  }
  private disarm(it: Item): void { if (it.handle !== null) this.clock.clearTimeout(it.handle); it.handle = null; }

  private fire(k: string): void {
    const it = this.items.get(k);
    if (!it || this.paused) return;
    it.handle = null;
    const ts = this.clock.now();
    if (it.kind === "delay") {
      this.items.delete(k);
      this.deliver({ name: "after", source: "timer", target: it.objectId, ts, payload: { entry_ref: it.key, original: it.original ?? {} } });
    } else {
      it.due = ts + it.interval!;
      it.remaining = it.interval!;
      this.arm(k, it);
      this.deliver({ name: `timer.${it.key}`, source: "timer", target: it.objectId, ts, payload: {} });
    }
  }
}

/** Manual clock for tests: advance() fires due callbacks in time order. */
export class FakeClock implements Clock {
  private t = 0;
  private seq = 0;
  private timers = new Map<number, { at: number; fn: () => void; seq: number }>();
  now(): number { return this.t; }
  setTimeout(fn: () => void, ms: number): number { const id = ++this.seq; this.timers.set(id, { at: this.t + Math.max(0, ms), fn, seq: id }); return id; }
  clearTimeout(h: unknown): void { this.timers.delete(h as number); }
  advance(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      let next: [number, { at: number; fn: () => void; seq: number }] | undefined;
      for (const e of this.timers) if (e[1].at <= end && (!next || e[1].at < next[1].at || (e[1].at === next[1].at && e[1].seq < next[1].seq))) next = e;
      if (!next) break;
      this.timers.delete(next[0]);
      this.t = Math.max(this.t, next[1].at);
      next[1].fn();
    }
    this.t = end;
  }
  pending(): number { return this.timers.size; }
}
