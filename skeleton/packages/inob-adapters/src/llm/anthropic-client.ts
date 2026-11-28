// Anthropic Messages API streaming client.
import { LlmError, errorForStatus } from "./errors.js";
import { readSse } from "./sse-parse.js";
import { defaultFetch, type FetchLike, type ProviderClient } from "./provider-client.js";

export const ANTHROPIC_VERSION = "2023-06-01";

export function anthropicClient(baseUrl: string, apiKey: string, fetchFn: FetchLike = defaultFetch): ProviderClient {
  const url = baseUrl.replace(/\/+$/, "") + "/v1/messages";
  return {
    async *stream(messages, { model, maxTokens, temperature, signal, image }) {
      if (image) throw new LlmError("provider_error", undefined, "image input needs a gemini brain entry");
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const turns = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content }));
      let res: Response;
      try {
        res = await fetchFn(url, {
          method: "POST", signal: signal ?? null,
          headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": ANTHROPIC_VERSION },
          body: JSON.stringify({ model, system: system || undefined, messages: turns, max_tokens: maxTokens, temperature, stream: true }),
        });
      } catch (e) {
        if (signal?.aborted) throw new LlmError("aborted");
        throw new LlmError("provider_error", undefined, `network: ${String(e)}`);
      }
      if (!res.ok || !res.body) throw errorForStatus(res.status, await res.text().catch(() => ""));
      try {
        for await (const ev of readSse(res.body)) {
          let j: { type?: string; delta?: { type?: string; text?: string }; error?: { message?: string } };
          try { j = JSON.parse(ev.data); } catch { continue; }
          if (j.type === "error" || ev.event === "error") throw new LlmError(/overloaded|rate/i.test(j.error?.message ?? "") ? "rate_limit" : "provider_error", undefined, j.error?.message);
          if (j.type === "content_block_delta" && j.delta?.type === "text_delta" && j.delta.text) yield j.delta.text;
          if (j.type === "message_stop") return;
        }
      } catch (e) {
        if (signal?.aborted) throw new LlmError("aborted");
        throw e instanceof LlmError ? e : new LlmError("provider_error", undefined, String(e));
      }
    },
  };
}
