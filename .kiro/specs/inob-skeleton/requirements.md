# Requirements Document

## Introduction

This document is spec 1 of 3 for the **inob (Intelligent Objects)** repository. It covers ONLY the reusable skeleton under `/skeleton`. Spec 2 (`dr-bonez-anatomy-tutor`, folder `/project-1`) and spec 3 (`slash-a-fiend-camera-slasher`, folder `/project-2`) are separate specs. Those two apps are built on top of this skeleton.

The reader of this spec is an AI agent with no prior context. This Introduction tells the full story, the problems, and every decision already made, so the reader can build the skeleton without asking questions. Where this spec had to fill a gap, the choice is listed in section 14 ("Assumptions and decisions filled in by this spec").

### Sibling specs

Two more specs exist in `.kiro/specs/` and consume this skeleton:

| Spec | Folder | App |
|---|---|---|
| `dr-bonez-anatomy-tutor` | `project-1/` | Dr. Bonez, an anatomy tutor. The user clicks and detaches stylized organs on a CC0 skeleton model, asks questions by voice or text, and takes quizzes. |
| `slash-a-fiend-camera-slasher` | `project-2/` | Slash-a-Fiend. The user waves a hand at the webcam as a sword (MediaPipe hands, with mouse and keyboard fallback). Monsters have HP, combo, and boss phases. Several monster folders load by tag, the monsters talk and mock each other, and a drawn monster can be turned into a 2D sprite object. |

Both apps MUST use every skeleton module (core, runtime, adapters, proxy, scanner/validator) and MUST import skeleton code only through public package APIs (`package.json` `exports`). Requirements 2 and 3 make this checkable. This spec defines no app content; the sibling specs own it.

### Gap closure

The two app specs each list "Skeleton gaps": features an app needs from the skeleton so it can use public APIs only (`dr-bonez-anatomy-tutor` section 12, gaps G1–G10; `slash-a-fiend-camera-slasher` section 15, gaps G1, G2, G4, G6–G20). This spec closes every gap G1–G20 as a skeleton requirement, so the skeleton stays reusable and the apps need no interim workarounds. Each gap below maps to the requirements and criteria that close it. Requirements 91–98 are new; the others extend existing requirements with new criteria.

| Gap | Request | Closed by |
|---|---|---|
| G1 | Optional `detach`/`attach`/`isDetached`/`movePart` on the Render_Adapter interface; Part support in the VRM_Renderer; documented `pick(x, y)` coordinate space | 14.7, 40.7–40.10, 40.13, 40.15, 41.6–41.7, 42.6 |
| G2 | `setPartOpacity(part, value)` and object-level `setOpacity(value)` | 40.11–40.13, 41.6, 42.6 |
| G3 | Handler-entry `claim: true` and the runtime hook `onBeforeReply`, so a rules-handled `text`/`voice` Event skips the Reply_Selector and Tier 3 | 11.10, 29.10–29.13, 30.6 (amended), 98.11 |
| G4 | Scanner records GLB morph targets `aa`, `ih`, `ou` in `manifest.mouth`; GLB_Renderer `setMouth` drives them | 13.7, 42.7 |
| G5 | AI-applied Tags published on the `reaction` Bus_Channel with `source: ai`; `clearHighlights()` | 35.7–35.9, 40.14 |
| G6 | `captions` setting honored by `<inob-subtitle>`; `<inob-settings>` attribute that hides unused controls | 75.6–75.7, 76.6–76.7 |
| G7 | `speech_start` and `speech_end` per Object on the Event_Bus | 38.8–38.10, 39.8 |
| G8 | `<inob-stage>` transparent background, camera framing, Lighting_Presets, optional fog | 91 |
| G9 | Documented Runtime_Asset_List, the Vite plugin `@inob/adapters/vite`, documented CSP sources | 93 |
| G10 | Root `vitest.config.ts` includes `project-*/vitest.config.ts` | 83.6–83.7 |
| G11 | Runtime-managed Camera_Pipeline publishing `gesture` Events and raw HandFrames on Bus_Channels | 94 |
| G12 | Pointer_Fallback `input` field (`mouse`, `touch`, `keyboard`) and `setKeyboardAnchor(x, y)` | 52.2 (amended), 52.5–52.8 |
| G13 | `RenderAdapter.getScreenBounds()` and a Slot_Rect read API on `<inob-stage>` | 92 |
| G14 | `runtime.addObjectFromFiles(files)` and `removeObject(id)` for in-memory Objects | 39.7, 95 |
| G15 | Browser-safe `@inob/scan/browser` with `scanSpriteSheet` and `validateObject` | 2.11, 96 |
| G16 | `<inob-chat>` target API: default target, tag filter, exclusions, auto-refresh | 74.7–74.11 |
| G17 | App-defined settings: schema extension, `<inob-settings>` slot, change notification | 76.8–76.12 |
| G18 | `runtime.pause()` and `runtime.resume()` | 97 |
| G19 | One-shot `after_ms` Delayed_Entries and per-state timer intervals | 11.11–11.12, 11.15, 98 |
| G20 | `emit` entries with payload, payload readable as `event.<field>` (including `by: event.damage`), and `fanout` control | 11.13–11.14, 21.8, 24.6–24.9 |
| F1 (app-design follow-up) | `createRuntime` option `transports: { llm?, tts?, stt?, vad? }`, so apps pass the Proxy_Client explicitly and tests inject mocks | 39.9–39.11 |
| F2 (app-design follow-up) | `getSettingsStore()` from `@inob/runtime/ui`: the one page-wide Settings_Store that `<inob-settings>`, `<inob-subtitle>`, and the Runtime share | 76.13–76.14 |
| F3 (app-design follow-up) | `<inob-stage>` `assignSlot(objectId, slotId)`, `E_SLOT_UNKNOWN`, and a documented auto-assignment order | 92.8–92.11 |

Rows F1–F3 are app-design follow-ups: both app design documents call these three public hooks, which the first gap closure did not expose.

Also added with the gap closure: the Gemini image input plugin accepts only User_Images (for example a drawing the user chose to submit), is opt-in, asks for explicit consent per image, and never receives live camera frames. Camera frames never leave the browser (Requirements 53 and 62).

### 1. What inob is

inob turns static 3D or 2D assets (a `.glb` model, a `.vrm` avatar, or a 2D sprite sheet) into intelligent, personalized AI characters called **objects**. An object can talk, react, animate, and optionally speak with a voice.

The skeleton does four core things:

1. It reads an object's folder and extracts what the model can actually do: animation clips, facial expressions, named parts (meshes), and sprite tags. The result is written to `manifest.json`.
2. It runs a deterministic rules engine that reacts to events (clicks, slashes, text, voice, timers, other objects) in under 16 ms with no network.
3. It builds a strict prompt that gives the LLM a menu of valid choices taken from the manifest.
4. It validates every AI reply, so the character never plays an animation, expression, or event that it does not have.

### 2. Hackathon context

- Event: **Kiroween 2026 hackathon**, category **Skeleton Crew**.
- Category brief: "Build a skeleton code template lean enough to be clear but flexible enough to support various use cases. Show us its versatility with two distinct applications from your foundation."
- The repository must contain 2 separate folders for the 2 apps (`/project-1` and `/project-2`).
- Deadline: **December 4, 2026, 2:00 PM PT**.
- The hosted demo must stay free and working until **January 29, 2027** (judging period).
- The builder has about 8 days. The builder writes everything with AI agents, in one shot over multiple rounds, with recursive testing: build a phase, pass its test gate, then start the next phase.
- The hackathon requires new work. The skeleton MUST NOT copy code from ChatVRM, Amica, or similar projects. Using standard npm packages is allowed.

### 3. The story and the problems

The builder made a similar project before. It had three main problems. Each has a decided fix.

| Problem seen before | Why it happened | Decided fix in inob |
|---|---|---|
| Replies were too slow (4–8 s before the character spoke). | The pipeline was sequential: speech-to-text, then wait for the full LLM reply, then full text-to-speech, then playback. | Two lanes. The fast lane reacts instantly from rules (action + sound + bark). The slow lane streams the LLM, splits text into sentences, and starts TTS on the first sentence while the LLM is still writing. Silero VAD detects end of speech quickly. Hardcoded replies (tier 1) answer common inputs in about 0 ms. Small persona prompt, token limit, fast model class (Flash-Lite). |
| The LLM invented animation names that the model did not have. | The prompt did not restrict choices, and output was not checked. | The manifest lists the real actions. The prompt gives the LLM a closed menu. Tags come first in the output (`[action:Point][face:happy] text`). The response validator replaces any invalid tag with the default idle action, and speech continues. |
| TTS read markdown symbols aloud ("asterisk asterisk"). | Raw LLM text went straight to TTS. | The sanitizer produces two strings: display text (simple formatting kept) and speech text (no markdown, emoji, URLs, tags, code, and no `*`, `#`, `[`, `]`, or backtick characters). |

### 4. The pitch and how inob differs

Pitch (decided): **"AI characters that don't break."** Drop a model and one YAML file into a folder. The character reacts instantly, never plays a motion its model lacks, and keeps talking when the AI is slow, down, or missing.

Differences from existing projects such as ChatVRM and Amica:

- A deterministic rules engine owns all state. The AI can only suggest events.
- Manifest validation at build time, at save time (Kiro hook), and at run time.
- Swappable folder bundles: one folder is one object. Apps load objects by tag.
- Reply tiers that work with no AI at all.
- Speed: fast lane under 16 ms, streamed slow lane.

### 5. Scope of this spec

In scope (all under `/skeleton` plus repository-root files and `.kiro/` config):

- `@inob/core`: object.yaml schema, rules engine, guard parser, decider interface, reply tiers, prompt builder, stream tag parser, response validator, sanitizer, sentence chunker. Pure TypeScript.
- `@inob/runtime`: browser runtime, event bus, fast and slow lanes, speech arbitration, app-shell UI kit.
- `@inob/adapters`: render (VRM, GLB, sprite), procedural actions, deciders, STT/VAD, TTS, lip sync, vision, LLM provider clients.
- `@inob/proxy`: AWS Lambda LLM/TTS/decider proxy and a local dev proxy.
- `@inob/scan` (`skeleton/tools/inob-scan`): asset scanner and the `validate:assets` CLI.
- `vrm-inspector-mcp` (`skeleton/tools/vrm-inspector-mcp`): local stdio MCP server that reuses `@inob/scan`.
- `skeleton/powers/inob`: optional Kiro Power with skills.
- `skeleton/recipes`: markdown guides.
- `skeleton/templates/object-template`: starter object folder.
- Root files: `README.md`, `LICENSE`, `ASSETS-LICENSE.md`, `.env.example`, root `package.json` (npm workspaces), `.gitignore`.
- `.kiro/steering`, `.kiro/hooks`, `.kiro/settings/mcp.json`.

Out of scope (see section 15 for the full list): the content of `/project-1` and `/project-2`, Live2D, Spine, Coqui, SpeechT5, RVC, Window.ai, Bakllava, user accounts, persistent server storage.

### 6. Repository layout (decided)

```
inob/
├── .kiro/                       committed, never gitignored
│   ├── specs/                   inob-skeleton, dr-bonez-anatomy-tutor, slash-a-fiend-camera-slasher
│   ├── steering/                boundaries.md, object-yaml.md
│   ├── hooks/                   validate-object-yaml.json, test-core.json
│   └── settings/mcp.json        registers vrm-inspector MCP
├── skeleton/
│   ├── packages/inob-core/      pure TypeScript, no browser/DOM/three.js imports
│   ├── packages/inob-runtime/   browser runtime + app-shell UI kit
│   ├── packages/inob-adapters/  pluggable adapters
│   ├── packages/inob-proxy/     AWS Lambda LLM/TTS proxy + local dev proxy
│   ├── tools/inob-scan/         asset scanner -> manifest.json, + validate:assets CLI
│   ├── tools/vrm-inspector-mcp/ local MCP server (stdio) reusing inob-scan
│   ├── powers/inob/             optional Kiro Power (plugin.json, mcp.json, skills/)
│   ├── recipes/                 Tauri desktop, GPT-SoVITS server, draw-to-3D, Blender
│   └── templates/object-template/  starter object folder
├── project-1/                   Dr. Bonez anatomy tutor (spec dr-bonez-anatomy-tutor)
├── project-2/                   Slash-a-Fiend camera slasher (spec slash-a-fiend-camera-slasher)
├── README.md                    includes "Kiro features used" section
├── LICENSE                      MIT
├── ASSETS-LICENSE.md
├── .env.example
└── package.json                 npm workspaces root
```

Boundary rules (decided):

- The skeleton never imports from `/project-1` or `/project-2`.
- Both projects import skeleton code only through public package APIs (`package.json` `exports`) using npm workspaces. No relative paths into `/skeleton`, no deep imports.
- Each project must use every skeleton module: core, runtime, adapters, proxy, and scanner/validator.
- `@inob/core` stays free of browser, DOM, and three.js imports, so it runs in Node, in tests, in the scanner, and in the MCP server.

### 7. Object folder format (decided)

One folder is one object. An app loads several folders at once.

```
<objects-dir>/monster-goblin/
  object.yaml     identity + persona + brain + voice + decide + replies + rules (ONE file)
  model.glb | model.vrm | sprite.png + sprite.json
                  sprite.json is Aseprite JSON or TexturePacker JSON ONLY (no Live2D, no Spine)
  animations/     optional .vrma clips for VRM models
  sounds/         optional SFX (.ogg / .mp3)
  voice/          optional ref.wav + ref.txt (short reference clip for GPT-SoVITS;
                  the user's own voice or a licensed voice only)
  manifest.json   generated by inob-scan, never hand-edited
```

### 8. object.yaml (decided draft)

```yaml
name: Grub the Goblin
model: model.glb
persona: |            # inline text OR a path like persona.md
  A cowardly, sarcastic goblin. Short lines.
tags: [monster, goblin]   # apps load objects by tag (e.g. every object tagged monster)

brain:                # fallback list, tried in order
  - { provider: gemini, model: <model name>, key: GEMINI_KEY_1 }   # key = NAME of env var, never the value
  - { provider: ollama, model: <model name> }                      # key optional for local providers
ai:
  mode: fallback      # off | fallback | always
  timeout_ms: 2500
  min_confidence: 0.7
  actions: [Idle, Taunt, Roar]   # must be subset of manifest actions
  expressions: [happy, angry]
  events: []          # events the AI may emit (e.g. answer_correct); they still go through rules

voice:                # optional whole block; omitted = web voice default; `voice: none` = silent text-only
  provider: elevenlabs   # elevenlabs | openai | gpt-sovits | alltalk | kokoro | webspeech
  key: ELEVEN_KEY
  voice_id: <id>
  fallback: { preset: boy, pitch: 0.8, rate: 1.0, lang: en-US }   # presets boy|girl|man|woman|old|robot

decider: local        # local (in-browser embeddings via Transformers.js) | jev (TypeSafe Jev, optional plug)
decide:
  intent: { choice: [greet, taunt, other] }
  rude:   { yesno: "The user is insulting the monster" }

replies:              # tier 1 hardcoded replies
  - when: { intent: greet }
    say: ["Oi! Who goes there?", "Not another hero..."]
    action: Taunt

sounds: { hit: sounds/hit.ogg, die: sounds/die.ogg }
barks:
  hurt: ["Gah!", "You'll pay!"]
  mock: ["Ha! Did that hurt?", "Better you than me!"]

state:
  hp:    { type: number, min: 0, max: 100, start: 100 }
  combo: { type: number, min: 0, max: 10,  start: 0 }
  phase: { type: enum, values: [calm, angry, dead], start: calm }
  detached: { type: set, start: [] }

on:                   # input events (click, slash, voice, text, part_click, timer, others.<event>)
  slash:
    do:   [ { dec: hp, by: 10 }, { inc: combo } ]
    play: { action: Hit, sound: hit, bark: hurt }
  others.hit:         # objects can hear each other's events
    play: { action: Taunt, bark: mock }

when:                 # guards, evaluated top to bottom AFTER all updates are clamped
  - if: "hp <= 0"
    do:   [ { set: phase, to: dead } ]
    play: { action: Death, sound: die }
    ask_ai: "You died. Say your last words."
  - if: "hp <= 40 and phase == calm"
    do:   [ { set: phase, to: angry } ]
    play: { action: Roar }
    ask_ai: "You are now enraged."
```

Note: every bark, sound, action, expression, and part named in this draft must exist. For example, the `others.hit` handler uses bark `mock`, so `mock` is defined in `barks`. If `mock` were missing from `barks`, the Asset_Validator would report an error naming the handler and the missing bark (Requirement 9.5). The actions `Hit`, `Taunt`, `Roar`, and `Death` must exist in the Manifest (or in `alias`) for this draft to pass Requirement 18. The template and examples shipped with the skeleton must pass validation with zero errors.

Field reference (summary; the normative rules are in Requirements 5–12):

| Field | Required | Meaning |
|---|---|---|
| `name` | yes | Display name. |
| `id` | no | Stable id. Defaults to the folder name. |
| `model` | yes | Relative path to `.glb`, `.vrm`, or the sprite `.json` (the `.png` is read from the JSON `meta.image`). |
| `persona` | yes | Inline text, or a relative path to a `.md`/`.txt` file. |
| `tags` | no | List of strings. Apps load objects by tag. |
| `idle_action` | no | Default idle action. Defaults to `Idle` if the manifest has it, else procedural `idle-bob`. |
| `alias` | no | Map of logical action name to manifest action name (for generic assets with odd clip names). |
| `procedural` | no | `true` adds procedural actions even when the model has clips. |
| `brain` | no | Ordered list of brain entries (provider, model, key env var name, optional preset/base settings). |
| `ai` | no | AI mode, timeout, confidence, allowed actions/expressions/parts/events, token limit, history size. |
| `voice` | no | Voice block, or the string `none`. |
| `decider` | no | `local` (default) or `jev`. |
| `decide` | no | Named questions: `choice` or `yesno`, with optional examples. |
| `replies` | no | Tier 1 hardcoded replies. |
| `sounds` | no | Map of sound name to relative file path. |
| `barks` | no | Map of bark name to list of short lines. |
| `state` | no | State variables: `number`, `enum`, `set`, `boolean`. |
| `timers` | no | Named timers that emit `timer.<name>` events, with optional per-state intervals (`by_state`). |
| `on` | no | Event handlers (optional `claim`, `after_ms`, `restart`, `cancel_if`, and `emit` entries with payloads). |
| `when` | no | Guards (optional `after_ms`, `restart`, `cancel_if`). |
| `fanout` | no | `{ skip: [...] }`: handled Event names that are not re-published as `others.<event>`. |

### 9. Rules language (decided)

- Declarative ops only: `set`, `inc`, `dec`, `add`, `remove`, `toggle`.
- Simple guard expressions: comparisons (`==`, `!=`, `<`, `<=`, `>`, `>=`), `and`, `or`, `not`, `in`, parentheses, number/string/boolean literals, identifiers.
- A hand-written parser. NO `eval`, NO `new Function`, NO third-party expression engine.
- The Rules_Engine is the ONLY thing that changes object state.
- The AI can only suggest events listed in `ai.events`. Those events still go through the rules.
- Numeric state is clamped to `[min, max]` after every write. Guards run after clamping. This fixes a bug seen before: rapid hits triggered a phase change before HP was clamped.

### 10. Architecture overview (decided)

**Every input is an event.** Text box, microphone, mouse click, part click, camera hands, timers, and other objects all produce events. Each event flows: Event_Bus → Decider (for text and voice) → Rules_Engine → Reactions → Runtime lanes.

**Two lanes.**

- Fast lane: rules → action + sound + bark. Target under 16 ms. No network.
- Slow lane: AI stream in the background → validated tags + sanitized text → sentence chunks → TTS → speech with lip sync.

**Reply tiers.**

1. Tier 1: hardcoded `replies`, matched by the Decider with confidence ≥ `ai.min_confidence`. About 0 ms.
2. Tier 2: barks. Instant filler lines, played on events.
3. Tier 3: AI streamed. Used when there is no tier 1 match, when confidence is low, or when `ai.mode` is `always`.

On AI timeout or error, the runtime falls back to tier 1 or tier 2. An object never goes silent.

**Streaming output format.** The LLM is told to put tags first: `[action:Point][face:happy] The heart pumps...`. The Stream_Parser must give identical results for any chunk boundaries. Invalid tags become the default idle action, and speech continues. TTS starts on the first full sentence while the LLM is still writing.

**Sanitizer.** Produces display text (simple formatting kept) and speech text (no markdown, emoji, URLs, tags, code; no `*`, `#`, `[`, `]`, backtick).

**Decider.** Pluggable interface. Default: local in-browser embedding model (Transformers.js, about 20 ms per question after load) that answers `choice` and `yesno` questions. Optional plug: Jev (TypeSafe AI "System One" model, package `@typesafe-ai/sdk`, endpoint `POST https://api.typesafe.ai/v1/systemone`, question types choice/score/noul/box, returns typed answers + probabilities + confidence, 70–500 ms, early access). The Jev key is server-side only, so Jev calls go through the Proxy.

**Manifest.** Built at build time by `inob-scan` using `@gltf-transform/core`. It reads glTF animations, meshes, nodes, and morph targets; the VRM extension for expressions and humanoid bones; `.vrma` files; Aseprite `meta.frameTags`; and TexturePacker frame-name grouping (`walk_01`, `walk_02` → `walk`). The same scanner feeds core validation, the `validate:assets` CLI, and the MCP server. Core stays free of three.js.

**Procedural actions.** Any mesh or sprite without clips gets built-in actions: `lunge`, `shake`, `hop`, `spin`, `squash`, `idle-bob`. They are listed in the manifest like real clips. This is needed for generated or drawn monsters and generic assets.

**AI providers.** Three hand-written protocols, about 300 lines total, no AI SDK dependency: OpenAI-compatible, Anthropic, Gemini. Base URL presets: `openai`, `gemini` (native, plus its OpenAI-compatible endpoint), `nvidia` (Nemotron), `groq`, `openrouter`, `ollama`, `lmstudio`, `llamacpp`, `koboldcpp`, `oobabooga`, `anthropic`. The brain list is a fallback chain on rate limit or error.

**Keys and security.** One root `.env` (gitignored) and a committed `.env.example`. `object.yaml` stores env var NAMES only. Keys are read only by the Proxy (AWS Lambda environment or Secrets Manager) or the local Dev_Proxy. Keys never reach the browser bundle. The hosted demo works with no user key. The Proxy has per-IP rate limits, a daily cap, a CORS allowlist, request size limits, and streaming responses. Gemini (Google AI Studio free tier) is primary; NVIDIA free models are secondary. Because the demo must keep working until January 29, 2027, reply tiers must keep objects talking even when the quota is used up.

**Hosting (decided, confirmed by the user).** AWS Amplify static hosting serves `project-1` and `project-2` as two separate static apps. AWS Lambda runs the Proxy behind a Function URL with response streaming (invoke mode `RESPONSE_STREAM`), deployed with AWS SAM. The Lambda runtime is Node.js 22 (`nodejs22.x`), because AWS deprecated `nodejs20.x` on April 30, 2026 and supports `nodejs22.x` until May 30, 2027, which covers the judging period. No other hosting service is used. Local dev uses Vite plus a local Node proxy server that reuses the same handler code.

**Model formats (decided, confirmed by the user).** 3D: VRM (`.vrm`, VRM 0.x and 1.0) is the primary format for humanoid characters; the user works with VRM models and Blender. GLB (`.glb`) is used for non-humanoid and part-based models (organs, monsters, props). 2D: sprite sheets in Aseprite JSON or TexturePacker JSON only. No other formats are supported.

