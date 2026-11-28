import { describe, it, expect } from "vitest";
import { harness, scriptedLlm, manifest, GOBLIN, SKELLY } from "./helpers.js";
import type { LlmChunk } from "@inob/proxy/client";
import { HeadlessRenderer } from "../src/headless-renderer.js";

const ACTIONS = ["Idle", "Taunt", "Roar", "Hit", "Death"];
const ok = (text: string[]): LlmChunk[] => [{ kind: "meta", provider: "ollama", model: "llama3.2" }, ...text.map((delta) => ({ kind: "delta" as const, delta })), { kind: "done" }];

async function twoObjects(llm = scriptedLlm(() => ok(["Fine."])).llm) {
  const h = harness(llm);
  await h.rt.addObjectFromData({ config: GOBLIN, manifest: manifest("grub", ACTIONS) });
  await h.rt.addObjectFromData({ config: SKELLY, manifest: manifest("skelly", ACTIONS) });
  await h.settle();
  return h;
}
const render = (h: Awaited<ReturnType<typeof twoObjects>>, id: string) => h.rt.getObject(id)!.render as HeadlessRenderer;

describe("runtime: multiple objects", () => {
  it("loads two objects with their own state", async () => {
    const h = await twoObjects();
    expect(h.rt.listObjects()).toEqual([
      { id: "grub", name: "Grub the Goblin", tags: ["monster", "goblin"] },
      { id: "skelly", name: "Skelly", tags: ["monster"] },
    ]);
    expect(h.log.objects.map((o) => o.object_id)).toEqual(["grub", "skelly"]);
    await expect(h.rt.addObjectFromData({ config: GOBLIN, manifest: manifest("grub", ACTIONS) })).rejects.toThrow(/already loaded/);
  });

  it("fast lane: slash -> state, action, bark, and an others.* chain between objects", async () => {
    const h = await twoObjects();
    h.rt.publish({ name: "slash", target: "grub", payload: { damage: 70 } });
    await h.settle();
    const grub = h.rt.getObject("grub")!;
    expect(grub.state.vars["hp"]).toBe(30);
    expect(grub.state.vars["phase"]).toBe("angry");                         // guard fired after clamp
    // the guard fired in the same event, so the merge rule keeps its action (Roar) over Hit
    expect(render(h, "grub").calls.some((c) => c.op === "play" && c.args[0] === "Roar")).toBe(true);
    // grub emits hurt{hp:30} -> skelly others.hurt (hp<50) laughs and emits hit -> grub others.hit mocks
    expect(h.rt.getObject("skelly")!.state.vars["laughs"]).toBe(1);
    const reactions = h.log.reaction.filter((r) => r.source === "rules").map((r) => `${r.object_id}:${r.kind}:${typeof r.value === "string" ? r.value : ""}`);
    expect(reactions).toEqual(expect.arrayContaining(["grub:action:Roar", "grub:bark:hurt", "skelly:bark:laugh", "grub:bark:mock"]));
    const othersHurt = h.log.event.find((e) => e.name === "others.hurt");
    expect(othersHurt?.payload).toEqual({ hp: 30, source_id: "grub" });
    expect(h.spoken.map((s) => s.text)).toContain("Gah!");
    // one object speaks at a time: Skelly's bark arrives while Grub talks, so it is shown as a subtitle only (38.6)
    expect(h.log.subtitle.find((s) => s.object_id === "skelly")).toMatchObject({ text: "Heh heh!", subtitle_only: true });
  });

  it("removeObject stops its timers and speech and frees the id", async () => {
    const h = await twoObjects();
    await h.rt.removeObject("skelly");
    expect(h.rt.listObjects().map((o) => o.id)).toEqual(["grub"]);
    expect(h.log.objects.at(-1)).toMatchObject({ change: "removed", object_id: "skelly" });
    h.rt.publish({ name: "slash", target: "skelly", payload: {} });
    expect(h.log.error.at(-1)?.code).toBe("W_UNKNOWN_TARGET");
  });
});

