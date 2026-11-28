---
inclusion: always
---

# inob boundaries

- Packages: `@inob/core` (pure), `@inob/adapters` (render, llm, tts, stt, vision, decider),
  `@inob/proxy` (handler, dev-server, browser client), `@inob/runtime` (browser runtime),
  `@inob/scan` (scanner + validator, `./browser` entry).
- Allowed edges: adapters -> core; proxy -> core, `@inob/adapters/llm`; runtime -> core, adapters,
  `@inob/proxy/client`; scan -> core. `npm run check:boundaries` enforces this.
- `@inob/core` has no DOM, no three.js, no Node built-ins, no clock (`Date.now`, `setTimeout`, ...),
  no `Math.random`, no `eval`/`new Function`. Randomness comes from the seed passed to `step`.
- Projects (`project-1`, `project-2`) import skeleton code only through package names and `exports`.
  The skeleton never imports from a project.
- Keys: `object.yaml` stores env var NAMES only. Only the proxy reads values, from an allow-list
  (`INOB_ALLOWED_KEY_NAMES`). Never log keys or message text.
- Every input is an event. Only the rules engine changes object state. The AI can only suggest
  events listed in `ai.events`, and every AI tag passes the response validator.
- Heavy libraries (MediaPipe, Transformers.js, VAD, Kokoro) are injected plugs, not dependencies.
- Tests run once (`vitest run`), make no network calls, and property tests use at least 200 runs.
