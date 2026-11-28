// Browser proxy client (Requirement 57.7): no Node built-ins, no server imports, no env readers.
import { readSse } from "@inob/adapters/llm";

export type LlmChunk =
  | { kind: "meta"; provider: string; model: string }
  | { kind: "delta"; delta: string }
  | { kind: "error"; error: string }
  | { kind: "done" };

export interface LlmRequestBody {
  objectId: string;
  brain: { provider: string; model: string; key?: string | undefined; base_url_env?: string | undefined; temperature?: number | undefined; max_tokens?: number | undefined }[];
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  max_tokens: number;
}

const base = (url: string) => url.replace(/\/+$/, "");

/** POST /llm and yield meta/delta/error/done chunks. */
export async function* streamLlm(proxyUrl: string, body: LlmRequestBody, signal?: AbortSignal): AsyncGenerator<LlmChunk> {
  let res: Response;
  try {
    res = await fetch(`${base(proxyUrl)}/llm`, { method: "POST", signal: signal ?? null, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) {
    yield { kind: "error", error: signal?.aborted ? "aborted" : `network: ${String(e)}` };
    return;
  }
  if (!res.ok || !res.body) {
    let kind = `http_${res.status}`;
    try { kind = ((await res.json()) as { kind?: string }).kind ?? kind; } catch { /* not json */ }
    yield { kind: "error", error: kind };
    return;
  }
  for await (const ev of readSse(res.body)) {
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(ev.data) as Record<string, unknown>; } catch { continue; }
    if (ev.event === "meta") yield { kind: "meta", provider: String(data["provider"] ?? ""), model: String(data["model"] ?? "") };
    else if (ev.event === "delta") yield { kind: "delta", delta: String(data["text"] ?? "") };
    else if (ev.event === "error") { yield { kind: "error", error: String(data["kind"] ?? "error") }; return; }
    else if (ev.event === "done") { yield { kind: "done" }; return; }
  }
}

/** POST /tts and return the audio bytes. */
export async function requestTts(proxyUrl: string, body: { provider: "elevenlabs" | "openai"; key: string; voiceId?: string; text: string }, signal?: AbortSignal): Promise<ArrayBuffer> {
  const res = await fetch(`${base(proxyUrl)}/tts`, { method: "POST", signal: signal ?? null, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`proxy /tts HTTP ${res.status}`);
  return res.arrayBuffer();
}

export async function proxyHealth(proxyUrl: string): Promise<{ ok: boolean; version?: string; hosted?: boolean; providers_configured?: number }> {
  try {
    const res = await fetch(`${base(proxyUrl)}/health`);
    return res.ok ? ((await res.json()) as { ok: boolean }) : { ok: false };
  } catch { return { ok: false }; }
}