describe("runtime: reply tiers", () => {
  it("tier 1: a greeting is answered from replies with no LLM call", async () => {
    const s = scriptedLlm(() => ok(["should not be used"]));
    const h = await twoObjects(s.llm);
    h.rt.say("hello!", "grub");
    await h.settle();
    expect(s.calls).toHaveLength(0);
    expect(h.spoken).toContainEqual({ id: "grub", text: "Oi! Who goes there?" });
    expect(h.log.tier.map((t) => t.tier)).toContain("tier1");
    expect(render(h, "grub").last("play")?.[0]).toBe("Taunt");
  });

  it("tier 3: streams through the LLM, validates tags, speaks sentences in order", async () => {
    const s = scriptedLlm(() => ok(["[action:Taunt][face:hap", "py][action:Moonwalk] Mushrooms. Raw. ", "Now go **away**."]));
    const h = await twoObjects(s.llm);
    h.rt.say("what is your favourite food?", "grub");
    await h.settle();
    expect(s.calls).toHaveLength(1);
    const sys = s.calls[0]!.messages[0]!.content;
    expect(sys).toContain("[action:<name>] one of: Idle, Taunt, Roar");
    expect(sys).toContain("Also here: Skelly.");
    expect(s.calls[0]!.messages.at(-1)).toEqual({ role: "user", content: "what is your favourite food?" });
    expect(h.spoken.filter((x) => x.id === "grub").map((x) => x.text)).toEqual(["Mushrooms. Raw.", "Now go away."]);
    const ai = h.log.reaction.filter((r) => r.source === "ai").map((r) => `${r.kind}:${String(r.value)}`);
    expect(ai).toContain("face:happy");
    expect(ai.filter((x) => x.startsWith("action:"))).toEqual(["action:Idle"]);     // Moonwalk -> default idle; last action wins
    const sp = h.log.speech.filter((m) => m.object_id === "grub");
    expect(sp.filter((m) => m.type === "speech_start")).toHaveLength(sp.filter((m) => m.type === "speech_end").length);
    expect(h.rt.getObject("grub")!.history.at(-1)).toEqual({ user: "what is your favourite food?", assistant: "Mushrooms. Raw. Now go away." });
  });

  it("an LLM error falls back to a line; the object never goes silent", async () => {
    const h = await twoObjects(scriptedLlm(() => [{ kind: "error", error: "all_failed" }]).llm);
    h.rt.say("tell me a secret", "grub");
    await h.settle();
    expect(h.spoken.filter((s) => s.id === "grub").map((s) => s.text)).toEqual(["Bah."]);
    expect(h.log.tier.at(-1)).toMatchObject({ tier: "fallback" });
  });

  it("a timeout before the first token cancels the stream and falls back", async () => {
    const s = scriptedLlm(() => "hang");
    const h = await twoObjects(s.llm);
    h.rt.say("what?", "grub");
    await h.flush();                                   // idle() would wait for the hanging stream
    expect(s.calls).toHaveLength(1);
    expect(h.spoken.filter((x) => x.id === "grub")).toEqual([]);
    h.clock.advance(2500);
    await h.settle();
    expect(h.spoken.filter((x) => x.id === "grub").map((x) => x.text)).toEqual(["Bah."]);
  });

  it("quota_exhausted backs off tier 3 for 60 s", async () => {
    const s = scriptedLlm(() => [{ kind: "error", error: "quota_exhausted" }]);
    const h = await twoObjects(s.llm);
    h.rt.say("question one", "grub");
    await h.settle();
    h.rt.say("question two", "grub");
    await h.settle();
    expect(s.calls).toHaveLength(1);
    expect(h.spoken.filter((x) => x.id === "grub")).toHaveLength(2);
  });

  it("ask_ai from a guard runs the slow lane; its fallback is used when the AI fails", async () => {
    const h = await twoObjects(scriptedLlm(() => [{ kind: "error", error: "all_failed" }]).llm);
    h.rt.publish({ name: "slash", target: "grub", payload: { damage: 61 } });
    await h.settle();
    expect(h.spoken).toContainEqual({ id: "grub", text: "RAAAH!" });
  });

  it("an AI [event:...] tag goes back through the rules", async () => {
    const h = await twoObjects(scriptedLlm(() => ok(["[event:flee] I'm off! Bye now."])).llm);
    h.rt.say("I will eat you", "grub");
    await h.settle();
    expect(h.rt.getObject("grub")!.state.vars["fled"]).toBe(true);
  });

  it("claim and onBeforeReply skip the reply selector", async () => {
    const s = scriptedLlm(() => ok(["x."]));
    const h = await twoObjects(s.llm);
    h.rt.onBeforeReply((id, e) => (id === "grub" && String(e.payload["text"]).startsWith("/") ? "handled" : "continue"));
    h.rt.say("/quiz", "grub");
    await h.settle();
    expect(s.calls).toHaveLength(0);
    expect(h.spoken.filter((x) => x.id === "grub")).toEqual([]);
    expect(h.log.tier.at(-1)).toMatchObject({ tier: "claimed" });
    h.rt.onBeforeReply(() => { throw new Error("hook bug"); });
    h.rt.say("hello", "grub");
    await h.settle();
    expect(h.log.error.some((e) => e.code === "E_REPLY_HOOK")).toBe(true);
    expect(h.spoken.at(-1)).toEqual({ id: "grub", text: "Oi! Who goes there?" });
  });

  it("apps cannot publish the reserved `after` event", async () => {
    const h = await twoObjects();
    h.rt.publish({ name: "after", target: "grub", payload: { entry_ref: "on.slash.0" } });
    expect(h.log.error.at(-1)?.code).toBe("W_RESERVED_EVENT");
  });
});