**Voice.** Optional. Fallback chain: configured provider (ElevenLabs, OpenAI, GPT-SoVITS, AllTalk) → Kokoro (`kokoro-js`, in-browser, Apache 2.0, about 100 MB one-time download, opt-in) → Web Speech API with presets (`boy`, `girl`, `man`, `woman`, `old`, `robot`; picks a voice by language and name hints, shapes it with pitch and rate; results vary by OS). `voice: none` gives a silent, text-only object. Lip sync maps audio volume to VRM mouth expressions (`aa`, `ih`, `ou`) or to a sprite mouth frame. Large voice weights are never stored in the repo (GitHub 100 MB file limit). GPT-SoVITS runs as a local server described in a recipe.

**Adapters (approved list).**

| Area | Default | Plugins |
|---|---|---|
| LLM | One OpenAI-compatible client (covers most providers) | Anthropic client, Gemini client |
| STT | Web Speech API + Silero VAD (`@ricky0123/vad-web`) | Whisper via Transformers.js |
| TTS | Kokoro → Web Speech | ElevenLabs, OpenAI, GPT-SoVITS, AllTalk |
| Vision | MediaPipe hands (`@mediapipe/tasks-vision`) | Gemini image input |
| Render 3D | `three` + `@pixiv/three-vrm` + `@pixiv/three-vrm-animation` | — |
| Render 2D | PixiJS sprite sheets | — |
| Decider | Local embeddings (Transformers.js) | Jev via Proxy |

Dropped (do not build): Coqui, SpeechT5, RVC, Window.ai, Bakllava, Live2D, Spine.

**Multiple objects.** One folder is one object. Apps show several objects at once. Each object has its own state and rules. Objects can listen to other objects' events through `others.<event>` handlers. Apps load objects by tag.

**Input fallbacks.** A text box is required, because judges may have no microphone. Mouse and keyboard replace the camera when no camera is available.

**Kiro Power (optional).** Shipped in `skeleton/powers/inob`: `plugin.json` (schema `https://agent-plugins.org/schemas/1.0.0/plugin.schema.json`, keywords `inob`, `vrm`, `glb`, `object.yaml`, `persona`, `intelligent object`), `mcp.json` (vrm-inspector MCP), and skills: `new-object`, `wire-brain`, `add-voice`, `draw-to-3d`, `blender-organs`, `blender-export`. Skills are guides plus tool install commands that adapt to the user's hardware. Skills ask before large downloads and use official, pinned sources. The user has Blender available.

**Kiro usage to make visible.** Steering `boundaries.md` (inclusion: always), steering `object-yaml.md` (inclusion: fileMatch, pattern `**/object.yaml`), hooks (PostFileSave on `**/object.yaml` runs `npm run validate:assets`; PostFileSave on `skeleton/packages/inob-core/**` runs vitest once), the vrm-inspector MCP registered in `.kiro/settings/mcp.json`, property-based tests, the Power, and a README "Kiro features used" section that links each file. Experiment: a README table comparing the local decider with Jev (latency and accuracy).

**Testing.** vitest + fast-check property-based tests in `@inob/core`. Commands: `npm test`, `npm run validate:assets`, `npm run build`, `npm run dev:anatomy`, `npm run dev:slasher`.

**Licensing.** Code is MIT. `ASSETS-LICENSE.md` lists every asset source and license. Prefer CC0 assets (Quaternius models, Kenney audio). No vendored third-party source code in recipes or adapters. Standard packages: `three`, `@pixiv/three-vrm`, `@pixiv/three-vrm-animation`, `pixi.js`, `@mediapipe/tasks-vision`, `@huggingface/transformers`, `@ricky0123/vad-web`, `kokoro-js`, `yaml` (or `js-yaml`), `zod`, `vitest`, `fast-check`, `@gltf-transform/core`, `@modelcontextprotocol/sdk`, Vite, TypeScript, Node 22+.

### 11. Walk-through examples

**Example A: a slash on the goblin (fast lane only).**

1. The camera hand tracker (or a mouse drag) produces a `swipe` gesture. The app maps it to event `slash` for the goblin.
2. The Rules_Engine runs `on.slash.do`: `hp` 100 → 90 (clamped to [0,100]), `combo` 0 → 1.
3. Guards run top to bottom. `hp <= 0` is false. `hp <= 40 and phase == calm` is false.
4. Reactions: play action `Hit`, sound `hit`, bark from `hurt` ("Gah!"). All within 16 ms.
5. The runtime broadcasts `others.slash` to other loaded objects (see Requirement 24).

**Example B: five more fast slashes.** After 5 more slashes, `hp` is 40 (90 − 5 × 10). The guard `hp <= 40 and phase == calm` becomes true, sets `phase` to `angry`, plays `Roar`, and sends `ask_ai: "You are now enraged."` to the slow lane. Because clamping happens before guards, a burst of hits can never skip past the clamp or fire the guard on an out-of-range value.

**Example C: the user types "hello there".**

1. Event `text` with payload `{ text: "hello there" }`.
2. The Decider answers `intent` → `greet` (confidence 0.91) and `rude` → `no` (0.95).
3. `ai.mode` is `fallback` and a tier 1 reply matches with confidence ≥ 0.7. The object says "Oi! Who goes there?" and plays `Taunt`. No AI call.

**Example D: the user types "what is your favourite food?".**

1. The Decider answers `intent` → `other`. No tier 1 reply matches.
2. Tier 3: the Prompt_Builder builds a small prompt with the allowed menu. The slow lane streams from the first working brain entry through the Proxy.
3. Stream: `[action:Taunt][face:hap` `py] Mushrooms. Raw. ` `Now go away.`
4. The Stream_Parser emits tag `action:Taunt`, tag `face:happy`, then text. The Response_Validator accepts both tags. The Sentence_Chunker sends "Mushrooms." to TTS at once.
5. If no first token arrives within `ai.timeout_ms` (2500 ms), the runtime cancels the stream and plays a tier 1 default reply or a bark instead.

### 12. Packages and public entry points

| Package (npm name) | Folder | Public entry points (via `exports`) | Runs in |
|---|---|---|---|
| `@inob/core` | `skeleton/packages/inob-core` | `.` (schema, rules, guard parser, decider types, tiers, prompt builder, stream parser, validator, sanitizer, chunker) | Node + browser |
| `@inob/runtime` | `skeleton/packages/inob-runtime` | `.` (runtime, event bus, lanes), `./ui` (app-shell components), `./theme.css` | Browser |
| `@inob/adapters` | `skeleton/packages/inob-adapters` | `./render`, `./decider`, `./stt`, `./tts`, `./vision`, `./llm`, `./vite` (Vite plugin for runtime assets and CSP, Requirement 93) | Browser (LLM clients also Node; `./vite` Node only) |
| `@inob/proxy` | `skeleton/packages/inob-proxy` | `.` (handler), `./lambda`, `./dev-server`, `./client` (browser client for the proxy) | Node (client: browser) |
| `@inob/scan` | `skeleton/tools/inob-scan` | `.` (scan API), `./browser` (`scanSpriteSheet`, `validateObject`, Requirement 96), bin `inob-scan`, bin `inob-validate` | Node (`./browser`: Node + browser) |
| `@inob/vrm-inspector-mcp` | `skeleton/tools/vrm-inspector-mcp` | bin `vrm-inspector-mcp` | Node |

### 13. Root commands

| Command | What it does |
|---|---|
| `npm install` | Installs all workspaces. |
| `npm test` | Runs all vitest suites once (no watch). |
| `npm run validate:assets` | Scans and validates every object folder in the repo. |
| `npm run scan` | Regenerates every `manifest.json`. |
| `npm run build` | Builds all skeleton packages and both projects. |
| `npm run dev:anatomy` | Runs project-1 with Vite + Dev_Proxy. |
| `npm run dev:slasher` | Runs project-2 with Vite + Dev_Proxy. |
| `npm run new:object -- <name> [--dir <objects-dir>]` | Copies the object template into a new folder and validates it. |
| `npm run check:boundaries` | Checks import boundaries and module coverage. |
| `npm run deploy:proxy` | Deploys the Proxy to AWS Lambda with AWS SAM. |
| `npm run check:demo` | Checks that the Hosted_Demo Proxy and both Project URLs respond. |
| `npm run bench:decider` | Runs the Local_Decider vs Jev_Decider benchmark and writes the README table. |
| `npm run bench:perf` | Runs the performance budget benchmarks and writes a markdown report. |

### 14. Assumptions and decisions filled in by this spec

The user's brief left some details open. This spec fills them as follows. A reviewer may change them.

1. **State types:** `number`, `enum`, `set`, and `boolean`. `boolean` was added because the `toggle` op needs it.
2. **Guards are edge-triggered by default.** A guard fires when its condition changes from false to true. `repeat: true` makes a guard fire on every event while true. Without this, `hp <= 0` would replay `Death` on every later hit.
3. **Guard pass:** guards run once, top to bottom, per event. Each fired guard's ops are applied and clamped before the next guard is checked. No second pass.
4. **Clamping happens after every single numeric write**, so state is always in range.
5. **Handlers may be a single entry or a list of entries**, each with an optional `if` guard (for example, `part_click` with `if: "event.part == heart"`).
6. **Identifier resolution in guards:** state variable names, `decide.<question>`, and `event.<field>`. A bare word that matches none of these is a string literal (so `phase == calm` works as in the draft).
7. **Reaction merge:** when one event produces several reactions, the runtime plays the LAST action, ALL sounds, the LAST bark, and the LAST `ask_ai`.
8. **Extra tags:** besides `action` and `face`, the LLM may emit `event` (validated against `ai.events`) and `part` (validated against `ai.parts`, used to highlight a mesh, needed by project-1). Tags may appear anywhere in the stream; each valid tag applies when the sentence after it starts.
9. **`alias` map** lets an object use logical action names (`Hit`) mapped to real clip names (`HitReact`).
10. **`ask_ai`** accepts a string or `{ prompt, fallback: [lines] }`. The fallback lines play when AI is off, slow, or failing.
11. **Tier 1 default reply:** a reply with `when: { default: true }` is the fallback line. If none exists, the runtime uses a bark from `barks.idle`, then a built-in neutral line.
12. **`timeout_ms`** is the time to the first valid text or tag from the AI.
13. **Object-to-object events:** the runtime re-publishes each event an object handled as `others.<event>` to all other objects, plus any custom event listed in a rule's `emit`. `others.*` events are not re-published again. Chain depth is limited to 3.
14. **Speech arbitration:** one object speaks at a time. Priority: reply to user input > `ask_ai` > bark. A bark that cannot be spoken is shown as subtitle only. New user input cancels the current AI stream and speech of the target object (barge-in).
15. **Web Speech lip sync:** browsers do not expose Web Speech audio to Web Audio, so lip sync for Web Speech uses `onboundary` events and a timed mouth pattern instead of volume.
16. **Local decider model:** a small sentence-embedding model (for example `Xenova/all-MiniLM-L6-v2`, quantized, about 23 MB) runs in a Web Worker. A keyword decider answers until the model is ready.
17. **Decide question types in this spec:** `choice` and `yesno` only. Jev types `score`, `noul`, `box` are mapped later if needed. The exact Jev mapping for `yesno` is confirmed from the `@typesafe-ai/sdk` docs during design.
18. **Proxy routes:** `POST /llm` (streamed), `POST /tts`, `POST /decide`, `GET /health`.
19. **SSRF guard:** the hosted Proxy only calls base URLs from server-side presets. Local presets (ollama, lmstudio, llamacpp, koboldcpp, oobabooga) are allowed only in the Dev_Proxy.
20. **Key allowlist:** the Proxy only reads env vars whose names are listed in `INOB_ALLOWED_KEY_NAMES`. This stops a client from asking for `AWS_SECRET_ACCESS_KEY`.
21. **Rate limit store:** in-memory per Lambda instance by default, with a store interface so a DynamoDB store can be added. Lambda reserved concurrency bounds total load.
22. **Deploy tool for the Proxy (confirmed by the user):** an AWS SAM template in `skeleton/packages/inob-proxy`. One Amplify app per project, using monorepo `appRoot`.
26. **Test plan per module:** every public module ships with named unit test files, and the design document lists concrete unit test cases and property-based test cases per module, each property test tagged with the requirement it validates (Requirement 90).
27. **Keyword_Decider location:** the Keyword_Decider lives in Core (it needs no model), and the Local_Decider and Jev_Decider live in Adapters.
28. **Cross-package imports for keyed calls:** Runtime and Adapters reach the Proxy only through `@inob/proxy/client`; the Proxy reuses the Provider_Clients from `@inob/adapters/llm`, which must stay free of browser-only code.
23. **App-shell UI kit:** framework-free Web Components (custom elements) in `@inob/runtime/ui`, so projects can use any UI approach.
24. **Manifest determinism:** no timestamps; sorted keys; source file SHA-256 hashes for stale detection.
25. **Reference_Laptop** for performance budgets: 4-core CPU from 2020 or newer, 8 GB RAM, integrated GPU, Chrome stable.
29. **Gap closure:** every app-spec gap G1–G20 is a skeleton requirement (see "Gap closure" above). Apps drop their interim workarounds once the matching requirement is built.
30. **Two coordinate spaces, one converter.** Stage_Pixels (CSS pixels, origin top-left of `<inob-stage>`) are used by `pick`, `movePart`, `getScreenBounds`, and Slot_Rects for every renderer. Normalized_Stage_Coordinates (0–1 on both axes, same origin) are used by gesture Events and HandFrames. `<inob-stage>` converts between them (Requirement 92). Camera coordinates are mirrored by default so they match a selfie preview.
31. **Claim is a Reaction.** `claim: true` on a fired handler entry adds a `claim` Reaction, so `step` keeps its signature and stays pure. The Runtime skips the Reply_Selector and Tier 3 for a claimed `text` or `voice` Event; the Decider still runs, because guards may read `decide.<question>`.
32. **Core stays pure with delays.** Core never owns a timer. A Delayed_Entry makes `step` return a `schedule` Reaction; the Runtime scheduler later delivers the built-in Event `after` back to the Object, and `step` applies the deferred entry. Per-state timer intervals are computed by a pure Core function that the Runtime calls after each `step`.
33. **Fan-out default unchanged.** Handled Events are still re-published as `others.<event>` (Requirement 24). An Object opts out per Event name with the `fanout.skip` list. The internal Events `after`, `pause`, and `resume` are never re-published.
34. **Pause semantics:** `runtime.pause()` freezes timers, Delayed_Entries, animation, and speech, and holds incoming Events (at most 32 per Object) until `resume()`. The Runtime pauses automatically while the page is hidden, unless the app turns this off.
35. **Gemini image input is for User_Images only.** The plugin never receives camera frames, video elements, or `MediaStream` objects. Each image needs explicit consent before it is sent. Camera frames and HandFrames never leave the browser.
36. **Runtime assets:** WASM, worklet, and worker files that ship inside npm packages are copied into the build by `@inob/adapters/vite`. Large model files (Local_Decider, Whisper, Kokoro) load from pinned remote URLs listed in the Runtime_Asset_List, because they are too large for the repository. Apps may self-host any asset by changing its URL.
37. **Browser validation reuses the validator.** `@inob/scan/browser` runs the same cross-reference check module as the Asset_Validator; that module uses no Node built-ins, and the Node CLI adds file-system and security checks around it.

### 15. Out of scope

- The apps in `/project-1` and `/project-2` (separate specs). This spec only requires that they can use every skeleton module.
- Live2D, Spine, Coqui, SpeechT5, RVC, Window.ai, Bakllava.
- User accounts, login, payments, server-side storage of conversations.
- Users entering their own API keys in the browser.
- Persisting object state across page reloads.
- Training or fine-tuning voices or models (recipes only describe running existing tools).
- Hosting GPT-SoVITS, AllTalk, or Ollama in the cloud.

### 16. Suggested build order (for the later tasks phase)

Each phase ends with a test gate that must pass before the next phase starts.

1. Workspace setup, boundaries check, `@inob/core` schema + guard parser + rules engine + PBT.
2. Sanitizer, stream parser, response validator, prompt builder, tiers, chunker + PBT.
3. `@inob/scan`, `validate:assets`, procedural action listing, object template, MCP server.
4. `@inob/adapters` render (GLB, VRM, sprite, procedural), `@inob/runtime` event bus and lanes.
5. `@inob/proxy` (handler, providers, limits, dev server, Lambda, SAM), deciders.
6. STT/VAD, TTS chain, lip sync, vision, pointer fallback.
7. App-shell UI kit and theme.
8. Kiro config (steering, hooks, MCP registration), Power + skills, recipes, README, licenses, deploy.

Gap-closure work fits into these phases: Core schema and rules additions (claim, Delayed_Entries, emit payloads, fan-out, per-state timers) in phases 1–2; GLB mouth scanning, VRM Parts, and `@inob/scan/browser` in phase 3; Render_Adapter additions, Stage presentation and geometry, Bus_Channels, speech lifecycle, pause/resume, and in-memory Objects in phase 4; the Camera_Pipeline, Pointer_Fallback additions, and the User_Image rules in phase 6; Chat_Box targets, captions, and App_Settings in phase 7; the Vite plugin and root vitest projects in phase 8 (root vitest projects may land in phase 1).

### 17. Requirement index

| Group | Requirements |
|---|---|
| Repository and boundaries | 1–3 |
| Object format and schema | 4–12 |
| Manifest scanning and procedural listing | 13–17 |
| Validation CLI | 18–19 |
| Rules engine | 20–24 |
| Decider | 25–28 |
| Reply tiers | 29–30 |
| Prompt builder | 31 |
| Streaming parser and response validation | 32–33 |
| Sanitizer | 34 |
| Runtime lanes and event bus | 35–39 |
| Rendering adapters and procedural actions | 40–44 |
| STT and VAD | 45 |
| TTS and lip sync | 46–50 |
| Vision adapter and pointer fallback | 51–53 |
| Proxy and providers | 54–59 |
| Security and privacy | 60–62 |
| Hosting and deploy | 63–65 |
| MCP server | 66–67 |
| Kiro Power and skills | 68–70 |
| Recipes | 71 |
| Templates | 72 |
| App-shell UI kit | 73–79 |
| Kiro config | 80–82 |
| Testing and PBT | 83–85, 90 |
| Docs and licensing | 86–88 |
| Performance budgets | 89 |
| Stage presentation and geometry (gap closure) | 91–92 |
| Runtime assets, Vite plugin, and CSP (gap closure) | 93 |
| Camera pipeline (gap closure) | 94 |
| In-memory Objects and browser validation (gap closure) | 95–96 |
| Pause, resume, and delayed entries (gap closure) | 97–98 |

## Glossary

