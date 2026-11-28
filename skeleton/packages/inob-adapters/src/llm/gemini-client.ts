// Gemini native streamGenerateContent client (SSE).
import { LlmError, errorForStatus } from "./errors.js";
import { readSse } from "./sse-parse.js";
import { defaultFetch, type FetchLike, type ProviderClient } from "./provider-client.js";

export function geminiClient(baseUrl: string, apiKey: string, fetchFn: FetchLike = defaultFetch): ProviderClient {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    async *stream(messages, { model, maxTokens, temperature, signal, image }) {
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const contents = messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] as Record<string, unknown>[] }));
      if (image) {
        const last = [...contents].reverse().find((c) => c.role === "user");
        last?.parts.push({ inlineData: { mimeType: image.mime, data: image.dataB64 } });
      }
      const body: Record<string, unknown> = {
        contents,
        generationConfig: { maxOutputTokens: maxTokens, ...(temperature !== undefined ? { temperature } : {}) },
      };
      if (system) body["systemInstruction"] = { parts: [{ text: system }] };
      const url = `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
      let res: Response;
      try {
        res = await fetchFn(url, {
          method: "POST", signal: signal ?? null,
          headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify(body),
        });
      } catch (e) {
        if (signal?.aborted) throw new LlmError("aborted");
        throw new LlmError("provider_error", undefined, `network: ${String(e)}`);
      }
      if (!res.ok || !res.body) throw errorForStatus(res.status, await res.text().catch(() => ""));
      try {
        for await (const ev of readSse(res.body)) {
          let j: { candidates?: { content?: { parts?: { text?: string }[] } }[]; error?: { code?: number; message?: string } };
          try { j = JSON.parse(ev.data); } catch { continue; }
          if (j.error) throw new LlmError(j.error.code === 429 ? "rate_limit" : "provider_error", j.error.code, j.error.message);
          for (const p of j.candidates?.[0]?.content?.parts ?? []) if (p.text) yield p.text;
        }
      } catch (e) {
        if (signal?.aborted) throw new LlmError("aborted");
        throw e instanceof LlmError ? e : new LlmError("provider_error", undefined, String(e));
      }
    },
  };
}
