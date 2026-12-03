---
inclusion: fileMatch
fileMatchPattern: "**/object.yaml"
---

# Writing `object.yaml` (Lean Pure-Trait Schema)

The annotated blueprint is [skeleton/objects/sample/sample.yaml](file:///c:/Users/User/Downloads/inob/skeleton/objects/sample/sample.yaml).
The authoritative zod schema is [skeleton/packages/inob-core/src/schema/object-schema.ts](file:///c:/Users/User/Downloads/inob/skeleton/packages/inob-core/src/schema/object-schema.ts) (`.strict()` — unknown keys fail parsing).

After editing `object.yaml` or swapping a model, run `npm run validate:assets` (or `npm run validate:assets --workspace <project>`). During `vite dev`, `inobServerPlugin` automatically rescans and updates `manifest.json`.

## Philosophy

- **`object.yaml` describes what the object IS** (identity, model, persona, brain, voice, sounds).
- **Your TypeScript app describes what the object DOES** (HP, quizzes, coins, reactions, timers, offline fallbacks, multi-object coordination).

## Allowed Top-Level Fields (`ObjectSchema.strict()`)

- `name` (required): Display name (`1..80` chars).
- `id` (optional): `^[a-z0-9][a-z0-9-]{0,63}$`. Defaults to the folder name.
- `model` (required): Relative path inside this object folder ending in `.glb`, `.vrm`, or `.json` (Aseprite / TexturePacker sprite sheet).
- `tags` (optional): Array of tags (`^[a-z0-9][a-z0-9-]{0,31}$`), used by `rt.addObjectsByTag(tags)`.
- `idle_action` (optional): Default idle animation name (clip, procedural action, or alias key).
- `procedural` (optional, default `false`): When `true`, keeps built-in procedural motions (`hop`, `spin`, `shake`, `lunge`, `squash`, `idle-bob`) available even if the model already has animation clips.
- `alias` (optional): Map of `FriendlyName: RealManifestClipName`.
- `persona` (optional): Inline personality text, OR a relative `.md` / `.txt` file path inside this object folder (max 64 KB).
- `brain` (optional): Ordered fallback chain of LLM entries:
  - `provider` (required): `ollama`, `gemini`, `openai`, `anthropic`, `groq`, `openrouter`, `nvidia`, `deepseek`, `mistral`, `gemini-openai`, `lmstudio`, `llamacpp`, `vllm`, `koboldcpp`, `oobabooga`, or any OpenAI-compatible server with `base_url`.
  - `model` (required): Model identifier.
  - `api_key` (optional): Server-side only (stripped by `sanitizePublicConfig`). For committed project files, use `""` or `"$ENV_VAR_NAME"` (Phase 0 env expansion) — NEVER commit raw secret keys.
  - `base_url` (optional): Custom server URL (server-side only).
  - `think` (optional): Set `false` to disable reasoning tokens on thinking models (`qwen3`, `deepseek-r1`) for low latency.
  - `timeout_ms` (optional): `500..120000` ms to first token before falling through to the next entry.
  - `temperature` (optional): `0..2`.
  - `max_tokens` (optional): `16..4096`.
- `ai` (optional):
  - `enabled` (optional): Defaults to `true` when `brain` has entries. Set `false` for a non-AI puppet.
  - `max_tokens` (`16..4096`), `history` (`0..50`), `temperature` (`0..2`).
  - `actions` / `expressions` / `parts` (optional string arrays): Allow-lists intersected with `manifest.json`. Omit to allow everything the model has.
  - *Note:* Allowed `[event:<name>]` tags are NOT configured in `object.yaml` — pass them per call in TypeScript via `obj.askAI(text, { events: [...] })`.
- `voice` (optional): `"none"` OR object:
  - `provider` (required): `none` | `webspeech` | `gpt-sovits` | `kokoro` | `alltalk` | `elevenlabs` | `openai`.
  - `base_url`, `api_key`, `ref_audio`, `ref_text`, `text_lang`, `prompt_lang`, `kokoro_voice`, `voice_id`, `model`, `speed` (all optional; paths must stay strictly inside this object's folder).
  - `fallback` (optional): `false` OR `{ preset?: "boy"|"girl"|"man"|"woman"|"old"|"robot", pitch?: 0..2, rate?: 0.1..10, lang?, name_hint? }`.
- `sounds` (optional): Map of `soundName: relative/path.(ogg|mp3|wav)` strictly inside this object's folder. Play in TypeScript via `obj.playSound("soundName")`.

## Removed Keys (DO NOT USE — Will Fail Validation!)

The old YAML rules engine was intentionally removed from `@inob/core` (`REMOVED_KEYS`). Never put any of these keys in `object.yaml`:
- `on`, `when`, `state`, `timers`, `decide`, `decider`, `replies`, `barks`, `fanout`
- Old `brain` fields `key`, `base_url_env` (use `api_key`, `base_url`)
- Old `ai` fields `mode`, `timeout_ms`, `min_confidence`, `events`, `default_action`