describe("runtime: time, delays, pause", () => {
  const TIMED = `name: Bat
id: bat
model: model.glb
persona: A bat.
barks: { squeak: [Squeak!], idle: [...] }
state:
  phase: { type: enum, values: [calm, angry], start: calm }
  hits: { type: number, min: 0, max: 99, start: 0 }
timers:
  flap: { every_ms: 1000, by_state: { var: phase, every_ms: { angry: 250 } } }
on:
  timer.flap: { do: [ { inc: hits } ] }
  poke:
    after_ms: 600
    do: [ { set: phase, to: angry } ]
    play: { bark: squeak }
`;
  it("timers tick on the clock and follow by_state intervals; delays defer effects", async () => {
    const h = harness(scriptedLlm(() => ok([])).llm);
    await h.rt.addObjectFromData({ config: TIMED, manifest: manifest("bat", ["Idle"]) });
    await h.settle();
    const bat = h.rt.getObject("bat")!;
    h.clock.advance(3000); await h.settle();
    expect(bat.state.vars["hits"]).toBe(3);
    h.rt.publish({ name: "poke", target: "bat" }); await h.settle();
    expect(bat.state.vars["phase"]).toBe("calm");
    h.clock.advance(600); await h.settle();
    expect(bat.state.vars["phase"]).toBe("angry");
    expect(h.spoken).toContainEqual({ id: "bat", text: "Squeak!" });
    const before = bat.state.vars["hits"] as number;
    h.clock.advance(1000); await h.settle();
    expect((bat.state.vars["hits"] as number) - before).toBeGreaterThanOrEqual(3);   // 250 ms now
  });

  it("pause holds events and timers; resume replays them in order", async () => {
    const h = harness(scriptedLlm(() => ok([])).llm);
    await h.rt.addObjectFromData({ config: TIMED, manifest: manifest("bat", ["Idle"]) });
    await h.settle();
    const bat = h.rt.getObject("bat")!;
    h.clock.advance(500);
    h.rt.pause(); await h.settle();
    expect(h.rt.isPaused()).toBe(true);
    h.rt.publish({ name: "poke", target: "bat" });
    h.clock.advance(5000); await h.settle();
    expect(bat.state.vars["hits"]).toBe(0);
    expect(bat.state.pending).toEqual({});                                         // poke is held, not handled
    h.rt.resume(); await h.settle();
    expect(h.log.lifecycle.map((l) => l.state)).toEqual(["paused", "running"]);
    const names = h.log.event.filter((e) => e.target === "bat").map((e) => e.name);
    expect(names.slice(names.indexOf("resume"))).toEqual(["resume", "poke"]);
    h.clock.advance(500); await h.settle();
    expect(bat.state.vars["hits"]).toBe(1);                                         // remaining 500 ms of the first tick
  });
});
