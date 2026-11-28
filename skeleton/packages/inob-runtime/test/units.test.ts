// Feature: inob-skeleton, Property 39: one speech_end per speech_start | Validates: Requirements 38.8, 38.9, 38.10
// Feature: inob-skeleton, Property 42: held Events keep the newest 32 in arrival order | Validates: Requirements 97.4
// Feature: inob-skeleton, Property 43: the Scheduler preserves remaining time across pause and resume | Validates: Requirements 97.2, 97.6
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { UtteranceTracker } from "../src/utterance-tracker.js";
import { HeldQueue } from "../src/held-queue.js";
import { Scheduler, FakeClock } from "../src/scheduler.js";
import { EventBus, type BusEvent, type SpeechMsg } from "../src/event-bus.js";

describe("Property 39: one speech_end per speech_start", () => {
  it("any sequence of create/start/end/endAll gives matched pairs", () => {
    const op = fc.oneof(
      fc.constant({ k: "create" as const }),
      fc.nat(5).map((i) => ({ k: "start" as const, i })),
      fc.nat(5).map((i) => ({ k: "end" as const, i })),
      fc.constant({ k: "endAll" as const }),
    );
    fc.assert(fc.property(fc.array(op, { maxLength: 40 }), (ops) => {
      const msgs: SpeechMsg[] = [];
      const t = new UtteranceTracker((m) => msgs.push(m), () => 0);
      const ids: string[] = [];
      for (const o of ops) {
        if (o.k === "create") ids.push(t.create("a", "reply"));
        else if (o.k === "start" && ids[o.i]) t.started(ids[o.i]!);
        else if (o.k === "end" && ids[o.i]) t.ended(ids[o.i]!, "done");
        else if (o.k === "endAll") t.endAllFor("a", "stopped");
      }
      t.endAllFor("a", "stopped");
      const starts = msgs.filter((m) => m.type === "speech_start").map((m) => m.utterance_id);
      const ends = msgs.filter((m) => m.type === "speech_end").map((m) => m.utterance_id);
      expect(new Set(starts).size).toBe(starts.length);
      expect([...ends].sort()).toEqual([...starts].sort());
      for (const id of ends) expect(msgs.findIndex((m) => m.type === "speech_start" && m.utterance_id === id)).toBeLessThan(msgs.findIndex((m) => m.type === "speech_end" && m.utterance_id === id));
    }));
  });
});

describe("Property 42: held events keep the newest 32 in arrival order", () => {
  it("drains the last max items in order", () => {
    fc.assert(fc.property(fc.array(fc.integer(), { maxLength: 100 }), (xs) => {
      const q = new HeldQueue<number>(32);
      for (const x of xs) q.push(x);
      expect(q.drainAll()).toEqual(xs.slice(-32));
      expect(q.dropped).toBe(Math.max(0, xs.length - 32));
    }));
  });
});

describe("Property 43: the scheduler preserves remaining time across pause and resume", () => {
  it("a delay fires after exactly after_ms of running time", () => {
    fc.assert(fc.property(fc.integer({ min: 50, max: 5000 }), fc.array(fc.tuple(fc.integer({ min: 0, max: 800 }), fc.integer({ min: 0, max: 3000 })), { maxLength: 5 }), (afterMs, pauses) => {
      const clock = new FakeClock();
      const fired: { at: number; e: BusEvent }[] = [];
      const s = new Scheduler(clock, (e) => fired.push({ at: clock.now(), e }));
      s.scheduleEntry("o", { entry_ref: "on.x.0", after_ms: afterMs, replace: false }, { damage: 3 });
      let running = 0;
      for (const [run, paused] of pauses) {
        const step = Math.min(run, afterMs - running - 1);
        if (step < 0) break;
        clock.advance(step); running += step;
        s.pause(); clock.advance(paused); s.resume();
      }
      expect(fired).toHaveLength(0);
      clock.advance(afterMs - running);
      expect(fired).toHaveLength(1);
      expect(fired[0]!.e).toMatchObject({ name: "after", target: "o", payload: { entry_ref: "on.x.0", original: { damage: 3 } } });
    }));
  });
  it("timers repeat, restart on a new interval, and stop with null", () => {
    const clock = new FakeClock();
    const names: string[] = [];
    const s = new Scheduler(clock, (e) => names.push(e.name));
    s.setTimer("o", "tick", 100);
    clock.advance(350);
    expect(names).toEqual(["timer.tick", "timer.tick", "timer.tick"]);
    s.setTimer("o", "tick", null);
    clock.advance(1000);
    expect(names).toHaveLength(3);
    s.setTimer("o", "a", 100);
    s.cancelObject("o");
    clock.advance(1000);
    expect(names).toHaveLength(3);
  });
});

describe("event bus", () => {
  it("isolates throwing subscribers and caps fan-out depth", () => {
    const bus = new EventBus();
    const errors: string[] = [];
    bus.on("error", (e) => errors.push(e.code));
    bus.on("state", () => { throw new Error("bad subscriber"); });
    let ok = 0;
    bus.on("state", () => { ok++; });
    bus.emitChannel("state", { object_id: "a", vars: {} });
    expect(ok).toBe(1);
    expect(errors).toEqual(["E_SUBSCRIBER"]);
    bus.register("a"); bus.register("b");
    bus.fanOut("a", "slash", false, [{ name: "hit", payload: { source_id: "spoofed", x: 1 } }], { decide: { q: "y" }, damage: 2 }, 0);
    const got = [bus.take("b"), bus.take("b")];
    expect(got.map((e) => e?.name)).toEqual(["others.slash", "others.hit"]);
    expect(got[0]!.payload).toEqual({ damage: 2, source_id: "a" });           // decide stripped
    expect(got[1]!.payload["source_id"]).toBe("a");                            // cannot be spoofed
    expect(bus.take("a")).toBeUndefined();                                      // never to itself
    bus.fanOut("a", "slash", false, [], {}, 3);
    expect(bus.take("b")).toBeUndefined();
    expect(errors).toContain("W_FANOUT_DEPTH");
  });
});
