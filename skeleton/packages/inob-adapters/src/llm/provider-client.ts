export interface ChatMessage { role: "system" | "user" | "assistant"; content: string }

export interface StreamArgs {
  model: string;
  maxTokens: number;
  temperature?: number | undefined;
  signal?: AbortSignal | undefined;
  /** Gemini only: one JPEG User_Image attached to the last user message. */
  image?: { mime: "image/jpeg"; dataB64: string } | undefined;
}

/** One hand-written protocol client (OpenAI-compatible, Anthropic, Gemini). No AI SDK. */
export interface ProviderClient {
  stream(messages: ChatMessage[], args: StreamArgs): AsyncIterable<string>;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
export const defaultFetch: FetchLike = (input, init) => globalThis.fetch(input, init);
