import { describe, it, expect, afterEach } from "vitest";
import { createHandler, hashIp, type ProxyRequest, type ProxyResponse } from "../src/handler.js";
import { makeKeyStore, keyStatus } from "../src/keys.js";
import { MemoryRateStore, checkLimits } from "../src/rate-limiter.js";
import { runBrainChain, type ChainEvent } from "../src/brain-chain.js";
import { parseEnv } from "../src/env.js";
import { startDevProxy, type DevProxy } from "../src/dev-server.js";
import { streamLlm, proxyHealth, type LlmChunk } from "../src/client.js";
import type { FetchLike } from "@inob/adapters/llm";

const SECRET = "sk-test-SECRET-VALUE-1234567890";
const ENV = {
  INOB_ALLOWED_KEY_NAMES: "OPENAI_KEY,GEMINI_KEY_1",
  OPENAI_KEY: SECRET,
  GEMINI_KEY_1: "AIza-test-gemini",
  NOT_ALLOWED: "should-never-be-read",
  INOB_CORS_ORIGINS: "https://app.example",
};

/** Upstream mock: route by URL, return SSE bodies or statuses. */
function upstream(routes: Record<string, { status?: number; sse?: string[] }>) {
  const seen: { url: string; headers: Record<string, string> }[] = [];
  const f: FetchLike = async (url, init) => {
    seen.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const key = Object.keys(routes).find((k) => url.includes(k));
    const r = key ? routes[key]! : { status: 404 };
    if (r.status && r.status !== 200) return new Response("err", { status: r.status });
    const enc = new TextEncoder();
    return new Response(new ReadableStream({ start(c) { for (const s of r.sse ?? []) c.enqueue(enc.encode(s)); c.close(); } }), { status: 200 });
  };
  return { f, seen };
}
const OPENAI_OK = ['data: {"choices":[{"delta":{"content":"[action:Taunt] Oi!"}}]}\n\n', "data: [DONE]\n\n"];

const req = (path: string, body: unknown, extra: Partial<ProxyRequest> = {}): ProxyRequest => ({
  method: "POST", path, headers: { origin: "https://app.example" }, ip: "1.2.3.4",
  body: new TextEncoder().encode(typeof body === "string" ? body : JSON.stringify(body)), ...extra,
});
const readSse = async (r: ProxyResponse) => { let s = ""; for await (const c of r.sse ?? []) s += c; return s; };
const llmBody = (brain: unknown[]) => ({ objectId: "grub", brain, messages: [{ role: "user", content: "hi" }], max_tokens: 100 });

describe("keys and limits", () => {
  it("only allow-listed names resolve", () => {
    const k = makeKeyStore(ENV);
    expect(k.get("OPENAI_KEY")).toBe(SECRET);
    expect(k.get("NOT_ALLOWED")).toBeUndefined();
    expect(keyStatus(k, "NOT_ALLOWED")).toBe("key_not_allowed");
    expect(keyStatus(makeKeyStore({ INOB_ALLOWED_KEY_NAMES: "X_KEY" }), "X_KEY")).toBe("key_missing");
  });
  it("per-IP and daily caps", async () => {
    const s = new MemoryRateStore(() => 0);
    for (let i = 0; i < 2; i++) expect((await checkLimits(s, "ip", { INOB_RATE_PER_MIN: "2" })).ok).toBe(true);
    expect(await checkLimits(s, "ip", { INOB_RATE_PER_MIN: "2" })).toEqual({ ok: false, kind: "rate_limit_ip" });
    const d = new MemoryRateStore(() => 0);
    await checkLimits(d, "a", { INOB_DAILY_CAP: "1" });
    expect(await checkLimits(d, "b", { INOB_DAILY_CAP: "1" })).toEqual({ ok: false, kind: "daily_cap" });
  });
  it(".env parsing", () => {
    expect(parseEnv("# c\nA=1\nB = \"two words\"\nC=x # note\nbad line\n")).toEqual({ A: "1", B: "two words", C: "x" });
    expect(hashIp("1.2.3.4")).toMatch(/^[0-9a-f]{6}$/);
  });
});