- **inob**: The project name, short for Intelligent Objects.
- **Repository**: The whole `inob/` git repository.
- **Skeleton**: All code and files under `/skeleton`. The reusable foundation.
- **Project**: One of the two apps, `/project-1` (spec `dr-bonez-anatomy-tutor`) or `/project-2` (spec `slash-a-fiend-camera-slasher`).
- **Public_Module**: A Skeleton source module reachable from an entry in a package's `exports` field or `bin` field.
- **Module_Test_File**: A vitest file named after the Public_Module it tests, at `<package>/test/<module>.test.ts` for unit tests and `<package>/test/<module>.property.test.ts` for property-based tests.
- **Design_Document**: The file `.kiro/specs/inob-skeleton/design.md`.
- **Workspace_Root**: The root `package.json` that defines npm workspaces for skeleton packages, skeleton tools, and both Projects.
- **Core**: The `@inob/core` package. Pure TypeScript with no browser, DOM, or three.js imports.
- **Runtime**: The `@inob/runtime` package. Runs objects in the browser.
- **Adapters**: The `@inob/adapters` package. Pluggable render, decider, STT, TTS, vision, and LLM implementations.
- **Proxy**: The `@inob/proxy` request handler deployed to AWS Lambda. Holds all API keys.
- **Dev_Proxy**: A local Node HTTP server that runs the same Proxy handler for local development.
- **Proxy_Client**: The browser module in `@inob/proxy/client` that calls the Proxy.
- **Scanner**: The `@inob/scan` tool that reads model files and writes `manifest.json`.
- **Asset_Validator**: The `validate:assets` CLI (`inob-validate`) that checks object folders.
- **MCP_Server**: The `vrm-inspector-mcp` local stdio MCP server.
- **Inob_Power**: The optional Kiro Power in `skeleton/powers/inob`.
- **Skill**: One guide inside the Inob_Power `skills/` folder.
- **Recipe**: One markdown guide in `skeleton/recipes`.
- **Object**: One AI character, defined by one Object_Folder.
- **Object_Folder**: A folder containing `object.yaml`, a model, optional extras, and `manifest.json`.
- **Object_Yaml**: The `object.yaml` file of an Object_Folder.
- **Schema**: The zod schema in Core that defines valid Object_Yaml content.
- **Object_Config**: The typed object produced by parsing and validating an Object_Yaml.
- **Manifest**: The generated `manifest.json` that lists what a model can do.
- **Action**: A named motion an Object can play: a glTF clip, a `.vrma` clip, a sprite tag, or a Procedural_Action.
- **Expression**: A named facial expression (VRM expression or glTF morph target).
- **Part**: A named mesh or node of a 3D model that can be clicked or highlighted.
- **Sprite_Tag**: A named frame range in a 2D sprite sheet.
- **Procedural_Action**: A built-in code-driven Action: `lunge`, `shake`, `hop`, `spin`, `squash`, `idle-bob`.
- **Idle_Action**: The Action an Object returns to after a one-shot Action and uses when an AI tag is invalid.
- **Persona**: The character description text sent to the LLM.
- **Brain**: The ordered list of Brain_Entries in an Object_Yaml.
- **Brain_Entry**: One LLM choice: provider, model, optional key env var name, optional preset.
- **Key_Name**: The NAME of an environment variable that holds a secret. Never the secret value.
- **Provider_Preset**: A named base URL and protocol for an LLM provider.
- **Provider_Client**: Hand-written code that speaks one LLM protocol: OpenAI-compatible, Anthropic, or Gemini.
- **Brain_Chain**: The Proxy logic that tries Brain_Entries in order until one works.
- **Decider**: The pluggable component that answers `choice` and `yesno` questions about user input.
- **Local_Decider**: The Decider that uses an in-browser embedding model via Transformers.js.
- **Keyword_Decider**: The Decider that matches keywords and examples; used while the Local_Decider loads.
- **Jev_Decider**: The optional Decider that calls TypeSafe AI Jev through the Proxy.
- **Decision**: The answer to one decide question: a label and a Confidence.
- **Confidence**: A number from 0 to 1 that says how sure a Decider is.
- **Reply_Tier**: One of three reply sources: Tier 1 (hardcoded replies), Tier 2 (barks), Tier 3 (AI stream).
- **Reply_Selector**: The Core function that picks the Reply_Tier for an input.
- **Bark**: A short instant line defined in `barks`.
- **Rules_Engine**: The Core component that applies Ops and Guards to Object state. The only writer of state.
- **Guard_Parser**: The hand-written parser for guard expressions.
- **Guard**: An entry in `when`, or an `if` on a handler, holding a guard expression.
- **Op**: One declarative state change: `set`, `inc`, `dec`, `add`, `remove`, `toggle`.
- **State_Var**: One variable declared in `state`.
- **Event**: A typed message that something happened: text, voice, click, part_click, gesture, timer, app event, AI event, or `others.<event>`.
- **Event_Bus**: The Runtime component that routes Events to Objects.
- **Bus_Channel**: A named stream on the Event_Bus that apps subscribe to: `reaction`, `state`, `decision`, `tier`, `error`, `speech`, `gesture`, `hand_frame`, `objects`, `settings`, or `lifecycle`.
- **Utterance**: One spoken or displayed reply, `ask_ai` reply, or bark of one Object, made of one or more sentences and identified by an `utterance_id`.
- **Reaction**: An output of the Rules_Engine: play action, play sound, say bark, ask AI, emit event, schedule a Delayed_Entry, or claim the input Event.
- **Claim**: The `claim` Reaction produced by a fired handler entry with `claim: true`. A claimed `text` or `voice` Event skips the Reply_Selector and Tier 3.
- **Reply_Hook**: The optional app function `onBeforeReply(objectId, event, decisions)` that the Runtime calls before the Reply_Selector and that returns `"continue"` or `"handled"`.
- **Delayed_Entry**: A handler entry or Guard with an `after_ms` field. Its effects apply `after_ms` milliseconds after it fires.
- **Scheduler**: The Runtime component that owns every timer and Delayed_Entry delay and delivers the resulting Events. Core contains no timers.
- **Emit_Entry**: One entry of an `emit` list: an Event name, or `{ name, payload }`.
- **Fanout**: The Runtime re-publishing of a handled Event as `others.<event>` to the other loaded Objects (Requirement 24).
- **Fast_Lane**: The Runtime path that applies Reactions with no network.
- **Slow_Lane**: The Runtime path that streams the AI reply and speaks it.
- **Prompt_Builder**: The Core function that builds LLM messages from Persona, menu, state, and input.
- **Menu**: The allowed Actions, Expressions, Parts, and AI events sent in the prompt.
- **Tag**: A bracket token in LLM output, such as `[action:Point]`.
- **Stream_Parser**: The Core streaming parser that splits LLM chunks into Tags and text.
- **Response_Validator**: The Core component that checks Tags against the Menu.
- **Sanitizer**: The Core component that makes Display_Text and Speech_Text.
- **Display_Text**: Text shown on screen. Simple formatting kept.
- **Speech_Text**: Text sent to TTS. No markdown, emoji, URLs, Tags, code, or the characters `*`, `#`, `[`, `]`, backtick.
- **Sentence_Chunker**: The Core component that splits streamed text into sentences for TTS.
- **Speech_Arbiter**: The Runtime component that decides which Object speaks and when.
- **Render_Adapter**: The interface every renderer implements.
- **VRM_Renderer**: The Render_Adapter for `.vrm` models.
- **GLB_Renderer**: The Render_Adapter for `.glb` models.
- **Sprite_Renderer**: The Render_Adapter for 2D sprite sheets (PixiJS).
- **Procedural_Animator**: The Adapters code that plays Procedural_Actions.
- **STT_Adapter**: The speech-to-text interface and its implementations.
- **VAD**: Voice activity detection with Silero VAD (`@ricky0123/vad-web`).
- **TTS_Adapter**: The text-to-speech interface and its implementations.
- **Voice_Chain**: The ordered TTS fallback: configured provider → Kokoro → Web Speech.
- **Voice_Preset**: One of `boy`, `girl`, `man`, `woman`, `old`, `robot`.
- **Lip_Sync**: The component that moves the mouth while speech plays.
- **Vision_Adapter**: The camera input interface; default MediaPipe hands.
- **Gesture_Detector**: The component that turns hand landmarks into gesture Events.
- **Pointer_Fallback**: Mouse, touch, and keyboard input that produces the same gesture Events.
- **Camera_Pipeline**: The Runtime-managed pipeline that owns the camera stream, runs the Vision_Adapter and Gesture_Detector, and publishes HandFrames and gesture Events on Bus_Channels.
- **HandFrame**: One frame of hand tracking: a timestamp and, per detected hand, its handedness, score, and 21 landmarks in Normalized_Stage_Coordinates.
- **Keyboard_Anchor**: The point, in Normalized_Stage_Coordinates, where keyboard swipes start. Defaults to the Stage center.
- **Stage_Pixels**: Coordinates in CSS pixels relative to the top-left corner of the `<inob-stage>` element.
- **Normalized_Stage_Coordinates**: Coordinates from 0 to 1 on each axis relative to the `<inob-stage>` element, origin top-left.
- **Slot_Rect**: The rectangle `{ x, y, w, h }` in Stage_Pixels of one Stage slot.
- **Screen_Bounds**: The rectangle `{ x, y, w, h }` in Stage_Pixels that encloses an Object's rendered pixels in the current frame.
- **Lighting_Preset**: A named Stage lighting setup: `studio`, `candle`, or `moonlight`.
- **User_Image**: An image the user chose to submit: a picked or dropped file, or a drawing canvas the user submitted. Never a camera frame.
- **Rate_Limiter**: The Proxy component that limits requests per IP and per day.
- **App_Shell**: The reusable UI kit in `@inob/runtime/ui`.
- **Object_Loader**: The App_Shell function that loads Object_Folders by tag.
- **Stage**: The App_Shell element that hosts renderers for several Objects.
- **Chat_Box**: The App_Shell text box with send and mic buttons.
- **Subtitle_View**: The App_Shell element that shows Display_Text.
- **Settings_Panel**: The App_Shell panel for voice, AI mode, downloads, mic, and camera.
- **Settings_Store**: The Runtime store behind the Settings_Panel, persisted in `localStorage` under `inob.settings.v1`.
- **App_Setting**: A setting defined by an app through the Settings_Store extension API, stored under the app's namespace.
- **Captions**: The on/off setting that shows or hides visual subtitle text.
- **In_Memory_Object**: An Object loaded from in-memory file contents with `addObjectFromFiles` instead of from a folder URL.
- **Browser_Scan**: The `@inob/scan/browser` subpath that scans sprite sheets and validates Objects with no Node built-ins.
- **Runtime_Asset_List**: The documented list of every WASM, worker, worklet, and model file the Adapters load at runtime, with source, pinned version, size, and license.
- **Asset_Plugin**: The Vite plugin exported by `@inob/adapters/vite` that copies and serves runtime assets and emits the CSP.
- **Loading_Screen**: The App_Shell screen that shows load progress.
- **Theme_Tokens**: CSS custom properties for the Halloween theme.
- **Source_Badge**: The App_Shell indicator that shows which Reply_Tier and provider produced a reply.
- **Object_Template**: The starter Object_Folder in `skeleton/templates/object-template`.
- **Scaffold_Command**: The `npm run new:object` command.
- **Boundary_Check**: The `npm run check:boundaries` script.
- **Test_Suite**: All vitest test files in the Repository.
- **Build**: The `npm run build` command and its outputs.
- **Kiro_Config**: Files under `.kiro/steering`, `.kiro/hooks`, and `.kiro/settings`.
- **README**: The root `README.md`.
- **Hosted_Demo**: The public deployment on AWS Amplify plus the Lambda Proxy.
- **Reference_Laptop**: A 4-core CPU from 2020 or newer, 8 GB RAM, integrated GPU, current Chrome stable.

## Requirements

### Requirement 1: Monorepo layout and npm workspaces

**User Story:** As a hackathon judge, I want the skeleton and the two apps in clearly separate folders, so that I can see one foundation and two distinct applications.

#### Acceptance Criteria

1. THE Repository SHALL contain the top-level folders `/skeleton`, `/project-1`, `/project-2`, and `/.kiro`, laid out as in Introduction section 6.
2. THE Workspace_Root SHALL declare npm workspaces for `skeleton/packages/*`, `skeleton/tools/*`, `project-1`, and `project-2`.
3. THE Skeleton SHALL publish its packages under the names `@inob/core`, `@inob/runtime`, `@inob/adapters`, `@inob/proxy`, `@inob/scan`, and `@inob/vrm-inspector-mcp`.
4. THE Workspace_Root SHALL define the root commands `test`, `validate:assets`, `scan`, `build`, `dev:anatomy`, `dev:slasher`, `new:object`, `check:boundaries`, `deploy:proxy`, `check:demo`, `bench:decider`, and `bench:perf`.
5. THE Workspace_Root SHALL require Node.js version 22 or newer through the `engines` field.
6. THE Repository SHALL keep the `.kiro` folder under version control and SHALL list `.env`, `node_modules`, build output folders, and model cache folders in `.gitignore`.
7. THE Skeleton SHALL be written in TypeScript with `strict` mode enabled in every package `tsconfig.json`.

### Requirement 2: Package boundaries

**User Story:** As a maintainer, I want strict import boundaries, so that the skeleton stays reusable and the projects cannot depend on internals.

#### Acceptance Criteria

1. THE Skeleton SHALL contain zero imports that resolve to files inside `/project-1` or `/project-2`.
2. THE Projects SHALL import Skeleton code only through package names and subpaths listed in each package's `exports` field.
3. THE Core SHALL contain zero imports of browser globals, DOM types, `three`, `pixi.js`, or any package from `@inob/runtime` or `@inob/adapters`.
4. THE Core SHALL compile with a `tsconfig.json` whose `lib` setting excludes `DOM`.
5. WHEN `npm run check:boundaries` runs, THE Boundary_Check SHALL scan all TypeScript and JavaScript source files and report each import that breaks criteria 1, 2, or 3 with file path and line number.
6. IF the Boundary_Check finds one or more violations, THEN THE Boundary_Check SHALL exit with a non-zero exit code.
7. THE Skeleton packages SHALL depend on each other only through these edges: Runtime may import Core, Adapters, and `@inob/proxy/client`; Adapters may import Core and `@inob/proxy/client`; Proxy may import Core and `@inob/adapters/llm`; Scanner may import Core; MCP_Server may import Scanner and Core.
8. THE `@inob/proxy/client` subpath SHALL contain zero imports of Proxy server code, Node built-in modules, or env var readers.
9. THE `@inob/adapters/llm` subpath SHALL contain zero imports of browser globals or DOM types, so the Proxy can run the Provider_Clients in Node.
10. IF an import between Skeleton packages is not one of the edges in criterion 7, THEN THE Boundary_Check SHALL report the import with file path and line number and exit with a non-zero exit code.
11. THE `@inob/scan/browser` subpath SHALL contain zero imports of Node built-in modules, `@gltf-transform/core` Node I/O, or env var readers, and THE Boundary_Check SHALL report each such import with file path and line number.
12. THE Boundary_Check SHALL report each import of `@inob/adapters/vite` from a file that is not a Vite or build configuration file, because the Asset_Plugin runs only in Node.

### Requirement 3: Every project uses every skeleton module

**User Story:** As a hackathon judge, I want proof that both apps use the whole skeleton, so that I can trust the versatility claim.

#### Acceptance Criteria

1. WHEN `npm run check:boundaries` runs, THE Boundary_Check SHALL verify that each Project's `package.json` lists `@inob/core`, `@inob/runtime`, `@inob/adapters`, `@inob/proxy`, and `@inob/scan` as dependencies.
2. WHEN `npm run check:boundaries` runs, THE Boundary_Check SHALL verify that each Project's source imports at least one export from `@inob/core`, `@inob/runtime`, `@inob/adapters`, and `@inob/proxy`.
3. WHEN `npm run check:boundaries` runs, THE Boundary_Check SHALL verify that each Project defines a `validate:assets` script that runs the Asset_Validator on that Project's objects folder.
4. IF a Project fails criterion 1, 2, or 3, THEN THE Boundary_Check SHALL print the Project name and the missing module and exit with a non-zero exit code.
5. WHILE `/project-1` or `/project-2` contains no `package.json`, THE Boundary_Check SHALL skip the coverage check for that Project and print a warning, so the skeleton can be built before the Projects exist.

### Requirement 4: Object folder structure

**User Story:** As an object author, I want one folder per object, so that I can drop in a model and a YAML file and get a working character.

#### Acceptance Criteria

1. THE Object_Loader SHALL treat each folder that contains an `object.yaml` file as one Object_Folder.
2. THE Schema SHALL accept exactly one model per Object_Folder, given by the `model` field, with file extension `.glb`, `.vrm`, or `.json`.
3. WHERE the `model` field points to a `.json` file, THE Scanner SHALL read that file as Aseprite JSON or TexturePacker JSON and SHALL load the sprite image named in its `meta.image` field.
4. WHERE an Object_Folder contains an `animations/` folder, THE Scanner SHALL read every `.vrma` file inside that folder as an Action for a VRM model.
5. WHERE an Object_Folder contains a `sounds/` folder, THE Asset_Validator SHALL accept `.ogg` and `.mp3` files referenced by the `sounds` map.
6. WHERE an Object_Folder contains a `voice/` folder, THE Asset_Validator SHALL require both `voice/ref.wav` and `voice/ref.txt` to be present together.
7. THE Scanner SHALL write `manifest.json` into the Object_Folder, and THE Scanner SHALL be the only writer of `manifest.json`.
8. IF the `model` field has a file extension other than `.glb`, `.vrm`, or `.json`, THEN THE Asset_Validator SHALL report an error that names the field and lists the three accepted extensions.

### Requirement 5: object.yaml identity, persona, tags, and model fields

**User Story:** As an object author, I want simple identity fields, so that each object has a name, a personality, and tags that apps can search.

#### Acceptance Criteria

1. THE Schema SHALL require the fields `name` (non-empty string, at most 80 characters), `model` (relative path), and `persona`.
2. THE Schema SHALL accept an optional `id` field matching `^[a-z0-9][a-z0-9-]{0,63}$`, and THE Object_Loader SHALL use the Object_Folder name as the id when `id` is absent.
3. WHERE `persona` ends in `.md` or `.txt` and contains no line break, THE Object_Loader SHALL read the Persona from that relative file path.
4. WHERE `persona` is any other string, THE Object_Loader SHALL use the string itself as the Persona.
5. THE Schema SHALL accept an optional `tags` field holding a list of strings matching `^[a-z0-9][a-z0-9-]{0,31}$`.
6. THE Schema SHALL accept an optional `idle_action` field naming an Action or alias.
7. THE Schema SHALL accept an optional `alias` map from a logical Action name to a Manifest Action name.
8. THE Schema SHALL accept an optional boolean `procedural` field that defaults to `false`.
9. IF a relative path in any Object_Yaml field resolves to a location outside its Object_Folder, THEN THE Asset_Validator SHALL report an error for that field.

### Requirement 6: object.yaml brain and ai blocks

**User Story:** As an object author, I want to list several LLMs and limit what the AI may choose, so that the object keeps working and stays inside its model's abilities.

#### Acceptance Criteria

1. THE Schema SHALL accept an optional `brain` list where each Brain_Entry has `provider` (one of the Provider_Preset names in Requirement 55), `model` (non-empty string), and optional `key`, `base_url_env`, `temperature`, and `max_tokens` fields.
2. THE Schema SHALL require every `key` value to match the Key_Name pattern `^[A-Z][A-Z0-9_]{1,63}$`.
3. WHERE a Brain_Entry uses a local provider (`ollama`, `lmstudio`, `llamacpp`, `koboldcpp`, `oobabooga`), THE Schema SHALL accept the Brain_Entry without a `key` field.
4. THE Schema SHALL accept an optional `ai` block with `mode` (`off`, `fallback`, or `always`; default `fallback`), `timeout_ms` (integer 500 to 15000; default 2500), `min_confidence` (number 0 to 1; default 0.7), `actions`, `expressions`, `parts`, `events` (lists of strings; default empty), `default_action` (string), `max_tokens` (integer 16 to 1024; default 150), and `history` (integer 0 to 20; default 6).
5. WHERE the `ai` block is absent, THE Object_Loader SHALL use `mode: off` when `brain` is absent and `mode: fallback` when `brain` is present.
6. IF `ai.mode` is `fallback` or `always` and `brain` is absent or empty, THEN THE Asset_Validator SHALL report an error naming the `ai.mode` field.
7. IF a Brain_Entry uses a provider that is not a local provider and has no `key` field, THEN THE Asset_Validator SHALL report an error naming the Brain_Entry index and the `key` field.

### Requirement 7: object.yaml voice block

**User Story:** As an object author, I want an optional voice block with a safe default, so that objects can talk with a good voice, a free voice, or no voice.

#### Acceptance Criteria

1. THE Schema SHALL accept `voice` as an omitted field, the string `none`, or an object block.
2. WHERE `voice` is omitted, THE Runtime SHALL build the Voice_Chain of Requirement 46 with no configured provider and SHALL use the Voice_Preset `man` and language `en-US` for the Web Speech TTS_Adapter.
3. WHERE `voice` is `none`, THE Runtime SHALL show replies as Display_Text only and SHALL skip all TTS calls for that Object.
4. THE Schema SHALL accept in the voice block: `provider` (`elevenlabs`, `openai`, `gpt-sovits`, `alltalk`, `kokoro`, or `webspeech`), `key` (Key_Name), `voice_id` (string), `url_env` (Key_Name holding a local server URL), `kokoro_voice` (string), and `fallback`.
5. THE Schema SHALL accept in `voice.fallback`: `preset` (a Voice_Preset), `pitch` (number 0 to 2), `rate` (number 0.1 to 10), `lang` (BCP 47 language tag), and `name_hint` (string).
6. IF `voice.provider` is `elevenlabs` or `openai` and `voice.key` is absent, THEN THE Asset_Validator SHALL report an error naming the `voice.key` field.
7. IF `voice.provider` is `gpt-sovits` and the Object_Folder lacks `voice/ref.wav` or `voice/ref.txt`, THEN THE Asset_Validator SHALL report an error naming the missing file.

### Requirement 8: object.yaml decider and decide blocks

**User Story:** As an object author, I want to ask simple named questions about what the user said, so that hardcoded replies can match without calling an LLM.

#### Acceptance Criteria

1. THE Schema SHALL accept an optional `decider` field with value `local` or `jev`, defaulting to `local`.
2. THE Schema SHALL accept an optional `decide` map from a question name (matching `^[a-z][a-z0-9_]{0,31}$`) to a question.
3. THE Schema SHALL accept a `choice` question as `{ choice: [label, ...], examples?: { label: [string, ...] } }` with 2 to 16 unique labels.
4. THE Schema SHALL accept a `yesno` question as `{ yesno: statement, examples?: { yes: [string, ...], no: [string, ...] } }`, where the Decision label is `yes` or `no`.
5. IF an `examples` key in a `choice` question is not one of that question's labels, THEN THE Asset_Validator SHALL report an error naming the unknown label.
6. WHERE `decider` is `jev`, THE Asset_Validator SHALL report a warning that Jev requires a Proxy with a Jev key configured.

### Requirement 9: object.yaml replies, barks, and sounds

**User Story:** As an object author, I want hardcoded replies, short barks, and sound effects, so that my object can answer common inputs instantly and react without AI.

#### Acceptance Criteria

1. THE Schema SHALL accept an optional `replies` list where each reply has `when` (a map of question name to label, or `{ default: true }`), `say` (a list of 1 to 20 strings), and optional `action`, `face`, `sound`, and `emit` fields.
2. THE Schema SHALL accept an optional `barks` map from a bark name to a list of 1 to 50 strings, each at most 120 characters.
3. THE Schema SHALL accept an optional `sounds` map from a sound name to a relative path ending in `.ogg` or `.mp3`.
4. IF a reply's `when` map references a question name that is not in `decide`, or a label that is not valid for that question, THEN THE Asset_Validator SHALL report an error naming the reply index and the bad key.
5. IF any `bark` reference in `replies`, `on`, or `when` names a bark that is not in `barks`, THEN THE Asset_Validator SHALL report an error naming the reference location and the missing bark name.
6. IF any `sound` reference names a sound that is not in `sounds`, or a `sounds` path points to a missing file, THEN THE Asset_Validator SHALL report an error naming the sound.
7. WHEN the Runtime picks a line from a `say` list or a bark list, THE Runtime SHALL pick with a seeded random generator and SHALL avoid repeating the previous line from the same list when the list has 2 or more lines.

### Requirement 10: object.yaml state block

**User Story:** As an object author, I want typed state variables with limits, so that HP, combo, and phase stay valid.

#### Acceptance Criteria

1. THE Schema SHALL accept an optional `state` map from a State_Var name (matching `^[a-z][a-z0-9_]{0,31}$`) to a State_Var definition.
2. THE Schema SHALL accept a `number` State_Var with required `min`, `max`, and `start`, where `min` ≤ `start` ≤ `max`.
3. THE Schema SHALL accept an `enum` State_Var with a required `values` list of 1 to 32 unique strings and a `start` value from that list.
4. THE Schema SHALL accept a `set` State_Var with an optional `start` list of unique strings (default empty) and an optional `max_size` integer (default 64).
5. THE Schema SHALL accept a `boolean` State_Var with a required boolean `start`.
6. IF a State_Var name equals a reserved word (`and`, `or`, `not`, `in`, `true`, `false`, `event`, `decide`, `others`), THEN THE Asset_Validator SHALL report an error naming the State_Var.
7. IF a `number` State_Var has `min` greater than `max` or `start` outside `[min, max]`, THEN THE Asset_Validator SHALL report an error naming the State_Var.

### Requirement 11: object.yaml timers, on, and when blocks

**User Story:** As an object author, I want event handlers and guards in plain YAML, so that I can define behavior without writing code.

#### Acceptance Criteria

1. THE Schema SHALL accept an optional `timers` map from a timer name to `{ every_ms: integer 250 to 600000 }`, and THE Runtime SHALL emit Event `timer.<name>` for that Object at that interval.
2. THE Schema SHALL accept an optional `on` map from an Event name to a handler entry or a list of handler entries.
3. THE Schema SHALL accept in each handler entry an optional `if` guard expression, an optional `do` list of Ops, an optional `play` block, an optional `ask_ai` field, and an optional `emit` list of event names.
4. THE Schema SHALL accept a `play` block with optional `action`, `face`, `sound`, `bark`, `part`, and `hold` (boolean) fields.
5. THE Schema SHALL accept `ask_ai` as a string or as `{ prompt: string, fallback?: [string, ...] }`.
6. THE Schema SHALL accept an optional `when` list where each Guard has a required `if` guard expression, optional `do`, `play`, `ask_ai`, `emit`, and an optional boolean `repeat` (default `false`).
7. THE Schema SHALL accept these Op forms: `{ set: var, to: value }`, `{ inc: var, by?: number | event.<field> }`, `{ dec: var, by?: number | event.<field> }`, `{ add: var, value: value }`, `{ remove: var, value: value }`, and `{ toggle: var }`, where `by` defaults to 1.
8. THE Schema SHALL accept an Op `to` or `value` field as a literal or as a reference of the form `event.<field>`.
9. THE Schema SHALL accept Event names matching `^(others\.)?[a-z][a-z0-9_.]{0,63}$`, including the built-in names `start`, `text`, `voice`, `click`, `part_click`, `gesture`, `pause`, `resume`, and `timer.<name>`.
10. THE Schema SHALL accept an optional boolean `claim` field (default `false`) in each handler entry of `on.text` and `on.voice`, and IF `claim` appears in a handler entry for any other Event name, THEN THE Asset_Validator SHALL report a warning naming the handler entry.
11. THE Schema SHALL accept an optional `after_ms` field (integer 50 to 600000) in each handler entry and each Guard, which makes the entry a Delayed_Entry (Requirement 98), and an optional boolean `restart` field (default `false`) and an optional `cancel_if` guard expression in each Delayed_Entry.
12. THE Schema SHALL accept in each timer an optional `by_state` block `{ var: <State_Var name>, every_ms: { <value>: integer 0 or 250 to 600000 } }`, where the State_Var has type `enum` or `boolean`, each key is one of that State_Var's values, and `0` stops the timer while the State_Var holds that value.
13. THE Schema SHALL accept each `emit` list item as an Emit_Entry: an Event name, or `{ name: <Event name>, payload: { <field>: <value> } }` with 1 to 16 fields, where each field name matches `^[a-z][a-z0-9_]{0,31}$`, each value is a number, string (at most 120 characters), boolean, State_Var name reference of the form `state.<var>`, or reference of the form `event.<field>`, and the field names `source_id` and `depth` are rejected.
14. THE Schema SHALL accept an optional top-level `fanout` block `{ skip: [pattern, ...] }`, where each pattern is an exact Event name or a prefix pattern ending in `.*` (for example `timer.*`).
15. IF an Object_Yaml defines a handler for the reserved Event name `after`, THEN THE Asset_Validator SHALL report an error stating that `after` is reserved for Delayed_Entries.

### Requirement 12: object.yaml parsing, errors, and round trip

