# inob: Intelligent Objects

**AI characters that don't break.** Drop a model and one `object.yaml` into a folder. The character
reacts instantly, never plays a motion its model lacks, and keeps talking when the AI is slow, down,
or missing. Several objects share one stage, each with its own identity, state, persona, voice, and
brain, and they hear each other.

This repository holds the reusable **skeleton**. The two apps built on it (`project-1` Dr. Bonez,
`project-2` Slash-a-Fiend) have their own specs in `.kiro/specs/`.

## Quick start

```bash
npm install
npm test                    # builds every package, then runs all tests once (no network)
npm run validate:assets     # checks every object folder
npm run check:boundaries    # package import rules

cp .env.example .env        # optional: add keys (names in object.yaml, values only here)
npm run build && npm run dev:proxy      # terminal 1: local proxy on :8787 (holds the keys)
npm run dev:playground                  # terminal 2: http://localhost:5173
```

With no keys and no local model, objects still talk: tier-1 replies and barks need no AI, and every
AI failure falls back to a line. Install [Ollama](https://ollama.com) and `ollama pull llama3.2` to
get free local tier-3 replies with no key.

## How it works

```
input (text, mic, click, swipe, camera, timer, other objects)
  -> event bus (one queue per object)
  -> decider (text/voice: decide.<question>)
  -> rules engine step()            pure, deterministic, clamps, guards      <- the only state writer
  -> fast lane  (< 16 ms, no network): action + face + sound + bark, tier-1 reply
  -> slow lane  (streamed): prompt with a closed menu -> proxy -> brain chain -> tag parser
                -> response validator -> sanitizer -> sentence chunker -> TTS on the first sentence
  -> others.<event> fan-out to the other objects (depth <= 3)
```

| Problem | Fix in inob |
|---|---|
| Slow replies | Rules answer instantly; tier-1 replies cost 0 ms; the LLM streams and TTS starts on the first sentence. |
| LLM invents animations | `inob-scan` lists what the model really has in `manifest.json`; the prompt is a closed menu; the validator replaces any invalid tag with the idle action. |
| TTS reads markdown | The sanitizer makes separate display text and speech text (no `*`, `#`, `[`, `]`, backticks, URLs, emoji). |
| AI down / quota gone | Brain fallback chain (cloud -> local), 60 s cool-down on rate limits, then fallback lines. Never silent. |

## Packages

| Package | What it does | Runs in |
|---|---|---|
| `@inob/core` | object.yaml schema + parser (line/column errors), guard parser (no eval), rules engine (`step`), delayed entries, timers, emits/fan-out, keyword decider, reply tiers, fallback, prompt builder, stream tag parser, response validator, sanitizer, sentence chunker | Node + browser |
| `@inob/scan` | GLB / VRM (0.x, 1.0, `.vrma`) / Aseprite / TexturePacker scanner -> deterministic `manifest.json` + `objects-index.json`; `validate:assets`; `./browser` entry | Node (`./browser`: browser) |
| `@inob/adapters` | `./render` (three.js GLB + `@pixiv/three-vrm` VRM + PixiJS sprites, procedural motions, shared stage), `./llm` (OpenAI-compatible, Anthropic, Gemini; no SDKs), `./tts`, `./stt`, `./vision`, `./decider` | Browser (`./llm` also Node) |
| `@inob/proxy` | Shared handler (`/llm` SSE, `/tts`, `/health`), brain chain, key allow-list, rate limits, CORS; `./dev-server`; `./client` for browsers | Node (`./client`: browser) |
| `@inob/runtime` | `createRuntime`: multi-object loading (by folder, by tag, from data), event bus + channels, fast/slow lanes, speech arbiter, lip sync, scheduler, pause/resume, `connectMic`, `gestureToEvents` | Browser (headless in Node) |

## Providers

One OpenAI-compatible client covers `openai`, `gemini-openai`, `nvidia`, `groq`, `openrouter`,
and the local `ollama`, `lmstudio`, `llamacpp`, `koboldcpp`, `oobabooga`. Native clients cover
`gemini` and `anthropic`. Any other server: pick the closest preset and set `base_url_env`.

```yaml
brain:
  - { provider: gemini, model: gemini-2.5-flash-lite, key: GEMINI_KEY_1 }   # key = env var NAME
  - { provider: ollama, model: llama3.2 }                                    # local, no key
```

## A minimal app

```ts
import { createRuntime } from "@inob/runtime";
import { createStage } from "@inob/adapters/render";

const stage = await createStage(document.getElementById("stage")!);
const rt = createRuntime({ proxyUrl: "/api", stage });
await rt.addObjectsByTag("/objects/objects-index.json", ["monster"]);   // every folder tagged monster
rt.on("subtitle", (s) => console.log(`${s.name}: ${s.text}`));
rt.say("hello", "grub");                                               // text -> decider -> rules -> reply
rt.publish({ name: "slash", target: "grub", payload: { damage: 10 } }); // any event, any object
```

See `skeleton/examples/playground` for a full page (chat box, mic, gestures, pause, debug log).

## Making an object

```bash
npm run new:object -- skeleton/examples/playground/public/objects/bat bat "Batty"
# replace model.glb (or use a .vrm, or a sprite .json + .png), edit object.yaml
npm run scan && npm run validate:assets
```

`skeleton/templates/object-template/object.yaml` documents every field. The Kiro steering file
`.kiro/steering/object-yaml.md` loads automatically when you edit any `object.yaml`.

## Extending: tools and recipes

`skeleton/recipes/` has one guide per tool: what code already exists, how to wire it, and a build
prompt for an AI agent. Speech-to-text + VAD, camera hand tracking, custom voices (ElevenLabs,
OpenAI, GPT-SoVITS, AllTalk, Kokoro), fast local LLMs, the local embedding decider, Tauri desktop,
drawing-to-object, and Blender export.

## Commands

| Command | What it does |
|---|---|
| `npm test` | `tsc -b`, then every vitest project once (unit, property, renderer, proxy over HTTP, end to end) |
| `npm run scan` | write `manifest.json` / `objects-index.json` for every object folder |
| `npm run validate:assets` | schema, stale manifests, cross references, key leaks, sizes, licenses (`--json`, `--fix-manifests`) |
| `npm run check:boundaries` | package import rules |
| `npm run new:object -- <dir> <id>` | scaffold from the template |
| `npm run dev:proxy` | local proxy on 127.0.0.1:8787 (reads `.env`) |
| `npm run dev:playground` / `build:playground` / `preview:playground` | the browser playground |
| `npm run smoke:browser` | headless Chrome check of a running preview (`preview:playground` first) |
| `npm run assets:samples` | regenerate the sample models, sprite, and sound |

## Security

- `object.yaml` holds env var names; the proxy reads values only for names in `INOB_ALLOWED_KEY_NAMES`.
- The proxy validates bodies strictly, limits size and rate per IP and per day, checks CORS, and
  logs route/status/provider/duration only. Hosted mode (`INOB_HOSTED=true`) refuses local providers.
- Guards are parsed by a hand-written parser; nothing in object.yaml is ever executed.
- Subtitles are rendered as text nodes only. Mic and camera start only after a click; camera frames
  stay in the browser.

## Kiro features used

- Specs: `.kiro/specs/inob-skeleton` (this skeleton), `dr-bonez-anatomy-tutor`, `slash-a-fiend-camera-slasher`
- Steering: `.kiro/steering/boundaries.md` (always), `.kiro/steering/object-yaml.md` (on `**/object.yaml`)
- Hooks: `.kiro/hooks/validate-object-yaml.json` (validate on save), `.kiro/hooks/test-core.json` (core tests on save)
- Property-based tests (fast-check) across core, scan, adapters, and runtime

## Licenses

Code: MIT (`LICENSE`). Assets: `ASSETS-LICENSE.md` (all sample assets are generated by
`scripts/make-sample-assets.mjs` and are CC0).