describe("brain chain", () => {
  const deps = (f: FetchLike, hosted = false) => ({ store: makeKeyStore(ENV), env: ENV, hosted, fetch: f, now: () => 0, cooldown: new Map<string, number>() });
  const run = async (brain: Parameters<typeof runBrainChain>[0], f: FetchLike, hosted = false) => {
    const out: ChainEvent[] = [];
    for await (const e of runBrainChain(brain, [{ role: "user", content: "hi" }], 50, deps(f, hosted), new AbortController().signal)) out.push(e);
    return out;
  };

  it("falls back on rate limit before the first token", async () => {
    const { f } = upstream({ generativelanguage: { status: 429 }, "api.openai.com": { sse: OPENAI_OK } });
    const ev = await run([{ provider: "gemini", model: "g", key: "GEMINI_KEY_1" }, { provider: "openai", model: "o", key: "OPENAI_KEY" }], f);
    expect(ev.map((e) => e.kind)).toEqual(["meta", "skip", "meta", "delta", "done"]);
    expect(ev[1]).toMatchObject({ reason: "rate_limit" });
  });

  it("reports quota_exhausted when every entry is rate limited", async () => {
    const { f } = upstream({ "api.openai.com": { status: 429 } });
    expect((await run([{ provider: "openai", model: "o", key: "OPENAI_KEY" }], f)).at(-1)).toEqual({ kind: "error", error: "quota_exhausted" });
  });

  it("skips disallowed keys and, when hosted, local providers", async () => {
    const { f, seen } = upstream({ "localhost:11434": { sse: OPENAI_OK } });
    const ev = await run([{ provider: "openai", model: "o", key: "NOT_ALLOWED" }, { provider: "ollama", model: "llama3.2" }], f);
    expect(ev[0]).toMatchObject({ kind: "skip", reason: "key_not_allowed" });
    expect(ev.at(-1)).toEqual({ kind: "done" });
    expect(seen[0]!.url).toBe("http://localhost:11434/v1/chat/completions");
    const hosted = await run([{ provider: "ollama", model: "llama3.2" }], f, true);
    expect(hosted.map((e) => e.kind)).toEqual(["skip", "error"]);
  });

  it("base_url_env overrides a preset (custom local server)", async () => {
    const { f, seen } = upstream({ "10.0.0.5": { sse: OPENAI_OK } });
    const d = { ...deps(f), env: { ...ENV, MY_LLM_URL: "http://10.0.0.5:9000/v1" } };
    for await (const _ of runBrainChain([{ provider: "lmstudio", model: "m", base_url_env: "MY_LLM_URL" }], [{ role: "user", content: "x" }], 10, d, new AbortController().signal)) { /* drain */ }
    expect(seen[0]!.url).toBe("http://10.0.0.5:9000/v1/chat/completions");
  });
});

