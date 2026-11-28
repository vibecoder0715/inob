// Request bodies (Requirement 57.2). Strict: unknown fields are rejected.
import { z } from "zod";

const KEY_NAME = /^[A-Z][A-Z0-9_]{1,63}$/;

export const BrainEntryBody = z.object({
  provider: z.string().min(1).max(40),
  model: z.string().min(1).max(120),
  key: z.string().regex(KEY_NAME).optional(),
  base_url_env: z.string().regex(KEY_NAME).optional(),
  temperature: z.number().min(0).max(2).optional(),
  max_tokens: z.number().int().min(16).max(1024).optional(),
}).strict();

export const LlmBody = z.object({
  objectId: z.string().max(64),
  brain: z.array(BrainEntryBody).min(1).max(8),
  messages: z.array(z.object({ role: z.enum(["system", "user", "assistant"]), content: z.string() }).strict()).min(1).max(24),
  max_tokens: z.number().int().min(16).max(1024),
}).strict();
export type LlmBodyT = z.infer<typeof LlmBody>;

export const TtsBody = z.object({
  provider: z.enum(["elevenlabs", "openai"]),
  key: z.string().regex(KEY_NAME),
  voiceId: z.string().max(80).optional(),
  text: z.string().min(1).max(600),
}).strict();
export type TtsBodyT = z.infer<typeof TtsBody>;

export const MAX_MESSAGE_CHARS = 16_000;
