---
inclusion: always
---

# inob Boundaries & Architecture Rules

These rules reflect the actual lean `skeleton/` codebase and are enforced by `scripts/check-boundaries.mjs` (`npm run check:boundaries`).

## Packages & Allowed Import Edges

- **Packages:**
  - `@inob/core` — pure TypeScript (schema, public-config sanitizer, prompt builder, `<think>`-safe stream tag parser, response validator, sanitizer, sentence chunker).
  - `@inob/adapters` — `./render` (three.js GLB/VRM, PixiJS sprites, procedural motions, shared stage), `./llm` (OpenAI-compatible, Ollama native, Gemini, Anthropic), `./tts` (Web Speech, AudioTts, Kokoro, voice chain), `./stt` (Web Speech, Silero VAD, Whisper HTTP), `./vision` (MediaPipe hands/pose, swipe/pose/motion tracker, camera pipeline, pointer fallback).
  - `@inob/proxy` — server-side object host & key holder (`.`, `./vite` `inobServerPlugin`, `./dev-server`, `./client` browser-safe client).
  - `@inob/runtime` — browser runtime (`createRuntime`, `ObjectHandle`, typed `Emitter`, `SpeechArbiter`, `startLipSync`, `FakeClock`, `HeadlessRenderer`).
  - `@inob/scan` — asset scanner & validator (`.`, `./browser` browser-safe entry).
- **Allowed edges:**
  - `inob-core` → none
  - `inob-adapters` → `@inob/core`
  - `inob-proxy` → `@inob/core`, `@inob/adapters/llm`, `@inob/scan`
  - `inob-runtime` → `@inob/core`, `@inob/adapters`, `@inob/proxy/client`
  - `inob-scan` → `@inob/core`
- **Purity rules:**
  - `@inob/core` has NO DOM globals, NO `three` / `pixi.js`, NO Node built-ins, NO clock (`Date.now`, `performance.now`, `setTimeout`, `setInterval`, `requestAnimationFrame`), NO `Math.random`, and NO `eval` / `new Function`.
  - `@inob/proxy/client` and `@inob/scan/browser` must stay 100% browser-safe (no Node built-ins, no `process.env`, no server modules).
  - `@inob/adapters/llm` has NO DOM globals.

## App Rules (`project-1` Dr. Bonez & `project-2` Slash It Out!)

- **100% Skeleton Reuse:** Both apps MUST depend on all 5 skeleton packages (`@inob/core`, `@inob/runtime`, `@inob/adapters`, `@inob/proxy`, `@inob/scan`) and import skeleton code **only** through package names and documented `exports` (never relative paths into `../skeleton/` and never `/src/` or `/dist/` deep imports).
- **The skeleton never imports from `project-1` or `project-2`.**
- **No skeleton duplication:** Do not re-implement LLM streaming, tag parsing, text sanitization, sentence chunking, speech arbitration, lip sync, model rendering, asset scanning, or proxy routing inside an app.
- **App logic lives in TypeScript, not YAML:** `object.yaml` holds declarative object traits only (`name`, `id`, `model`, `tags`, `idle_action`, `procedural`, `alias`, `persona`, `brain`, `ai`, `voice`, `sounds`). State, game loops, quizzes, coin economies, offline fallbacks, and multi-object coordination live in clean, unit-testable TypeScript modules inside each app.
- **Multi-object communication is explicit:** Nothing crosses between objects unless app code calls `rt.broadcast()` or `obj.addContext()`.
- **AI safety:** Every `[action:]`, `[face:]`, `[part:]`, and `[event:]` tag from the LLM passes `@inob/core`'s `ReplyStream` / `validateStream` against the object's scanned `manifest.json` and the caller's `askAI(..., { events })` allow-list.
- **Secrets:** Never commit raw API keys into `project-1/objects/*/object.yaml` or `project-2/objects/*/object.yaml`. Use local Ollama defaults plus `api_key: ""` or `"$ENV_VAR"` references resolved server-side by `@inob/proxy`. Never log API keys or message text.
- **Offline resilience:** `ObjectHandle.askAI()` emits `ai_failed` and speaks nothing on failure. Both apps MUST stay 100% usable/playable when `features.ai` is `false` or the LLM fails, by providing crisp TypeScript offline fallback behavior via `obj.say()` and `obj.play()`.
- **Heavy ML plugs are lazy:** MediaPipe (`@mediapipe/tasks-vision`), Silero VAD, and Kokoro are dynamically imported only when enabled by the user. Camera frames stay in the browser.
- **Testing:** Tests run once (`vitest run`, never watch mode), make zero network calls, and property tests (`fast-check`) use at least 200 runs.