**User Story:** As an object author, I want clear errors with line numbers and a lossless parser, so that I can fix mistakes fast and tools can rewrite files safely.

#### Acceptance Criteria

1. WHEN a valid Object_Yaml text is given, THE Core SHALL parse the text into an Object_Config with all defaults applied.
2. IF an Object_Yaml text is not valid YAML or fails the Schema, THEN THE Core SHALL return a list of errors, each with field path, line number, column number, and a plain-language message, and SHALL return no Object_Config.
3. IF an Object_Yaml text contains YAML anchors, aliases, or custom tags, THEN THE Core SHALL reject the text with an error naming the unsupported feature.
4. IF an Object_Yaml text is larger than 256 KB, THEN THE Core SHALL reject the text with a size error.
5. THE Core SHALL provide a serializer that turns an Object_Config into valid Object_Yaml text.
6. THE Core SHALL produce, for every valid Object_Config, an equal Object_Config after serialize then parse (round-trip property).
7. THE Core SHALL publish a JSON Schema file generated from the Schema, so editors can offer completion for `object.yaml`.

### Requirement 13: Scanning GLB models

**User Story:** As an object author, I want the scanner to list what my GLB can do, so that rules and the AI only use real clips, parts, and morph targets.

#### Acceptance Criteria

1. WHEN the Scanner reads a `.glb` file, THE Scanner SHALL use `@gltf-transform/core` to read the file and SHALL run without `three` or a browser.
2. WHEN the Scanner reads a `.glb` file, THE Scanner SHALL list every animation clip as an Action with `name`, `source: clip`, and `duration_ms`.
3. WHEN the Scanner reads a `.glb` file, THE Scanner SHALL list every named mesh and every named node that holds a mesh as a Part with `name` and `kind` (`mesh` or `node`).
4. WHEN the Scanner reads a `.glb` file, THE Scanner SHALL list every morph target name found in mesh `extras.targetNames` as an Expression.
5. IF a `.glb` file has two clips or two Parts with the same name, THEN THE Scanner SHALL keep the first, record a warning in the Manifest, and name the duplicate.
6. IF a `.glb` file cannot be read, THEN THE Scanner SHALL report an error with the file path and the reader's message and SHALL leave any existing `manifest.json` unchanged.
7. WHEN the Scanner reads a `.glb` file whose morph targets include any of the names `aa`, `ih`, or `ou`, THE Scanner SHALL record in the Manifest `mouth` field which of those three names exist and the mesh names that hold them, for use by Lip_Sync.

### Requirement 14: Scanning VRM models and VRMA clips

**User Story:** As an object author, I want VRM expressions and bones in the manifest, so that faces, mouth shapes, and .vrma clips are known before runtime.

#### Acceptance Criteria

1. WHEN the Scanner reads a `.vrm` file, THE Scanner SHALL read the `VRMC_vrm` extension (VRM 1.0) and the `VRM` extension (VRM 0.x).
2. WHEN the Scanner reads a `.vrm` file, THE Scanner SHALL list every preset and custom expression as an Expression, using VRM 1.0 names (`happy`, `angry`, `sad`, `relaxed`, `surprised`, `aa`, `ih`, `ou`, `ee`, `oh`, `blink`, and others) and mapping VRM 0.x preset names to VRM 1.0 names.
3. WHEN the Scanner reads a `.vrm` file, THE Scanner SHALL list the humanoid bone names present in the model.
4. WHEN the Scanner reads a `.vrm` file, THE Scanner SHALL record in the Manifest which of the mouth Expressions `aa`, `ih`, and `ou` exist, for use by Lip_Sync.
5. WHEN the Scanner finds `.vrma` files in `animations/`, THE Scanner SHALL list each file as an Action with `source: vrma`, the file name without extension as `name`, and `duration_ms`.
6. IF a `.vrm` file contains neither VRM extension, THEN THE Scanner SHALL scan the file as a GLB and record a warning that VRM features are missing.
7. WHEN the Scanner reads a `.vrm` file, THE Scanner SHALL list Parts with the same rules as Requirement 13.3, so VRM Objects can use `ai.parts`, `play.part`, and `part_click`.

### Requirement 15: Scanning 2D sprite sheets

**User Story:** As an object author, I want sprite sheet animations listed like 3D clips, so that 2D objects work with the same rules and prompts.

#### Acceptance Criteria

1. WHEN the Scanner reads an Aseprite JSON file, THE Scanner SHALL list every entry in `meta.frameTags` as an Action with `name`, `source: sprite-tag`, `from`, `to`, `direction`, and `duration_ms` (sum of frame durations).
2. WHEN the Scanner reads a TexturePacker JSON file, THE Scanner SHALL group frame names that match `^(.+?)[_-]?(\d+)(\.\w+)?$` by their prefix and list each group as an Action with frames sorted by number.
3. WHEN the Scanner reads a sprite JSON file, THE Scanner SHALL list a sprite Action named `mouth_open` or `talk`, if present, as the Lip_Sync mouth frame source in the Manifest.
4. IF a sprite JSON file matches neither the Aseprite format nor the TexturePacker format, THEN THE Scanner SHALL report an error stating that only Aseprite JSON and TexturePacker JSON are supported.
5. IF the image named in `meta.image` is missing, THEN THE Scanner SHALL report an error naming the missing image file.

### Requirement 16: Manifest format, determinism, and staleness

**User Story:** As a developer, I want a stable, versioned manifest, so that diffs are clean and stale manifests are caught.

#### Acceptance Criteria

1. THE Scanner SHALL write a Manifest with the fields `manifest_version`, `scanner_version`, `object_id`, `model_type` (`glb`, `vrm`, or `sprite`), `source_hashes` (SHA-256 of every scanned file), `actions`, `expressions`, `parts`, `bones`, `mouth`, `sounds`, `has_voice_ref`, and `warnings`.
2. THE Scanner SHALL write identical `manifest.json` bytes for identical input files (sorted keys, sorted lists, no timestamps, two-space indent, trailing newline).
3. THE Core SHALL provide a Manifest schema and a parser that rejects Manifests with an unknown `manifest_version`.
4. WHEN the Scanner runs with `--check`, THE Scanner SHALL compare the stored `source_hashes` with the current files and report every Object_Folder whose Manifest is missing or stale, without writing files.
5. WHEN the Runtime loads an Object whose Manifest `source_hashes` do not match the served model file hash, THE Runtime SHALL log a console warning naming the Object.
6. THE Scanner SHALL scan a folder tree given as an argument and SHALL process every Object_Folder below that folder.

### Requirement 17: Procedural actions in the manifest

**User Story:** As an object author with a generated or drawn model, I want built-in motions, so that a model with no clips can still react.

#### Acceptance Criteria

1. WHEN the Scanner finds zero clip, VRMA, or sprite-tag Actions for an Object, THE Scanner SHALL add the Procedural_Actions `lunge`, `shake`, `hop`, `spin`, `squash`, and `idle-bob` to the Manifest with `source: procedural`.
2. WHERE `procedural: true` is set in the Object_Yaml, THE Scanner SHALL add the Procedural_Actions to the Manifest even when the model has clips.
3. IF a clip and a Procedural_Action have the same name, THEN THE Scanner SHALL keep the clip and omit that Procedural_Action.
4. THE Scanner SHALL give each Procedural_Action a fixed `duration_ms` (`lunge` 400, `shake` 350, `hop` 450, `spin` 600, `squash` 300, `idle-bob` 2000 with `loop: true`).
5. THE Core SHALL treat Procedural_Actions exactly like clip Actions for validation, Menu building, and Rules_Engine reactions.

### Requirement 18: validate:assets cross-reference checks

**User Story:** As an object author, I want one command that finds every broken reference, so that the object works the first time it loads.

#### Acceptance Criteria

1. WHEN `npm run validate:assets` runs, THE Asset_Validator SHALL find every Object_Folder in the Repository (Object_Template, `/project-1`, `/project-2`) and validate each one.
2. WHEN validating an Object_Folder, THE Asset_Validator SHALL parse the Object_Yaml with the Core Schema and run the Scanner in `--check` mode.
3. THE Asset_Validator SHALL report an error for each name in `ai.actions`, `ai.default_action`, `idle_action`, `play.action`, and reply `action` that is not a Manifest Action or an `alias` key.
4. THE Asset_Validator SHALL report an error for each `alias` value that is not a Manifest Action.
5. THE Asset_Validator SHALL report an error for each name in `ai.expressions`, `play.face`, and reply `face` that is not a Manifest Expression.
6. THE Asset_Validator SHALL report an error for each name in `ai.parts` and `play.part` that is not a Manifest Part.
7. THE Asset_Validator SHALL report an error for each guard expression that the Guard_Parser rejects, for each `decide.<question>` identifier whose question is not in `decide`, and for each bare-word literal compared to a State_Var of type `number` or `boolean`.
8. THE Asset_Validator SHALL report an error for each Op whose type does not fit its State_Var (for example `inc` on an `enum`, or `set` of an `enum` to a value outside `values`).
9. THE Asset_Validator SHALL report a warning for each bare-word literal compared to an `enum` State_Var that is not one of that State_Var's `values`.
10. THE Asset_Validator SHALL report a warning for each Object whose `replies` list has no `{ default: true }` reply and whose `barks` map has no `idle` entry.

### Requirement 19: validate:assets security checks, size checks, and output

**User Story:** As a maintainer, I want the validator to catch leaked keys and oversized files, so that secrets and huge files never reach the repository.

#### Acceptance Criteria

1. IF any Object_Yaml string value matches a known secret pattern (prefixes `sk-`, `sk-ant-`, `AIza`, `nvapi-`, `gsk_`, `xi-`, `hf_`, or a string of 32 or more random-looking base64 or hex characters in a `key` field), THEN THE Asset_Validator SHALL report an error stating that Object_Yaml must hold Key_Names only.
2. IF any file in an Object_Folder is larger than 95 MB, THEN THE Asset_Validator SHALL report an error naming the file and the GitHub 100 MB limit.
3. IF any file in an Object_Folder is larger than 25 MB, THEN THE Asset_Validator SHALL report a warning naming the file.
4. IF an Object_Folder's model or sound file is not listed in `ASSETS-LICENSE.md`, THEN THE Asset_Validator SHALL report a warning naming the file.
5. THE Asset_Validator SHALL print each finding as `<severity> <file>:<line>:<column> <field path> <message>`.
6. WHERE the `--json` flag is given, THE Asset_Validator SHALL print all findings as one JSON array instead of text lines.
7. WHEN validation ends with one or more errors, THE Asset_Validator SHALL exit with code 1; WHEN validation ends with zero errors, THE Asset_Validator SHALL exit with code 0.
8. WHEN `--fix-manifests` is given, THE Asset_Validator SHALL regenerate stale Manifests before checking references.

### Requirement 20: Guard expression parser

**User Story:** As a maintainer, I want a small, safe expression parser, so that YAML guards can never run arbitrary code.

#### Acceptance Criteria

1. THE Guard_Parser SHALL parse this grammar: `expr := or`; `or := and ("or" and)*`; `and := not ("and" not)*`; `not := "not" not | cmp`; `cmp := value (op value | "in" value)?`; `op := "==" | "!=" | "<" | "<=" | ">" | ">="`; `value := number | string | "true" | "false" | ident | list | "(" expr ")"`; `list := "[" (value ("," value)*)? "]"`; `ident := [a-zA-Z_][a-zA-Z0-9_]*("." [a-zA-Z_][a-zA-Z0-9_]*)*`.
2. THE Guard_Parser SHALL be hand-written in Core and SHALL contain zero uses of `eval`, `new Function`, `with`, or third-party expression libraries.
3. THE Guard_Parser SHALL resolve identifiers in this order: State_Var name, `decide.<question>`, `event.<field>`, then string literal.
4. THE Guard_Parser SHALL evaluate `x in s` as set membership when `s` is a `set` State_Var or a list literal.
5. IF a guard expression is longer than 256 characters or nests deeper than 16 levels, THEN THE Guard_Parser SHALL reject the expression with an error.
6. IF a guard expression has a syntax error, THEN THE Guard_Parser SHALL return an error with the character offset and the expected token, and SHALL throw no exception.
7. WHEN a guard compares values of different types at evaluation time, THE Rules_Engine SHALL evaluate the comparison as `false` and record a debug log entry.
8. THE Core SHALL provide a guard printer, and THE Core SHALL produce, for every valid guard expression tree, an equal tree after print then parse (round-trip property).

### Requirement 21: State ops and clamping

**User Story:** As an object author, I want state changes that can never break limits, so that HP never goes below zero or above max.

#### Acceptance Criteria

1. WHEN the Rules_Engine applies `inc` or `dec` to a `number` State_Var, THE Rules_Engine SHALL add or subtract `by` and then clamp the result to `[min, max]`.
2. WHEN the Rules_Engine applies `set` to a `number` State_Var, THE Rules_Engine SHALL clamp the new value to `[min, max]`.
3. WHEN the Rules_Engine applies `set` to an `enum` State_Var with a value outside `values`, THE Rules_Engine SHALL keep the old value and record a warning.
4. WHEN the Rules_Engine applies `add` to a `set` State_Var that already holds `max_size` items, THE Rules_Engine SHALL keep the set unchanged and record a warning.
5. WHEN the Rules_Engine applies `toggle` to a `boolean` State_Var, THE Rules_Engine SHALL flip the value.
6. THE Rules_Engine SHALL keep every `number` State_Var within `[min, max]` after every Op, for every sequence of Events (invariant property).
7. IF an Op references an `event.<field>` that is absent from the Event payload, THEN THE Rules_Engine SHALL skip that Op and record a warning.
8. THE Schema SHALL accept the `by` field of `inc` and `dec` Ops as a number or as a reference of the form `event.<field>` (for example `{ dec: hp, by: event.damage }`), and IF the referenced field holds a value that is not a finite number, THEN THE Rules_Engine SHALL skip that Op and record a warning.

### Requirement 22: Event processing order and guard semantics

**User Story:** As an object author, I want a fixed, documented order of evaluation, so that fast inputs give predictable results.

#### Acceptance Criteria

1. WHEN an Object receives an Event, THE Rules_Engine SHALL run, in order: (a) each matching `on.<event>` handler entry whose `if` is true or absent, top to bottom, applying its Ops with clamping; (b) each `when` Guard, top to bottom; (c) collection of Reactions.
2. THE Rules_Engine SHALL evaluate `when` Guards only after all Ops from step (a) are applied and clamped.
3. WHEN a `when` Guard fires, THE Rules_Engine SHALL apply that Guard's Ops with clamping before evaluating the next Guard.
4. WHILE a `when` Guard has `repeat: false`, THE Rules_Engine SHALL fire the Guard only when its condition is true now and was false after the previous Event (edge trigger).
5. WHILE a `when` Guard has `repeat: true`, THE Rules_Engine SHALL fire the Guard on every Event for which its condition is true.
6. THE Rules_Engine SHALL evaluate each `when` Guard at most once per Event.
7. WHEN an Object finishes loading, THE Runtime SHALL send the Event `start` to that Object, and THE Rules_Engine SHALL treat every Guard as false before that first Event.
8. THE Rules_Engine SHALL return Reactions in the order the handler entries and Guards fired.
9. THE Rules_Engine SHALL process Events for one Object one at a time, in arrival order.

### Requirement 23: Rules engine determinism and purity

**User Story:** As a tester, I want the rules engine to be a pure function, so that tests can replay any session exactly.

#### Acceptance Criteria

1. THE Rules_Engine SHALL expose a pure function `step(config, state, event, seed) -> { state, reactions, log }` that reads no clock, network, or global random source.
2. THE Rules_Engine SHALL return an equal result for equal `config`, `state`, `event`, and `seed` inputs (determinism property).
3. THE Rules_Engine SHALL return a new state object and SHALL leave the input state object unchanged.
4. IF the Rules_Engine meets an unexpected internal condition, THEN THE Rules_Engine SHALL return the input state unchanged, an empty Reaction list, and an error log entry, and SHALL throw no exception.
5. THE Rules_Engine SHALL be the only Skeleton component that produces a new Object state.

### Requirement 24: Object-to-object events

**User Story:** As an app builder, I want objects to hear each other, so that one monster can mock another when it gets hit.

#### Acceptance Criteria

1. WHEN an Object handles an Event named `<event>` that does not start with `others.`, THE Runtime SHALL publish Event `others.<event>` to every other loaded Object with payload `{ source_id, ...original payload }`.
2. WHEN a handler entry or Guard with an `emit` list fires, THE Runtime SHALL publish each listed name as Event `others.<name>` to every other loaded Object.
3. THE Runtime SHALL skip re-publishing Events whose name already starts with `others.`.
4. IF an Event chain caused by object-to-object Events reaches a depth of 3, THEN THE Runtime SHALL drop further Events in that chain and log a warning.
5. WHEN an AI reply emits a valid `[event:<name>]` Tag, THE Runtime SHALL send Event `<name>` with `source: ai` to the same Object's Rules_Engine.
6. WHEN a fired handler entry or Guard has an Emit_Entry with a `payload`, THE Rules_Engine SHALL resolve each `state.<var>` reference to the State_Var value after that entry's Ops are applied and each `event.<field>` reference to the input Event field, and THE Runtime SHALL publish Event `others.<name>` with payload `{ source_id, ...resolved payload }`.
7. IF an Emit_Entry payload reference cannot be resolved, THEN THE Rules_Engine SHALL omit that field from the payload and record a warning.
8. WHERE an Object's `fanout.skip` list matches a handled Event name (exact name, or prefix for a pattern ending in `.*`), THE Runtime SHALL skip re-publishing that Event as `others.<event>` under criterion 1, and THE Runtime SHALL still publish that Object's Emit_Entries under criterion 2.
9. THE Runtime SHALL skip re-publishing the built-in Events `after`, `pause`, and `resume` as `others.<event>`.

### Requirement 25: Decider interface

**User Story:** As a developer, I want a pluggable decider, so that I can swap the local model for Jev or a test stub.

#### Acceptance Criteria

1. THE Core SHALL define a Decider interface with `ready(): Promise<void>`, `isReady(): boolean`, and `decide(text, questions, signal?): Promise<Record<questionName, Decision>>`.
2. THE Core SHALL define a Decision as `{ label: string, confidence: number, probs: Record<label, number> }` with `confidence` in `[0, 1]`.
3. WHEN a Decider returns a Decision, THE Core SHALL check that `label` is one of the question's labels and SHALL replace an invalid Decision with `{ label: <first label>, confidence: 0 }`.
4. THE Core SHALL provide the Keyword_Decider, and THE Adapters SHALL provide the Local_Decider and the Jev_Decider, each implementing the Decider interface.
5. THE Runtime SHALL pick the Decider for each Object from the Object_Yaml `decider` field.
6. IF a Decider call fails or exceeds 1000 ms, THEN THE Runtime SHALL use the Keyword_Decider result for that input.

### Requirement 26: Local decider

**User Story:** As a user, I want intent matching in my browser, so that common inputs get answers without network calls.

#### Acceptance Criteria

1. THE Local_Decider SHALL run a sentence-embedding model through `@huggingface/transformers` inside a Web Worker.
2. WHEN the Local_Decider model becomes ready, and WHEN an Object loads after the model is ready, THE Local_Decider SHALL compute and cache embeddings for every choice label, choice example, yesno statement, and yesno example of each loaded Object.
3. WHEN answering a `choice` question, THE Local_Decider SHALL compute cosine similarity between the input embedding and each label's best-matching label or example embedding, apply softmax with temperature 0.05, and return the top label and its probability as Confidence.
4. WHEN answering a `yesno` question, THE Local_Decider SHALL compare the input similarity to the yes-side texts and the no-side texts (the statement counts as a yes-side text) and return `yes` or `no` with a Confidence from the softmax of the two best scores.
5. WHERE at least one loaded Object uses `decider: local` and has a `decide` block, THE Local_Decider SHALL start its model download after the initial Objects' models and sounds have loaded, SHALL show progress through the Loading_Screen or the progress chip of Requirement 77, and SHALL use the browser cache on later visits.
6. WHILE the Local_Decider model is loading, THE Runtime SHALL answer questions with the Keyword_Decider.

### Requirement 27: Keyword decider

**User Story:** As a user on a slow device, I want simple matching to work from the first second, so that the object answers before any model loads.

#### Acceptance Criteria

1. THE Keyword_Decider SHALL lowercase the input, remove punctuation, and match whole words and phrases from each label name and its examples.
2. WHEN exactly one label matches, THE Keyword_Decider SHALL return that label with Confidence 0.8.
3. WHEN several labels match, THE Keyword_Decider SHALL return the label with the most matched words with Confidence 0.6.
4. WHEN no label matches, THE Keyword_Decider SHALL return the last label of a `choice` question (or `no` for a `yesno` question) with Confidence 0.
5. THE Keyword_Decider SHALL run in Core with no model download.

### Requirement 28: Jev decider plug

**User Story:** As a builder, I want an optional Jev plug, so that I can compare a typed-answer service with the local model.

#### Acceptance Criteria

1. THE Jev_Decider SHALL send questions to the Proxy route `POST /decide`, and THE Proxy SHALL forward them to `POST https://api.typesafe.ai/v1/systemone` using `@typesafe-ai/sdk` or its HTTP API with the key named by `JEV_API_KEY`.
2. THE Jev_Decider SHALL map a `choice` question to Jev question type `choice`, and SHALL map a `yesno` question to the Jev type chosen in the design document.
3. WHEN Jev returns typed answers with probabilities and Confidence, THE Jev_Decider SHALL convert each answer to a Decision.
4. IF the Proxy returns an error or no Jev key is configured, THEN THE Jev_Decider SHALL report the failure, and THE Runtime SHALL use the Local_Decider or Keyword_Decider result for that input.
5. THE Skeleton SHALL include a benchmark script, run by `npm run bench:decider`, that runs a fixed labeled set of at least 50 inputs through the Local_Decider and the Jev_Decider and writes median latency, p95 latency, and accuracy for each to a markdown table.

### Requirement 29: Reply tier selection

**User Story:** As a user, I want instant answers when possible and AI answers when needed, so that the object feels fast and smart.

#### Acceptance Criteria

1. THE Reply_Selector SHALL be a pure Core function that takes the Object_Config, the Decisions, and the input Event and returns one of: `tier1` with a chosen reply, `tier3`, or `none`.
2. THE Reply_Selector SHALL treat a reply as matching when every key in its `when` map equals the Decision label for that question and every such Decision has Confidence ≥ `ai.min_confidence`.
3. WHILE `ai.mode` is `off`, THE Reply_Selector SHALL return the first matching reply as `tier1`, the `{ default: true }` reply as `tier1` when no reply matches, and `none` when no reply matches and no default reply exists.
4. WHILE `ai.mode` is `fallback`, THE Reply_Selector SHALL return the first matching reply as `tier1`, and SHALL return `tier3` when no reply matches.
5. WHILE `ai.mode` is `always`, THE Reply_Selector SHALL return `tier3` for every `text` and `voice` Event.
6. WHEN a `text` or `voice` Event arrives, THE Runtime SHALL run the Rules_Engine for that Event and the Reply_Selector in the same Fast_Lane pass.
7. WHILE `ai.mode` is `fallback` or `always`, WHEN a handler entry or Guard fires with `ask_ai`, THE Runtime SHALL start a Tier 3 request with the `ask_ai` prompt.
8. WHEN a Reaction includes a bark, THE Runtime SHALL play the bark as Tier 2 in the Fast_Lane, independent of the Tier 3 state.
9. WHEN the Reply_Selector returns `none` for a `text` or `voice` Event, THE Runtime SHALL use the fallback line of Requirement 30 criterion 3.
10. WHEN a `text` or `voice` handler entry with `claim: true` fires (its `if` is true or absent), THE Rules_Engine SHALL add a Claim Reaction to the Reactions of that Event.
11. WHEN the Reactions of a `text` or `voice` Event include a Claim, THE Runtime SHALL skip the Reply_Selector, the fallback line, and any Tier 3 request for that Event, and SHALL still apply that Event's other Reactions (including barks and `ask_ai`) in the Fast_Lane.
12. WHERE an app registers a Reply_Hook with `runtime.onBeforeReply(fn)`, WHEN a `text` or `voice` Event has no Claim, THE Runtime SHALL call the Reply_Hook synchronously with the Object id, the Event, and the Decisions after the Rules_Engine runs and before the Reply_Selector, and SHALL treat a `"handled"` result like a Claim.
13. IF a Reply_Hook throws an error or returns a value other than `"continue"` or `"handled"`, THEN THE Runtime SHALL treat the result as `"continue"` and publish the error on the `error` Bus_Channel.

