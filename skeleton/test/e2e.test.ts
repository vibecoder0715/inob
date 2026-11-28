// End to end through public package APIs only:
// template object.yaml + generated manifest.json -> runtime -> proxy client -> dev proxy (HTTP)
// -> brain chain (gemini rate-limited, falls back to ollama) -> OpenAI-compatible client -> mock upstream.
import { describe, it, expect, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRuntime, FakeClock, type SubtitleMsg, type ReactionMsg, type TierMsg } from "@inob/runtime";
import { startDevProxy, type DevProxy } from "@inob/proxy/dev-server";
import { validateTree } from "@inob/scan";
import type { TtsChain } from "@inob/adapters/tts";

const root = path.resolve(__dirname, "../..");
const tpl = path.join(root, "skeleton/templates/object-template");
const yaml = readFileSync(path.join(tpl, "object.yaml"), "utf8");
const manifest = readFileSync(path.join(tpl, "manifest.json"), "utf8");

const upstreamCalls: string[] = [];
const upstream = async (url: string, init?: RequestInit): Promise<Response> => {
  upstreamCalls.push(url);
  if (url.includes("generativelanguage")) return new Response("quota", { status: 429 });
  const sys = JSON.parse(String(init?.body)).messages[0].content as string;
  const reply = sys.includes("five times") ? "[action:spin][face:happy] Whoa, the room is spinning! Again!" : "[action:Wave] I love being clicked.";
  const enc = new TextEncoder();
  return new Response(new ReadableStream({ start(c) {
    for (const piece of reply.match(/.{1,7}/g)!) c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`));
    c.enqueue(enc.encode("data: [DONE]\n\n"));
    c.close();
  } }), { status: 200 });
};

let proxy: DevProxy;
afterAll(async () => { await proxy?.close(); });

describe("end to end", () => {
  it("the shipped object folders validate with zero findings", async () => {
    const r = await validateTree(root, { repoRoot: root });
    expect(r.findings).toEqual([]);
    expect(r.folders.length).toBeGreaterThanOrEqual(3);
  });

  it("template object: rules, guards, delayed entries, and a streamed AI reply through the dev proxy", async () => {
    proxy = await startDevProxy({ env: { INOB_ALLOWED_KEY_NAMES: "GEMINI_KEY_1", GEMINI_KEY_1: "test-key" }, port: 0, fetch: upstream, log: () => {} });
    const clock = new FakeClock();
    const spoken: string[] = [];
    const tts = (): TtsChain => ({ adapters: ["fake"], async speakSentence(t) { spoken.push(t); return { displayOnly: false }; }, stop() {}, pause() {}, resume() {} });
    const rt = createRuntime({
      proxyUrl: `http://127.0.0.1:${proxy.port}`, clock, pauseOnHidden: false, textOnlyMs: () => 0,
      transports: { tts, audio: { preload() {}, play() {} } },
    });
    const subs: SubtitleMsg[] = [];
    const ai: ReactionMsg[] = [];
    const tiers: TierMsg[] = [];
    rt.on("subtitle", (s) => subs.push(s));
    rt.on("reaction", (r) => { if (r.source === "ai") ai.push(r); });
    rt.on("tier", (t) => tiers.push(t));

    const id = await rt.addObjectFromData({ config: yaml, manifest });
    expect(id).toBe("template-object");
    const settle = async () => { for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 5)); } await rt.idle(); };

    rt.say("hello!", id);                                     // tier 1, no network
    await settle();
    expect(["Hello there!", "Hi hi!", "Oh! A visitor!"]).toContain(spoken[0]);
    expect(upstreamCalls).toHaveLength(0);

    for (let i = 0; i < 5; i++) { rt.publish({ name: "click", target: id, payload: { source: "test" } }); await settle(); }
    const inst = rt.getObject(id)!;
    expect(inst.state.vars["clicks"]).toBe(5);
    // the clicks >= 5 guard asked the AI: gemini 429 -> ollama answered through the proxy
    expect(upstreamCalls.some((u) => u.includes("generativelanguage"))).toBe(true);
    expect(upstreamCalls.some((u) => u.startsWith("http://localhost:11434/v1/chat/completions"))).toBe(true);
    expect(spoken).toContain("Whoa, the room is spinning!");
    expect(spoken).toContain("Again!");
    expect(ai.map((r) => `${r.kind}:${String(r.value)}`)).toEqual(expect.arrayContaining(["face:happy", "action:spin"]));
    expect(tiers.some((t) => t.tier === "tier3" && t.provider === "ollama/llama3.2")).toBe(true);

    expect(inst.state.vars["mood"]).toBe("happy");             // delayed guard resets mood after 3 s
    clock.advance(3000);
    await settle();
    expect(inst.state.vars["mood"]).toBe("calm");

    rt.say("you are stupid", id);                               // decide.rude -> grumpy, timer stops (by_state 0)
    await settle();
    expect(inst.state.vars["mood"]).toBe("grumpy");
    expect(inst.intervals["tick"]).toBeNull();
    await rt.dispose();
  }, 30_000);
});
