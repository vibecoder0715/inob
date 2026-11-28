// Provider preset table (Requirement 55). A new OpenAI-compatible provider is one row, zero client code.
import { openAiClient } from "./openai-client.js";
import { anthropicClient } from "./anthropic-client.js";
import { geminiClient } from "./gemini-client.js";
import { defaultFetch, type FetchLike, type ProviderClient } from "./provider-client.js";

export type Protocol = "openai" | "anthropic" | "gemini";
export interface Preset { protocol: Protocol; baseUrl: string; local: boolean }

export const PRESETS: Record<string, Preset> = {
  openai: { protocol: "openai", baseUrl: "https://api.openai.com/v1", local: false },
  gemini: { protocol: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta", local: false },
  "gemini-openai": { protocol: "openai", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", local: false },
  nvidia: { protocol: "openai", baseUrl: "https://integrate.api.nvidia.com/v1", local: false },
  groq: { protocol: "openai", baseUrl: "https://api.groq.com/openai/v1", local: false },
  openrouter: { protocol: "openai", baseUrl: "https://openrouter.ai/api/v1", local: false },
  anthropic: { protocol: "anthropic", baseUrl: "https://api.anthropic.com", local: false },
  ollama: { protocol: "openai", baseUrl: "http://localhost:11434/v1", local: true },
  lmstudio: { protocol: "openai", baseUrl: "http://localhost:1234/v1", local: true },
  llamacpp: { protocol: "openai", baseUrl: "http://localhost:8080/v1", local: true },
  koboldcpp: { protocol: "openai", baseUrl: "http://localhost:5001/v1", local: true },
  oobabooga: { protocol: "openai", baseUrl: "http://localhost:5000/v1", local: true },
};

export function clientFor(protocol: Protocol, baseUrl: string, apiKey: string, fetchFn: FetchLike = defaultFetch): ProviderClient {
  switch (protocol) {
    case "anthropic": return anthropicClient(baseUrl, apiKey, fetchFn);
    case "gemini": return geminiClient(baseUrl, apiKey, fetchFn);
    default: return openAiClient(baseUrl, apiKey, fetchFn);
  }
}
