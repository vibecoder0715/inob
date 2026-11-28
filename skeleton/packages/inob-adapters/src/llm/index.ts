// @inob/adapters/llm: no DOM globals here, so the proxy runs these clients in Node (Requirement 2.9).
export { LlmError, errorForStatus, type LlmErrorKind } from "./errors.js";
export { SseParser, sseEncode, readSse, type SseEvent } from "./sse-parse.js";
export { defaultFetch, type ChatMessage, type StreamArgs, type ProviderClient, type FetchLike } from "./provider-client.js";
export { openAiClient } from "./openai-client.js";
export { anthropicClient, ANTHROPIC_VERSION } from "./anthropic-client.js";
export { geminiClient } from "./gemini-client.js";
export { PRESETS, clientFor, type Preset, type Protocol } from "./presets.js";