### Requirement 30: Fallback so an object never goes silent

**User Story:** As a judge testing the hosted demo after the free quota is used up, I want objects to keep talking, so that the demo still works.

#### Acceptance Criteria

1. IF a Tier 3 request yields no valid text or Tag within `ai.timeout_ms`, THEN THE Runtime SHALL cancel the request and use the fallback line.
2. IF a Tier 3 request fails with a network error, a Proxy error, or a quota error, THEN THE Runtime SHALL use the fallback line.
3. THE Runtime SHALL choose the fallback line in this order: the `ask_ai.fallback` list (for `ask_ai` requests), the best matching Tier 1 reply ignoring `min_confidence`, the `{ default: true }` reply, a line from `barks.idle`, then the built-in line "Hmm." for the Object's language.
4. WHILE `ai.mode` is `off`, THE Runtime SHALL use the `ask_ai.fallback` list or the remaining fallback order of criterion 3 for every `ask_ai` Reaction.
5. WHEN the Proxy reports a quota error, THE Runtime SHALL skip Tier 3 requests for that Object for 60 seconds and use Tier 1 and Tier 2 during that time.
6. THE Runtime SHALL produce a spoken or displayed reply for every `text` and `voice` Event that has no Claim and no `"handled"` Reply_Hook result, for every combination of AI mode, network state, and Proxy state (property).

### Requirement 31: Prompt builder

**User Story:** As a developer, I want small, strict prompts, so that the LLM answers fast and only picks from the menu.

#### Acceptance Criteria

1. THE Prompt_Builder SHALL be a pure Core function that takes the Persona, the Menu, a state summary, the last `ai.history` turns, an optional `ask_ai` instruction, and the user text, and returns a list of `{ role, content }` messages.
2. THE Prompt_Builder SHALL build the Menu as the intersection of `ai.actions` with Manifest Actions (plus `alias` keys), `ai.expressions` with Manifest Expressions, `ai.parts` with Manifest Parts, and `ai.events`.
3. THE Prompt_Builder SHALL tell the model to begin the reply with Tags in the form `[action:<name>]`, `[face:<name>]`, `[part:<name>]`, `[event:<name>]`, using only Menu names, followed by plain sentences with no markdown and no emoji.
4. THE Prompt_Builder SHALL tell the model to reply in at most 3 sentences unless the Persona states another limit.
5. THE Prompt_Builder SHALL place user text only in `user` role messages and SHALL place Persona, Menu, rules, state, and the `ask_ai` instruction only in the `system` message.
6. THE Prompt_Builder SHALL keep the system message at or below 6000 characters by trimming history first and then the Persona, and SHALL record a warning when trimming happens.
7. THE Prompt_Builder SHALL output messages that contain zero environment variable values and zero Key_Name values (security property).
8. THE Prompt_Builder SHALL produce equal messages for equal inputs (determinism property).

### Requirement 32: Streaming tag parser

**User Story:** As a developer, I want a tag parser that works on any chunk split, so that streaming never breaks tags or text.

#### Acceptance Criteria

1. THE Stream_Parser SHALL accept text chunks one at a time through `push(chunk)` and `end()` and SHALL emit a sequence of items `{ type: 'tag', key, value }` and `{ type: 'text', text }`.
2. THE Stream_Parser SHALL recognize a Tag as `[` + key + `:` + value + `]`, where key matches `^[a-z]{1,16}$` and value matches `^[A-Za-z0-9 _.\-]{1,48}$`, with optional spaces around `:`.
3. THE Stream_Parser SHALL emit a concatenated output sequence that is identical for every way of splitting the same full text into chunks, including one-character chunks and empty chunks (confluence property).
4. WHEN a `[` begins a token that cannot become a valid Tag within 64 characters, THE Stream_Parser SHALL emit the buffered characters as text.
5. WHEN `end()` is called with an unfinished Tag in the buffer, THE Stream_Parser SHALL emit the buffered characters as text.
6. THE Stream_Parser SHALL accept Tags at any position in the stream, not only at the start.
7. THE Stream_Parser SHALL throw no exception for any input string, including invalid UTF-16 surrogates and control characters (robustness property).

### Requirement 33: Response validation

**User Story:** As a user, I want the object to never play a motion it lacks, so that it never looks broken.

#### Acceptance Criteria

1. WHEN the Response_Validator receives a Tag with key `action`, THE Response_Validator SHALL accept the Tag only if the value is a Menu Action (comparison ignores case), resolving `alias` keys to Manifest Actions.
2. IF an `action` Tag value is not a Menu Action, THEN THE Response_Validator SHALL replace the Tag with the Object's `ai.default_action`, else `idle_action`, else `Idle` when the Manifest has it, else `idle-bob`, and record a warning.
3. IF a `face`, `part`, or `event` Tag value is not in the Menu, THEN THE Response_Validator SHALL drop the Tag and record a warning.
4. IF a Tag key is not `action`, `face`, `part`, or `event`, THEN THE Response_Validator SHALL drop the Tag and record a warning.
5. THE Response_Validator SHALL output only Actions that exist in the Manifest, for every input sequence of Tags (invariant property).
6. THE Response_Validator SHALL pass text items through unchanged, so speech continues after an invalid Tag.
7. IF a Tier 3 stream ends with zero text characters, THEN THE Runtime SHALL use the fallback line of Requirement 30.
8. THE Core SHALL turn any LLM output string, including empty, random, and malformed strings, into a valid reply with an Action from the Manifest and Speech_Text free of Tags, and SHALL throw no exception (robustness property).

### Requirement 34: Sanitizer for display text and speech text

**User Story:** As a user, I want clean speech, so that the voice never reads "asterisk asterisk" or a URL aloud.

#### Acceptance Criteria

1. THE Sanitizer SHALL produce Display_Text and Speech_Text from each text item.
2. THE Sanitizer SHALL keep bold, italic, and line breaks in Display_Text as structured spans and SHALL remove Tags, HTML tags, code fences, and headings markers from Display_Text.
3. THE Sanitizer SHALL produce Speech_Text that contains zero `*`, `#`, `[`, `]`, and backtick characters, zero URLs, zero emoji (Unicode `Extended_Pictographic`), and zero Tags, for every input string (property).
4. THE Sanitizer SHALL remove fenced and inline code from Speech_Text and SHALL keep the words of link labels while removing link targets.
5. THE Sanitizer SHALL replace list bullets and headings with sentence breaks in Speech_Text and SHALL collapse repeated whitespace to one space.
6. THE Sanitizer SHALL return the same output when applied twice as when applied once (idempotence property).
7. THE Sanitizer SHALL keep every letter and digit of plain prose input in Speech_Text in the same order.
8. THE App_Shell SHALL render Display_Text as text nodes only, so model output cannot inject HTML or scripts.

### Requirement 35: Event bus

**User Story:** As an app builder, I want every input to become a typed event, so that text, voice, clicks, camera, and timers all work the same way.

#### Acceptance Criteria

1. THE Core SHALL define the Event type as `{ name, source, target, payload, ts }`, where `source` is one of `text`, `voice`, `pointer`, `camera`, `timer`, `object`, `ai`, or `app`, and `target` is an Object id or `*` for all Objects.
2. THE Event_Bus SHALL deliver each Event to its target Objects' queues in arrival order.
3. THE Event_Bus SHALL let apps publish custom Events with any name allowed by Requirement 11 criterion 9.
4. THE Event_Bus SHALL let apps subscribe to Reactions, state changes, Decisions, Tier choices, and errors for each Object.
5. IF an Event has an unknown target Object id, THEN THE Event_Bus SHALL drop the Event and log a warning.
6. WHERE debug mode is on (URL parameter `?debug=1`), THE Event_Bus SHALL record the last 200 Events with timing and expose them to the Source_Badge debug overlay.
7. THE Event_Bus SHALL provide `on(channel, handler)` returning an unsubscribe function for the Bus_Channels `reaction`, `state`, `decision`, `tier`, `error`, `speech`, `gesture`, `hand_frame`, `objects` (Object added or removed), `settings`, and `lifecycle` (pause and resume), and SHALL call one subscriber's handler error-isolated so a throwing handler leaves other subscribers and the Fast_Lane running.
8. WHEN the Fast_Lane applies a Reaction, THE Event_Bus SHALL publish on the `reaction` Bus_Channel `{ object_id, source: "rules", kind, value, ts }`, where `kind` is `action`, `face`, `part`, `sound`, `bark`, `ask_ai`, `emit`, `schedule`, or `claim`.
9. WHEN the Slow_Lane applies a validated `action`, `face`, `part`, or `event` Tag, THE Event_Bus SHALL publish on the `reaction` Bus_Channel `{ object_id, source: "ai", kind, value, utterance_id, ts }` at the moment the Tag is applied.

### Requirement 36: Fast lane

**User Story:** As a player, I want hits and clicks to react at once, so that the game feels responsive.

#### Acceptance Criteria

1. WHEN an Event reaches an Object, THE Fast_Lane SHALL run the Rules_Engine and apply the resulting action, face, part highlight, sound, and bark Reactions without any network call.
2. THE Fast_Lane SHALL apply Reactions using the merge rule: play the last action, play all sounds, say the last bark, and start the last `ask_ai`.
3. WHEN a one-shot Action finishes and `hold` is not `true`, THE Fast_Lane SHALL return the Object to its Idle_Action.
4. WHEN a `sound` Reaction fires, THE Fast_Lane SHALL play the preloaded audio buffer through Web Audio.
5. THE Runtime SHALL preload all files in each Object's `sounds` map before the Loading_Screen closes.
6. THE Fast_Lane SHALL measure the time from Event arrival to Reactions applied and SHALL report the value to the debug overlay.

### Requirement 37: Slow lane and cancellation

**User Story:** As a user, I want the AI to answer in the background, so that the object reacts instantly and speaks as soon as the first sentence is ready.

#### Acceptance Criteria

1. WHEN a Tier 3 request starts, THE Slow_Lane SHALL call the Proxy_Client with the Prompt_Builder messages and the Object's Brain, and SHALL feed each received chunk to the Stream_Parser.
2. THE Slow_Lane SHALL pass each parsed item through the Response_Validator, the Sanitizer, and the Sentence_Chunker in that order.
3. WHEN a valid Tag is followed by a sentence, THE Slow_Lane SHALL apply the Tag when that sentence starts to play.
4. WHEN a new `text` or `voice` Event arrives for an Object with a running Tier 3 request, THE Slow_Lane SHALL abort that request with an `AbortSignal`, stop its queued speech, and start handling the new Event.
5. WHEN the VAD detects the user starting to speak while an Object speaks, THE Slow_Lane SHALL stop that Object's speech within 150 ms (barge-in).
6. THE Slow_Lane SHALL append the user text and the final Display_Text to the Object's history, keeping the last `ai.history` turns.
7. THE Slow_Lane SHALL record, for each Tier 3 request, the provider used, time to first token, time to first audio, and total time, and SHALL expose the values to the Source_Badge.

### Requirement 38: Sentence chunking and speech arbitration

**User Story:** As a user, I want speech to start early and objects to not talk over each other, so that conversations sound natural.

#### Acceptance Criteria

1. THE Sentence_Chunker SHALL emit a chunk at each `.`, `!`, `?`, `…`, or line break that follows at least 12 characters, excluding periods inside numbers and common abbreviations (`Dr.`, `Mr.`, `Mrs.`, `e.g.`, `i.e.`, `vs.`).
2. THE Sentence_Chunker SHALL force a chunk at the last space or comma before 200 characters when no sentence end appears.
3. THE Sentence_Chunker SHALL emit chunks whose concatenation equals the input text with whitespace normalized, for every input and every chunk split (property).
4. THE Speech_Arbiter SHALL let one Object speak at a time.
5. THE Speech_Arbiter SHALL rank speech by priority: reply to user input (highest), `ask_ai` reply, then bark.
6. WHILE an Object of higher or equal priority is speaking, THE Speech_Arbiter SHALL show a lower-priority bark as Display_Text only.
7. WHEN a reply to user input is ready while a bark or `ask_ai` reply plays, THE Speech_Arbiter SHALL stop the current speech and play the user reply.
8. WHEN the first sentence of an Utterance starts to play or display, THE Speech_Arbiter SHALL publish `speech_start` on the `speech` Bus_Channel with `{ object_id, utterance_id, kind, ts }`, where `kind` is `reply`, `ask_ai`, or `bark`.
9. WHEN an Utterance ends, THE Speech_Arbiter SHALL publish `speech_end` on the `speech` Bus_Channel with `{ object_id, utterance_id, kind, reason, ts }`, where `reason` is `done` (last sentence finished), `stopped` (barge-in, cancellation, or Object removal), `text_only` (shown as Display_Text without audio), or `failed`.
10. THE Speech_Arbiter SHALL publish exactly one `speech_end` after each `speech_start` with the same `utterance_id`, for every sequence of Utterances, cancellations, and Object removals (property).

### Requirement 39: Runtime object lifecycle

**User Story:** As an app builder, I want to add and remove objects at runtime, so that a game can spawn and kill monsters.

#### Acceptance Criteria

