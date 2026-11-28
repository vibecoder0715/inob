// Feature: inob-skeleton, Property 27: SSE parser is chunk-split invariant | Validates: Requirements 54.6
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { SseParser, sseEncode, openAiClient, anthropicClient, geminiClient, clientFor, PRESETS, LlmError, type FetchLike } from "../src/llm/index.js";

/** A fetch mock that returns an SSE body split into the given chunks, and records the request. */
function sseFetch(chunks: string[], status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f: FetchLike = async (url, init) => {
    calls.push({ url, init: init ?? {} });
    if (status !== 200) return new Response("nope", { status });
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({ start(c) { for (const ch of chunks) c.enqueue(enc.encode(ch)); c.close(); } });
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  return { f, calls };
}
const collect = async (it: AsyncIterable<string>) => { const out: string[] = []; for await (const x of it) out.push(x); return out; };
const MSGS = [{ role: "system" as const, content: "You are Grub." }, { role: "user" as const, content: "hi" }];

describe("SSE parser", () => {
  it("parses events, multi-line data, comments, and CRLF", () => {
    const p = new SseParser();
    expect(p.push(": keep-alive\r\nevent: meta\r\ndata: {\"a\":1}\r\n\r\ndata: x\ndata: y\n\n")).toEqual([
      { event: "meta", data: '{"a":1}' }, { event: "message", data: "x\ny" },
    ]);
    expect(p.push("data: tail")).toEqual([]);
    expect(p.end()).toEqual([{ event: "message", data: "tail" }]);
  });

  it("Property 27: same events for any chunk split", () => {
    const arbEvent = fc.record({ event: fc.constantFrom("meta", "delta", "done"), data: fc.stringMatching(/^[^\r\n]{0,20}$/) });
    fc.assert(fc.property(fc.array(arbEvent, { maxLength: 8 }), fc.array(fc.nat(), { maxLength: 10 }), (events, cuts) => {
      const text = events.map((e) => sseEncode(e.event, e.data)).join("");
      const pts = [...new Set(cuts.map((c) => c % (text.length + 1)))].sort((a, b) => a - b);
      const p = new SseParser();
      const out = [];
      let prev = 0;
      for (const pt of [...pts, text.length]) { out.push(...p.push(text.slice(prev, pt))); prev = pt; }
      out.push(...p.end());
      expect(out).toEqual(events);
    }));
  });
});

describe("OpenAI-compatible client", () => {
  it("streams deltas across split chunks and sends the right request", async () => {
    const { f, calls } = sseFetch([
      'data: {"choices":[{"delta":{"content":"Mush"}}]}\n\nda',
      'ta: {"choices":[{"delta":{"content":"rooms."}}]}\n\n',
      ": ping\n\ndata: [DONE]\n\n",
    ]);
    const out = await collect(openAiClient("http://localhost:11434/v1/", "", f).stream(MSGS, { model: "llama3.2", maxTokens: 50 }));
    expect(out.join("")).toBe("Mushrooms.");
    expect(calls[0]!.url).toBe("http://localhost:11434/v1/chat/completions");
    const h = calls[0]!.init.headers as Record<string, string>;
    expect(h["authorization"]).toBeUndefined();                         // local: no key, no auth header
    expect(JSON.parse(String(calls[0]!.init.body))).toMatchObject({ model: "llama3.2", stream: true, max_tokens: 50 });
  });

  it("maps 429 to rate_limit and 500 to provider_error", async () => {
    await expect(collect(openAiClient("http://x", "k", sseFetch([], 429).f).stream(MSGS, { model: "m", maxTokens: 10 }))).rejects.toMatchObject({ kind: "rate_limit" });
    await expect(collect(openAiClient("http://x", "k", sseFetch([], 500).f).stream(MSGS, { model: "m", maxTokens: 10 }))).rejects.toMatchObject({ kind: "provider_error" });
  });

  it("network failure is provider_error; abort is aborted", async () => {
    const boom: FetchLike = async () => { throw new TypeError("fetch failed"); };
    await expect(collect(openAiClient("http://x", "k", boom).stream(MSGS, { model: "m", maxTokens: 10 }))).rejects.toBeInstanceOf(LlmError);
    const ac = new AbortController(); ac.abort();
    const aborting: FetchLike = async () => { throw new DOMException("aborted", "AbortError"); };
    await expect(collect(openAiClient("http://x", "k", aborting).stream(MSGS, { model: "m", maxTokens: 10, signal: ac.signal }))).rejects.toMatchObject({ kind: "aborted" });
  });
});

describe("Anthropic client", () => {
  it("moves system messages to `system` and reads text deltas", async () => {
    const { f, calls } = sseFetch([
      'event: message_start\ndata: {"type":"message_start"}\n\n',
      'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Oi!"}}\n\n',
      'event: message_stop\ndata: {"type":"message_stop"}\n\n',
    ]);
    expect((await collect(anthropicClient("https://api.anthropic.com", "k", f).stream(MSGS, { model: "claude", maxTokens: 20 }))).join("")).toBe("Oi!");
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.system).toBe("You are Grub.");
    expect(body.messages).toEqual([{ role: "user", content: "hi" }]);
    expect((calls[0]!.init.headers as Record<string, string>)["x-api-key"]).toBe("k");
  });
});

describe("Gemini client", () => {
  it("uses streamGenerateContent with systemInstruction and reads candidate parts", async () => {
    const { f, calls } = sseFetch(['data: {"candidates":[{"content":{"parts":[{"text":"Hello"}]}}]}\n\n', 'data: {"candidates":[{"content":{"parts":[{"text":" there."}]}}]}\n\n']);
    expect((await collect(geminiClient(PRESETS["gemini"]!.baseUrl, "g", f).stream(MSGS, { model: "gemini-flash-lite", maxTokens: 20 }))).join("")).toBe("Hello there.");
    expect(calls[0]!.url).toContain("/models/gemini-flash-lite:streamGenerateContent?alt=sse");
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.systemInstruction.parts[0].text).toBe("You are Grub.");
    expect(body.contents).toEqual([{ role: "user", parts: [{ text: "hi" }] }]);
  });
});

describe("presets", () => {
  it("covers cloud and local providers; local ones are flagged", () => {
    for (const p of ["openai", "gemini", "gemini-openai", "nvidia", "groq", "openrouter", "anthropic", "ollama", "lmstudio", "llamacpp", "koboldcpp", "oobabooga"]) expect(PRESETS[p]).toBeDefined();
    expect(Object.entries(PRESETS).filter(([, p]) => p.local).map(([k]) => k).sort()).toEqual(["koboldcpp", "llamacpp", "lmstudio", "ollama", "oobabooga"]);
    expect(clientFor("openai", "http://x", "")).toBeDefined();
  });
});