describe("handler", () => {
  it("/health shows no key values", async () => {
    const h = createHandler({ env: ENV, log: () => {} });
    const r = await h({ method: "GET", path: "/health", headers: {}, body: new Uint8Array(), ip: "x" });
    expect(r.status).toBe(200);
    expect(r.body).not.toContain(SECRET);
    expect(JSON.parse(r.body!)).toMatchObject({ ok: true, providers_configured: 2 });
  });

  it("streams SSE meta/delta/done, and never leaks the key", async () => {
    const { f, seen } = upstream({ "api.openai.com": { sse: OPENAI_OK } });
    const logs: string[] = [];
    const h = createHandler({ env: ENV, fetch: f, log: (l) => logs.push(l) });
    const r = await h(req("/llm", llmBody([{ provider: "openai", model: "gpt", key: "OPENAI_KEY" }])));
    expect(r.status).toBe(200);
    const text = await readSse(r);
    expect(text).toContain("event: meta");
    expect(text).toContain('"text":"[action:Taunt] Oi!"');
    expect(text).toContain("event: done");
    expect(text).not.toContain(SECRET);
    expect(seen[0]!.headers["authorization"]).toBe(`Bearer ${SECRET}`);    // key added server-side only
    expect(logs.join("\n")).not.toContain(SECRET);
    expect(logs.join("\n")).not.toContain("hi");
  });

  it("rejects bad origins, bad bodies, big bodies, and over-limit IPs", async () => {
    const h = createHandler({ env: { ...ENV, INOB_RATE_PER_MIN: "3" }, hosted: true, log: () => {} });
    expect((await h(req("/llm", {}, { headers: { origin: "https://evil.example" } }))).status).toBe(403);
    expect((await h(req("/llm", "{not json"))).status).toBe(400);
    expect((await h(req("/llm", { objectId: "x", brain: [], messages: [], max_tokens: 10, extra: 1 }))).status).toBe(400);
    expect((await h(req("/llm", "x".repeat(70 * 1024)))).status).toBe(413);
    // 403 and 413 are rejected before counting; the two 400s counted, so the 3rd counted request passes and the 4th is limited.
    expect((await h(req("/nope", {}))).status).toBe(404);
    expect((await h(req("/nope", {}))).status).toBe(429);
  });

  it("allows localhost origins only when not hosted", async () => {
    const dev = createHandler({ env: ENV, hosted: false, log: () => {} });
    const hosted = createHandler({ env: ENV, hosted: true, log: () => {} });
    const local = { headers: { origin: "http://localhost:5173" } };
    expect((await dev(req("/nope", {}, local))).status).toBe(404);
    expect((await hosted(req("/nope", {}, local))).status).toBe(403);
  });

  it("/tts adds the allowed key and returns audio", async () => {
    const f: FetchLike = async (url, init) => {
      expect(url).toContain("api.openai.com/v1/audio/speech");
      expect((init!.headers as Record<string, string>)["authorization"]).toBe(`Bearer ${SECRET}`);
      return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    };
    const h = createHandler({ env: ENV, fetch: f, log: () => {} });
    const r = await h(req("/tts", { provider: "openai", key: "OPENAI_KEY", text: "Hello." }));
    expect(r.status).toBe(200);
    expect([...r.bytes!]).toEqual([1, 2, 3]);
    expect((await h(req("/tts", { provider: "openai", key: "NOT_ALLOWED", text: "Hi" }))).status).toBe(403);
  });
});

describe("dev server + browser client (real HTTP)", () => {
  let p: DevProxy | null = null;
  afterEach(async () => { await p?.close(); p = null; });

  it("streams through the dev server to streamLlm", async () => {
    const { f } = upstream({ "localhost:11434": { sse: ['data: {"choices":[{"delta":{"content":"Mushrooms. "}}]}\n\n', 'data: {"choices":[{"delta":{"content":"Raw."}}]}\n\n', "data: [DONE]\n\n"] } });
    p = await startDevProxy({ env: ENV, port: 0, fetch: f, log: () => {} });
    const url = `http://127.0.0.1:${p.port}`;
    expect((await proxyHealth(url)).ok).toBe(true);
    const chunks: LlmChunk[] = [];
    for await (const c of streamLlm(url, { objectId: "grub", brain: [{ provider: "ollama", model: "llama3.2" }], messages: [{ role: "user", content: "food?" }], max_tokens: 50 })) chunks.push(c);
    expect(chunks[0]).toEqual({ kind: "meta", provider: "ollama", model: "llama3.2" });
    expect(chunks.filter((c) => c.kind === "delta").map((c) => (c as { delta: string }).delta).join("")).toBe("Mushrooms. Raw.");
    expect(chunks.at(-1)).toEqual({ kind: "done" });
  });

  it("client reports HTTP errors as error chunks", async () => {
    p = await startDevProxy({ env: ENV, port: 0, log: () => {} });
    const out: LlmChunk[] = [];
    for await (const c of streamLlm(`http://127.0.0.1:${p.port}`, { objectId: "x", brain: [], messages: [], max_tokens: 10 })) out.push(c);
    expect(out).toEqual([{ kind: "error", error: "bad_request" }]);
  });
});