1. THE Runtime SHALL provide `addObject(folderUrl)`, `removeObject(id)`, `getObject(id)`, and `listObjects()` functions.
2. WHEN `addObject` runs, THE Runtime SHALL fetch the Object_Yaml and Manifest, parse both with Core, create the Render_Adapter for the model type, preload sounds, and send Event `start`.
3. IF `addObject` fails to fetch or parse a file, THEN THE Runtime SHALL reject with an error listing the Object_Folder URL and each Core error, and THE Runtime SHALL leave other Objects running.
4. WHEN `removeObject` runs, THE Runtime SHALL stop the Object's timers, abort its Tier 3 request, stop its speech, dispose its Render_Adapter, and remove the Object from the Event_Bus.
5. THE Runtime SHALL keep each Object's state, history, and timers separate from every other Object.
6. THE Runtime SHALL run with 1 to 8 Objects loaded at the same time.
7. WHEN an Object is added or removed, THE Runtime SHALL publish `{ change: "added" | "removed", object_id, name, tags }` on the `objects` Bus_Channel.
8. WHEN `removeObject` runs, THE Runtime SHALL also cancel the Object's pending Delayed_Entries and end its current Utterance with a `speech_end` of reason `stopped`.
9. THE Runtime SHALL accept an optional `transports` option `{ llm?, tts?, stt?, vad? }` in `createRuntime`, where `llm` is an `LlmTransport`, `tts` is a `TtsFactory`, `stt` is an STT_Adapter, and `vad` is a VAD adapter, and SHALL use these defaults for each absent field: `streamLlm` from `@inob/proxy/client` for `llm`, the Voice_Chain builder for `tts`, the Web Speech STT_Adapter for `stt`, and the Silero VAD for `vad`.
10. WHERE a transport is injected, THE Runtime SHALL route every request of that kind (Tier 3 and `ask_ai` streams for `llm`, every Object's Voice_Chain for `tts`, microphone transcripts for `stt`, speech start and end detection for `vad`) through the injected transport and SHALL never call that transport's default.
11. THE Runtime SHALL create a default STT_Adapter or VAD only when it is first read, and SHALL NOT request microphone access when creating it.

### Requirement 40: Render adapter interface

**User Story:** As a developer, I want one render interface for 3D and 2D, so that runtime code does not care about the model type.

#### Acceptance Criteria

1. THE Adapters SHALL define a Render_Adapter interface with `load(folderUrl, manifest)`, `play(action, { loop, hold })`, `setExpression(name, weight)`, `setMouth(shape, weight)`, `highlight(part, on)`, `getParts()`, `pick(x, y)`, `update(dt)`, and `dispose()`.
2. THE Adapters SHALL provide the VRM_Renderer, the GLB_Renderer, and the Sprite_Renderer, each implementing the Render_Adapter interface.
3. WHEN `play` receives a name that is not a Manifest Action, THE Render_Adapter SHALL play the Idle_Action and log a warning.
4. WHEN `play` receives a new Action, THE Render_Adapter SHALL cross-fade from the current Action over 200 ms for clip-based 3D Actions.
5. THE Render_Adapter SHALL route every Procedural_Action to the Procedural_Animator.
6. WHEN the user clicks or taps an Object, THE Runtime SHALL use `pick` to send Event `click` and, when a Part is hit, Event `part_click` with payload `{ part }`.
7. THE Render_Adapter interface SHALL document that `pick(x, y)` takes Stage_Pixels for every renderer type, the same space the Runtime uses for click routing, and SHALL return `{ hit: boolean, part: string | null }`.
8. THE Render_Adapter interface SHALL declare the optional methods `detach(part, opts?)`, `attach(part)`, `isDetached(part)`, and `movePart(part, x, y)`, where `opts` is `{ slot?: integer 0 to 15, instant?: boolean }` and `x, y` are Stage_Pixels, so apps detect support with a type-safe check of the public interface.
9. WHEN `detach(part, { slot })` runs, THE Render_Adapter SHALL move the Part to the tray position for that slot index over 400 ms, so different slot indexes give distinct positions; WHEN `instant: true` is given or reduced motion is on, THE Render_Adapter SHALL move the Part with no tween.
10. WHEN `attach(part)` runs, THE Render_Adapter SHALL return the Part to its original transform, and `isDetached(part)` SHALL return `false` afterward.
11. THE Render_Adapter interface SHALL declare `setOpacity(value)` for the whole Object and the optional method `setPartOpacity(part, value)`, each clamping `value` to `[0, 1]`.
12. WHEN `setOpacity` or `setPartOpacity` runs with value 1, THE Render_Adapter SHALL restore the original material transparency settings of the affected meshes or sprite.
13. IF `setPartOpacity`, `highlight`, `detach`, or `movePart` receives a name that is not a Manifest Part, THEN THE Render_Adapter SHALL leave the model unchanged and log a warning.
14. THE Render_Adapter interface SHALL declare `clearHighlights()`, and WHEN `clearHighlights()` runs, THE Render_Adapter SHALL turn off the highlight of every Part, including highlights applied for AI `part` Tags.
15. THE Adapters README SHALL list, for each of the VRM_Renderer, GLB_Renderer, and Sprite_Renderer, which optional Render_Adapter methods it implements.

### Requirement 41: VRM renderer

**User Story:** As an object author, I want VRM avatars with expressions and .vrma clips, so that anime-style characters work out of the box.

#### Acceptance Criteria

1. THE VRM_Renderer SHALL load `.vrm` files with `three` and `@pixiv/three-vrm`, supporting VRM 0.x and VRM 1.0.
2. THE VRM_Renderer SHALL load `.vrma` Actions with `@pixiv/three-vrm-animation` and play them on the avatar's humanoid bones.
3. THE VRM_Renderer SHALL set Expressions through the VRM expression manager by name.
4. THE VRM_Renderer SHALL run automatic blinking every 2 to 6 seconds at random while the Object is idle.
5. WHERE the VRM has a look-at setup, THE VRM_Renderer SHALL point the eyes at the camera.
6. THE VRM_Renderer SHALL implement `pick`, `highlight`, `getParts`, `setPartOpacity`, and `clearHighlights` for the Manifest Parts of the VRM, with the same behavior as the GLB_Renderer (Requirement 42.3 and 42.4).
7. THE VRM_Renderer SHALL implement `detach`, `attach`, `isDetached`, and `movePart` for Manifest Parts that are not skinned to humanoid bones, and IF `detach` receives a skinned Part, THEN THE VRM_Renderer SHALL leave the model unchanged and log a warning naming the Part.

### Requirement 42: GLB renderer and parts

**User Story:** As an object author, I want GLB models with named parts I can click and highlight, so that an anatomy model can show each organ.

#### Acceptance Criteria

1. THE GLB_Renderer SHALL load `.glb` files with `three` `GLTFLoader` and play clip Actions with an `AnimationMixer`.
2. THE GLB_Renderer SHALL set morph-target Expressions by name with weights from 0 to 1.
3. WHEN `highlight(part, true)` runs, THE GLB_Renderer SHALL add an emissive tint to that Part's materials, and WHEN `highlight(part, false)` runs, THE GLB_Renderer SHALL restore the original materials.
4. WHEN `pick(x, y)` runs, THE GLB_Renderer SHALL raycast from the camera and return the name of the nearest hit Part.
5. THE GLB_Renderer SHALL support `detach(part)` and `attach(part)` so apps can move a Part away from the model and back.
6. THE GLB_Renderer SHALL implement every optional Render_Adapter method of Requirement 40.8 and 40.11 (`detach` with `slot` and `instant`, `attach`, `isDetached`, `movePart`, and `setPartOpacity`).
7. WHERE the Manifest `mouth` field lists GLB morph targets `aa`, `ih`, or `ou`, WHEN `setMouth(shape, weight)` runs, THE GLB_Renderer SHALL set the matching morph target weight on every mesh listed for that shape.

### Requirement 43: Sprite renderer

**User Story:** As an object author, I want 2D sprite sheets to animate, so that drawn monsters work as well as 3D ones.

#### Acceptance Criteria

1. THE Sprite_Renderer SHALL render sprite sheets with `pixi.js` from Aseprite JSON or TexturePacker JSON.
2. THE Sprite_Renderer SHALL play a sprite-tag Action over its frame range at the frame durations from the JSON, honoring Aseprite `direction` values `forward`, `reverse`, and `pingpong`.
3. WHEN `setMouth` runs with weight above 0.3 and the Manifest lists a mouth frame source, THE Sprite_Renderer SHALL show the mouth-open frame.
4. WHEN `pick(x, y)` runs, THE Sprite_Renderer SHALL return a hit when the point falls on a pixel of the current frame with alpha above 0.1.
5. THE Sprite_Renderer SHALL support `setExpression` by switching to a sprite Action named after the Expression when such an Action exists.

### Requirement 44: Procedural action playback

**User Story:** As an object author with a static mesh, I want built-in motions to look good, so that drawn or generated monsters feel alive.

#### Acceptance Criteria

1. THE Procedural_Animator SHALL play `lunge`, `shake`, `hop`, `spin`, `squash`, and `idle-bob` by changing the root transform (position, rotation, scale) of a 3D model or a sprite.
2. THE Procedural_Animator SHALL finish each one-shot Procedural_Action within its Manifest `duration_ms` and SHALL restore the starting transform at the end.
3. THE Procedural_Animator SHALL use only code and easing curves, with zero asset files.
4. WHILE the user has `prefers-reduced-motion: reduce` set, THE Procedural_Animator SHALL scale movement amounts to 30 percent.
5. THE Procedural_Animator SHALL compute each frame's transform as a pure function of `(action, elapsed_ms)`, so tests can check it without a browser.

### Requirement 45: Speech-to-text and voice activity detection

**User Story:** As a user, I want to talk to objects with my microphone, so that the conversation feels natural.

#### Acceptance Criteria

1. THE Adapters SHALL define an STT_Adapter interface with `start()`, `stop()`, `onPartial(text)`, `onFinal(text)`, and `onError(error)`.
2. THE Adapters SHALL provide a Web Speech API STT_Adapter as the default and a Whisper STT_Adapter through `@huggingface/transformers` as an opt-in plugin.
3. THE Adapters SHALL run Silero VAD through `@ricky0123/vad-web` and SHALL report `speechStart` and `speechEnd` events.
4. WHEN the VAD reports `speechEnd`, THE Runtime SHALL finalize the current transcript and send Event `voice` with payload `{ text }` within 300 ms.
5. WHERE the Whisper STT_Adapter is selected, THE Runtime SHALL send only the audio segment between `speechStart` and `speechEnd` to the Whisper model.
6. IF the browser has no Web Speech recognition support and Whisper is not enabled, THEN THE Chat_Box SHALL disable the mic button and show the text "Voice input is not supported in this browser. Type instead."
7. WHEN the user clicks the mic button, THE Runtime SHALL request microphone permission, and THE Runtime SHALL keep the microphone off until that click.

### Requirement 46: TTS adapter interface and voice chain

**User Story:** As a user, I want the object to keep talking even when a voice service fails, so that speech never stops working.

#### Acceptance Criteria

1. THE Adapters SHALL define a TTS_Adapter interface with `isAvailable()`, `speak(text, options, signal)` returning playback events (`start`, `boundary`, `end`, `error`), an optional audio output node for Lip_Sync, and `stop()`.
2. THE Runtime SHALL build each Object's Voice_Chain in this order: the configured `voice.provider` (if any), Kokoro (if the user enabled Kokoro in the Settings_Panel), then Web Speech.
3. IF a TTS_Adapter call fails or produces no audio within 3000 ms, THEN THE Runtime SHALL try the next TTS_Adapter in the Voice_Chain for that sentence.
4. IF every TTS_Adapter in the Voice_Chain fails, THEN THE Runtime SHALL show the sentence as Display_Text only and continue with the next sentence.
5. THE Runtime SHALL send only Speech_Text to any TTS_Adapter.
6. THE Runtime SHALL play queued sentences of one reply in order with no gap longer than 300 ms between sentences when the next sentence audio is ready.

### Requirement 47: Web Speech voice presets

**User Story:** As an object author without a voice service, I want simple voice presets, so that a goblin and a doctor sound different for free.

#### Acceptance Criteria

1. THE Adapters SHALL provide Voice_Presets `boy`, `girl`, `man`, `woman`, `old`, and `robot`, each with default pitch, rate, and voice-name hints.
2. WHEN choosing a Web Speech voice, THE Web Speech TTS_Adapter SHALL filter voices by `voice.fallback.lang`, then rank voices by matches to `name_hint` and the preset's name hints, and pick the top voice.
3. WHEN no voice matches the language, THE Web Speech TTS_Adapter SHALL use the browser default voice.
4. THE Web Speech TTS_Adapter SHALL apply `voice.fallback.pitch` and `voice.fallback.rate` when given, and the preset defaults otherwise.
5. THE README SHALL state that Web Speech voices differ by operating system and browser.

### Requirement 48: Kokoro in-browser TTS

**User Story:** As a user, I want a better free voice that runs on my device, so that speech sounds good without an API key.

#### Acceptance Criteria

1. THE Adapters SHALL provide a Kokoro TTS_Adapter using `kokoro-js` that runs in a Web Worker.
2. WHILE the user has not enabled Kokoro in the Settings_Panel, THE Runtime SHALL skip downloading Kokoro model files.
3. WHEN the user enables Kokoro, THE Settings_Panel SHALL show the download size (about 100 MB) and ask for confirmation before download starts.
4. WHEN Kokoro model files finish downloading, THE Kokoro TTS_Adapter SHALL keep them in the browser cache for later visits.
5. THE Kokoro TTS_Adapter SHALL pick its voice from `voice.kokoro_voice`, or map the Voice_Preset to a Kokoro voice when `kokoro_voice` is absent.

### Requirement 49: Cloud and local TTS plugins

**User Story:** As an object author, I want premium or self-hosted voices, so that my character can have a custom voice.

#### Acceptance Criteria

1. THE Adapters SHALL provide ElevenLabs and OpenAI TTS_Adapters that call the Proxy route `POST /tts`, and THE Proxy SHALL add the provider key named by `voice.key` server-side.
2. THE Adapters SHALL provide GPT-SoVITS and AllTalk TTS_Adapters that call a local server URL read by the Dev_Proxy from the env var named by `voice.url_env`.
3. WHEN the GPT-SoVITS TTS_Adapter sends a request, THE GPT-SoVITS TTS_Adapter SHALL include the Object's `voice/ref.wav` path and `voice/ref.txt` text as the reference.
4. WHILE the app runs as the Hosted_Demo, THE Runtime SHALL skip GPT-SoVITS and AllTalk adapters and use the next TTS_Adapter in the Voice_Chain.
5. THE Proxy SHALL reject `POST /tts` requests whose text is longer than 600 characters.

### Requirement 50: Lip sync

**User Story:** As a user, I want the mouth to move while the object talks, so that the character looks alive.

#### Acceptance Criteria

1. WHILE a TTS_Adapter that exposes an audio output node is playing, THE Lip_Sync SHALL measure RMS volume every animation frame and map it to a mouth weight from 0 to 1 with smoothing over 60 ms.
2. WHERE the Manifest lists mouth Expressions `aa`, `ih`, and `ou`, THE Lip_Sync SHALL spread the mouth weight across those Expressions using a simple frequency-band split.
3. WHERE the Manifest lists only `aa`, THE Lip_Sync SHALL drive `aa` alone.
4. WHILE the Web Speech TTS_Adapter is playing, THE Lip_Sync SHALL open and close the mouth on each `boundary` event with a timed pattern, because Web Speech audio is not available to Web Audio.
5. WHEN speech ends, THE Lip_Sync SHALL return the mouth weight to 0 within 150 ms.
6. WHERE the Object is a sprite, THE Lip_Sync SHALL call `setMouth`, and THE Sprite_Renderer SHALL show the mouth-open frame.

### Requirement 51: Vision adapter and hand gestures

**User Story:** As a player, I want to slash monsters with my hands in front of the camera, so that the game feels physical.

#### Acceptance Criteria

1. THE Adapters SHALL define a Vision_Adapter interface with `start(videoElement)`, `stop()`, and `onHands(landmarks)`.
2. THE Adapters SHALL provide a MediaPipe hands Vision_Adapter using `@mediapipe/tasks-vision` that runs locally in the browser.
3. THE Gesture_Detector SHALL turn hand landmarks into Events `gesture` with payload `{ kind, x, y, dx, dy, speed, hand }`, where `kind` is `swipe`, `point`, `pinch`, or `open_palm`.
4. WHEN the index fingertip moves faster than a configurable speed (default 1.2 screen widths per second) over at least 80 ms, THE Gesture_Detector SHALL emit one `swipe` gesture with its direction.
5. THE Gesture_Detector SHALL apply a cooldown (default 150 ms) between `swipe` gestures from the same hand.
6. THE Gesture_Detector SHALL be a pure function of the landmark frame sequence, so tests can replay recorded frames.
7. THE Adapters SHALL export `@inob/adapters/vision` `createSegmenter()` that wraps the MediaPipe Interactive Segmenter and returns a mask for a user-supplied image, running fully in the browser with its model and WASM files loaded from the `segmenter` asset group (Requirement 93).

### Requirement 52: Pointer and keyboard fallback

**User Story:** As a judge without a camera, I want to use my mouse or keyboard, so that I can still play.

#### Acceptance Criteria

1. THE Pointer_Fallback SHALL emit the same `gesture` Events as the Gesture_Detector from mouse drags and touch swipes, with `hand: "pointer"`.
2. THE Pointer_Fallback SHALL map arrow keys and the space bar to `swipe` gestures in the matching direction starting at the Keyboard_Anchor, which defaults to the center of the Stage.
3. IF camera permission is denied or no camera exists, THEN THE Runtime SHALL enable the Pointer_Fallback and show the text "No camera found. Use your mouse or keyboard."
4. THE Pointer_Fallback SHALL stay enabled while the camera is active, so both inputs work together.
5. THE Pointer_Fallback and the Camera_Pipeline SHALL add to every gesture Event payload the field `input` with value `mouse`, `touch`, `keyboard`, or `camera`.
6. THE Pointer_Fallback SHALL provide `setKeyboardAnchor(x, y)` taking Normalized_Stage_Coordinates, and IF `x` or `y` is outside `[0, 1]` or not a finite number, THEN THE Pointer_Fallback SHALL keep the previous Keyboard_Anchor and log a warning.
7. WHEN a keyboard key produces a `swipe` gesture, THE Pointer_Fallback SHALL set `x0, y0` to the Keyboard_Anchor and set `path` to a straight line of 0.2 Stage widths from the Keyboard_Anchor in the key's direction, so hit tests along the path reach the Object under the Keyboard_Anchor.
8. THE Pointer_Fallback SHALL report every gesture position, `dx`, `dy`, and `path` point in Normalized_Stage_Coordinates, the same space as the Camera_Pipeline (Requirement 94).

### Requirement 53: Gemini image input plugin

**User Story:** As a user, I want to show an object an image I chose, such as a drawing, so that it can comment on it, while my live camera stays private.

#### Acceptance Criteria

1. WHERE the Gemini image plugin is enabled by the app, THE Adapters SHALL accept only a User_Image (a `File` or `Blob` the user picked or dropped, or a canvas the user submitted with an explicit submit action) as the input of a look request.
2. IF a look request receives a camera frame, an `HTMLVideoElement`, a `MediaStream`, a `VideoFrame`, or a HandFrame, THEN THE Adapters SHALL reject the request with an error stating that camera input never leaves the browser.
3. WHEN the user submits a User_Image, THE App_Shell SHALL show a consent dialog that states the image is sent to Google Gemini through the Proxy, and THE Runtime SHALL send the image only after the user confirms in that dialog for that image.
4. IF the user cancels the consent dialog, THEN THE Runtime SHALL discard the User_Image and send zero bytes of it.
5. THE Adapters SHALL re-encode each User_Image as JPEG at most 768 pixels wide and SHALL remove all image metadata (including EXIF and location data) before sending.
6. WHEN the user confirms consent, THE Slow_Lane SHALL send the image to the Proxy `POST /llm` route as an image part of the user message to a Gemini Brain_Entry.
7. THE Proxy SHALL reject image payloads larger than 1 MB.
8. THE Proxy SHALL hold image data only in memory for the request and SHALL write image data to zero logs.
9. IF the Brain has no Gemini Brain_Entry, THEN THE Runtime SHALL reject the look request with an error naming the missing provider.
10. WHILE the Gemini image plugin is not enabled by the app, THE Runtime SHALL reject every look request and send zero image bytes.
11. WHEN a `runtime.look(objectId, image, prompt)` request completes, THE Runtime SHALL play the reply and SHALL resolve the returned promise to the validated reply `{ displayText, speechText, tags }`, so apps can read the suggestions.
12. THE Response_Validator SHALL check the `tags` of a look reply against the same Menu and `ai.events` allow-list used for chat replies, so the resolved `tags` hold only Menu names.

### Requirement 54: LLM provider clients

**User Story:** As a maintainer, I want three small hand-written clients, so that the skeleton has no AI SDK dependency and supports most providers.

#### Acceptance Criteria

1. THE Adapters SHALL provide three Provider_Clients: OpenAI-compatible (`/chat/completions` with SSE `stream: true`), Anthropic (`/v1/messages` with SSE), and Gemini (`streamGenerateContent` with `alt=sse`).
2. THE Provider_Clients SHALL depend on zero AI SDK packages and SHALL use the standard `fetch` and stream APIs available in Node 22 and browsers.
3. THE Provider_Clients SHALL expose the same interface: `stream(messages, { model, maxTokens, temperature, signal }) -> AsyncIterable<string>`.
4. WHEN a provider returns HTTP 429 or a quota error body, THE Provider_Client SHALL throw an error of kind `rate_limit`.
5. WHEN a provider returns HTTP 5xx, a network error, or a malformed SSE stream, THE Provider_Client SHALL throw an error of kind `provider_error` with the HTTP status.
6. THE Provider_Clients SHALL parse SSE events correctly for every split of the byte stream into chunks (property).
7. THE Provider_Clients SHALL stop reading and close the connection within 100 ms of `signal` abort.

### Requirement 55: Provider presets

**User Story:** As an object author, I want short provider names, so that I do not need to know base URLs.

#### Acceptance Criteria

1. THE Proxy SHALL define Provider_Presets, each with a protocol and a base URL: `openai`, `gemini` (Gemini protocol), `gemini-openai` (Gemini OpenAI-compatible endpoint), `nvidia`, `groq`, `openrouter`, `anthropic`, `ollama`, `lmstudio`, `llamacpp`, `koboldcpp`, and `oobabooga`.
2. THE Proxy SHALL mark `ollama`, `lmstudio`, `llamacpp`, `koboldcpp`, and `oobabooga` as local presets with default `localhost` base URLs.
3. WHERE a Brain_Entry has `base_url_env`, THE Dev_Proxy SHALL read the base URL from that env var.
4. THE Proxy SHALL keep the Provider_Preset table in one file, so a new OpenAI-compatible provider needs one new table entry and zero new client code.

### Requirement 56: Brain fallback chain

**User Story:** As a judge, I want the demo to switch models when one is rate-limited, so that AI replies keep coming.

#### Acceptance Criteria

1. WHEN the Proxy receives a `POST /llm` request, THE Brain_Chain SHALL try Brain_Entries in list order.
2. IF a Brain_Entry fails with `rate_limit` or `provider_error` before the first token, THEN THE Brain_Chain SHALL try the next Brain_Entry.
3. IF a Brain_Entry fails after the first token was sent, THEN THE Brain_Chain SHALL end the stream with an `error` event and SHALL leave the next Brain_Entry untried for that request.
4. WHEN a Brain_Entry fails with `rate_limit`, THE Brain_Chain SHALL skip that Brain_Entry for 60 seconds in later requests on the same Proxy instance.
5. IF every Brain_Entry fails, THEN THE Proxy SHALL return an error event with kind `quota_exhausted` when all failures were `rate_limit`, else kind `all_failed`.
6. THE Proxy SHALL send a first stream event naming the provider and model used, so the Source_Badge can show it.

### Requirement 57: Proxy routes and streaming

**User Story:** As a developer, I want one small proxy with clear routes, so that every keyed call goes through one place.

#### Acceptance Criteria

1. THE Proxy SHALL serve `POST /llm`, `POST /tts`, `POST /decide`, and `GET /health`.
2. THE Proxy SHALL validate every request body with a zod schema and SHALL reject invalid bodies with HTTP 400 and a JSON error.
3. THE Proxy SHALL stream `POST /llm` responses as server-sent events with event types `meta`, `delta`, `error`, and `done`.
4. THE Proxy SHALL accept in `POST /llm`: the object id, the Brain (provider, model, Key_Name per entry), messages, `max_tokens` (at most 1024), and optional image part.
5. WHEN `GET /health` is called, THE Proxy SHALL return HTTP 200 with `{ ok: true, version, providers_configured: [names] }` and zero key values.
6. THE Proxy SHALL use one handler module shared by the Lambda entry point and the Dev_Proxy.
7. THE Proxy_Client SHALL parse the Proxy SSE stream into the same `AsyncIterable<string>` interface as the Provider_Clients.

### Requirement 58: Proxy abuse limits

**User Story:** As the demo owner, I want limits on the public proxy, so that strangers cannot burn my free quota or my AWS bill.

#### Acceptance Criteria

1. THE Rate_Limiter SHALL limit each client IP to `INOB_RATE_PER_MIN` requests per minute (default 20) and SHALL return HTTP 429 with `{ kind: "rate_limit_ip" }` when exceeded.
2. THE Rate_Limiter SHALL limit total requests per UTC day to `INOB_DAILY_CAP` (default 3000) and SHALL return HTTP 429 with `{ kind: "daily_cap" }` when exceeded.
3. THE Rate_Limiter SHALL use a store interface with an in-memory default store, so a shared store can be added without changing the handler.
4. THE Proxy SHALL reject requests whose `Origin` header is not in `INOB_CORS_ORIGINS` with HTTP 403, and SHALL send CORS headers only for allowed origins.
5. THE Proxy SHALL reject request bodies larger than 64 KB (1.5 MB when an image part is present) with HTTP 413.
6. THE Proxy SHALL reject `POST /llm` requests with more than 24 messages or more than 16000 characters of total message text with HTTP 413.
7. THE Proxy SHALL end any single upstream request after 30 seconds.
8. THE Proxy SHALL log request route, status, provider, duration, and a truncated hashed IP, and SHALL write zero message text, key values, or image data to logs.

### Requirement 59: Local dev proxy

**User Story:** As a developer, I want the same proxy on my machine, so that local dev matches production.

#### Acceptance Criteria

1. THE Dev_Proxy SHALL run the shared Proxy handler on a local Node HTTP server on port `INOB_PROXY_PORT` (default 8787).
2. THE Dev_Proxy SHALL read keys from the root `.env` file.
3. WHILE running as the Dev_Proxy, THE Proxy SHALL allow local Provider_Presets and local TTS servers.
4. WHEN `npm run dev:anatomy` or `npm run dev:slasher` runs, THE Workspace_Root SHALL start the Dev_Proxy and the Project's Vite dev server together, and Vite SHALL forward `/api/*` to the Dev_Proxy.
5. IF the root `.env` file is missing, THEN THE Dev_Proxy SHALL start, log that no keys are configured, and serve only local providers so Tier 1 and Tier 2 still work.

### Requirement 60: Key handling

**User Story:** As the demo owner, I want keys to stay on the server, so that nobody can steal them from the browser or the repo.

#### Acceptance Criteria

1. THE Repository SHALL keep secrets only in the gitignored root `.env` file for local use and in AWS Lambda environment variables or AWS Secrets Manager for the Hosted_Demo.
2. THE Repository SHALL contain a committed `.env.example` that lists every Key_Name and Proxy setting used by the Skeleton, each with a comment and an empty value.
3. THE Proxy SHALL read a key only when its Key_Name is listed in the comma-separated `INOB_ALLOWED_KEY_NAMES` env var.
4. IF a request names a Key_Name that is not in `INOB_ALLOWED_KEY_NAMES` or is unset, THEN THE Proxy SHALL skip that Brain_Entry and record the reason `key_not_allowed` or `key_missing` in the stream `meta` event.
5. THE Build SHALL produce client bundles that contain zero values of any variable defined in the root `.env` file (security property checked by a test).
6. THE Build SHALL expose to client code only env vars with the prefix `VITE_INOB_PUBLIC_`, and the Skeleton SHALL use that prefix only for the Proxy URL and feature flags.
7. WHEN a Proxy response or error is returned, THE Proxy SHALL include zero key values and zero upstream request headers in the response.

### Requirement 61: Untrusted input handling

**User Story:** As a maintainer, I want every outside input treated as data, so that users and models cannot break the app or the server.

#### Acceptance Criteria

1. THE Rules_Engine SHALL change state only through Ops from the Object_Yaml and AI events listed in `ai.events`, so user text and LLM text cannot change state directly.
2. THE Proxy SHALL call only base URLs from Provider_Presets or from env vars read by the Dev_Proxy, and SHALL reject any request field that tries to set a URL.
3. WHILE running as the Hosted_Demo, THE Proxy SHALL reject Brain_Entries that use local Provider_Presets.
4. THE Scanner, Asset_Validator, and MCP_Server SHALL resolve every path inside the allowed root folder and SHALL reject paths that escape the root, including through `..` and symlinks.
5. THE Core SHALL parse Object_Yaml with a YAML parser configured to the core schema with custom tags and anchors disabled.
6. THE App_Shell SHALL set a Content-Security-Policy that allows scripts only from the app origin and allows connections only to the app origin, the Proxy URL, and the model download hosts listed in the Runtime_Asset_List (Requirement 93).

### Requirement 62: Microphone and camera privacy

**User Story:** As a user, I want control over my mic and camera, so that nothing records me without my choice.

#### Acceptance Criteria

1. THE Runtime SHALL request microphone access only after the user clicks the mic button and camera access only after the user clicks a camera button.
2. WHILE the microphone or camera is active, THE App_Shell SHALL show a visible indicator and a button to turn the device off.
3. THE Runtime SHALL process camera frames and HandFrames only in the browser and SHALL send zero camera frames, HandFrames, or video data over the network, including to the Proxy and the Gemini image plugin.
4. THE Runtime SHALL send microphone audio off the device only when a cloud STT plugin is selected, and the Skeleton default STT setup SHALL use no cloud STT plugin.
5. THE README SHALL state which inputs leave the device (typed or spoken text sent to the LLM through the Proxy, and User_Images only after per-image consent through the Gemini image plugin) and SHALL state that camera frames never leave the browser.

### Requirement 63: AWS Amplify hosting

**User Story:** As a judge, I want public URLs for both apps, so that I can try them without installing anything.

#### Acceptance Criteria

1. THE Repository SHALL include an `amplify.yml` that builds each Project as a separate Amplify app using monorepo `appRoot` values `project-1` and `project-2`.
2. THE Build SHALL produce static files for each Project that run with zero server code other than the Proxy.
3. THE Build SHALL copy each Project's object folders, including `manifest.json` files, into the static output.
4. THE Build SHALL fail when `npm run validate:assets` reports any error.
5. THE README SHALL list the Hosted_Demo URL for each Project.
6. THE Hosted_Demo SHALL use only AWS Amplify static hosting for the two Projects and the AWS Lambda Function URL Proxy of Requirement 64 for all server-side calls.

### Requirement 64: AWS Lambda proxy deployment

**User Story:** As the demo owner, I want a repeatable proxy deploy, so that I can redeploy in one command.

#### Acceptance Criteria

1. THE Proxy SHALL include an AWS SAM template that defines one Lambda function on the `nodejs22.x` runtime with a Function URL, auth type `NONE`, and invoke mode `RESPONSE_STREAM`.
2. THE Proxy Lambda entry point SHALL use the Lambda response streaming API so `POST /llm` sends tokens as they arrive.
3. THE SAM template SHALL set reserved concurrency (default 5), a 30-second timeout, and 256 MB memory as parameters.
4. THE SAM template SHALL read keys from Lambda environment variables or from one AWS Secrets Manager secret selected by a parameter.
5. WHEN `npm run deploy:proxy` runs, THE Workspace_Root SHALL build the Proxy and run `sam deploy` with the stored configuration.
6. THE README SHALL list the AWS steps to deploy the Proxy and to set the Proxy URL in Amplify as `VITE_INOB_PUBLIC_PROXY_URL`.

### Requirement 65: Demo longevity until January 29, 2027

**User Story:** As a judge testing late in the judging period, I want the demo to still work, so that I can score it fairly.

#### Acceptance Criteria

1. THE Hosted_Demo SHALL use Gemini through Google AI Studio free tier as the first Brain_Entry and NVIDIA free models as the second Brain_Entry in both Projects' shipped Objects.
2. WHILE the Proxy reports `quota_exhausted`, `daily_cap`, or is unreachable, THE Runtime SHALL keep every Object responding through Tier 1 and Tier 2.
3. WHEN the Proxy is unreachable at page load, THE Source_Badge SHALL show "AI offline, using built-in replies" and the app SHALL stay usable.
4. THE Repository SHALL include a script `npm run check:demo` that calls `GET /health` on the Hosted_Demo Proxy and loads each Project URL, and exits non-zero on failure.

### Requirement 66: VRM inspector MCP server tools

**User Story:** As a Kiro user, I want an MCP server that inspects my models, so that the agent writes object.yaml with real action names.

#### Acceptance Criteria

1. THE MCP_Server SHALL run over stdio using `@modelcontextprotocol/sdk`.
2. THE MCP_Server SHALL reuse the Scanner and Core and SHALL contain zero copies of scanning or validation logic.
3. THE MCP_Server SHALL provide the tools `list_objects(root)`, `inspect_model(path)`, `scan_object(folder)`, `validate_object(folder)`, `list_actions(folder)`, `list_expressions(folder)`, and `list_parts(folder)`.
4. WHEN `inspect_model` runs, THE MCP_Server SHALL return the Manifest content for the model without writing files.
5. WHEN `scan_object` runs, THE MCP_Server SHALL write `manifest.json` for that Object_Folder and return the Manifest.
6. WHEN `validate_object` runs, THE MCP_Server SHALL return the Asset_Validator findings as JSON.

### Requirement 67: MCP server safety

**User Story:** As a Kiro user, I want the MCP server to stay inside my project, so that the agent cannot read or write other files through it.

#### Acceptance Criteria

1. THE MCP_Server SHALL take its allowed root folder from the `INOB_ROOT` env var or from the current working directory when the variable is unset.
2. IF a tool receives a path outside the allowed root, THEN THE MCP_Server SHALL return a tool error naming the allowed root.
3. THE MCP_Server SHALL write only `manifest.json` files.
4. THE MCP_Server SHALL reject model files larger than 200 MB with a tool error.
5. THE MCP_Server SHALL make zero network calls.

### Requirement 68: Kiro Power packaging

**User Story:** As a Kiro user, I want an installable Power, so that I can create and wire objects with guided help.

#### Acceptance Criteria

1. THE Inob_Power SHALL contain `skeleton/powers/inob/plugin.json` that validates against `https://agent-plugins.org/schemas/1.0.0/plugin.schema.json`.
2. THE Inob_Power `plugin.json` SHALL list the keywords `inob`, `vrm`, `glb`, `object.yaml`, `persona`, and `intelligent object`.
3. THE Inob_Power SHALL contain `mcp.json` that registers the MCP_Server with a command that runs from the Repository.
4. THE Inob_Power SHALL contain a `skills/` folder with the Skills `new-object`, `wire-brain`, `add-voice`, `draw-to-3d`, `blender-organs`, and `blender-export`, each in its own folder with a `SKILL.md` file.
5. THE Test_Suite SHALL include a test that validates `plugin.json` against the schema using a locally stored copy of the schema file.
6. THE Inob_Power SHALL work as optional: the Skeleton and both Projects SHALL build and run with the Inob_Power absent.

### Requirement 69: Skills new-object and wire-brain

**User Story:** As a Kiro user, I want skills that scaffold an object and set up its brain, so that a new character works in minutes.

#### Acceptance Criteria

1. THE `new-object` Skill SHALL guide the agent to run the Scaffold_Command, call `inspect_model` on the user's model, fill `ai.actions`, `ai.expressions`, and `ai.parts` from the Manifest, and run `validate_object` until zero errors remain.
2. THE `wire-brain` Skill SHALL guide the agent to pick a provider from the Provider_Presets, write the `brain` block with Key_Names only, add those Key_Names to `.env.example` and `INOB_ALLOWED_KEY_NAMES`, and tell the user to put the key value in `.env`.
3. THE `wire-brain` Skill SHALL instruct the agent to write zero key values into any file other than `.env`.
4. THE `new-object` Skill and `wire-brain` Skill SHALL each end with a verification step that runs `npm run validate:assets`.

### Requirement 70: Skills add-voice, draw-to-3d, blender-organs, and blender-export

**User Story:** As a Kiro user, I want guided setup for voices and models that fits my hardware, so that I do not download tools my machine cannot run.

#### Acceptance Criteria

1. THE `add-voice` Skill SHALL guide the agent to check the user's GPU and VRAM with OS commands before suggesting local voice tools.
2. THE `add-voice` Skill SHALL offer ElevenLabs (cloud) or local GPT-SoVITS (link to the Recipe), and SHALL state that only the user's own voice or a voice with written permission or a license may be used as reference audio.
3. THE `draw-to-3d` Skill SHALL offer three routes: cloud image-to-3D (Meshy or Tripo API), local TripoSR or TRELLIS, or a 2D sprite route, and SHALL tell the user to check each output's license terms.
4. THE `blender-organs` Skill and `blender-export` Skill SHALL guide the agent to write Blender `bpy` scripts that create or rename meshes with clear Part names and export a GLB with those names kept.
5. THE Skills SHALL ask the user before any download larger than 500 MB and SHALL state the download size.
6. THE Skills SHALL use only official sources with pinned versions or commit hashes for install commands.

### Requirement 71: Recipes

**User Story:** As an advanced user, I want short guides for optional tools, so that I can extend the skeleton without bloating it.

#### Acceptance Criteria

1. THE Skeleton SHALL include the Recipes `recipes/tauri-desktop.md`, `recipes/gpt-sovits-server.md`, `recipes/draw-to-3d.md`, and `recipes/blender.md`.
2. THE Recipes SHALL each contain the sections Purpose, Requirements (hardware and software), Steps, Verify, License notes, and Troubleshooting.
3. THE Recipes SHALL link to official sources with pinned versions and SHALL contain zero vendored third-party source code.
4. THE `gpt-sovits-server.md` Recipe SHALL describe running GPT-SoVITS as a local server, setting `voice.url_env`, and keeping voice weights outside the Repository.
5. THE `tauri-desktop.md` Recipe SHALL describe wrapping a Project build in Tauri and running the Dev_Proxy handler as a sidecar.

### Requirement 72: Object template and scaffold command

**User Story:** As a new author, I want a starter folder that already passes validation, so that I start from a working object.

#### Acceptance Criteria

1. THE Object_Template SHALL contain a commented `object.yaml` that uses every top-level field of the Schema, a CC0 model or sprite, at least one sound, and a generated `manifest.json`.
2. THE Object_Template SHALL pass `npm run validate:assets` with zero errors and zero warnings.
3. WHEN `npm run new:object -- <name> --dir <objects-dir>` runs, THE Scaffold_Command SHALL copy the Object_Template to `<objects-dir>/<name>`, set `name` and `id`, regenerate the Manifest, and run the Asset_Validator on the new folder.
4. IF the target folder already exists, THEN THE Scaffold_Command SHALL stop without changing files and print an error.
5. IF `<name>` does not match the Object id pattern of Requirement 5, THEN THE Scaffold_Command SHALL stop and print the pattern.

### Requirement 73: Object loader by tag and stage

**User Story:** As an app builder, I want to load every object with a given tag onto one stage, so that both apps start the same way.

#### Acceptance Criteria

1. THE Scanner SHALL write an `objects-index.json` file into each objects folder it scans, listing each Object id, folder path, name, tags, and model type.
2. WHEN an app calls `loadObjectsByTag(indexUrl, tags, { limit })`, THE Object_Loader SHALL load every Object whose tags include all given tags, up to `limit` (default 8), in index order.
3. THE App_Shell SHALL provide an `<inob-stage>` element that hosts one shared three.js renderer for 3D Objects and one PixiJS layer for 2D Objects, and places Objects in slots set by the app.
4. WHEN the `<inob-stage>` element resizes, THE Stage SHALL update camera aspect and renderer size within one animation frame.
5. IF one Object fails to load, THEN THE Object_Loader SHALL load the remaining Objects and report the failure through the Event_Bus.

### Requirement 74: Chat box with text input and mic button

**User Story:** As a judge without a microphone, I want a text box, so that I can talk to objects by typing.

#### Acceptance Criteria

1. THE App_Shell SHALL provide an `<inob-chat>` element with a text input, a send button, and a mic button.
2. WHEN the user presses Enter or clicks send with non-empty text, THE Chat_Box SHALL send Event `text` with payload `{ text }` to the selected Object and clear the input.
3. THE Chat_Box SHALL limit input to 500 characters and show a remaining-character count after 400 characters.
4. WHEN the user clicks the mic button, THE Chat_Box SHALL start the STT_Adapter and show a listening state until `speechEnd`.
5. WHILE more than one Object is loaded, THE Chat_Box SHALL show a target selector listing each Object's name, with an "everyone" option that sends the Event to all Objects.
6. THE Chat_Box SHALL show live partial transcripts in the input while the user speaks.
7. THE Chat_Box SHALL accept a `default-target` attribute and a `defaultTarget` property holding an Object id, and SHALL select that Object in the target selector whenever the Object is listed.
8. WHERE the `target-tags` attribute holds a space-separated tag list, THE Chat_Box SHALL list only Objects whose tags include all listed tags.
9. THE Chat_Box SHALL provide `setExcluded(ids)` and SHALL omit excluded Objects from the target selector and from the "everyone" option.
10. WHEN the `objects` Bus_Channel reports an Object added or removed, THE Chat_Box SHALL refresh the target selector within one animation frame and keep the current selection when that Object is still listed.
11. IF the selected Object is removed or excluded, THEN THE Chat_Box SHALL select the `default-target` Object when listed, else the first listed Object, else disable the send button until an Object is listed.

### Requirement 75: Subtitle view

**User Story:** As a user, I want to read what the object says, so that I can follow along with sound off.

#### Acceptance Criteria

1. THE App_Shell SHALL provide an `<inob-subtitle>` element that shows each Object's current Display_Text with the Object's name.
2. THE Subtitle_View SHALL reveal Display_Text sentence by sentence in sync with speech start events.
3. WHERE an Object has `voice: none` or every TTS_Adapter failed, THE Subtitle_View SHALL show the full sentence at once and keep it visible for 1500 ms plus 50 ms per character.
4. THE Subtitle_View SHALL use an ARIA live region with `aria-live="polite"`.
5. THE Subtitle_View SHALL render Display_Text spans as text nodes with bold and italic styling only.
6. WHILE the Captions setting is off, THE Subtitle_View SHALL hide the visual subtitle text and SHALL keep updating its ARIA live region with each sentence, so screen reader users still hear the text.
7. WHEN the Captions setting changes, THE Subtitle_View SHALL apply the change within 100 ms, including to the sentence on screen.

### Requirement 76: Settings panel

**User Story:** As a user, I want to control voice, AI mode, and downloads, so that the app fits my device and network.

#### Acceptance Criteria

1. THE App_Shell SHALL provide an `<inob-settings>` element with controls for: voice on/off, voice provider order, Kokoro enable (with download confirmation), Web Speech voice choice, AI mode override (`off`, `fallback`, `always`), mic on/off, camera on/off, debug overlay on/off, and reduced motion.
2. WHEN the user changes a setting, THE Settings_Panel SHALL apply the change to all loaded Objects within 100 ms.
3. THE Settings_Panel SHALL store settings in `localStorage` under the key `inob.settings.v1` and restore them on page load.
4. IF stored settings fail schema validation, THEN THE Settings_Panel SHALL reset to defaults and log a warning.
5. THE Settings_Panel SHALL be fully usable with keyboard only.
6. THE Settings_Store and the Settings_Panel SHALL include a Captions on/off control with default on.
7. WHERE the `<inob-settings>` element has a `hide` attribute holding a space-separated list of control ids (for example `hide="camera mic"`), THE Settings_Panel SHALL omit those controls from the panel and its tab order, and THE Settings_Store SHALL keep their stored values unchanged.
8. THE Settings_Store SHALL provide `registerAppSettings(namespace, schema, defaults, controls?)`, where `namespace` matches `^[a-z][a-z0-9-]{0,31}$`, `schema` is a zod object schema, and `controls` describes boolean, enum, and number-range controls with labels.
9. THE Settings_Store SHALL persist App_Settings inside `inob.settings.v1` under `apps.<namespace>` and SHALL restore them on page load.
10. IF stored App_Settings for a namespace fail that namespace's schema, THEN THE Settings_Store SHALL reset only that namespace to its defaults and log a warning naming the namespace.
11. WHERE `controls` are registered, THE Settings_Panel SHALL render them in an "App" section with the same keyboard and accessibility rules as the built-in controls, and THE Settings_Panel SHALL provide a named slot `app` where apps may place their own control elements.
12. WHEN any built-in setting or App_Setting changes, THE Settings_Store SHALL publish `{ key, value, previous }` on the `settings` Bus_Channel and call each `onChange(key, fn)` subscriber for that key within 100 ms.
13. THE App_Shell SHALL export `getSettingsStore()` from `@inob/runtime/ui`, which returns the same Settings_Store instance on every call in a page, creates it on the first call, and reads `inob.settings.v1` from `localStorage` at that moment; THE Settings_Panel, the Subtitle_View, and every Runtime on the page SHALL use that instance.
14. THE Settings_Store returned by `getSettingsStore()` SHALL provide `registerAppSettings(namespace, schema, defaults, controls?)`, `getApp(namespace, key)`, `setApp(namespace, key, value)`, and `onChange(key, fn)` as methods, and SHALL publish each change on the `settings` Bus_Channel of every Runtime created on the page.

### Requirement 77: Loading screen

**User Story:** As a user, I want to see what is loading, so that I know the app is working on a slow connection.

#### Acceptance Criteria

1. THE App_Shell SHALL provide an `<inob-loading>` element that shows progress for models, sounds, the Local_Decider model, and Kokoro (when enabled) as separate lines with percentages.
2. WHEN all models and sounds for the initial Objects have loaded, THE Loading_Screen SHALL close, even when the Local_Decider or Kokoro model is still loading.
3. WHILE the Local_Decider or Kokoro model is still loading after the Loading_Screen closes, THE App_Shell SHALL show a small progress chip.
4. IF a load step fails, THEN THE Loading_Screen SHALL show the failed item and a retry button.

### Requirement 78: Theme tokens and accessibility

**User Story:** As an app builder, I want shared Halloween styling and accessible defaults, so that both apps look related and are usable by everyone.

#### Acceptance Criteria

1. THE App_Shell SHALL ship `theme.css` with CSS custom properties for colors (including pumpkin orange, night purple, bone white, slime green), font families, font sizes, spacing, radii, shadows, and animation durations.
2. THE App_Shell components SHALL read all colors, fonts, and spacing from the Theme_Tokens, so an app can restyle them by overriding the custom properties.
3. THE Theme_Tokens SHALL give text and background color pairs a contrast ratio of at least 4.5:1.
4. THE App_Shell components SHALL have visible focus outlines, accessible names, and full keyboard operation.
5. WHILE `prefers-reduced-motion: reduce` is set or the reduced motion setting is on, THE App_Shell SHALL turn off decorative animations.
6. THE App_Shell SHALL ship fonts with an open license and list them in `ASSETS-LICENSE.md`.

### Requirement 79: Source badge and debug overlay

**User Story:** As a judge, I want to see which tier answered and how fast, so that the speed and reliability claims are visible.

#### Acceptance Criteria

1. THE App_Shell SHALL provide an `<inob-source-badge>` element that shows, for each reply, the Reply_Tier (`instant`, `bark`, `AI`, or `fallback`) and the provider name for AI replies.
2. WHERE debug mode is on, THE Source_Badge SHALL show an overlay with the last 200 Events, Fast_Lane time, Decider time and Decisions, time to first token, time to first audio, and Response_Validator warnings.
3. THE Source_Badge SHALL show "AI offline, using built-in replies" while the Runtime skips Tier 3 because of Proxy errors.

### Requirement 80: Kiro steering files

**User Story:** As a builder using Kiro agents, I want steering files, so that every agent follows the same rules and schema.

#### Acceptance Criteria

1. THE Kiro_Config SHALL include `.kiro/steering/boundaries.md` with front matter `inclusion: always`.
2. THE `boundaries.md` steering file SHALL state these rules: the Skeleton never imports from Projects; Projects import only public package exports; every AI action is checked against the Manifest; the Rules_Engine is the only state writer; keys never reach the browser; Object_Yaml holds Key_Names only; no code copied from ChatVRM or Amica.
3. THE Kiro_Config SHALL include `.kiro/steering/object-yaml.md` with front matter `inclusion: fileMatch` and `fileMatchPattern: "**/object.yaml"`.
4. THE `object-yaml.md` steering file SHALL document every Object_Yaml field, the Op forms, the guard grammar, the evaluation order, and one full example that passes the Asset_Validator.

### Requirement 81: Kiro hooks

**User Story:** As a builder, I want automatic checks on save, so that broken objects and core regressions are caught at once.

#### Acceptance Criteria

1. THE Kiro_Config SHALL include a hook with trigger `PostFileSave` and matcher for `**/object.yaml` files that runs `npm run validate:assets`.
2. THE Kiro_Config SHALL include a hook with trigger `PostFileSave` and matcher for files under `skeleton/packages/inob-core/` that runs `npx vitest run` in the Core package.
3. THE hooks SHALL run commands that finish without watch mode.
4. THE README "Kiro features used" section SHALL link to each hook file.

### Requirement 82: Kiro MCP registration

**User Story:** As a builder, I want the MCP server registered for the workspace, so that Kiro agents can inspect models without manual setup.

#### Acceptance Criteria

1. THE Kiro_Config SHALL include `.kiro/settings/mcp.json` that registers the MCP_Server under the name `vrm-inspector` with a command that starts it over stdio.
2. THE `.kiro/settings/mcp.json` file SHALL set `INOB_ROOT` to the Repository root.
3. THE `.kiro/settings/mcp.json` file SHALL contain zero key values.

### Requirement 83: Test commands and phase gates

**User Story:** As a builder working in phases, I want one-shot test commands, so that each phase has a clear pass or fail gate.

#### Acceptance Criteria

1. WHEN `npm test` runs, THE Test_Suite SHALL run every workspace's vitest tests once with `vitest run` and exit non-zero on any failure.
2. THE Test_Suite SHALL run every Core property-based test with fast-check using at least 200 runs per property by default and a fixed seed printed on failure.
3. THE Test_Suite SHALL run with zero network calls, using mocked `fetch` for Provider_Clients and the Proxy.
4. WHEN `npm run build` runs, THE Build SHALL run TypeScript type checks for all packages and Projects and exit non-zero on any type error.
5. THE Repository SHALL document a phase gate as: `npm run check:boundaries`, `npm test`, `npm run validate:assets`, and `npm run build` all exit with code 0.
6. THE Repository SHALL include a root `vitest.config.ts` whose `projects` list contains `skeleton/packages/*/vitest.config.ts`, `skeleton/tools/*/vitest.config.ts`, and `project-*/vitest.config.ts`, so root `npm test` runs every Project's tests once each Project folder has a `vitest.config.ts`.
7. WHILE a Project folder has no `vitest.config.ts`, THE Test_Suite SHALL run the remaining projects and exit with code 0 when they pass.

### Requirement 84: Core property-based tests

**User Story:** As a maintainer, I want properties that cover the promises in the pitch, so that "AI characters that don't break" is backed by tests.

#### Acceptance Criteria

1. THE Test_Suite SHALL include a property test that every Action chosen by the Response_Validator, the Reply_Selector, or the Rules_Engine is a Manifest Action, for random Manifests, Object_Configs, and LLM outputs.
2. THE Test_Suite SHALL include a property test that every `number` State_Var stays within `[min, max]` after any random sequence of Events.
3. THE Test_Suite SHALL include a property test that `when` Guards see only clamped values, using rapid repeated hit Events that would overshoot without clamping.
4. THE Test_Suite SHALL include a property test that `step` returns equal results for equal inputs.
5. THE Test_Suite SHALL include a property test that Speech_Text contains zero `*`, `#`, `[`, `]`, backtick characters, URLs, and emoji for random markdown-heavy strings.
6. THE Test_Suite SHALL include a property test that Stream_Parser output is identical for every random chunk split of random texts with valid and broken Tags.
7. THE Test_Suite SHALL include a property test that any random LLM output string yields a valid reply and zero exceptions.
8. THE Test_Suite SHALL include a property test that Prompt_Builder messages contain zero values from a random set of fake key values placed in the environment.
9. THE Test_Suite SHALL include a test that the built client bundles of each Project contain zero values from a fake `.env` used during the test build.
10. THE Test_Suite SHALL include a round-trip property test that parse then serialize then parse of random valid Object_Configs gives an equal Object_Config.
11. THE Test_Suite SHALL include round-trip property tests for the guard printer and parser, idempotence tests for the Sanitizer, and chunk-split tests for the Sentence_Chunker and the SSE parser.
12. THE Test_Suite SHALL include a property test that, for random Object_Configs with Delayed_Entries and random Event sequences, delivering each `schedule` Reaction's `after` Event at its due time gives an equal final state on repeated runs with the same seed, and that a Claim appears exactly when a fired `text` or `voice` handler entry has `claim: true`.
13. THE Test_Suite SHALL include a round-trip property test that converting random Normalized_Stage_Coordinates to Stage_Pixels and back gives the input within 1e-9, for random Stage sizes.
14. THE Test_Suite SHALL include a model-based property test that `scanSpriteSheet` from Browser_Scan and the Node Scanner produce identical Manifest bytes for random valid Aseprite and TexturePacker JSON inputs.
15. THE Test_Suite SHALL include a property test that every Emit_Entry payload published as `others.<name>` contains `source_id` and only fields declared in that Emit_Entry, for random configs and Events.

### Requirement 85: Integration and adapter tests

**User Story:** As a maintainer, I want example-based tests for external pieces, so that adapters and the proxy are checked without real services.

#### Acceptance Criteria

1. THE Test_Suite SHALL scan the Object_Template and at least one sample each of GLB, VRM, Aseprite, and TexturePacker files, and compare the Manifests to stored snapshots.
2. THE Test_Suite SHALL test the Proxy handler with mocked upstreams for: success stream, 429 then fallback, all rate-limited (`quota_exhausted`), invalid body (400), oversized body (413), bad origin (403), disallowed Key_Name, and local preset rejected in hosted mode.
3. THE Test_Suite SHALL test the MCP_Server tools over an in-memory transport, including a path-escape rejection.
4. THE Test_Suite SHALL test the Asset_Validator with fixture folders that each contain one known error and check the exact finding.
5. THE Test_Suite SHALL test the Gesture_Detector with recorded landmark sequences for one swipe, one non-swipe, and two swipes within the cooldown.
6. THE Test_Suite SHALL test the Camera_Pipeline emission rules with recorded landmark sequences for `point`, `pinch`, and `open_palm` start, hold, and end, for a lost hand, and for mirrored and unmirrored coordinates.
7. THE Test_Suite SHALL test the Asset_Plugin with a fixture Vite build that checks every Runtime_Asset_List file of the included groups exists in the output and that the emitted CSP contains each listed source.
8. THE Test_Suite SHALL test `addObjectFromFiles` with a fixture sprite Object, a missing model file, a path escape, and an oversized file, and SHALL check that `removeObject` revokes every object URL it created.
9. THE Test_Suite SHALL test the Gemini image plugin rejects a `MediaStream`, an `HTMLVideoElement`, and a HandFrame, sends zero bytes when consent is cancelled, and strips EXIF metadata from a fixture JPEG.
10. THE Test_Suite SHALL test `pause` and `resume` with fake timers: timers, Delayed_Entries, and procedural animation hold their remaining time while paused, and Events received while paused are processed in arrival order after resume.

### Requirement 86: README

**User Story:** As a judge, I want a clear README, so that I understand the skeleton, the two apps, and how Kiro was used in a few minutes.

#### Acceptance Criteria

1. THE README SHALL contain the sections: pitch, Hosted_Demo links, quick start, architecture (with a diagram of events, tiers, and lanes), object folder guide, object.yaml reference link, packages table, commands table, security model, privacy, "Kiro features used", decider experiment, licenses, and credits.
2. THE README "Kiro features used" section SHALL link to each spec folder, each steering file, each hook file, `.kiro/settings/mcp.json`, the Inob_Power, and the property-based test files, with one sentence on how each was used.
3. THE README quick start SHALL let a new user run `npm install` and `npm run dev:anatomy` with no `.env` file and get a working object using Tier 1 and Tier 2.
4. THE README SHALL state that the Skeleton contains no code copied from ChatVRM, Amica, or other projects.
5. THE Skeleton SHALL include a README in each package and tool folder that lists its public API and one usage example.

### Requirement 87: Licensing files

**User Story:** As a maintainer, I want clear licenses, so that the project meets hackathon and asset rules.

#### Acceptance Criteria

1. THE Repository SHALL include a root `LICENSE` file with the MIT license text.
2. THE Repository SHALL include `ASSETS-LICENSE.md` with one row per asset file or asset pack: path, source URL, author, license, and changes made.
3. THE Skeleton SHALL prefer CC0 assets (for example Quaternius models and Kenney audio) for the Object_Template and examples.
4. THE Repository SHALL contain zero files larger than 95 MB.
5. THE Repository SHALL contain zero vendored third-party source code; all third-party code SHALL come from npm dependencies.

### Requirement 88: Decider experiment table

**User Story:** As a judge, I want a measured comparison of the local decider and Jev, so that the design choice is backed by data.

#### Acceptance Criteria

1. THE README SHALL contain a table with columns: decider, median latency, p95 latency, accuracy, cost, works offline.
2. THE table SHALL be generated by the benchmark script of Requirement 28 and SHALL state the date, device, and dataset size.
3. WHERE no Jev key was available when the benchmark ran, THE README SHALL mark the Jev row as "not measured" and state the reason.

### Requirement 89: Performance budgets

**User Story:** As a user, I want the object to react and speak fast, so that it feels alive and fixes the 4–8 second delay of the old project.

#### Acceptance Criteria

1. THE Fast_Lane SHALL apply Reactions within 16 ms of Event arrival at the 95th percentile on the Reference_Laptop.
2. THE Rules_Engine `step` function SHALL finish within 1 ms at the 95th percentile for an Object with 20 State_Vars, 20 handler entries, and 20 Guards, measured in a Node benchmark.
3. THE Local_Decider SHALL answer one input for up to 4 questions within 50 ms at the 95th percentile on the Reference_Laptop after the model has loaded.
4. WHEN a Tier 1 reply is chosen, THE Runtime SHALL start Web Speech playback within 300 ms of the `text` Event at the 95th percentile on the Reference_Laptop.
5. WHEN a Tier 3 reply streams from a Flash-Lite class model, THE Runtime SHALL start the first sentence's audio within 1500 ms of the `text` Event or the VAD `speechEnd` at the median on the Reference_Laptop with a 20 Mbps connection.
6. THE Stage SHALL render 4 loaded Objects at 50 frames per second or more on the Reference_Laptop.
7. THE Build SHALL keep each Project's initial JavaScript bundle at or below 1.5 MB gzipped, excluding model files and lazily loaded Decider, Kokoro, Whisper, and MediaPipe chunks.
8. THE Repository SHALL include a benchmark script, run by `npm run bench:perf`, that measures criteria 1 to 5 and writes the results to a markdown file.

### Requirement 90: Per-module unit tests and test plan

**User Story:** As a builder working in phases with AI agents, I want every public module to have named tests and a written test plan, so that each phase gate checks concrete behavior and every property traces back to a requirement.

#### Acceptance Criteria

1. THE Skeleton SHALL ship at least one Module_Test_File with unit tests for every Public_Module of `@inob/core`, `@inob/runtime`, `@inob/adapters`, `@inob/proxy`, `@inob/scan`, and `@inob/vrm-inspector-mcp`.
2. THE Design_Document SHALL list, for every Public_Module, the Module_Test_File names, the concrete unit test cases (case name, input, expected result), and the property-based test cases.
3. THE Design_Document SHALL tag each property-based test case with a property number and the requirement criteria it validates, in the form `Validates: Requirements <n>.<m>`.
4. THE Test_Suite SHALL carry the same tag as a comment at the top of each property-based test, in the form `// Feature: inob-skeleton, Property <p>: <title> | Validates: Requirements <n>.<m>`.
5. WHEN `npm test` runs, THE Test_Suite SHALL run a coverage-map test that checks every Module_Test_File named in the Design_Document exists, and SHALL fail naming each missing file.
6. WHEN `npm test` runs, THE Test_Suite SHALL run a traceability test that checks every property-based test carries the tag of criterion 4 and names only requirement numbers that exist in this document.

### Requirement 91: Stage presentation options

**User Story:** As an app builder, I want to set the Stage background, lighting, fog, and camera framing, so that each app can place its Objects in its own scene (a classroom by candle light, a graveyard by moonlight) with public APIs only.

#### Acceptance Criteria

1. THE Stage SHALL accept a `background` attribute with value `theme` (default, the Theme_Tokens background color) or `transparent`.
2. WHERE `background` is `transparent`, THE Stage SHALL render its three.js and PixiJS layers with clear alpha 0, so page content behind `<inob-stage>` shows through.
3. THE Stage SHALL accept a `lighting` attribute with a Lighting_Preset: `studio` (default, neutral key, fill, and ambient light), `candle` (warm low key light with a slow flicker), or `moonlight` (cool blue directional light with low ambient light).
4. WHILE reduced motion is on, THE Stage SHALL turn off the `candle` flicker and keep the light at its mean intensity.
5. THE Stage SHALL accept a `fog` attribute with value `none` (default), `light`, or `dense`, and an optional `fog-color` attribute holding a CSS color, and SHALL apply fog to 3D Objects.
6. THE Stage SHALL accept a `slot-fit` attribute with value `contain` (default) or `none`, and WHERE `slot-fit` is `contain`, THE Stage SHALL scale and center each Object so its bounding box fits its Slot_Rect with a 5 percent margin.
7. THE Stage SHALL provide `focus(objectId, { part?, durationMs? })` that moves the shared camera to frame the whole Object, or the named Part when `part` is given, over `durationMs` milliseconds (default 600).
8. THE Stage SHALL provide `resetCamera({ durationMs? })` that returns the camera to the default framing of all slots.
9. WHILE reduced motion is on, THE Stage SHALL apply `focus` and `resetCamera` camera moves with no tween.
10. IF `focus` receives an unknown Object id or a name that is not a Manifest Part of that Object, THEN THE Stage SHALL leave the camera unchanged and log a warning.
11. WHEN a `background`, `lighting`, `fog`, `fog-color`, or `slot-fit` attribute changes, THE Stage SHALL apply the change within one animation frame.

### Requirement 92: Screen bounds and Stage geometry

**User Story:** As an app builder, I want to read where each Object and slot is on screen, so that I can place HP bars, rings, and labels and pre-filter hit tests.

#### Acceptance Criteria

1. THE Render_Adapter interface SHALL declare `getScreenBounds()` returning the Object's Screen_Bounds for the current frame, or `null` while the Object is not visible.
2. THE VRM_Renderer, the GLB_Renderer, and the Sprite_Renderer SHALL each implement `getScreenBounds()` with a rectangle that encloses every rendered pixel of the Object with at most 4 Stage_Pixels of extra margin on each side.
3. THE Stage SHALL provide `listSlots()` returning each slot id with its Slot_Rect, `getSlotRect(slotId)` returning a Slot_Rect or `null`, and `getObjectSlot(objectId)` returning a slot id or `null`.
4. WHEN the Stage resizes or the app changes the slot layout, THE Stage SHALL dispatch a `slotschange` DOM event carrying every slot id and Slot_Rect within one animation frame.
5. THE Stage SHALL provide `toPixels(nx, ny)` converting Normalized_Stage_Coordinates to Stage_Pixels and `toNormalized(px, py)` converting Stage_Pixels to Normalized_Stage_Coordinates, both using the current Stage size.
6. THE Stage SHALL return, for every point and every Stage size of at least 1 by 1 pixel, the input point within 1e-9 after `toNormalized(toPixels(p))` (round-trip property).
7. THE `getScreenBounds()` call SHALL finish within 0.5 ms per Object at the 95th percentile on the Reference_Laptop.
8. THE Stage SHALL provide `assignSlot(objectId, slotId)`, which moves the attached Object's render to the named slot, makes `getObjectSlot(objectId)` return `slotId`, and dispatches `slotschange` within one animation frame.
9. IF `assignSlot` receives an Object id that is not attached to the Stage or a slot id that is not in the current slot layout, THEN THE Stage SHALL leave every slot assignment unchanged and publish `{ object_id, code: "E_SLOT_UNKNOWN", message }` naming the unknown id on the `error` Bus_Channel.
10. WHEN an Object is attached to the Stage, THE Stage SHALL assign it to the slot that holds the fewest Objects, choosing the lowest layout index among ties, so the first empty slot in layout order is used when one exists.
11. WHILE the app has not called `setSlots`, THE Stage SHALL use the default layout of one equal column per attached Object (1 to 8 columns); WHEN `setSlots` or a detach removes the slot an attached Object was in, THE Stage SHALL re-assign each such Object by the rule of criterion 10, in attach order.

### Requirement 93: Runtime asset list, Vite plugin, and CSP

**User Story:** As an app builder, I want one documented list of runtime files and a Vite plugin that serves them, so that camera, voice, decider, and Kokoro work in my build without guessing file paths or CSP rules.

#### Acceptance Criteria

1. THE Adapters SHALL ship the Runtime_Asset_List as `runtime-assets.json` and as a generated table in the Adapters README, with one entry per asset holding `id`, `group` (`vision`, `segmenter`, `vad`, `decider`, `whisper`, or `kokoro`), `kind` (`wasm`, `worker`, `worklet`, or `model`), `source` (`npm-copy` with the package file path, or `remote` with a pinned URL), pinned version, approximate size, license, and the Adapter that loads the asset.
2. THE Runtime_Asset_List SHALL list at least: the `@mediapipe/tasks-vision` WASM files, the MediaPipe hand landmarker model, the MediaPipe image segmenter model, the Silero VAD ONNX model and VAD worklet of `@ricky0123/vad-web`, the `onnxruntime-web` WASM files, the Local_Decider Transformers.js model files, the Whisper model files, and the Kokoro model and voice files.
3. THE Asset_Plugin SHALL export `inobAssets({ include, proxyUrl?, overrides? })` for Vite, where `include` lists asset groups and `overrides` maps an asset id to an app-chosen URL for self-hosting.
4. WHEN Vite builds, THE Asset_Plugin SHALL copy every `npm-copy` asset of the included groups into `<outDir>/inob-assets/<group>/`, and WHEN the Vite dev server runs, THE Asset_Plugin SHALL serve the same files at the same paths.
5. IF an `npm-copy` asset of an included group is missing from the installed package, THEN THE Asset_Plugin SHALL fail the build with an error naming the asset id and the expected file path.
6. WHEN an installed package version differs from the pinned version in the Runtime_Asset_List, THE Asset_Plugin SHALL print a warning naming the package, the installed version, and the pinned version.
7. THE Adapters SHALL provide `configureAssets(config)`, THE Asset_Plugin SHALL generate that config for the build, and THE Adapters SHALL load each runtime asset only from the URL in that config.
8. THE Adapters SHALL fetch a `remote` model asset only when its feature is in use (for example Kokoro only after the user enables Kokoro per Requirement 48.2).
9. THE Asset_Plugin SHALL build a Content-Security-Policy from the included groups, the Proxy URL, and the remote asset hosts, with `script-src 'self' 'wasm-unsafe-eval'`, `worker-src 'self' blob:`, and `connect-src` limited to `'self'`, the Proxy origin, and the hosts of included `remote` assets, and SHALL inject it into `index.html` as a `meta` tag.
10. THE Asset_Plugin SHALL export `cspHeader(options)` that returns the same policy as a header string, so hosting configuration (for example Amplify custom headers) can send it.
11. THE Adapters README SHALL document, per asset group, the CSP sources that group needs.
12. THE Runtime_Asset_List SHALL list in the `segmenter` group the MediaPipe Interactive Segmenter (MagicTouch) model and the `@mediapipe/tasks-vision` WASM files it needs, loaded by the `createSegmenter()` Adapter (Requirement 51.7) for in-browser background removal of user photos.

### Requirement 94: Runtime-managed camera pipeline

**User Story:** As an app builder, I want the Runtime to run the camera, hand tracking, and gesture detection, so that my app receives ready gesture Events and hand frames in Stage coordinates.

#### Acceptance Criteria

1. THE Runtime SHALL provide `runtime.camera` with `start({ mirror?, fps? })`, `stop()`, `isActive()`, `configure(thresholds)`, and `getPreviewElement()`.
2. WHEN `runtime.camera.start` runs after a user click (Requirement 62.1), THE Camera_Pipeline SHALL request camera access, start the MediaPipe Vision_Adapter, and run the Gesture_Detector on each processed frame at up to `fps` frames per second (default 30).
3. WHEN the Camera_Pipeline processes a frame, THE Camera_Pipeline SHALL publish one HandFrame on the `hand_frame` Bus_Channel.
4. THE Camera_Pipeline SHALL map every landmark from video coordinates to Normalized_Stage_Coordinates, accounting for the video and Stage aspect ratios, and WHERE `mirror` is `true` (default), THE Camera_Pipeline SHALL set each x to `1 - x`, so coordinates match a selfie preview.
5. WHEN the Gesture_Detector detects a gesture, THE Camera_Pipeline SHALL publish on the `gesture` Bus_Channel a gesture Event with payload `{ kind, phase, x, y, dx, dy, speed, hand, input: "camera", ts }`, with positions in Normalized_Stage_Coordinates and `speed` in Stage widths per second.
6. WHEN the Gesture_Detector detects a `swipe`, THE Camera_Pipeline SHALL set `phase` to `once` and add `x0, y0` (swipe start point) and `path` (the index fingertip points `{ x, y, t }` from swipe start to swipe end, at most 32 points).
7. WHEN a hand holds a `point`, `pinch`, or `open_palm` pose in consecutive frames for at least 100 ms, THE Gesture_Detector SHALL emit that gesture once with `phase: "start"`.
8. WHILE a hand keeps a `point`, `pinch`, or `open_palm` pose after its `start`, THE Gesture_Detector SHALL emit that gesture with `phase: "hold"` every 200 ms.
9. WHEN a held pose is absent for 150 ms or the hand is lost, THE Gesture_Detector SHALL emit that gesture once with `phase: "end"`, and WHEN a hand changes from one pose to another, THE Gesture_Detector SHALL emit `end` for the old pose before `start` for the new pose.
10. THE Gesture_Detector SHALL keep at most one of `point`, `pinch`, and `open_palm` active per hand at a time.
11. THE Camera_Pipeline SHALL publish gesture Events only on the `gesture` Bus_Channel, and apps SHALL send them to Objects through the Event_Bus publish API (Requirement 35.3) with the target the app chooses.
12. THE Camera_Pipeline SHALL apply `configure(thresholds)` for swipe speed, swipe duration, cooldown, pinch distance, and pose debounce times, with the defaults of this requirement and Requirement 51 documented in the Adapters README.
13. IF the hand model or the MediaPipe WASM files fail to load, THEN THE Camera_Pipeline SHALL publish an error naming the asset id on the `error` Bus_Channel, stop the camera, keep the Pointer_Fallback enabled, and show the text "Camera play is unavailable. Use your mouse or keyboard."
14. WHILE the Runtime is paused or the page is hidden, THE Camera_Pipeline SHALL process zero frames and publish zero HandFrames.
15. WHEN `runtime.camera.stop` runs, THE Camera_Pipeline SHALL stop every camera track within 500 ms and turn off the camera indicator of Requirement 62.2.
16. THE Camera_Pipeline SHALL compute the landmark mapping of criterion 4 with a pure function of `(frame, videoSize, stageSize, mirror)`, so tests can replay recorded frames.

### Requirement 95: In-memory Object loading

**User Story:** As an app builder, I want to add an Object from files that exist only in the browser, so that a user's drawing can become a live Object without a server or a Service Worker.

#### Acceptance Criteria

1. THE Runtime SHALL provide `addObjectFromFiles(files, { id? })`, where `files` maps `"object.yaml"` to a string, `"manifest.json"` to a string, and each other relative path to a `Blob`.
2. WHEN `addObjectFromFiles` runs, THE Runtime SHALL parse the Object_Yaml and the Manifest with Core, check that every file the Object_Yaml and Manifest reference (model, sprite image, sounds, persona file, voice reference) is a key of `files`, create the Render_Adapter, preload sounds, and send Event `start`, as `addObject` does.
3. THE Runtime SHALL pass each Render_Adapter a path resolver that maps relative paths to object URLs created from the given Blobs, so In_Memory_Objects load with zero network requests and zero Service Workers.
4. THE Runtime SHALL use as the Object id the `id` option, else the Object_Yaml `id`, else `mem-` followed by an increasing number.
5. IF the chosen Object id is already loaded, THEN THE Runtime SHALL reject with an error naming the id.
6. IF a `files` key is absolute, starts with `/`, contains a backslash, or contains a `..` segment, THEN THE Runtime SHALL reject with an error naming the key.
7. IF the total size of the given Blobs exceeds 25 MB, THEN THE Runtime SHALL reject with an error stating the size and the limit.
8. IF a referenced file is missing or Core reports parse errors, THEN THE Runtime SHALL reject with an error listing each missing file and each Core error, and SHALL leave other Objects running.
9. THE Runtime SHALL apply the stale-hash check of Requirement 16.5 to In_Memory_Objects using the SHA-256 hashes of the given Blobs.
10. WHEN `removeObject` runs for an In_Memory_Object, THE Runtime SHALL revoke every object URL created for that Object.
11. THE Runtime SHALL treat In_Memory_Objects like folder Objects for Events, rules, Fanout, Speech_Arbiter, Bus_Channels, and the Chat_Box target list.

### Requirement 96: Browser-safe scanning and validation

**User Story:** As an app builder, I want to scan and validate generated sprite Objects in the browser, so that a drawn Object gets a correct Manifest and the same checks as `validate:assets` before it spawns.

#### Acceptance Criteria

1. THE Browser_Scan SHALL export `scanSpriteSheet(json, imageBytes, { objectId, config? })` returning a promise of a Manifest built with the rules of Requirements 15, 16.1, and 17, with `source_hashes` computed by Web Crypto SHA-256.
2. THE Browser_Scan SHALL export `serializeManifest(manifest)` producing the deterministic text of Requirement 16.2.
3. THE Browser_Scan SHALL produce, for the same sprite JSON and image bytes, the same Manifest bytes as the Node Scanner (model-based property).
4. THE Browser_Scan SHALL export `validateObject(config, manifest, fileList)`, where `fileList` lists `{ path, size }` entries, returning findings in the JSON format of Requirement 19.6.
5. THE `validateObject` function SHALL run the checks of Requirements 4.6, 7.7, 9.4–9.6, 18.3–18.10, 19.1, 19.2, and 19.3 against `config`, `manifest`, and `fileList`.
6. THE Asset_Validator SHALL run the same check module as `validateObject` for those checks, so both return equal findings for equal inputs.
7. IF the sprite JSON matches neither Aseprite JSON nor TexturePacker JSON, THEN `scanSpriteSheet` SHALL reject with the error text of Requirement 15.4.
8. THE Browser_Scan SHALL run in browsers and in Node 22 with zero Node built-in imports (Requirement 2.11).

### Requirement 97: Runtime pause and resume

**User Story:** As an app builder, I want to pause and resume all Objects, so that pause menus, panels, and hidden tabs freeze the scene and nothing happens behind the user's back.

#### Acceptance Criteria

1. THE Runtime SHALL provide `pause()`, `resume()`, and `isPaused()`.
2. WHEN `pause()` runs while the Runtime is running, THE Runtime SHALL deliver Event `pause` to every Object, then freeze: the Scheduler holds every timer and Delayed_Entry with its remaining time, Render_Adapters and the Procedural_Animator stop advancing animation, and speech playback pauses.
3. IF a TTS_Adapter cannot pause playback, THEN THE Runtime SHALL stop the current sentence on `pause()` and replay that sentence from its start on `resume()`.
4. WHILE the Runtime is paused, THE Runtime SHALL hold Events addressed to Objects, up to 32 per Object, and IF more than 32 Events are held for one Object, THEN THE Runtime SHALL drop the oldest held Event and log a warning.
5. WHILE the Runtime is paused, THE Slow_Lane SHALL keep receiving Tier 3 chunks and SHALL start speaking them after `resume()`.
6. WHEN `resume()` runs while the Runtime is paused, THE Runtime SHALL resume speech and animation, continue every timer and Delayed_Entry with its remaining time, deliver Event `resume` to every Object, and then process the held Events in arrival order.
7. WHEN `pause()` runs while paused, or `resume()` runs while running, THE Runtime SHALL leave its state unchanged (idempotence).
8. WHEN the Runtime pauses or resumes, THE Runtime SHALL publish `{ state: "paused" | "running", reason: "app" | "hidden" }` on the `lifecycle` Bus_Channel.
9. WHERE the `pauseOnHidden` option is `true` (default), WHEN the page becomes hidden, THE Runtime SHALL pause with reason `hidden`, and WHEN the page becomes visible, THE Runtime SHALL resume only if the pause had reason `hidden`.
10. WHILE the Runtime is paused, THE Stage SHALL keep showing the last rendered frame.

### Requirement 98: Delayed handler entries and per-state timer intervals

**User Story:** As an object author, I want windups, cooldowns, and phase-based attack speeds in plain YAML, so that monsters act on a delay without app code, while the rules engine stays pure.

#### Acceptance Criteria

1. WHEN a Delayed_Entry fires (a handler entry whose `if` is true or absent, or a Guard that fires under Requirement 22.4 or 22.5), THE Rules_Engine SHALL return a `schedule` Reaction `{ entry_ref, after_ms }`, record the entry as pending in the returned Object state, and defer that entry's `do`, `play`, `ask_ai`, and `emit` effects.
2. THE Rules_Engine SHALL name each entry with a stable `entry_ref` of the form `on.<event>.<index>` or `when.<index>`.
3. WHEN the Fast_Lane receives a `schedule` Reaction, THE Fast_Lane SHALL pass the Reaction to the Scheduler, independent of the merge rule of Requirement 36.2.
4. WHEN a scheduled delay ends, THE Scheduler SHALL deliver the built-in Event `after` with source `timer` and payload `{ entry_ref, original }` (the triggering Event's payload) to the same Object, no earlier than `after_ms` and within `after_ms` plus 50 ms while the page is visible and the Runtime is running.
5. WHEN the Rules_Engine receives Event `after` for a pending entry, THE Rules_Engine SHALL clear the pending mark and, WHEN `cancel_if` is absent or false, apply the deferred `do`, `play`, `ask_ai`, and `emit` effects with `event.<field>` references resolved against `original`, and then evaluate `when` Guards as in Requirement 22.1.
6. IF the `cancel_if` guard of a pending entry is true when Event `after` arrives, THEN THE Rules_Engine SHALL skip the deferred effects and record a debug log entry.
7. WHILE a Delayed_Entry with `restart: false` is pending, THE Rules_Engine SHALL ignore new triggers of that entry, and WHEN a Delayed_Entry with `restart: true` is triggered while pending, THE Rules_Engine SHALL return a `schedule` Reaction with `replace: true`, and THE Scheduler SHALL restart the delay from that trigger.
8. IF an Object already has 16 pending Delayed_Entries, THEN THE Rules_Engine SHALL ignore further triggers for that Object and record a warning.
9. IF Event `after` names an `entry_ref` that is not in the Object_Config or not pending, THEN THE Rules_Engine SHALL return the state unchanged and record a warning.
10. IF an app publishes an Event named `after`, THEN THE Event_Bus SHALL drop the Event and log a warning.
11. WHERE a Delayed_Entry has `claim: true`, THE Rules_Engine SHALL add the Claim at the triggering Event.
12. THE Core SHALL provide a pure function `timerIntervals(config, state)` that returns, for each timer, its `by_state` interval for the current State_Var value when `by_state` is set, else its `every_ms`, and `null` when the interval is `0`.
13. WHEN the result of `timerIntervals` changes for a timer after a `step`, THE Scheduler SHALL restart that timer with the new interval from that moment, and stop the timer when the result is `null`.
14. THE Core SHALL contain zero references to `setTimeout`, `setInterval`, `requestAnimationFrame`, `Date.now`, or `performance.now`, and THE Boundary_Check SHALL report each such reference in Core with file path and line number.
