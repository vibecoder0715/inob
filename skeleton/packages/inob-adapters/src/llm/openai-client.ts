// OpenAI-compatible chat completions client: covers OpenAI, NVIDIA, Groq, OpenRouter, Gemini's
// OpenAI endpoint, and the local servers (Ollama, LM Studio, llama.cpp, KoboldCpp, oobabooga).
import { LlmError, errorForStatus } from "./errors.js";
import { readSse } from "./sse-parse.js";
import { defaultFetch, type FetchLike, type ProviderClient } from "./provider-client.js";

export function openAiClient(baseUrl: string, apiKey: string, fetchFn: FetchLike = defaultFetch): ProviderClient {
  const url = baseUrl.replace(/\/+$/, "") + "/chat/completions";
  return {
    async *stream(messages, { model, maxTokens, temperature, signal, image }) {
      if (image) throw new LlmError("provider_error", undefined, "image input needs a gemini brain entry");
      const headers: Record<string, string> = { "content-type": "application/json", accept: "text/event-stream" };
      if (apiKey) headers["authorization"] = `Bearer ${apiKey}`;
      let res: Response;
      try {
        res = await fetchFn(url, {
          method: "POST", signal: signal ?? null, headers,
          body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature, stream: true }),
        });
      } catch (e) {
        if (signal?.aborted) throw new LlmError("aborted");
        throw new LlmError("provider_error", undefined, `network: ${String(e)}`);
      }
      if (!res.ok || !res.body) throw errorForStatus(res.status, await res.text().catch(() => ""));
      try {
        for await (const ev of readSse(res.body)) {
          if (ev.data === "[DONE]") return;
          let j: { choices?: { delta?: { content?: string } }[]; error?: { message?: string } };
          try { j = JSON.parse(ev.data); } catch { continue; }       // keep-alive / partial
          if (j.error) throw new LlmError("provider_error", undefined, j.error.message);
          const delta = j.choices?.[0]?.delta?.content;
          if (delta) yield delta;
        }
      } catch (e) {
        if (signal?.aborted) throw new LlmError("aborted");
        throw e instanceof LlmError ? e : new LlmError("provider_error", undefined, String(e));
      }
    },
  };
}
