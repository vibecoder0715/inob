# Design Document: inob-skeleton

## Overview

inob ("Intelligent Objects") is a skeleton (reusable code template) that turns a static 3D or 2D asset plus one YAML file into an AI character that reacts instantly, never plays a motion its model lacks, and keeps talking when the AI is slow, down, or missing. This document is the full build plan for everything under `/skeleton`, the repository-root files, and the `.kiro/` configuration. It is written for an AI agent that has no prior context and will build the skeleton in phases, passing a test gate before starting the next phase.

The pitch is **"AI characters that don't break."** The design keeps that promise with four mechanisms:

1. **A deterministic rules engine** (`@inob/core`) is the only writer of object state. The AI can only *suggest* events; those events still pass through the rules. State changes are clamped after every write, and guards run after clamping, so a burst of events can never skip a clamp.
2. **Build-time, save-time, and run-time manifest validation.** The scanner reads each model and writes a `manifest.json` of real actions, expressions, parts, and sprite tags. The LLM prompt is a closed menu built from that manifest, and a response validator rewrites any invalid tag to a safe default.
3. **Two lanes.** The fast lane (rules → action + sound + bark) runs under 16 ms with no network. The slow lane streams the LLM in the background, splits text into sentences, and starts text-to-speech on the first sentence while the model is still writing.
4. **Reply tiers.** Tier 1 (hardcoded replies) answers common inputs in about 0 ms, tier 2 (barks) plays instant filler, and tier 3 (AI stream) handles the rest. On timeout or error the runtime falls back to a lower tier, so an object never goes silent.

### Package map

| Package (npm name) | Folder | Role | Runs in |
|---|---|---|---|
| `@inob/core` | `skeleton/packages/inob-core` | Pure TypeScript brains: schema, rules, guards, deciders (keyword), tiers, prompt, stream parser, validator, sanitizer, chunker | Node + browser |
| `@inob/runtime` | `skeleton/packages/inob-runtime` | Browser runtime, event bus, fast/slow lanes, speech arbitration, Web Component UI kit | Browser |
| `@inob/adapters` | `skeleton/packages/inob-adapters` | Render (VRM/GLB/sprite/procedural), STT/VAD, TTS, vision, deciders (local/Jev), LLM clients | Browser (LLM clients also Node) |
| `@inob/proxy` | `skeleton/packages/inob-proxy` | AWS Lambda LLM/TTS/decide proxy, local dev proxy, browser proxy client | Node (client: browser) |
| `@inob/scan` | `skeleton/tools/inob-scan` | Asset scanner → `manifest.json` + `objects-index.json`, `validate:assets` CLI | Node |
| `@inob/vrm-inspector-mcp` | `skeleton/tools/vrm-inspector-mcp` | Local stdio MCP server reusing `@inob/scan` | Node |

### Design decisions and rationale

- **No `eval`, no `new Function`, no third-party expression engine for guards.** A hand-written tokenizer + recursive-descent parser keeps YAML guards from ever running arbitrary code (Requirement 20.2). This is a security boundary, not a style choice.
- **`@inob/core` has zero browser, DOM, or three.js imports.** It runs in Node, in tests, in the scanner, and in the MCP server, so the same validated logic is used everywhere (Requirement 2.3, 2.4). Its `tsconfig.json` excludes `DOM` from `lib`.
- **Keys never reach the browser.** `object.yaml` stores env var *names* only; the proxy reads values server-side from an allow-list (Requirement 60). The build fails if any `.env` value appears in a client bundle.
- **Deterministic manifests.** Sorted keys, sorted lists, no timestamps, SHA-256 source hashes. Diffs stay clean and staleness is detectable (Requirement 16.2).
- **Pure functions everywhere they are possible.** The rules engine `step`, the reply selector, the prompt builder, the guard evaluator, the sanitizer, the stream parser, the sentence chunker, the procedural animator transform, and the gesture detector are all pure. This is what makes the property-based tests meaningful and lets any session be replayed exactly (Requirement 23, 84).

PBT applicability: this feature is dominated by pure functions over large input spaces (YAML parsing, guard parsing/evaluation, state transitions, streaming parse, text sanitization, SSE parsing). Property-based testing **is** appropriate and is used heavily for `@inob/core` and parts of `@inob/adapters`/`@inob/scan`. Browser rendering, the Web Component UI, infrastructure (SAM/Amplify), and external-service wiring use snapshot, example, and mock-based tests instead. The Correctness Properties section lists only the properties that pass the "for all inputs X, P(X) holds" test.

### Gap closure (G1–G20) design decisions

The two app specs listed features they need from the skeleton ("Skeleton gaps"). Requirements 91–98 and the extended criteria close all of them. These decisions shape the code below:

- **Core stays pure with delays (Assumption 32).** Core owns no timer. A Delayed_Entry makes `step` return a `schedule` Reaction and records the entry in `state.pending`. The Runtime Scheduler later delivers the built-in Event `after` and `step` applies the deferred effects. Per-state timer intervals come from the pure function `timerIntervals(config, state)`. The Boundary_Check rejects `setTimeout`, `setInterval`, `requestAnimationFrame`, `Date.now`, and `performance.now` anywhere in Core (Requirement 98.14).
- **Claim is a Reaction (Assumption 31).** `claim: true` adds `claim: true` to the merged Reaction, so `step` keeps its signature. The Runtime skips the Reply_Selector, the fallback line, and Tier 3 when it sees a Claim or a `"handled"` Reply_Hook result. The Decider still runs because guards read `decide.<question>`.
- **One reference syntax.** `event.<field>` works in guards, op `to`/`value`/`by`, and Emit_Entry payloads; `state.<var>` works in guards and Emit_Entry payloads. A single resolver (`src/rules/refs.ts`) is shared by ops, emits, and the guard evaluator, so the three cannot disagree.
- **Two coordinate spaces, one converter (Assumption 30).** Stage_Pixels for `pick`, `movePart`, `getScreenBounds`, and Slot_Rects; Normalized_Stage_Coordinates for gestures and HandFrames. `<inob-stage>` owns `toPixels`/`toNormalized`, and both are plain multiplications by the current Stage size, so the round trip is exact to 1e-9.
- **Renderers get a Stage context and a path resolver.** `load(folderUrl, manifest, opts)` gains an optional `opts` with `stage` (scene, camera, size) and `resolve(rel)`. Folder Objects resolve against the folder URL; In_Memory_Objects resolve to object URLs (Requirement 95.3). No Service Worker is needed.
- **One check module for Node and browser (Assumption 37).** `@inob/scan` splits validation into `checks.ts` (pure, no Node built-ins) and `validate.ts` (file system, symlinks, `--check`). `@inob/scan/browser` re-exports `checks.ts` as `validateObject` and a pure sprite scanner shared with the Node scanner, so both produce identical bytes.
- **Runtime assets are data.** `runtime-assets.json` lists every WASM, worker, worklet, and model file. The Vite plugin, the CSP builder, `configureAssets`, and the README table are all generated from that one file.
- **Camera data never leaves the browser (Assumption 35).** The Gemini image plugin accepts only branded `UserImage` values created from a `File`/`Blob` or from a canvas plus a trusted submit event. Every camera type is rejected by a runtime type check, each image needs a consent dialog confirmation, and re-encoding through a canvas strips EXIF.

| Gap | Design section(s) |
|---|---|
| G1 detach/attach/isDetached/movePart, VRM Parts, `pick` space | `./render` interface, `GlbRenderer` parts code, `VrmRenderer` parts |
| G2 `setPartOpacity`, `setOpacity` | `./render` interface, `GlbRenderer` parts code |
| G3 `claim`, `onBeforeReply` | `object-schema.ts`, `engine.ts`, `runtime.ts` `processEvent` |
| G4 GLB mouth morphs | `manifest-types.ts` `ManifestMouth`, `scan-glb.ts`, `GlbRenderer.setMouth` |
| G5 AI reactions on `reaction` channel, `clearHighlights` | `event-bus.ts`, `slow-lane.ts` note, `./render` interface |
| G6 captions, `hide` | `inob-subtitle` captions, `inob-settings` `hide` |
| G7 `speech_start`/`speech_end` | `utterance-tracker.ts`, `speech-arbiter.ts` |
| G8 Stage background, framing, lighting, fog | `<inob-stage>` presentation |
| G9 Runtime_Asset_List, Vite plugin, CSP | `./assets`, `@inob/adapters/vite` |
| G10 root vitest projects | root `vitest.config.ts` |
| G11 Camera_Pipeline | `camera-pipeline.ts`, `./vision` (pose tracker, landmark map) |
| G12 Pointer_Fallback `input`, `setKeyboardAnchor` | `pointer-fallback.ts` |
| G13 `getScreenBounds`, Slot_Rects | `./render` interface, `<inob-stage>` geometry |
| G14 `addObjectFromFiles`, `removeObject` | `in-memory.ts`, `runtime.ts` |
| G15 `@inob/scan/browser` | `src/browser.ts`, `src/checks.ts`, `src/sprite-core.ts` |
| G16 Chat_Box targets | `chat-targets.ts`, `<inob-chat>` |
| G17 App_Settings | `settings-store.ts` extension |
| G18 `pause`/`resume` | `scheduler.ts`, `held-queue.ts`, `runtime.ts` |
| G19 `after_ms`, `by_state` | `object-schema.ts`, `engine.ts`, `timers.ts` (Core), `scheduler.ts` |
| G20 Emit payloads, `by: event.<field>`, `fanout.skip` | `object-schema.ts`, `refs.ts`, `emit.ts`, `fanout.ts`, `event-bus.ts` |

## Architecture

### Package dependency graph (allowed import edges)

```mermaid
graph TD
  Projects["project-1 / project-2"]
  Runtime["@inob/runtime"]
  Adapters["@inob/adapters"]
  Core["@inob/core"]
  Proxy["@inob/proxy"]
  ProxyClient["@inob/proxy/client"]
  AdaptersLLM["@inob/adapters/llm"]
  Scan["@inob/scan"]
  Mcp["@inob/vrm-inspector-mcp"]

  Projects --> Runtime
  Projects --> Adapters
  Projects --> Core
  Projects --> Proxy
  Projects --> Scan

  Runtime --> Core
  Runtime --> Adapters
  Runtime --> ProxyClient

  Adapters --> Core
  Adapters --> ProxyClient

  Proxy --> Core
  Proxy --> AdaptersLLM

  Scan --> Core
  Mcp --> Scan
  Mcp --> Core
```

Rules enforced by `npm run check:boundaries` (Requirement 2):

- The skeleton contains zero imports resolving into `/project-1` or `/project-2`.
- Projects import skeleton code only through package names and `exports` subpaths (no relative paths into `/skeleton`, no deep imports).
- `@inob/core` imports no browser globals, DOM types, `three`, `pixi.js`, `@inob/runtime`, or `@inob/adapters`.
- Only these edges are legal between skeleton packages: Runtime→(Core, Adapters, `@inob/proxy/client`); Adapters→(Core, `@inob/proxy/client`); Proxy→(Core, `@inob/adapters/llm`); Scan→Core; Mcp→(Scan, Core).
- `@inob/proxy/client` imports no proxy server code, no Node built-ins, no env readers.
- `@inob/adapters/llm` imports no browser globals or DOM types (so the proxy can run the provider clients in Node).
- `@inob/scan/browser` imports no Node built-ins (`node:*`, `fs`, `path`, `crypto`, ...), no `@gltf-transform/core` `NodeIO`, and no env readers (Requirement 2.11, 96.8).
- `@inob/adapters/vite` is imported only from files named `vite.config.*`, `vitest.config.*`, or under `scripts/` (Requirement 2.12).
- `@inob/core` source contains zero references to `setTimeout`, `setInterval`, `requestAnimationFrame`, `Date.now`, or `performance.now` (Requirement 98.14).

### Delayed entries, claim, and the Reply_Hook (gap closure)

```mermaid
sequenceDiagram
  participant App
  participant RT as Runtime processEvent
  participant Core as Core step()
  participant S as Scheduler
  participant FL as Fast Lane

  App->>RT: text "hello" (or slash, click, ...)
  RT->>RT: Decider (text/voice only)
  RT->>Core: step(config, state, event, seed)
  Core-->>RT: state' (pending[on.slash.0]), reactions {schedule, claim?, ...}
  RT->>FL: apply reactions (merge rule)
  FL->>S: schedule {entry_ref, after_ms, replace?}
  RT->>RT: claim? skip Reply_Selector + Tier 3
  RT->>RT: else onBeforeReply(id, event, decisions) == "handled"? skip
  RT->>RT: else selectReply -> tier1 / tier3 / fallback
  RT->>Core: timerIntervals(config, state') changed? -> S.restartTimer
  Note over S: after_ms later (held while paused)
  S->>RT: Event "after" {entry_ref, original}
  RT->>Core: step(..., after)
  Core-->>RT: deferred do/play/ask_ai/emit applied (unless cancel_if), then when-guards
```

### Event flow: fast lane and slow lane

```mermaid
flowchart TD
  subgraph Inputs
    T[Text box]
    M[Microphone + VAD]
    C[Mouse / part click]
    Cam[Camera hands / pointer fallback]
    Tm[Timers]
    Ob[Other objects]
  end

  T --> EB[Event Bus]
  M --> EB
  C --> EB
  Cam --> EB
  Tm --> EB
  Ob --> EB

  EB --> DEC{text or voice?}
  DEC -- yes --> D[Decider: choice / yesno]
  DEC -- no --> RE
  D --> RE[Rules Engine step]

  RE --> FL[Fast Lane]
  FL --> ACT[play action + sound + bark]
  FL --> SEL[Reply Selector]

  SEL -- tier1 --> SAY[speak hardcoded reply]
  SEL -- tier3 / ask_ai --> SL[Slow Lane]

  SL --> PC[Proxy Client -> Proxy -> Brain Chain]
  PC --> SP[Stream Parser]
  SP --> RV[Response Validator]
  RV --> SAN[Sanitizer]
  SAN --> CH[Sentence Chunker]
  CH --> ARB[Speech Arbiter]
  ARB --> TTS[TTS chain + Lip Sync]

  RE --> FAN[others.<event> fan-out, depth<=3, fanout.skip, emit payloads]
  FAN --> EB
  RE --> SCH[Scheduler: timers + Delayed_Entries]
  SCH -- "timer.<name> / after" --> EB
  FL --> BUS[(Bus_Channels: reaction, state, speech, gesture, hand_frame, objects, settings, lifecycle, error)]
```

The fast lane never makes a network call and targets under 16 ms from event arrival to reactions applied (Requirement 36, 89.1). The slow lane runs in the background; TTS starts on the first full sentence while the LLM is still streaming (Requirement 37).

### Reply tiers

```mermaid
flowchart LR
  IN[text/voice event] --> DECIDE[Decider answers decide questions]
  DECIDE --> RS{Reply Selector + ai.mode}
  RS -- match, conf >= min_confidence --> T1[Tier 1: hardcoded reply ~0ms]
  RS -- no match, mode=fallback/always --> T3[Tier 3: AI stream]
  EVT[event reaction with bark] --> T2[Tier 2: bark, instant]
  T3 -- timeout / error / quota --> FB[Fallback line]
  FB --> T1b[ask_ai.fallback -> best tier1 -> default reply -> barks.idle -> 'Hmm.']
```

### Proxy request flow (streaming)

```mermaid
sequenceDiagram
  participant B as Browser (Proxy Client)
  participant P as Proxy handler (Lambda/Dev)
  participant RL as Rate Limiter
  participant BC as Brain Chain
  participant U as Upstream provider

  B->>P: POST /llm (object id, brain, messages)
  P->>P: CORS allowlist + body size + zod validate
  P->>RL: check per-IP + daily cap
  RL-->>P: ok / 429
  P->>P: filter brain by INOB_ALLOWED_KEY_NAMES, refuse local presets if hosted
  P-->>B: SSE meta {provider, model}
  loop brain entries in order
    P->>BC: try entry
    BC->>U: stream (OpenAI/Anthropic/Gemini protocol)
    alt rate_limit before first token
      U-->>BC: 429
      BC->>BC: skip entry 60s, try next
    else first token sent then error
      U-->>BC: error
      BC-->>B: SSE error, stop
    else success
      U-->>BC: token stream
      BC-->>B: SSE delta * N
    end
  end
  P-->>B: SSE done
```

### Deploy topology

```mermaid
graph LR
  subgraph AWS
    A1[Amplify app: project-1 appRoot=project-1]
    A2[Amplify app: project-2 appRoot=project-2]
    L[Lambda nodejs22.x<br/>Function URL<br/>RESPONSE_STREAM]
    SM[Secrets Manager / Lambda env]
  end
  U[Judge browser] --> A1
  U --> A2
  A1 -- VITE_INOB_PUBLIC_PROXY_URL --> L
  A2 -- VITE_INOB_PUBLIC_PROXY_URL --> L
  L --> SM
  L --> Gemini[Gemini free tier]
  L --> NVIDIA[NVIDIA free models]
```

Local development mirrors this: Vite dev server per project plus a local Node dev proxy that runs the **same** handler module, with Vite forwarding `/api/*` to the dev proxy (Requirement 59).

## Repository file tree

Every file the builder creates. Files marked *(generated)* are produced by a command, not hand-written, but the command that writes them is listed.

```
inob/
├── package.json                         root npm workspaces + all root scripts
├── package-lock.json                    (generated by npm install)
├── tsconfig.base.json                   shared compiler options (strict)
├── tsconfig.json                        root references to every package
├── vitest.config.ts                     root vitest "projects" config
├── eslint.config.js                     flat config incl. boundary rules
├── .gitignore
├── .env.example
├── amplify.yml                          two monorepo appRoot builds
├── LICENSE                              MIT
├── ASSETS-LICENSE.md
├── README.md
├── .kiro/
│   ├── specs/
│   │   ├── inob-skeleton/               (this spec)
│   │   ├── dr-bonez-anatomy-tutor/      (sibling spec)
│   │   └── slash-a-fiend-camera-slasher/(sibling spec)
│   ├── steering/
│   │   ├── boundaries.md                inclusion: always
│   │   ├── object-yaml.md               inclusion: fileMatch **/object.yaml
│   │   └── testing.md                   inclusion: fileMatch **/*.test.ts
│   ├── hooks/
│   │   ├── validate-object-yaml.json    PostFileSave **/object.yaml
│   │   └── test-core.json               PostFileSave inob-core/**
│   └── settings/
│       └── mcp.json                     registers vrm-inspector
├── skeleton/
│   ├── packages/
│   │   ├── inob-core/
│   │   │   ├── package.json
│   │   │   ├── tsconfig.json            lib excludes DOM
│   │   │   ├── README.md
│   │   │   ├── src/
│   │   │   │   ├── index.ts             public barrel (exports ".")
│   │   │   │   ├── schema/
│   │   │   │   │   ├── object-schema.ts zod schema for object.yaml
│   │   │   │   │   ├── defaults.ts      default application
│   │   │   │   │   ├── json-schema.ts   JSON Schema generator
│   │   │   │   │   └── reserved.ts      reserved words
│   │   │   │   ├── parse/
│   │   │   │   │   ├── parse-object.ts  YAML->Object_Config + errors
│   │   │   │   │   └── serialize-object.ts Object_Config->YAML
│   │   │   │   ├── manifest/
│   │   │   │   │   ├── manifest-types.ts
│   │   │   │   │   └── manifest-schema.ts
│   │   │   │   ├── guard/
│   │   │   │   │   ├── tokenizer.ts
│   │   │   │   │   ├── parser.ts        recursive descent, no eval
│   │   │   │   │   ├── evaluator.ts
│   │   │   │   │   ├── printer.ts
│   │   │   │   │   └── ast.ts
│   │   │   │   ├── rules/
│   │   │   │   │   ├── engine.ts        step(config,state,event,seed)
│   │   │   │   │   ├── ops.ts           set/inc/dec/add/remove/toggle + clamp
│   │   │   │   │   ├── reactions.ts     merge rule
│   │   │   │   │   └── state.ts         init + types
│   │   │   │   ├── decider/
│   │   │   │   │   ├── types.ts         Decider interface + Decision
│   │   │   │   │   └── keyword-decider.ts
│   │   │   │   ├── reply/
│   │   │   │   │   └── selector.ts      tier1/tier3/none
│   │   │   │   ├── prompt/
│   │   │   │   │   └── builder.ts       system+user messages
│   │   │   │   ├── stream/
│   │   │   │   │   ├── tag-parser.ts    chunk-boundary safe
│   │   │   │   │   └── validator.ts     response validator
│   │   │   │   ├── text/
│   │   │   │   │   ├── sanitizer.ts     display + speech text
│   │   │   │   │   └── chunker.ts       sentence chunker
│   │   │   │   ├── random/
│   │   │   │   │   └── rng.ts           seeded PRNG (mulberry32)
│   │   │   │   └── util/
│   │   │   │       └── result.ts        Result<T, Issue[]>
│   │   │   └── test/
│   │   │       ├── object-schema.test.ts
│   │   │       ├── parse-object.test.ts
│   │   │       ├── parse-object.property.test.ts
│   │   │       ├── guard.test.ts
│   │   │       ├── guard.property.test.ts
│   │   │       ├── engine.test.ts
│   │   │       ├── engine.property.test.ts
│   │   │       ├── keyword-decider.test.ts
│   │   │       ├── selector.test.ts
│   │   │       ├── builder.test.ts
│   │   │       ├── builder.property.test.ts
│   │   │       ├── tag-parser.test.ts
│   │   │       ├── tag-parser.property.test.ts
│   │   │       ├── validator.test.ts
│   │   │       ├── validator.property.test.ts
│   │   │       ├── sanitizer.test.ts
│   │   │       ├── sanitizer.property.test.ts
│   │   │       └── chunker.property.test.ts
│   │   ├── inob-runtime/
│   │   │   ├── package.json             exports ".", "./ui", "./theme.css"
│   │   │   ├── tsconfig.json
│   │   │   ├── README.md
│   │   │   ├── src/
│   │   │   │   ├── index.ts
│   │   │   │   ├── event-bus.ts
│   │   │   │   ├── runtime.ts           addObject/removeObject/...
│   │   │   │   ├── object-instance.ts   per-object state + queue
│   │   │   │   ├── fast-lane.ts
│   │   │   │   ├── slow-lane.ts
│   │   │   │   ├── speech-arbiter.ts
│   │   │   │   ├── speech-queue.ts
│   │   │   │   ├── lip-sync.ts
│   │   │   │   ├── object-loader.ts     loadObjectsByTag
│   │   │   │   ├── timers.ts
│   │   │   │   ├── debug.ts             ring buffer of 200 events
│   │   │   │   └── ui/
│   │   │   │       ├── index.ts
│   │   │   │       ├── base-element.ts
│   │   │   │       ├── inob-stage.ts
│   │   │   │       ├── inob-chat.ts
│   │   │   │       ├── inob-subtitle.ts
│   │   │   │       ├── inob-settings.ts
│   │   │   │       ├── inob-loading.ts
│   │   │   │       ├── inob-source-badge.ts
│   │   │   │       ├── settings-store.ts
│   │   │   │       └── theme.css
│   │   │   └── test/
│   │   │       ├── event-bus.test.ts
│   │   │       ├── fast-lane.test.ts
│   │   │       ├── slow-lane.test.ts
│   │   │       ├── speech-arbiter.test.ts
│   │   │       ├── object-loader.test.ts
│   │   │       └── settings-store.test.ts
│   │   ├── inob-adapters/
│   │   │   ├── package.json             exports ./render ./decider ./stt ./tts ./vision ./llm
│   │   │   ├── tsconfig.json
│   │   │   ├── README.md
│   │   │   ├── src/
│   │   │   │   ├── render/
│   │   │   │   │   ├── index.ts
│   │   │   │   │   ├── render-adapter.ts interface
│   │   │   │   │   ├── vrm-renderer.ts
│   │   │   │   │   ├── glb-renderer.ts
│   │   │   │   │   ├── sprite-renderer.ts
│   │   │   │   │   └── procedural-animator.ts  pure transform fn
│   │   │   │   ├── decider/
│   │   │   │   │   ├── index.ts
│   │   │   │   │   ├── local-decider.ts  transformers.js worker
│   │   │   │   │   ├── embed-worker.ts
│   │   │   │   │   └── jev-decider.ts
│   │   │   │   ├── stt/
│   │   │   │   │   ├── index.ts
│   │   │   │   │   ├── stt-adapter.ts
│   │   │   │   │   ├── webspeech-stt.ts
│   │   │   │   │   ├── whisper-stt.ts
│   │   │   │   │   └── vad.ts            @ricky0123/vad-web
│   │   │   │   ├── tts/
│   │   │   │   │   ├── index.ts
│   │   │   │   │   ├── tts-adapter.ts
│   │   │   │   │   ├── voice-chain.ts
│   │   │   │   │   ├── webspeech-tts.ts
│   │   │   │   │   ├── voice-presets.ts
│   │   │   │   │   ├── kokoro-tts.ts
│   │   │   │   │   ├── elevenlabs-tts.ts
│   │   │   │   │   ├── openai-tts.ts
│   │   │   │   │   ├── gpt-sovits-tts.ts
│   │   │   │   │   └── alltalk-tts.ts
│   │   │   │   ├── vision/
│   │   │   │   │   ├── index.ts
│   │   │   │   │   ├── vision-adapter.ts
│   │   │   │   │   ├── mediapipe-hands.ts
│   │   │   │   │   ├── gesture-detector.ts  pure fn
│   │   │   │   │   └── pointer-fallback.ts
│   │   │   │   └── llm/
│   │   │   │       ├── index.ts
│   │   │   │       ├── provider-client.ts  interface
│   │   │   │       ├── openai-client.ts
│   │   │   │       ├── anthropic-client.ts
│   │   │   │       ├── gemini-client.ts
│   │   │   │       ├── sse-parse.ts         pure SSE line parser
│   │   │   │       └── errors.ts            rate_limit / provider_error
│   │   │   └── test/
│   │   │       ├── procedural-animator.property.test.ts
│   │   │       ├── gesture-detector.test.ts
│   │   │       ├── sse-parse.property.test.ts
│   │   │       ├── voice-presets.test.ts
│   │   │       └── openai-client.test.ts
│   │   └── inob-proxy/
│   │       ├── package.json             exports "." "./lambda" "./dev-server" "./client"
│   │       ├── tsconfig.json
│   │       ├── README.md
│   │       ├── template.yaml            AWS SAM
│   │       ├── src/
│   │       │   ├── handler.ts           shared route handler
│   │       │   ├── routes/
│   │       │   │   ├── llm.ts
│   │       │   │   ├── tts.ts
│   │       │   │   ├── decide.ts
│   │       │   │   └── health.ts
│   │       │   ├── brain-chain.ts
│   │       │   ├── presets.ts           provider preset table
│   │       │   ├── rate-limiter.ts      store interface + memory store
│   │       │   ├── keys.ts              allow-list resolution
│   │       │   ├── schema.ts            zod request bodies
│   │       │   ├── cors.ts
│   │       │   ├── lambda.ts            awslambda.streamifyResponse
│   │       │   ├── dev-server.ts        local Node http server
│   │       │   └── client.ts            browser proxy client (exports ./client)
│   │       └── test/
│   │           ├── handler.test.ts
│   │           ├── rate-limiter.test.ts
│   │           ├── keys.test.ts
│   │           └── brain-chain.test.ts
│   ├── tools/
│   │   ├── inob-scan/
│   │   │   ├── package.json             bin inob-scan, inob-validate
│   │   │   ├── tsconfig.json
│   │   │   ├── README.md
│   │   │   ├── src/
│   │   │   │   ├── index.ts             scan API
│   │   │   │   ├── scan-glb.ts
│   │   │   │   ├── scan-vrm.ts
│   │   │   │   ├── scan-sprite.ts
│   │   │   │   ├── procedural.ts
│   │   │   │   ├── manifest-write.ts    deterministic serialize
│   │   │   │   ├── hash.ts              sha256
│   │   │   │   ├── index-write.ts       objects-index.json
│   │   │   │   ├── validate.ts          cross-reference checks
│   │   │   │   ├── findings.ts          error codes + formatting
│   │   │   │   ├── bin-scan.ts          #!/usr/bin/env node
│   │   │   │   └── bin-validate.ts
│   │   │   └── test/
│   │   │       ├── scan-glb.test.ts
│   │   │       ├── scan-sprite.test.ts
│   │   │       ├── manifest-determinism.property.test.ts
│   │   │       ├── validate.test.ts
│   │   │       └── fixtures/            sample glb/vrm/aseprite/texturepacker + bad folders
│   │   └── vrm-inspector-mcp/
│   │       ├── package.json             bin vrm-inspector-mcp
│   │       ├── tsconfig.json
│   │       ├── README.md
│   │       ├── src/
│   │       │   ├── server.ts            stdio MCP server
│   │       │   ├── tools.ts             tool handlers
│   │       │   └── safe-path.ts         root confinement
│   │       └── test/
│   │           └── tools.test.ts        in-memory transport
│   ├── powers/
│   │   └── inob/
│   │       ├── plugin.json
│   │       ├── mcp.json
│   │       └── skills/
│   │           ├── new-object/SKILL.md
│   │           ├── wire-brain/SKILL.md
│   │           ├── add-voice/SKILL.md
│   │           ├── draw-to-3d/SKILL.md
│   │           ├── blender-organs/SKILL.md
│   │           └── blender-export/SKILL.md
│   ├── recipes/
│   │   ├── tauri-desktop.md
│   │   ├── gpt-sovits-server.md
│   │   ├── draw-to-3d.md
│   │   └── blender.md
│   └── templates/
│       └── object-template/
│           ├── object.yaml
│           ├── model.glb                CC0 asset
│           ├── sounds/hit.ogg           CC0 asset
│           └── manifest.json            (generated by inob-scan)
├── project-1/                           (sibling spec dr-bonez-anatomy-tutor)
└── project-2/                           (sibling spec slash-a-fiend-camera-slasher)
```

### Gap-closure file additions (Requirements 91–98 and extended criteria)

These files are added to the tree above. Existing files that change are listed in the second block.

```
skeleton/packages/inob-core/src/
├── rules/refs.ts                 resolveRef(): event.<field> / state.<var> (shared by ops, emit, guards)
├── rules/emit.ts                 resolveEmits(): Emit_Entry -> { name, payload }
├── rules/fanout.ts               fanoutSkips(config, name), BUILTIN_NO_FANOUT
├── rules/delayed.ts              entryRef(), lookupEntry(), MAX_PENDING
└── rules/timers.ts               timerIntervals(config, state) (pure)
skeleton/packages/inob-core/test/
├── refs.test.ts
├── delayed.test.ts
├── delayed.property.test.ts      Properties 28-30
├── timers.property.test.ts       Property 31
├── emit.property.test.ts         Properties 32-33
└── ops.property.test.ts          Property 34-35

skeleton/packages/inob-runtime/src/
├── runtime.ts                    createRuntime(): processEvent, onBeforeReply, pause/resume, add/remove
├── scheduler.ts                  timers + Delayed_Entries with an injectable clock
├── held-queue.ts                 32-event hold queue per Object (pure)
├── in-memory.ts                  addObjectFromFiles helpers: checkFileKey, object URL resolver, hashes
├── camera-pipeline.ts            runtime.camera
├── utterance-tracker.ts          speech_start / speech_end bookkeeping (pure)
├── look.ts                       runtime.look(): consent + Gemini image request, resolves to LookReply
├── look-reply.ts                 collectLookReply(): validated chunks -> { displayText, speechText, tags } (pure)
└── ui/
    ├── stage-geometry.ts         slot layout, toPixels/toNormalized (pure)
    ├── stage-presentation.ts     background, Lighting_Presets, fog, framing tween (three.js)
    ├── chat-targets.ts           computeTargets() (pure)
    └── consent-dialog.ts         <inob-consent> element + askImageConsent()
skeleton/packages/inob-runtime/test/
├── scheduler.test.ts
├── scheduler.property.test.ts    Property 43
├── held-queue.property.test.ts   Property 42
├── in-memory.test.ts
├── in-memory.property.test.ts    Property 48
├── runtime.test.ts               claim, Reply_Hook, pause/resume, objects channel
├── reply-hook.property.test.ts   Property 41
├── camera-pipeline.test.ts
├── utterance-tracker.property.test.ts  Property 39
├── stage-geometry.property.test.ts     Property 36
├── stage-presentation.test.ts
├── chat-targets.property.test.ts       Property 44
├── inob-subtitle.test.ts
├── inob-settings.test.ts
├── settings-store.property.test.ts     Property 45
├── look.test.ts                  includes the resolved LookReply (53.11)
└── look-reply.property.test.ts   Property 49

skeleton/packages/inob-adapters/
├── runtime-assets.json           Runtime_Asset_List (single source of truth)
├── src/assets/index.ts           configureAssets(), assetUrl(), RUNTIME_ASSETS (exports ./assets)
├── src/assets/csp.ts             buildCsp() (pure, shared with the Vite plugin)
├── src/vite/index.ts             inobAssets(), cspHeader() (exports ./vite, Node only)
├── src/render/part-tray.ts       trayPosition(slot) + tween helpers (pure)
├── src/render/screen-bounds.ts   projectBounds() (pure math over projected points)
├── src/vision/landmark-map.ts    mapLandmark(), mapHandFrame() (pure)
├── src/vision/pose-tracker.ts    classifyPose(), stepPoses() (pure)
├── src/vision/segmenter.ts       createSegmenter() over MediaPipe InteractiveSegmenter, toMask() (pure)
├── src/look/index.ts             exports ./look
├── src/look/user-image.ts        userImageFromFile/Canvas, assertUserImage, prepareUserImage
└── test/
    ├── part-tray.test.ts
    ├── glb-renderer.test.ts      detach/attach/opacity/mouth with a headless three scene
    ├── sprite-renderer.test.ts   opacity, bounds
    ├── landmark-map.property.test.ts   Property 37
    ├── pose-tracker.property.test.ts   Property 38
    ├── camera-emission.test.ts   recorded sequences (Requirement 85.6)
    ├── pointer-fallback.test.ts
    ├── pointer-fallback.property.test.ts  Property 46
    ├── csp.property.test.ts      Property 47
    ├── vite-plugin.test.ts       fixture Vite build (Requirement 85.7)
    ├── segmenter.test.ts         mocked @mediapipe/tasks-vision (Requirement 51.7)
    └── user-image.test.ts        Requirement 85.9

skeleton/tools/inob-scan/src/
├── checks.ts                     pure cross-reference + security + size checks (no Node built-ins)
├── sprite-core.ts                pure sprite JSON -> actions/mouth (shared by Node + browser)
├── manifest-core.ts              buildManifest() + serializeManifest() (pure, shared)
├── hash-web.ts                   sha256Hex() with Web Crypto
└── browser.ts                    exports ./browser: scanSpriteSheet, serializeManifest, validateObject
skeleton/tools/inob-scan/test/
├── scan-glb-mouth.test.ts
├── browser.test.ts
├── browser-scan.property.test.ts Property 40
└── checks.test.ts

project-*/vitest.config.ts        picked up by the root projects list when present (Requirement 83.6)
```

Files from the main tree that change: `schema/object-schema.ts`, `schema/reserved.ts`, `manifest/manifest-types.ts`, `guard/evaluator.ts`, `rules/state.ts`, `rules/ops.ts`, `rules/reactions.ts`, `rules/engine.ts`, `index.ts` (Core); `event-bus.ts`, `object-instance.ts`, `fast-lane.ts`, `slow-lane.ts`, `speech-arbiter.ts`, `lip-sync.ts`, `timers.ts` (now a thin wrapper over `scheduler.ts`), `ui/inob-stage.ts`, `ui/inob-chat.ts`, `ui/inob-subtitle.ts`, `ui/inob-settings.ts`, `ui/settings-store.ts` (Runtime); `render/render-adapter.ts`, `render/glb-renderer.ts`, `render/vrm-renderer.ts`, `render/sprite-renderer.ts`, `vision/*`, `tts/tts-adapter.ts`, `llm/gemini-client.ts` (Adapters); `scan-glb.ts`, `scan-sprite.ts`, `manifest-write.ts`, `hash.ts`, `validate.ts`, `findings.ts` (Scan); `routes/llm.ts`, `schema.ts` (Proxy); `scripts/check-boundaries.mjs`, root `vitest.config.ts`, root `package.json`.

## Root and build configuration files

### `package.json` (workspace root)

```json
{
  "name": "inob",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "engines": { "node": ">=22" },
  "workspaces": [
    "skeleton/packages/*",
    "skeleton/tools/*",
    "project-1",
    "project-2"
  ],
  "scripts": {
    "test": "vitest run",
    "scan": "node skeleton/tools/inob-scan/dist/bin-scan.js .",
    "validate:assets": "node skeleton/tools/inob-scan/dist/bin-validate.js .",
    "build": "tsc -b && npm run build:projects",
    "build:projects": "npm run build --workspace project-1 --if-present && npm run build --workspace project-2 --if-present",
    "dev:anatomy": "node scripts/dev.mjs project-1",
    "dev:slasher": "node scripts/dev.mjs project-2",
    "new:object": "node skeleton/tools/inob-scan/dist/bin-scan.js --new",
    "check:boundaries": "node scripts/check-boundaries.mjs",
    "deploy:proxy": "npm run build --workspace @inob/proxy && sam deploy --config-file skeleton/packages/inob-proxy/samconfig.toml",
    "check:demo": "node scripts/check-demo.mjs",
    "bench:decider": "node scripts/bench-decider.mjs",
    "bench:perf": "node scripts/bench-perf.mjs"
  },
  "devDependencies": {
    "typescript": "^5.6.0",
    "vitest": "^3.2.0",
    "fast-check": "^3.22.0",
    "@types/node": "^22.0.0",
    "eslint": "^9.12.0",
    "typescript-eslint": "^8.8.0",
    "vite": "^5.4.0"
  }
}
```

Note: `new:object`, `check:boundaries`, `check:demo`, and the bench scripts are small `scripts/*.mjs` helpers (plain Node, no build step) so they run before any package is built. `dev.mjs` starts the dev proxy and the project's Vite server together (Requirement 59.4).

### `tsconfig.base.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "verbatimModuleSyntax": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "composite": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "isolatedModules": true
  }
}
```

### `skeleton/packages/inob-core/tsconfig.json` (DOM excluded)

```json
{
  "extends": "../../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "dist",
    "rootDir": "src",
    "lib": ["ES2022"]
  },
  "include": ["src"]
}
```

Every other package extends `tsconfig.base.json`; the browser packages (`inob-runtime`, `inob-adapters`) add `"lib": ["ES2022", "DOM", "DOM.Iterable", "WebWorker"]`. Core's `lib` deliberately omits `DOM` so any accidental use of a browser global fails to compile (Requirement 2.4).

### `skeleton/packages/inob-core/package.json`

```json
{
  "name": "@inob/core",
  "version": "0.1.0",
  "type": "module",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "exports": { ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" } },
  "scripts": { "build": "tsc -b", "test": "vitest run" },
  "dependencies": { "yaml": "^2.5.0", "zod": "^3.23.0" }
}
```

`yaml` (the `eemeli/yaml` package) is used because it exposes a CST/line-column API needed for Requirement 12.2 (errors with line and column) and lets anchors/aliases/custom tags be rejected explicitly (Requirement 12.3, 61.5). `zod` powers the schema and request-body validation.

### Other package.json `exports` (shapes)

```jsonc
// @inob/runtime
"exports": {
  ".":          { "types": "./dist/index.js", "default": "./dist/index.js" },
  "./ui":       { "types": "./dist/ui/index.js", "default": "./dist/ui/index.js" },
  "./theme.css":"./dist/ui/theme.css"
}
// @inob/adapters
"exports": {
  "./render":  "./dist/render/index.js",
  "./decider": "./dist/decider/index.js",
  "./stt":     "./dist/stt/index.js",
  "./tts":     "./dist/tts/index.js",
  "./vision":  "./dist/vision/index.js",
  "./llm":     "./dist/llm/index.js",
  "./assets":  "./dist/assets/index.js",          // configureAssets, RUNTIME_ASSETS (browser + Node)
  "./look":    "./dist/look/index.js",            // Gemini image plugin (User_Images only)
  "./vite":    "./dist/vite/index.js",            // Asset_Plugin, Node only (Requirement 2.12)
  "./runtime-assets.json": "./runtime-assets.json"
}
// @inob/proxy
"exports": {
  ".":           "./dist/handler.js",
  "./lambda":    "./dist/lambda.js",
  "./dev-server":"./dist/dev-server.js",
  "./client":    "./dist/client.js"
}
// @inob/scan
"exports": {
  ".":        "./dist/index.js",
  "./browser":"./dist/browser.js"     // Browser_Scan: no Node built-ins (Requirement 2.11, 96)
},
"bin": { "inob-scan": "dist/bin-scan.js", "inob-validate": "dist/bin-validate.js" }
// @inob/vrm-inspector-mcp
"bin": { "vrm-inspector-mcp": "dist/server.js" }
```

Dependency lists (names only; versions pinned at build time):

- `@inob/runtime`: `@inob/core`, `@inob/adapters`, `@inob/proxy`.
- `@inob/adapters`: `@inob/core`, `@inob/proxy`, `three`, `@pixiv/three-vrm`, `@pixiv/three-vrm-animation`, `pixi.js`, `@mediapipe/tasks-vision`, `@huggingface/transformers`, `@ricky0123/vad-web`, `kokoro-js`.
- `@inob/proxy`: `@inob/core`, `@inob/adapters`, `zod`. Dev dep `@types/aws-lambda`.
- `@inob/scan`: `@inob/core`, `@gltf-transform/core`.
- `@inob/vrm-inspector-mcp`: `@inob/scan`, `@inob/core`, `@modelcontextprotocol/sdk`.

### `vitest.config.ts` (root)

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Requirement 83.6: globs match only files that exist, so a Project folder with no
    // vitest.config.ts is skipped and the remaining projects still run (Requirement 83.7).
    projects: [
      "skeleton/packages/*/vitest.config.ts",
      "skeleton/tools/*/vitest.config.ts",
      "project-*/vitest.config.ts"
    ],
    fileParallelism: true,
  },
});
```

`test.projects` needs Vitest 3.2 or newer (it replaced the deprecated `workspace` option in 3.2, and Vitest 4 removes `workspace`; see the [Vitest 3.2 release notes](https://vitest.dev/blog/vitest-3-2)). The root `package.json` therefore pins `vitest` at `^3.2.0`. A Project config only needs a name, for example `export default defineConfig({ test: { name: "project-2", include: ["test/**/*.test.ts"] } })`. A smoke test in `skeleton/test/root-config.test.ts` (Requirement 83.6, 83.7) reads the root config, asserts the three globs are present, and runs `vitest list --project` in a temp copy of the repository with `project-2/vitest.config.ts` deleted, expecting exit code 0.

Each package has a one-line `vitest.config.ts` naming itself (so `--project inob-core` works, Requirement 81.2):

```ts
import { defineConfig } from "vitest/config";
export default defineConfig({ test: { name: "inob-core", include: ["test/**/*.test.ts"] } });
```

Property-test defaults (Requirement 83.2, 84): a shared `test/setup.ts` sets `fc.configureGlobal({ numRuns: 200 })` and prints the seed on failure (fast-check does this by default; the shared config fixes `numRuns`).

### `.gitignore`

```
node_modules/
dist/
.env
.env.*.local
*.tsbuildinfo
.vite/
.cache/
.transformers-cache/
coverage/
.aws-sam/
project-*/dist/
```

`.kiro/` is **not** listed; it is committed (Requirement 1.6).

### `.env.example`

```bash
# ---- Proxy settings ----
INOB_PROXY_PORT=8787
INOB_ALLOWED_KEY_NAMES=GEMINI_KEY_1,NVIDIA_KEY_1,ELEVEN_KEY,OPENAI_KEY,JEV_API_KEY
INOB_CORS_ORIGINS=http://localhost:5173,http://localhost:5174
INOB_RATE_PER_MIN=20
INOB_DAILY_CAP=3000
INOB_HOSTED=false            # true on Lambda; refuses local providers

# ---- LLM keys (values live only here or in Lambda env; names go in object.yaml) ----
GEMINI_KEY_1=
NVIDIA_KEY_1=
OPENAI_KEY=

# ---- TTS keys ----
ELEVEN_KEY=

# ---- Decider ----
JEV_API_KEY=

# ---- Local TTS server URLs (dev proxy only) ----
GPT_SOVITS_URL=http://localhost:9880
ALLTALK_URL=http://localhost:7851

# ---- Client-exposed (must start with VITE_INOB_PUBLIC_) ----
VITE_INOB_PUBLIC_PROXY_URL=http://localhost:8787
```

### `skeleton/packages/inob-proxy/template.yaml` (AWS SAM)

```yaml
AWSTemplateFormatVersion: "2010-09-09"
Transform: AWS::Serverless-2016-10-31
Description: inob LLM/TTS/decide proxy (streaming)

Parameters:
  ReservedConcurrency: { Type: Number, Default: 5 }
  CorsOrigins:         { Type: String }
  AllowedKeyNames:     { Type: String }
  SecretArn:           { Type: String, Default: "" }

Conditions:
  UseSecret: !Not [ !Equals [ !Ref SecretArn, "" ] ]

Resources:
  ProxyFn:
    Type: AWS::Serverless::Function
    Properties:
      Runtime: nodejs22.x
      Handler: dist/lambda.handler
      CodeUri: .
      MemorySize: 256
      Timeout: 30
      ReservedConcurrentExecutions: !Ref ReservedConcurrency
      Environment:
        Variables:
          INOB_HOSTED: "true"
          INOB_CORS_ORIGINS: !Ref CorsOrigins
          INOB_ALLOWED_KEY_NAMES: !Ref AllowedKeyNames
          INOB_SECRET_ARN: !Ref SecretArn
      Policies:
        - !If
          - UseSecret
          - { Statement: [ { Effect: Allow, Action: [ "secretsmanager:GetSecretValue" ], Resource: !Ref SecretArn } ] }
          - !Ref "AWS::NoValue"
      FunctionUrlConfig:
        AuthType: NONE
        InvokeMode: RESPONSE_STREAM
        Cors:
          AllowOrigins: [ "*" ]       # real check is in-handler against INOB_CORS_ORIGINS
          AllowMethods: [ POST, GET ]

Outputs:
  ProxyUrl:
    Description: Function URL for VITE_INOB_PUBLIC_PROXY_URL
    Value: !GetAtt ProxyFnUrl.FunctionUrl
```

### `amplify.yml`

```yaml
version: 1
applications:
  - appRoot: project-1
    frontend:
      phases:
        preBuild: { commands: [ "cd ../ && npm ci", "npm run build --workspace @inob/core --workspace @inob/runtime --workspace @inob/adapters --workspace @inob/proxy --workspace @inob/scan", "npm run validate:assets" ] }
        build:    { commands: [ "npm run build --workspace project-1" ] }
      artifacts: { baseDirectory: dist, files: [ "**/*" ] }
      cache: { paths: [ "../node_modules/**/*" ] }
  - appRoot: project-2
    frontend:
      phases:
        preBuild: { commands: [ "cd ../ && npm ci", "npm run build --workspace @inob/core --workspace @inob/runtime --workspace @inob/adapters --workspace @inob/proxy --workspace @inob/scan", "npm run validate:assets" ] }
        build:    { commands: [ "npm run build --workspace project-2" ] }
      artifacts: { baseDirectory: dist, files: [ "**/*" ] }
      cache: { paths: [ "../node_modules/**/*" ] }
```

The `validate:assets` call in `preBuild` makes the build fail on any asset error (Requirement 63.4). Each project's Vite build copies its object folders (including `manifest.json`) into `dist` (Requirement 63.3) via `publicDir`/a copy plugin defined in the project spec.

### `scripts/check-boundaries.mjs` (behavior, Requirements 2 and 3)

A plain Node script (no build needed) that:

1. Globs every `*.ts`/`*.tsx`/`*.js` under `skeleton/` and `project-*/` (excluding `dist`, `node_modules`, `test/fixtures`).
2. Extracts every `import`/`export ... from`/dynamic `import(...)` specifier with its line number using a line-by-line regex scan.
3. Resolves each specifier to a package or a file path and checks it against the allowed-edge table. Reports `path:line specifier -> reason` for each violation (criteria 2.1, 2.2, 2.3, 2.5, 2.7, 2.10).
4. For `@inob/proxy/client`: asserts its transitive imports include no Node built-ins or server files (2.8). For `@inob/adapters/llm`: asserts no DOM globals (2.9).
5. For each project with a `package.json`: asserts deps list all five packages (3.1), source imports at least one export from core/runtime/adapters/proxy (3.2), and a `validate:assets` script exists (3.3). Missing `package.json` → warn and skip (3.5).
6. For `@inob/scan/browser` (`skeleton/tools/inob-scan/src/browser.ts` and its transitive local imports): reports any `node:*` or bare Node built-in specifier (`fs`, `path`, `crypto`, `os`, `url`, `child_process`, `stream`, `buffer`), any `NodeIO` import from `@gltf-transform/core`, and any `process.env` reference (2.11).
7. Reports every import of `@inob/adapters/vite` whose file name does not match `/(^|\/)(vite|vitest)\.config\.[cm]?[jt]s$/` and is not under `scripts/` (2.12).
8. Scans every file under `skeleton/packages/inob-core/src/` for the regex `\b(setTimeout|setInterval|requestAnimationFrame|Date\.now|performance\.now)\b` outside comments and reports `path:line` for each hit (98.14).
9. Exits non-zero if any violation is found (2.6, 2.10, 3.4).

```js
// scripts/check-boundaries.mjs (excerpt for the gap-closure rules)
const NODE_BUILTINS = /^(node:|fs$|fs\/|path$|crypto$|os$|url$|child_process$|stream$|buffer$)/;
const CORE_TIME_RE = /\b(setTimeout|setInterval|requestAnimationFrame|Date\.now|performance\.now)\b/;
const VITE_CONFIG_RE = /(^|\/)(vite|vitest)\.config\.[cm]?[jt]s$/;

export function checkScanBrowser(file, imports, text, report) {
  for (const { spec, line } of imports) {
    if (NODE_BUILTINS.test(spec)) report(file, line, `${spec} -> Node built-in in @inob/scan/browser (2.11)`);
    if (spec === "@gltf-transform/core" && /\bNodeIO\b/.test(text)) report(file, line, "NodeIO in @inob/scan/browser (2.11)");
  }
  text.split("\n").forEach((l, i) => { if (/process\.env/.test(l)) report(file, i + 1, "env reader in @inob/scan/browser (2.11)"); });
}
export function checkViteImport(file, imports, report) {
  for (const { spec, line } of imports)
    if (spec === "@inob/adapters/vite" && !VITE_CONFIG_RE.test(file) && !file.startsWith("scripts/"))
      report(file, line, "@inob/adapters/vite outside a Vite/build config (2.12)");
}
export function checkCoreTime(file, text, report) {
  text.split("\n").forEach((l, i) => {
    const code = l.replace(/\/\/.*$/, "");          // ignore line comments
    if (CORE_TIME_RE.test(code)) report(file, i + 1, `${code.match(CORE_TIME_RE)[1]} in @inob/core (98.14)`);
  });
}
```

## Components and Interfaces

The six packages below are specified in build order. Each subsection gives the public interface, the key implementation code, and the requirement each piece satisfies. Import edges between packages follow the allowed-edge table in the Architecture section.

### `@inob/core`

Core is pure TypeScript. Every function below is deterministic and side-effect free (no clock, no network, no `Math.random`, no DOM). This is what makes the property tests meaningful and lets a session be replayed exactly.

### `src/util/result.ts`

```ts
export interface Issue {
  path: string;        // field path, e.g. "when[1].if"
  line?: number;       // 1-based
  column?: number;     // 1-based
  code: string;        // stable machine code, e.g. "E_SCHEMA"
  message: string;     // plain-language
  severity: "error" | "warning";
}

export type Result<T> =
  | { ok: true; value: T; warnings: Issue[] }
  | { ok: false; errors: Issue[]; warnings: Issue[] };

export const ok = <T>(value: T, warnings: Issue[] = []): Result<T> =>
  ({ ok: true, value, warnings });
export const err = (errors: Issue[], warnings: Issue[] = []): Result<never> =>
  ({ ok: false, errors, warnings });

export const issue = (
  code: string, message: string, path = "",
  severity: Issue["severity"] = "error",
  loc?: { line?: number; column?: number },
): Issue => ({ code, message, path, severity, line: loc?.line, column: loc?.column });
```

### `src/random/rng.ts` — seeded PRNG (no global random)

```ts
// mulberry32: tiny, fast, deterministic 32-bit PRNG.
export interface Rng { next(): number; }

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return {
    next() {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

// Pick an index in [0,len), avoiding `prev` when len >= 2 (Requirement 9.7).
export function pickIndex(rng: Rng, len: number, prev: number): number {
  if (len <= 1) return 0;
  const r = Math.floor(rng.next() * (len - 1));
  return r >= prev ? r + 1 : r; // maps [0,len-1) onto [0,len)\{prev}
}
```

### `src/schema/reserved.ts`

```ts
export const RESERVED_WORDS = new Set([
  "and", "or", "not", "in", "true", "false", "event", "decide", "others",
]);
export const IDENT_RE = /^[a-z][a-z0-9_]{0,31}$/;
export const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const TAG_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
export const KEY_NAME_RE = /^[A-Z][A-Z0-9_]{1,63}$/;
export const EVENT_NAME_RE = /^(others\.)?[a-z][a-z0-9_.]{0,63}$/;
export const LOCAL_PROVIDERS = new Set([
  "ollama", "lmstudio", "llamacpp", "koboldcpp", "oobabooga",
]);

// ---- gap closure (Requirements 11.10–11.15, 24.6–24.9, 98) ----
export const EVENT_REF_RE = /^event\.[a-z][a-z0-9_]{0,31}$/;       // event.<field>
export const STATE_REF_RE = /^state\.[a-z][a-z0-9_]{0,31}$/;       // state.<var>
export const EMIT_FIELD_RE = /^[a-z][a-z0-9_]{0,31}$/;             // Emit_Entry payload field (11.13)
export const EMIT_FORBIDDEN_FIELDS = new Set(["source_id", "depth"]);
export const FANOUT_PATTERN_RE = /^(others\.)?[a-z][a-z0-9_.]{0,63}?(\.\*)?$/; // exact or prefix ".*" (11.14)
export const RESERVED_EVENT_AFTER = "after";                       // Delayed_Entry delivery (11.15, 98.4)
export const BUILTIN_NO_FANOUT = new Set(["after", "pause", "resume"]); // 24.9
export const CLAIMABLE_EVENTS = new Set(["text", "voice"]);        // 11.10, 29.10
export const MAX_PENDING = 16;                                     // 98.8
```

### `src/manifest/manifest-types.ts`

```ts
export type ModelType = "glb" | "vrm" | "sprite";
export type ActionSource = "clip" | "vrma" | "sprite-tag" | "procedural";

export interface ManifestAction {
  name: string;
  source: ActionSource;
  duration_ms: number;
  loop?: boolean;
  from?: number;        // sprite-tag
  to?: number;          // sprite-tag
  direction?: "forward" | "reverse" | "pingpong";
}
export interface ManifestPart { name: string; kind: "mesh" | "node"; }

export interface Manifest {
  manifest_version: 1;
  scanner_version: string;
  object_id: string;
  model_type: ModelType;
  source_hashes: Record<string, string>; // relative path -> sha256
  actions: ManifestAction[];
  expressions: string[];
  parts: ManifestPart[];
  bones: string[];
  mouth: ManifestMouth[]; // Lip_Sync sources, sorted by shape (Requirements 13.7, 14.4, 15.3)
  sounds: string[];       // sound file relative paths found
  has_voice_ref: boolean;
  warnings: string[];
}

export type MouthShape = "aa" | "ih" | "ou";
// One Lip_Sync source per shape.
//  - GLB (13.7): shape = morph target name, meshes = every mesh whose extras.targetNames holds it.
//  - VRM (14.4): shape = VRM expression name, meshes = [] (driven by the expression manager).
//  - Sprite (15.3): shape = "open", meshes = [], action = "mouth_open" | "talk".
export interface ManifestMouth {
  shape: MouthShape | "open";
  meshes: string[];   // sorted
  action?: string;
}
export const mouthShapes = (m: Manifest): string[] => m.mouth.map(e => e.shape);

export const MANIFEST_VERSION = 1 as const;
```

### `src/schema/object-schema.ts` — the full zod schema (Requirements 5–11)

```ts
import { z } from "zod";
import {
  IDENT_RE, ID_RE, TAG_RE, KEY_NAME_RE, EVENT_NAME_RE,
  RESERVED_WORDS, LOCAL_PROVIDERS,
  EVENT_REF_RE, STATE_REF_RE, EMIT_FIELD_RE, EMIT_FORBIDDEN_FIELDS, FANOUT_PATTERN_RE,
} from "./reserved.js";

const nonEmpty = z.string().min(1);

// ---- value literal used by ops and guards ----
const Literal = z.union([z.string(), z.number(), z.boolean()]);
// A string matching EVENT_REF_RE is a reference; any other string is a literal (Requirement 11.8).
const EventRef = z.string().regex(EVENT_REF_RE);
const OpValue = z.union([EventRef, Literal]);
// Requirement 11.7, 21.8: `by` is a number or event.<field>; default 1 is applied in ops.ts.
const By = z.union([z.number(), EventRef]);

// ---- ops (Requirement 11.7, 11.8) ----
const Op = z.union([
  z.object({ set: z.string(), to: OpValue }).strict(),
  z.object({ inc: z.string(), by: By.optional() }).strict(),
  z.object({ dec: z.string(), by: By.optional() }).strict(),
  z.object({ add: z.string(), value: OpValue }).strict(),
  z.object({ remove: z.string(), value: OpValue }).strict(),
  z.object({ toggle: z.string() }).strict(),
]);

// ---- play + ask_ai ----
const Play = z.object({
  action: z.string().optional(),
  face: z.string().optional(),
  sound: z.string().optional(),
  bark: z.string().optional(),
  part: z.string().optional(),
  hold: z.boolean().optional(),
}).strict();

const AskAi = z.union([
  z.string(),
  z.object({ prompt: z.string(), fallback: z.array(z.string()).optional() }).strict(),
]);

// ---- emit entries (Requirement 11.13) ----
const EmitValue = z.union([
  z.number(), z.boolean(),
  z.string().regex(STATE_REF_RE), z.string().regex(EVENT_REF_RE),
  z.string().max(120),
]);
const EmitPayload = z.record(EmitValue).superRefine((p, ctx) => {
  const keys = Object.keys(p);
  if (keys.length < 1 || keys.length > 16)
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "emit payload needs 1 to 16 fields" });
  for (const k of keys) {
    if (!EMIT_FIELD_RE.test(k)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `invalid payload field "${k}"`, path: [k] });
    if (EMIT_FORBIDDEN_FIELDS.has(k)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `payload field "${k}" is reserved`, path: [k] });
  }
});
const EmitEntry = z.union([
  z.string().regex(EVENT_NAME_RE),
  z.object({ name: z.string().regex(EVENT_NAME_RE), payload: EmitPayload.optional() }).strict(),
]);
export type EmitEntryConfig = z.infer<typeof EmitEntry>;

// ---- handler + guard ----
const HandlerBase = z.object({
  if: z.string().optional(),
  do: z.array(Op).optional(),
  play: Play.optional(),
  ask_ai: AskAi.optional(),
  emit: z.array(EmitEntry).optional(),
  // Requirement 11.10: accepted on every handler; the validator warns outside on.text / on.voice.
  claim: z.boolean().default(false),
  // Requirement 11.11: Delayed_Entry fields.
  after_ms: z.number().int().min(50).max(600000).optional(),
  restart: z.boolean().default(false),
  cancel_if: z.string().optional(),
}).strict();
const delayedOnly = (h: { after_ms?: number; restart?: boolean; cancel_if?: string }, ctx: z.RefinementCtx) => {
  if (h.after_ms === undefined && (h.restart || h.cancel_if !== undefined))
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "restart and cancel_if need after_ms", path: ["after_ms"] });
};
const Handler = HandlerBase.superRefine(delayedOnly);

const Guard = HandlerBase
  .omit({ claim: true })
  .extend({ if: z.string(), repeat: z.boolean().default(false) })
  .strict()
  .superRefine(delayedOnly);

// ---- state vars (Requirement 10) ----
const NumberVar = z.object({
  type: z.literal("number"), min: z.number(), max: z.number(), start: z.number(),
}).strict().refine(v => v.min <= v.start && v.start <= v.max, {
  message: "number state requires min <= start <= max",
});
const EnumVar = z.object({
  type: z.literal("enum"),
  values: z.array(nonEmpty).min(1).max(32).refine(a => new Set(a).size === a.length, "enum values must be unique"),
  start: nonEmpty,
}).strict().refine(v => v.values.includes(v.start), { message: "enum start must be one of values" });
const SetVar = z.object({
  type: z.literal("set"),
  start: z.array(nonEmpty).default([]).refine(a => new Set(a).size === a.length, "set start must be unique"),
  max_size: z.number().int().positive().default(64),
}).strict();
const BoolVar = z.object({ type: z.literal("boolean"), start: z.boolean() }).strict();
const StateVar = z.discriminatedUnion("type", [NumberVar, EnumVar, SetVar, BoolVar]);

// ---- brain + ai (Requirement 6) ----
const BrainEntry = z.object({
  provider: nonEmpty,
  model: nonEmpty,
  key: z.string().regex(KEY_NAME_RE).optional(),
  base_url_env: z.string().regex(KEY_NAME_RE).optional(),
  temperature: z.number().min(0).max(2).optional(),
  max_tokens: z.number().int().min(16).max(1024).optional(),
}).strict();

const AiBlock = z.object({
  mode: z.enum(["off", "fallback", "always"]).default("fallback"),
  timeout_ms: z.number().int().min(500).max(15000).default(2500),
  min_confidence: z.number().min(0).max(1).default(0.7),
  actions: z.array(z.string()).default([]),
  expressions: z.array(z.string()).default([]),
  parts: z.array(z.string()).default([]),
  events: z.array(z.string()).default([]),
  default_action: z.string().optional(),
  max_tokens: z.number().int().min(16).max(1024).default(150),
  history: z.number().int().min(0).max(20).default(6),
}).strict();

// ---- voice (Requirement 7) ----
const VoicePreset = z.enum(["boy", "girl", "man", "woman", "old", "robot"]);
const VoiceBlock = z.object({
  provider: z.enum(["elevenlabs", "openai", "gpt-sovits", "alltalk", "kokoro", "webspeech"]),
  key: z.string().regex(KEY_NAME_RE).optional(),
  voice_id: z.string().optional(),
  url_env: z.string().regex(KEY_NAME_RE).optional(),
  kokoro_voice: z.string().optional(),
  fallback: z.object({
    preset: VoicePreset.optional(),
    pitch: z.number().min(0).max(2).optional(),
    rate: z.number().min(0.1).max(10).optional(),
    lang: z.string().optional(),
    name_hint: z.string().optional(),
  }).strict().optional(),
}).strict();
const Voice = z.union([z.literal("none"), VoiceBlock]);

// ---- decide (Requirement 8) ----
const ChoiceQ = z.object({
  choice: z.array(nonEmpty).min(2).max(16).refine(a => new Set(a).size === a.length, "choice labels must be unique"),
  examples: z.record(z.array(z.string())).optional(),
}).strict();
const YesNoQ = z.object({
  yesno: nonEmpty,
  examples: z.object({ yes: z.array(z.string()).optional(), no: z.array(z.string()).optional() }).strict().optional(),
}).strict();
const DecideQ = z.union([ChoiceQ, YesNoQ]);

// ---- replies / barks / sounds (Requirement 9) ----
const Reply = z.object({
  when: z.union([z.record(z.string()), z.object({ default: z.literal(true) }).strict()]),
  say: z.array(z.string()).min(1).max(20),
  action: z.string().optional(),
  face: z.string().optional(),
  sound: z.string().optional(),
  emit: z.array(z.string().regex(EVENT_NAME_RE)).optional(),
}).strict();

// ---- timers (Requirement 11.1, 11.12) ----
const Interval = z.number().int().min(250).max(600000);
const StateInterval = z.number().int().refine(n => n === 0 || (n >= 250 && n <= 600000), {
  message: "by_state interval must be 0 or 250 to 600000",
});
const Timer = z.object({
  every_ms: Interval,
  by_state: z.object({ var: z.string().regex(IDENT_RE), every_ms: z.record(StateInterval) }).strict().optional(),
}).strict();

// ---- fanout (Requirement 11.14) ----
const Fanout = z.object({ skip: z.array(z.string().regex(FANOUT_PATTERN_RE)).max(64).default([]) }).strict();

const recordKeyed = <V extends z.ZodTypeAny>(re: RegExp, v: V) =>
  z.record(v).superRefine((obj, ctx) => {
    for (const k of Object.keys(obj)) {
      if (!re.test(k)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `invalid key "${k}"`, path: [k] });
    }
  });

export const ObjectSchema = z.object({
  name: z.string().min(1).max(80),
  id: z.string().regex(ID_RE).optional(),
  model: nonEmpty,
  persona: nonEmpty,
  tags: z.array(z.string().regex(TAG_RE)).optional(),
  idle_action: z.string().optional(),
  alias: z.record(z.string()).optional(),
  procedural: z.boolean().default(false),
  brain: z.array(BrainEntry).optional(),
  ai: AiBlock.optional(),
  voice: Voice.optional(),
  decider: z.enum(["local", "jev"]).default("local"),
  decide: recordKeyed(IDENT_RE, DecideQ).optional(),
  replies: z.array(Reply).optional(),
  barks: recordKeyed(/^[a-z][a-z0-9_]*$/, z.array(z.string().max(120)).min(1).max(50)).optional(),
  sounds: z.record(z.string().regex(/\.(ogg|mp3)$/)).optional(),
  state: recordKeyed(IDENT_RE, StateVar).superRefine((obj, ctx) => {
    for (const k of Object.keys(obj)) {
      if (RESERVED_WORDS.has(k)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `state name "${k}" is a reserved word`, path: [k] });
    }
  }).optional(),
  timers: recordKeyed(IDENT_RE, Timer).optional(),
  on: z.record(z.union([Handler, z.array(Handler)])).optional(),
  when: z.array(Guard).optional(),
  fanout: Fanout.optional(),
}).strict().superRefine((cfg, ctx) => {
  // Requirement 11.12: by_state needs an enum/boolean State_Var and keys from its values.
  for (const [tname, t] of Object.entries(cfg.timers ?? {})) {
    if (!t.by_state) continue;
    const def = cfg.state?.[t.by_state.var];
    const path = ["timers", tname, "by_state"];
    if (!def || (def.type !== "enum" && def.type !== "boolean")) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `by_state.var "${t.by_state.var}" must be an enum or boolean state var`, path: [...path, "var"] });
      continue;
    }
    const allowed = def.type === "enum" ? def.values : ["true", "false"];
    for (const key of Object.keys(t.by_state.every_ms))
      if (!allowed.includes(key))
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `by_state key "${key}" is not a value of ${t.by_state.var}`, path: [...path, "every_ms", key] });
  }
  // Requirement 6.6: ai.mode fallback/always requires a non-empty brain.
  const mode = cfg.ai?.mode ?? (cfg.brain?.length ? "fallback" : "off");
  if ((mode === "fallback" || mode === "always") && !cfg.brain?.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "ai.mode requires a non-empty brain", path: ["ai", "mode"] });
  }
  // Requirement 6.7: non-local brain entry needs a key.
  cfg.brain?.forEach((b, i) => {
    if (!LOCAL_PROVIDERS.has(b.provider) && !b.key) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `brain[${i}] needs a key`, path: ["brain", i, "key"] });
    }
  });
  // Requirement 7.6/7.7: voice key requirements.
  if (cfg.voice && cfg.voice !== "none") {
    const v = cfg.voice;
    if ((v.provider === "elevenlabs" || v.provider === "openai") && !v.key) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "voice.key required for this provider", path: ["voice", "key"] });
    }
  }
});

export type ObjectConfig = z.infer<typeof ObjectSchema>;
```

> Cross-reference checks that need the Manifest or the folder (missing files, action names, bark references, guard identifiers) are **not** in the zod schema — they live in the Asset_Validator (`@inob/scan`, Requirement 18/19). The schema only checks shape and intra-YAML consistency. Errors requiring line/column come from the parse layer below.

Gap-closure schema notes:

- Example of every new field together:

```yaml
timers:
  attack: { every_ms: 3000, by_state: { var: phase, every_ms: { calm: 3000, angry: 1200, dead: 0 } } }
fanout: { skip: [timer.*, gesture] }
on:
  text:
    - if: "decide.intent == greet"
      claim: true                         # app or rules answer; no Tier 1/Tier 3 reply
      play: { bark: hello }
  slash:
    do: [ { dec: hp, by: event.damage } ] # by from the Event payload (21.8)
    emit:
      - hit                               # plain name -> others.hit
      - { name: hurt, payload: { hp: state.hp, damage: event.damage, loud: true } }
  timer.attack:
    after_ms: 600                         # windup (Delayed_Entry)
    restart: false
    cancel_if: "phase == dead"
    play: { action: Attack, sound: swing }
    emit: [ { name: monster_attack, payload: { power: 10 } } ]
when:
  - if: "hp <= 0"
    after_ms: 800                         # delayed death sound
    play: { sound: die }
```

- The Asset_Validator check module (`checks.ts`) adds: a warning `W_CLAIM_EVENT` for `claim: true` in a handler for an Event other than `text`/`voice` (11.10); an error `E_RESERVED_AFTER` for an `on.after` handler (11.15); errors `E_STATE_REF` for a `state.<var>` reference to an undeclared State_Var in an Emit_Entry or guard; and an error `E_OP_TYPE` when `by: event.<field>` is used on a non-`number` State_Var (18.8).
- `parse-object.ts` needs no change: the new fields are plain YAML and flow through `ObjectSchema`. `serialize-object.ts` emits defaults (`claim: false`, `restart: false`, `fanout.skip: []`), and `parse` reapplies them, so Property 1 still holds.

### `src/parse/parse-object.ts` — YAML → ObjectConfig with line/column errors

```ts
import { parseDocument, isAlias, isMap, isSeq, Node } from "yaml";
import { ObjectSchema, type ObjectConfig } from "../schema/object-schema.js";
import { ok, err, issue, type Result, type Issue } from "../util/result.js";

const MAX_BYTES = 256 * 1024;

export function parseObjectYaml(text: string): Result<ObjectConfig> {
  if (Buffer.byteLength(text, "utf8") > MAX_BYTES)
    return err([issue("E_SIZE", "object.yaml exceeds 256 KB")]);

  const doc = parseDocument(text, { customTags: [], strict: true });

  // Requirement 12.3: reject anchors, aliases, custom tags.
  const bad: Issue[] = [];
  doc.errors.forEach(e =>
    bad.push(issue("E_YAML", e.message, "", "error",
      e.linePos?.[0] && { line: e.linePos[0].line, column: e.linePos[0].col })));
  if (bad.length) return err(bad);

  function walk(node: Node | null): void {
    if (!node) return;
    if (isAlias(node)) bad.push(locIssue("E_UNSUPPORTED", "YAML aliases are not supported", node));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((node as any).anchor) bad.push(locIssue("E_UNSUPPORTED", "YAML anchors are not supported", node));
    if (node.tag && !node.tag.startsWith("tag:yaml.org")) bad.push(locIssue("E_UNSUPPORTED", `custom tag ${node.tag} is not supported`, node));
    if (isMap(node)) node.items.forEach(p => walk(p.value as Node));
    if (isSeq(node)) node.items.forEach(i => walk(i as Node));
  }
  function locIssue(code: string, msg: string, node: Node): Issue {
    const r = node.range?.[0] != null ? doc.toJS && lineCol(text, node.range[0]) : undefined;
    return issue(code, msg, "", "error", r);
  }
  walk(doc.contents as Node);
  if (bad.length) return err(bad);

  const js = doc.toJS({ mapAsMap: false });
  const parsed = ObjectSchema.safeParse(js);
  if (!parsed.success) {
    const errors = parsed.error.issues.map(zi => {
      const path = zi.path.join(".");
      const loc = locatePath(doc, zi.path, text);
      return issue("E_SCHEMA", zi.message, path, "error", loc);
    });
    return err(errors);
  }
  return ok(parsed.data);
}

// Map a dotted schema path back to a line/column using the YAML CST.
function locatePath(doc: ReturnType<typeof parseDocument>, path: (string | number)[], text: string) {
  let node: unknown = doc.contents;
  for (const seg of path) {
    if (isMap(node as Node)) node = (node as any).get(seg, true);
    else if (isSeq(node as Node)) node = (node as any).items[seg as number];
    else break;
  }
  const off = (node as Node)?.range?.[0];
  return off != null ? lineCol(text, off) : undefined;
}

function lineCol(text: string, offset: number): { line: number; column: number } {
  let line = 1, col = 1;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text[i] === "\n") { line++; col = 1; } else col++;
  }
  return { line, column: col };
}
```

### `src/parse/serialize-object.ts` (Requirement 12.5, 12.6 round trip)

```ts
import { stringify } from "yaml";
import type { ObjectConfig } from "../schema/object-schema.js";

// Deterministic serialize: stable key order, no anchors, 2-space indent.
export function serializeObjectConfig(cfg: ObjectConfig): string {
  return stringify(cfg, {
    indent: 2, lineWidth: 0, sortMapEntries: true,
    defaultStringType: "PLAIN", defaultKeyType: "PLAIN",
  });
}
```

The round-trip property (Requirement 12.6) holds because `serialize` emits a canonical form and `parse` applies the same defaults; `parse(serialize(parse(x))) === parse(x)` after defaults are applied on both sides (tested in `parse-object.property.test.ts`).

### Guard expression engine (Requirement 20)

The grammar (Requirement 20.1):

```
expr := or
or   := and ("or" and)*
and  := not ("and" not)*
not  := "not" not | cmp
cmp  := value (op value | "in" value)?
op   := "==" | "!=" | "<" | "<=" | ">" | ">="
value:= number | string | "true" | "false" | ident | list | "(" expr ")"
list := "[" (value ("," value)*)? "]"
ident:= [a-zA-Z_][a-zA-Z0-9_]*("." [a-zA-Z_][a-zA-Z0-9_]*)*
```

No `eval`, no `new Function`, no `with`, no third-party expression library (Requirement 20.2).

#### `src/guard/ast.ts`

```ts
export type Ast =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "bool"; v: boolean }
  | { k: "ident"; v: string }          // dotted identifier, resolved at eval time
  | { k: "list"; items: Ast[] }
  | { k: "not"; e: Ast }
  | { k: "and"; l: Ast; r: Ast }
  | { k: "or"; l: Ast; r: Ast }
  | { k: "cmp"; op: CmpOp; l: Ast; r: Ast }
  | { k: "in"; l: Ast; r: Ast };
export type CmpOp = "==" | "!=" | "<" | "<=" | ">" | ">=";
```

#### `src/guard/tokenizer.ts`

```ts
export type Tok =
  | { t: "num"; v: number; pos: number }
  | { t: "str"; v: string; pos: number }
  | { t: "ident"; v: string; pos: number }
  | { t: "op"; v: string; pos: number }      // == != < <= > >=
  | { t: "sym"; v: "(" | ")" | "[" | "]" | ","; pos: number }
  | { t: "kw"; v: "and" | "or" | "not" | "in" | "true" | "false"; pos: number };

export interface TokenizeError { pos: number; message: string; }
export type TokenizeResult = { ok: true; toks: Tok[] } | { ok: false; error: TokenizeError };

const KW = new Set(["and", "or", "not", "in", "true", "false"]);

export function tokenize(src: string): TokenizeResult {
  if (src.length > 256) return { ok: false, error: { pos: 256, message: "guard longer than 256 characters" } };
  const toks: Tok[] = [];
  let i = 0;
  const isIdentStart = (c: string) => /[A-Za-z_]/.test(c);
  const isIdent = (c: string) => /[A-Za-z0-9_.]/.test(c);
  while (i < src.length) {
    const c = src[i]!;
    if (c === " " || c === "\t" || c === "\n" || c === "\r") { i++; continue; }
    const pos = i;
    if (c === "(" || c === ")" || c === "[" || c === "]" || c === ",") {
      toks.push({ t: "sym", v: c as any, pos }); i++; continue;
    }
    if (c === "=" || c === "!" || c === "<" || c === ">") {
      const two = src.slice(i, i + 2);
      if (two === "==" || two === "!=" || two === "<=" || two === ">=") { toks.push({ t: "op", v: two, pos }); i += 2; continue; }
      if (c === "<" || c === ">") { toks.push({ t: "op", v: c, pos }); i++; continue; }
      return { ok: false, error: { pos, message: `unexpected "${c}"` } };
    }
    if (c === '"' || c === "'") {
      const q = c; let j = i + 1; let s = "";
      while (j < src.length && src[j] !== q) {
        if (src[j] === "\\" && j + 1 < src.length) { s += src[j + 1]; j += 2; }
        else { s += src[j]; j++; }
      }
      if (j >= src.length) return { ok: false, error: { pos, message: "unterminated string" } };
      toks.push({ t: "str", v: s, pos }); i = j + 1; continue;
    }
    if (/[0-9]/.test(c) || (c === "-" && /[0-9]/.test(src[i + 1] ?? ""))) {
      let j = i + 1;
      while (j < src.length && /[0-9.]/.test(src[j]!)) j++;
      const num = Number(src.slice(i, j));
      if (!Number.isFinite(num)) return { ok: false, error: { pos, message: "bad number" } };
      toks.push({ t: "num", v: num, pos }); i = j; continue;
    }
    if (isIdentStart(c)) {
      let j = i + 1;
      while (j < src.length && isIdent(src[j]!)) j++;
      const w = src.slice(i, j);
      if (KW.has(w)) toks.push({ t: "kw", v: w as any, pos });
      else toks.push({ t: "ident", v: w, pos });
      i = j; continue;
    }
    return { ok: false, error: { pos, message: `unexpected "${c}"` } };
  }
  return { ok: true, toks };
}
```

#### `src/guard/parser.ts`

```ts
import { tokenize, type Tok } from "./tokenizer.js";
import type { Ast, CmpOp } from "./ast.js";

export interface ParseError { pos: number; message: string; }
export type ParseResult = { ok: true; ast: Ast } | { ok: false; error: ParseError };

const MAX_DEPTH = 16;

export function parseGuard(src: string): ParseResult {
  const t = tokenize(src);
  if (!t.ok) return { ok: false, error: t.error };
  const toks = t.toks;
  let p = 0;
  let depth = 0;

  const peek = (): Tok | undefined => toks[p];
  const eat = (): Tok | undefined => toks[p++];
  const expectSym = (v: string): ParseError | null => {
    const tk = peek();
    if (tk && tk.t === "sym" && tk.v === v) { p++; return null; }
    return { pos: tk?.pos ?? src.length, message: `expected "${v}"` };
  };

  type R = { ok: true; ast: Ast } | { ok: false; error: ParseError };
  const fail = (e: ParseError): R => ({ ok: false, error: e });

  function orExpr(): R {
    let l = andExpr(); if (!l.ok) return l;
    while (peek()?.t === "kw" && (peek() as any).v === "or") {
      eat(); const r = andExpr(); if (!r.ok) return r;
      l = { ok: true, ast: { k: "or", l: l.ast, r: r.ast } };
    }
    return l;
  }
  function andExpr(): R {
    let l = notExpr(); if (!l.ok) return l;
    while (peek()?.t === "kw" && (peek() as any).v === "and") {
      eat(); const r = notExpr(); if (!r.ok) return r;
      l = { ok: true, ast: { k: "and", l: l.ast, r: r.ast } };
    }
    return l;
  }
  function notExpr(): R {
    if (peek()?.t === "kw" && (peek() as any).v === "not") {
      eat(); const e = notExpr(); if (!e.ok) return e;
      return { ok: true, ast: { k: "not", e: e.ast } };
    }
    return cmpExpr();
  }
  function cmpExpr(): R {
    const l = value(); if (!l.ok) return l;
    const tk = peek();
    if (tk?.t === "op") {
      eat(); const r = value(); if (!r.ok) return r;
      return { ok: true, ast: { k: "cmp", op: tk.v as CmpOp, l: l.ast, r: r.ast } };
    }
    if (tk?.t === "kw" && tk.v === "in") {
      eat(); const r = value(); if (!r.ok) return r;
      return { ok: true, ast: { k: "in", l: l.ast, r: r.ast } };
    }
    return l;
  }
  function value(): R {
    if (++depth > MAX_DEPTH) return fail({ pos: peek()?.pos ?? 0, message: "guard nested too deep" });
    const tk = peek();
    if (!tk) return fail({ pos: src.length, message: "unexpected end of guard" });
    let out: R;
    if (tk.t === "num") { eat(); out = { ok: true, ast: { k: "num", v: tk.v } }; }
    else if (tk.t === "str") { eat(); out = { ok: true, ast: { k: "str", v: tk.v } }; }
    else if (tk.t === "kw" && (tk.v === "true" || tk.v === "false")) { eat(); out = { ok: true, ast: { k: "bool", v: tk.v === "true" } }; }
    else if (tk.t === "ident") { eat(); out = { ok: true, ast: { k: "ident", v: tk.v } }; }
    else if (tk.t === "sym" && tk.v === "(") {
      eat(); const e = orExpr(); if (!e.ok) { depth--; return e; }
      const er = expectSym(")"); if (er) { depth--; return fail(er); }
      out = e;
    } else if (tk.t === "sym" && tk.v === "[") {
      eat(); const items: Ast[] = [];
      if (!(peek()?.t === "sym" && (peek() as any).v === "]")) {
        for (;;) {
          const v = value(); if (!v.ok) { depth--; return v; }
          items.push(v.ast);
          if (peek()?.t === "sym" && (peek() as any).v === ",") { eat(); continue; }
          break;
        }
      }
      const er = expectSym("]"); if (er) { depth--; return fail(er); }
      out = { ok: true, ast: { k: "list", items } };
    } else {
      out = fail({ pos: tk.pos, message: `unexpected token` });
    }
    depth--;
    return out;
  }

  const res = orExpr();
  if (!res.ok) return res;
  if (p !== toks.length) return { ok: false, error: { pos: peek()?.pos ?? src.length, message: "trailing tokens" } };
  return { ok: true, ast: res.ast };
}
```

#### `src/guard/evaluator.ts` (Requirement 20.3, 20.4, 20.7)

```ts
import type { Ast } from "./ast.js";
import { resolveEventField } from "../rules/refs.js";

export interface EvalContext {
  // Identifier resolution order: state var, decide.<q>, event.<field>, else string literal.
  state: Record<string, unknown>;
  decide: Record<string, string>;       // question name -> chosen label
  event: Record<string, unknown>;
  // names declared as `set` state vars, so `x in s` is membership
  setVars: Set<string>;
  onDebug?: (msg: string) => void;
}

type Val = number | string | boolean | Val[] | Set<string>;

export function evalGuard(ast: Ast, ctx: EvalContext): boolean {
  return truthy(ev(ast, ctx), ctx);
}

function truthy(v: Val, ctx: EvalContext): boolean {
  if (typeof v === "boolean") return v;
  ctx.onDebug?.(`guard value is not boolean: ${JSON.stringify(v)}`);
  return false;
}

function ev(a: Ast, ctx: EvalContext): Val {
  switch (a.k) {
    case "num": return a.v;
    case "str": return a.v;
    case "bool": return a.v;
    case "list": return a.items.map(i => ev(i, ctx) as Val);
    case "ident": return resolve(a.v, ctx);
    case "not": return !truthy(ev(a.e, ctx), ctx);
    case "and": return truthy(ev(a.l, ctx), ctx) && truthy(ev(a.r, ctx), ctx);
    case "or": return truthy(ev(a.l, ctx), ctx) || truthy(ev(a.r, ctx), ctx);
    case "cmp": return compare(a.op, ev(a.l, ctx), ev(a.r, ctx), ctx);
    case "in": return member(ev(a.l, ctx), ev(a.r, ctx), ctx, a);
  }
}

function resolve(name: string, ctx: EvalContext): Val {
  if (name in ctx.state) return ctx.state[name] as Val;
  // Explicit state.<var> (same value as the bare name; useful when a var name looks like a literal).
  if (name.startsWith("state.")) {
    const v = name.slice(6);
    if (v in ctx.state) return ctx.state[v] as Val;
    ctx.onDebug?.(`unknown state var ${v}`); return "";
  }
  if (name.startsWith("decide.")) { const q = name.slice(7); return ctx.decide[q] ?? ""; }
  if (name.startsWith("event.")) {
    // ctx.event is the input Event payload, or `original` while applying a Delayed_Entry (98.5).
    const r = resolveEventField(ctx.event, name.slice(6));
    if (!r.ok) { ctx.onDebug?.(`${name} missing or not a guard value`); return ""; }
    return r.value as Val;
  }
  // bare word with no match is a string literal (Requirement 20.3, Assumption 6)
  return name;
}

function compare(op: string, l: Val, r: Val, ctx: EvalContext): boolean {
  // Requirement 20.7: different runtime types compare as false (with debug log).
  if (typeof l !== typeof r) { ctx.onDebug?.(`type mismatch in ${op}`); return false; }
  switch (op) {
    case "==": return l === r;
    case "!=": return l !== r;
    case "<": return (l as number) < (r as number);
    case "<=": return (l as number) <= (r as number);
    case ">": return (l as number) > (r as number);
    case ">=": return (l as number) >= (r as number);
    default: return false;
  }
}

function member(l: Val, r: Val, ctx: EvalContext, node: Ast): boolean {
  // `x in s`: membership when s is a set var or a list literal (Requirement 20.4).
  if (node.k === "in" && node.r.k === "ident" && ctx.setVars.has(node.r.v)) {
    const s = ctx.state[node.r.v];
    return s instanceof Set ? s.has(String(l)) : Array.isArray(s) && s.includes(l as never);
  }
  if (Array.isArray(r)) return r.includes(l as never);
  if (r instanceof Set) return r.has(String(l));
  ctx.onDebug?.("`in` right side is not a set or list"); return false;
}
```

#### `src/guard/printer.ts` (Requirement 20.8 round trip)

```ts
import type { Ast } from "./ast.js";

export function printGuard(a: Ast): string {
  switch (a.k) {
    case "num": return String(a.v);
    case "str": return JSON.stringify(a.v);
    case "bool": return String(a.v);
    case "ident": return a.v;
    case "list": return "[" + a.items.map(printGuard).join(", ") + "]";
    case "not": return "not " + wrap(a.e);
    case "and": return wrap(a.l) + " and " + wrap(a.r);
    case "or": return wrap(a.l) + " or " + wrap(a.r);
    case "cmp": return printGuard(a.l) + " " + a.op + " " + printGuard(a.r);
    case "in": return printGuard(a.l) + " in " + printGuard(a.r);
  }
}
// Parenthesize compound children so precedence is preserved exactly.
function wrap(a: Ast): string {
  return (a.k === "and" || a.k === "or" || a.k === "cmp" || a.k === "in")
    ? "(" + printGuard(a) + ")" : printGuard(a);
}
```

The parser treats a redundantly parenthesized source and its minimal form as the same AST, so `parse(print(ast))` is structurally equal to `ast` (Requirement 20.8). The printer adds just enough parentheses to keep precedence, which is why the property is about tree equality, not string equality.

### Rules engine (Requirements 21–24)

#### `src/rules/state.ts`

```ts
import type { ObjectConfig } from "../schema/object-schema.js";

export type StateValue = number | string | boolean | Set<string>;

// A Delayed_Entry that fired and waits for its `after` Event (Requirement 98.1).
export interface PendingEntry {
  original: Record<string, unknown>;   // payload of the triggering Event, used for event.<field> (98.5)
  trigger: string;                     // triggering Event name, for logs
}

export interface ObjectState {
  vars: Record<string, StateValue>;
  // which guards were true after the previous event, keyed by guard index (edge trigger).
  guardsTrue: boolean[];
  // pending Delayed_Entries keyed by entry_ref ("on.<event>.<i>" | "when.<i>"), at most 16 (98.8).
  pending: Record<string, PendingEntry>;
}

export function initState(cfg: ObjectConfig): ObjectState {
  const vars: Record<string, StateValue> = {};
  for (const [name, def] of Object.entries(cfg.state ?? {})) {
    switch (def.type) {
      case "number": vars[name] = def.start; break;
      case "enum": vars[name] = def.start; break;
      case "boolean": vars[name] = def.start; break;
      case "set": vars[name] = new Set(def.start); break;
    }
  }
  return { vars, guardsTrue: (cfg.when ?? []).map(() => false), pending: {} };
}

export function cloneState(s: ObjectState): ObjectState {
  const vars: Record<string, StateValue> = {};
  for (const [k, v] of Object.entries(s.vars)) vars[k] = v instanceof Set ? new Set(v) : v;
  const pending: Record<string, PendingEntry> = {};
  for (const [k, p] of Object.entries(s.pending ?? {})) pending[k] = { original: { ...p.original }, trigger: p.trigger };
  return { vars, guardsTrue: [...s.guardsTrue], pending };
}

export function setVarNames(cfg: ObjectConfig): Set<string> {
  return new Set(Object.entries(cfg.state ?? {}).filter(([, d]) => d.type === "set").map(([k]) => k));
}
```

#### `src/rules/ops.ts` — apply one op, clamp after every write (Requirement 21)

```ts
import type { ObjectConfig } from "../schema/object-schema.js";
import type { ObjectState, StateValue } from "./state.js";
import type { Issue } from "../util/result.js";
import { resolveEventField } from "./refs.js";
import { EVENT_REF_RE } from "../schema/reserved.js";

type Op = NonNullable<ObjectConfig["on"]>[string] extends infer H ? never : never; // see schema Op union
// For readability we treat an op as a plain record here.
export type OpRecord = Record<string, unknown>;

export function applyOp(
  cfg: ObjectConfig, state: ObjectState, op: OpRecord,
  event: Record<string, unknown>, log: Issue[],
): void {
  const def = (name: string) => cfg.state?.[name];
  const resolveValue = (v: unknown): unknown => {
    if (typeof v === "string" && EVENT_REF_RE.test(v)) {
      const r = resolveEventField(event, v.slice(6));
      if (!r.ok) { log.push(warn("W_EVENT_FIELD", `${v} missing; op skipped`)); return undefined; } // 21.7
      return r.value;
    }
    return v;
  };

  if ("set" in op) {
    const name = op["set"] as string; const d = def(name); if (!d) return;
    const val = resolveValue(op["to"]); if (val === undefined) return;
    if (d.type === "number") state.vars[name] = clamp(Number(val), d.min, d.max);
    else if (d.type === "enum") {
      if (d.values.includes(String(val))) state.vars[name] = String(val);
      else log.push(warn("W_ENUM_SET", `set ${name} to invalid "${val}" ignored`)); // Requirement 21.3
    }
    else if (d.type === "boolean") state.vars[name] = Boolean(val);
    return;
  }
  if ("inc" in op || "dec" in op) {
    const name = (op["inc"] ?? op["dec"]) as string; const d = def(name);
    if (!d || d.type !== "number") return;
    let by = 1;                                             // default (11.7)
    if (typeof op["by"] === "number") by = op["by"] as number;
    else if (typeof op["by"] === "string") {                // by: event.<field> (21.8)
      const r = resolveEventField(event, (op["by"] as string).slice(6));
      if (!r.ok) { log.push(warn("W_EVENT_FIELD", `${op["by"]} missing; op skipped`)); return; }        // 21.7
      if (typeof r.value !== "number" || !Number.isFinite(r.value)) {
        log.push(warn("W_BY_NOT_FINITE", `${op["by"]} is not a finite number; op skipped`)); return;    // 21.8
      }
      by = r.value;
    }
    const cur = state.vars[name] as number;
    const next = "inc" in op ? cur + by : cur - by;
    state.vars[name] = clamp(next, d.min, d.max);          // Requirement 21.1
    return;
  }
  if ("add" in op) {
    const name = op["add"] as string; const d = def(name); if (!d || d.type !== "set") return;
    const s = state.vars[name] as Set<string>;
    const val = resolveValue(op["value"]); if (val === undefined) return;
    if (s.size >= d.max_size) { log.push(warn("W_SET_FULL", `set ${name} at max_size; add ignored`)); return; } // 21.4
    s.add(String(val)); return;
  }
  if ("remove" in op) {
    const name = op["remove"] as string; const d = def(name); if (!d || d.type !== "set") return;
    const val = resolveValue(op["value"]); if (val === undefined) return;
    (state.vars[name] as Set<string>).delete(String(val)); return;
  }
  if ("toggle" in op) {
    const name = op["toggle"] as string; const d = def(name); if (!d || d.type !== "boolean") return;
    state.vars[name] = !(state.vars[name] as boolean);     // Requirement 21.5
    return;
  }
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const warn = (code: string, message: string): Issue => ({ code, message, path: "", severity: "warning" });
```

#### `src/rules/reactions.ts` — reaction collection and merge (Assumption 7, Requirement 36.2)

```ts
// Resolved Emit_Entry (Requirement 24.6): payload holds only declared, resolved fields.
export interface EmitOut { name: string; payload?: Record<string, unknown>; }

// `schedule` Reaction (Requirement 98.1, 98.7). Never merged: every one goes to the Scheduler (98.3).
export interface ScheduleReaction { entry_ref: string; after_ms: number; replace: boolean; }

export interface Reaction {
  action?: string;
  face?: string;
  part?: string;
  hold?: boolean;
  sounds: string[];      // ALL sounds accumulate
  bark?: string;         // bark NAME (runtime picks the line)
  askAi?: { prompt: string; fallback?: string[] };
  emit: EmitOut[];       // events to publish as others.<name>
  schedules: ScheduleReaction[];
  claim: boolean;        // Claim Reaction (29.10, 98.11)
}

export function emptyReaction(): Reaction { return { sounds: [], emit: [], schedules: [], claim: false }; }

// Merge rule: last action, ALL sounds, last bark, last ask_ai, last face/part/hold, union emit,
// ALL schedules (in fire order), claim = any claim.
export function mergeInto(acc: Reaction, next: Partial<Reaction>): void {
  if (next.action !== undefined) { acc.action = next.action; acc.hold = next.hold; }
  if (next.face !== undefined) acc.face = next.face;
  if (next.part !== undefined) acc.part = next.part;
  if (next.sounds) acc.sounds.push(...next.sounds);
  if (next.bark !== undefined) acc.bark = next.bark;
  if (next.askAi !== undefined) acc.askAi = next.askAi;
  if (next.emit) acc.emit.push(...next.emit);
  if (next.schedules) acc.schedules.push(...next.schedules);
  if (next.claim) acc.claim = true;
}

// Reaction kinds published on the `reaction` Bus_Channel (Requirement 35.8).
export type ReactionKind = "action" | "face" | "part" | "sound" | "bark" | "ask_ai" | "emit" | "schedule" | "claim";
export function reactionItems(r: Reaction): { kind: ReactionKind; value: unknown }[] {
  const out: { kind: ReactionKind; value: unknown }[] = [];
  if (r.action) out.push({ kind: "action", value: r.action });
  if (r.face) out.push({ kind: "face", value: r.face });
  if (r.part) out.push({ kind: "part", value: r.part });
  for (const s of r.sounds) out.push({ kind: "sound", value: s });
  if (r.bark) out.push({ kind: "bark", value: r.bark });
  if (r.askAi) out.push({ kind: "ask_ai", value: r.askAi.prompt });
  for (const e of r.emit) out.push({ kind: "emit", value: e });
  for (const s of r.schedules) out.push({ kind: "schedule", value: s });
  if (r.claim) out.push({ kind: "claim", value: true });
  return out;
}
```

#### `src/rules/refs.ts` — one resolver for `event.<field>` and `state.<var>` (Requirements 11.8, 21.7, 24.6, 24.7)

```ts
import type { StateValue } from "./state.js";
import { EVENT_REF_RE, STATE_REF_RE } from "../schema/reserved.js";

export type RefResult = { ok: true; value: unknown } | { ok: false };

// event.<field>: own property of the payload; `source_id`/`decide` lookups are allowed too.
export function resolveEventField(payload: Record<string, unknown>, field: string): RefResult {
  if (!Object.prototype.hasOwnProperty.call(payload, field)) return { ok: false };
  const v = payload[field];
  return v === undefined ? { ok: false } : { ok: true, value: v };
}

// state.<var>: a Set becomes a sorted array so payloads are plain JSON and deterministic.
export function resolveStateVar(vars: Record<string, StateValue>, name: string): RefResult {
  if (!Object.prototype.hasOwnProperty.call(vars, name)) return { ok: false };
  const v = vars[name]!;
  return { ok: true, value: v instanceof Set ? [...v].sort() : v };
}

// A value from an Emit_Entry payload: a reference string, or a literal.
export function resolvePayloadValue(
  v: unknown, vars: Record<string, StateValue>, event: Record<string, unknown>,
): RefResult {
  if (typeof v === "string" && STATE_REF_RE.test(v)) return resolveStateVar(vars, v.slice(6));
  if (typeof v === "string" && EVENT_REF_RE.test(v)) return resolveEventField(event, v.slice(6));
  return { ok: true, value: v };
}
```

#### `src/rules/emit.ts` — Emit_Entry resolution (Requirements 24.2, 24.6, 24.7)

```ts
import type { EmitEntryConfig } from "../schema/object-schema.js";
import type { EmitOut } from "./reactions.js";
import type { StateValue } from "./state.js";
import type { Issue } from "../util/result.js";
import { resolvePayloadValue } from "./refs.js";

// Called right after the entry's ops are applied, so state.<var> sees the new values (24.6).
export function resolveEmits(
  entries: EmitEntryConfig[] | undefined, vars: Record<string, StateValue>,
  event: Record<string, unknown>, entryRef: string, log: Issue[],
): EmitOut[] {
  const out: EmitOut[] = [];
  for (const e of entries ?? []) {
    if (typeof e === "string") { out.push({ name: e }); continue; }
    if (!e.payload) { out.push({ name: e.name }); continue; }
    const payload: Record<string, unknown> = {};
    for (const [field, raw] of Object.entries(e.payload)) {
      const r = resolvePayloadValue(raw, vars, event);
      if (r.ok) payload[field] = r.value;
      else log.push({ code: "W_EMIT_REF", message: `${entryRef} emit ${e.name}.${field}: ${String(raw)} unresolved; field omitted`, path: entryRef, severity: "warning" }); // 24.7
    }
    out.push({ name: e.name, payload });
  }
  return out;
}
```

#### `src/rules/fanout.ts` — which handled Events are re-published (Requirements 24.1, 24.3, 24.8, 24.9)

```ts
import type { ObjectConfig } from "../schema/object-schema.js";
import { BUILTIN_NO_FANOUT } from "../schema/reserved.js";

export function matchesPattern(pattern: string, name: string): boolean {
  if (pattern.endsWith(".*")) return name.startsWith(pattern.slice(0, -1)); // "timer.*" -> "timer."
  return pattern === name;
}

// true when `others.<name>` must NOT be published for a handled Event.
export function fanoutSkips(cfg: ObjectConfig, name: string): boolean {
  if (name.startsWith("others.")) return true;                 // 24.3
  if (BUILTIN_NO_FANOUT.has(name)) return true;                // 24.9
  return (cfg.fanout?.skip ?? []).some(p => matchesPattern(p, name)); // 24.8
}
```

#### `src/rules/delayed.ts` — entry refs and lookup (Requirements 98.2, 98.9)

```ts
import type { ObjectConfig, EmitEntryConfig } from "../schema/object-schema.js";

// Common shape of a handler entry and a Guard.
export interface EntryLike {
  if?: string; do?: Record<string, unknown>[]; play?: Record<string, unknown>;
  ask_ai?: string | { prompt: string; fallback?: string[] }; emit?: EmitEntryConfig[];
  claim?: boolean; after_ms?: number; restart?: boolean; cancel_if?: string; repeat?: boolean;
}

export const handlerRef = (event: string, i: number) => `on.${event}.${i}`;
export const guardRef = (i: number) => `when.${i}`;

// Parse "on.<event>.<i>" (event names may contain dots, so split at the LAST dot) or "when.<i>".
export function lookupEntry(cfg: ObjectConfig, ref: string): { entry: EntryLike; kind: "on" | "when"; event?: string } | null {
  if (ref.startsWith("when.")) {
    const i = Number(ref.slice(5));
    const g = Number.isInteger(i) ? cfg.when?.[i] : undefined;
    return g ? { entry: g, kind: "when" } : null;
  }
  if (ref.startsWith("on.")) {
    const rest = ref.slice(3); const dot = rest.lastIndexOf(".");
    if (dot < 1) return null;
    const event = rest.slice(0, dot); const i = Number(rest.slice(dot + 1));
    const h = cfg.on?.[event]; const list = h ? (Array.isArray(h) ? h : [h]) : [];
    const e = Number.isInteger(i) ? list[i] : undefined;
    return e ? { entry: e as EntryLike, kind: "on", event } : null;
  }
  return null;
}
```

#### `src/rules/timers.ts` — per-state intervals (Requirement 98.12)

```ts
import type { ObjectConfig } from "../schema/object-schema.js";
import type { ObjectState } from "./state.js";

// Pure: interval in ms for each timer for the current state, or null when stopped (by_state value 0).
export function timerIntervals(cfg: ObjectConfig, state: ObjectState): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const [name, t] of Object.entries(cfg.timers ?? {})) {
    let ms: number = t.every_ms;
    if (t.by_state) {
      const key = String(state.vars[t.by_state.var]);       // enum value or "true"/"false"
      const v = t.by_state.every_ms[key];
      if (v !== undefined) ms = v;                            // a value not listed keeps every_ms
    }
    out[name] = ms === 0 ? null : ms;
  }
  return out;
}

// Names whose interval changed between two results; the Scheduler restarts or stops them (98.13).
export function changedTimers(a: Record<string, number | null>, b: Record<string, number | null>): string[] {
  return Object.keys(b).filter(k => a[k] !== b[k]);
}
```

#### `src/rules/engine.ts` — the pure `step` function (Requirement 22, 23)

```ts
import type { ObjectConfig } from "../schema/object-schema.js";
import { cloneState, setVarNames, type ObjectState } from "./state.js";
import { applyOp, type OpRecord } from "./ops.js";
import { emptyReaction, mergeInto, type Reaction } from "./reactions.js";
import { resolveEmits } from "./emit.js";
import { handlerRef, guardRef, lookupEntry, type EntryLike } from "./delayed.js";
import { parseGuard } from "../guard/parser.js";
import { evalGuard, type EvalContext } from "../guard/evaluator.js";
import { RESERVED_EVENT_AFTER, CLAIMABLE_EVENTS, MAX_PENDING } from "../schema/reserved.js";
import type { Issue } from "../util/result.js";

export interface InboundEvent {
  name: string;                         // e.g. "slash", "text", "others.hit", "timer.tick"
  payload: Record<string, unknown>;     // includes decide results under payload.decide
}

export interface StepResult {
  state: ObjectState;
  reactions: Reaction;
  log: Issue[];
}

export function step(
  cfg: ObjectConfig, prev: ObjectState, event: InboundEvent, _seed: number,
): StepResult {
  const log: Issue[] = [];
  try {
    // Requirement 98.4/98.5: the built-in `after` Event applies a pending Delayed_Entry.
    if (event.name === RESERVED_EVENT_AFTER) return stepAfter(cfg, prev, event, log);

    const state = cloneState(prev);                     // Requirement 23.3: never mutate input
    const acc = emptyReaction();
    const g = makeGuardTester(cfg, state, event.payload, log);

    // (a) matching on.<event> handler entries, top to bottom
    const handlers = cfg.on?.[event.name];
    const list = (handlers ? (Array.isArray(handlers) ? handlers : [handlers]) : []) as EntryLike[];
    list.forEach((h, i) => {
      if (!g.test(h.if)) return;
      const ref = handlerRef(event.name, i);
      // Claim is added at the triggering Event, also for Delayed_Entries (29.10, 98.11).
      if (h.claim && CLAIMABLE_EVENTS.has(event.name)) mergeInto(acc, { claim: true });
      if (h.after_ms !== undefined) { schedule(cfg, state, acc, h, ref, event, log); return; } // 98.1
      applyEntry(cfg, state, acc, h, ref, event.payload, log);
    });

    // (b) when guards, top to bottom, edge-triggered unless repeat
    runGuards(cfg, prev, state, acc, event, log);

    return { state, reactions: acc, log };
  } catch (e) {
    // Requirement 23.4: never throw; return input unchanged + error log.
    return {
      state: prev, reactions: emptyReaction(),
      log: [{ code: "E_ENGINE", message: String(e), path: "", severity: "error" }],
    };
  }
}

// ---- helpers ----

function makeGuardTester(cfg: ObjectConfig, state: ObjectState, payload: Record<string, unknown>, log: Issue[]) {
  const setVars = setVarNames(cfg);
  const decide = (payload["decide"] as Record<string, string>) ?? {};
  const ctx = (): EvalContext => ({
    state: state.vars, decide, event: payload, setVars,
    onDebug: (m) => log.push({ code: "D_GUARD", message: m, path: "", severity: "warning" }),
  });
  return {
    test(src: string | undefined): boolean {
      if (!src) return true;
      const p = parseGuard(src);
      if (!p.ok) { log.push({ code: "E_GUARD", message: p.error.message, path: "", severity: "error" }); return false; }
      return evalGuard(p.ast, ctx());
    },
  };
}

// Apply ops, then collect play/ask_ai/emit; emit sees state after this entry's ops (24.6).
function applyEntry(
  cfg: ObjectConfig, state: ObjectState, acc: Reaction, h: EntryLike, ref: string,
  payload: Record<string, unknown>, log: Issue[],
): void {
  for (const op of (h.do ?? []) as OpRecord[]) applyOp(cfg, state, op, payload, log);
  collect(acc, h);
  const emit = resolveEmits(h.emit, state.vars, payload, ref, log);
  if (emit.length) mergeInto(acc, { emit });
}

// Requirement 98.1, 98.7, 98.8: record pending + return a schedule Reaction; defer effects.
function schedule(
  _cfg: ObjectConfig, state: ObjectState, acc: Reaction, h: EntryLike, ref: string,
  event: InboundEvent, log: Issue[],
): void {
  const pending = state.pending[ref];
  if (pending) {
    if (!h.restart) return;                                   // restart: false -> ignore trigger
    state.pending[ref] = { original: { ...event.payload }, trigger: event.name };
    mergeInto(acc, { schedules: [{ entry_ref: ref, after_ms: h.after_ms!, replace: true }] });
    return;
  }
  if (Object.keys(state.pending).length >= MAX_PENDING) {
    log.push({ code: "W_PENDING_FULL", message: `${ref} ignored: 16 Delayed_Entries pending`, path: ref, severity: "warning" });
    return;
  }
  state.pending[ref] = { original: { ...event.payload }, trigger: event.name };
  mergeInto(acc, { schedules: [{ entry_ref: ref, after_ms: h.after_ms!, replace: false }] });
}

function runGuards(
  cfg: ObjectConfig, prev: ObjectState, state: ObjectState, acc: Reaction,
  event: InboundEvent, log: Issue[],
): void {
  const g = makeGuardTester(cfg, state, event.payload, log);
  const guards = (cfg.when ?? []) as EntryLike[];
  const nextGuardsTrue = [...state.guardsTrue];
  for (let i = 0; i < guards.length; i++) {
    const guard = guards[i]!;
    const nowTrue = g.test(guard.if);
    const wasTrue = prev.guardsTrue[i] ?? false;
    nextGuardsTrue[i] = nowTrue;
    const fire = guard.repeat ? nowTrue : (nowTrue && !wasTrue);  // Requirement 22.4/22.5
    if (!fire) continue;
    const ref = guardRef(i);
    if (guard.after_ms !== undefined) { schedule(cfg, state, acc, guard, ref, event, log); continue; }
    applyEntry(cfg, state, acc, guard, ref, event.payload, log);
  }
  state.guardsTrue = nextGuardsTrue;
}

// Event `after` { entry_ref, original } (Requirement 98.5, 98.6, 98.9).
function stepAfter(cfg: ObjectConfig, prev: ObjectState, event: InboundEvent, log: Issue[]): StepResult {
  const ref = String(event.payload["entry_ref"] ?? "");
  const found = lookupEntry(cfg, ref);
  if (!found || !prev.pending[ref]) {
    log.push({ code: "W_AFTER_UNKNOWN", message: `after for unknown or not pending entry "${ref}"`, path: ref, severity: "warning" });
    return { state: prev, reactions: emptyReaction(), log };     // 98.9: state unchanged
  }
  const state = cloneState(prev);
  const acc = emptyReaction();
  const original = (event.payload["original"] as Record<string, unknown>) ?? prev.pending[ref]!.original;
  delete state.pending[ref];                                     // clear the pending mark
  const afterEvent: InboundEvent = { name: event.name, payload: original };
  const g = makeGuardTester(cfg, state, original, log);
  if (found.entry.cancel_if && g.test(found.entry.cancel_if)) {
    log.push({ code: "D_CANCELLED", message: `${ref} cancelled by cancel_if`, path: ref, severity: "warning" }); // 98.6
    return { state, reactions: acc, log };
  }
  applyEntry(cfg, state, acc, found.entry, ref, original, log);  // event.<field> -> original
  runGuards(cfg, prev, state, acc, afterEvent, log);             // then when-guards (22.1)
  return { state, reactions: acc, log };
}

function collect(acc: Reaction, h: EntryLike): void {
  const play = h.play as { action?: string; face?: string; part?: string; hold?: boolean; sound?: string; bark?: string } | undefined;
  if (play) {
    mergeInto(acc, {
      action: play.action, face: play.face, part: play.part, hold: play.hold,
      sounds: play.sound ? [play.sound] : [],
      bark: play.bark,
    });
  }
  if (h.ask_ai) {
    const a = typeof h.ask_ai === "string" ? { prompt: h.ask_ai } : h.ask_ai;
    mergeInto(acc, { askAi: a });
  }
}
```

Notes on the delayed path:

- `step` keeps its signature `(config, state, event, seed)` and stays pure: the delay is data (`schedule` Reaction + `state.pending`), and the Runtime owns time (Assumption 32).
- The `D_CANCELLED` log entry uses severity `warning` with a `D_` code, the same convention as `D_GUARD`; the Runtime routes `D_*` codes to the debug overlay only (98.6 "debug log entry").
- `runGuards` receives `prev` for edge detection. For an `after` Event, `prev.guardsTrue` is the memory from the Event before, so a guard that became true because of deferred ops fires on that `after` Event.
- The Runtime never lets an app publish `after` (Event_Bus drops it, 98.10), so only the Scheduler can deliver it.

> Guards are **edge-triggered by default** (Assumption 2): `step` carries `guardsTrue` across calls so a `hp <= 0` guard fires once, not on every later hit. `repeat: true` fires on every event while true. The runtime threads the returned `state` (including `guardsTrue`) back in as `prev` on the next event. Object-to-object fan-out (`others.<event>`, depth ≤ 3) is a **runtime** concern because it touches multiple objects; `step` only produces the `emit` list. That fan-out is implemented in `@inob/runtime` (see `event-bus.ts` below).

### Decider interface and keyword decider (Requirements 25, 27)

#### `src/decider/types.ts`

```ts
export interface Decision {
  label: string;
  confidence: number;                     // [0,1]
  probs: Record<string, number>;
}

export type Question =
  | { choice: string[]; examples?: Record<string, string[]> }
  | { yesno: string; examples?: { yes?: string[]; no?: string[] } };

export interface Decider {
  ready(): Promise<void>;
  isReady(): boolean;
  decide(text: string, questions: Record<string, Question>, signal?: AbortSignal):
    Promise<Record<string, Decision>>;
}

export function labelsOf(q: Question): string[] {
  return "choice" in q ? q.choice : ["yes", "no"];
}

// Requirement 25.3: clamp an invalid decision to the first label, confidence 0.
export function sanitizeDecision(q: Question, d: Decision): Decision {
  const labels = labelsOf(q);
  if (labels.includes(d.label)) return d;
  return { label: labels[0]!, confidence: 0, probs: Object.fromEntries(labels.map(l => [l, 0])) };
}
```

#### `src/decider/keyword-decider.ts` (Requirement 27) — pure, no model

```ts
import type { Decider, Decision, Question } from "./types.js";
import { labelsOf } from "./types.js";

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

export class KeywordDecider implements Decider {
  isReady() { return true; }
  async ready() {}
  async decide(text: string, questions: Record<string, Question>) {
    const words = new Set(norm(text));
    const out: Record<string, Decision> = {};
    for (const [name, q] of Object.entries(questions)) out[name] = decideOne(words, q);
    return out;
  }
}

function decideOne(words: Set<string>, q: Question): Decision {
  const labels = labelsOf(q);
  const corpus: Record<string, string[]> = {};
  if ("choice" in q) {
    for (const l of q.choice) corpus[l] = [l, ...(q.examples?.[l] ?? [])];
  } else {
    corpus["yes"] = [q.yesno, ...(q.examples?.yes ?? [])];
    corpus["no"] = [...(q.examples?.no ?? [])];
  }
  const score: Record<string, number> = {};
  for (const l of labels) {
    let n = 0;
    for (const phrase of corpus[l] ?? []) for (const w of norm(phrase)) if (words.has(w)) n++;
    score[l] = n;
  }
  const ranked = labels.slice().sort((a, b) => (score[b]! - score[a]!));
  const top = ranked[0]!; const best = score[top]!;
  const ties = labels.filter(l => score[l] === best && best > 0);
  let label: string; let confidence: number;
  if (best === 0) { label = "choice" in q ? q.choice[q.choice.length - 1]! : "no"; confidence = 0; } // 27.4
  else if (ties.length === 1) { label = top; confidence = 0.8; }                                     // 27.2
  else { label = top; confidence = 0.6; }                                                            // 27.3
  const probs = Object.fromEntries(labels.map(l => [l, l === label ? confidence : 0]));
  return { label, confidence, probs };
}
```

### Reply selector (Requirement 29)

#### `src/reply/selector.ts`

```ts
import type { ObjectConfig } from "../schema/object-schema.js";
import type { Decision } from "../decider/types.js";
import type { InboundEvent } from "../rules/engine.js";

export type ReplyChoice =
  | { tier: "tier1"; reply: NonNullable<ObjectConfig["replies"]>[number] }
  | { tier: "tier3" }
  | { tier: "none" };

export function selectReply(
  cfg: ObjectConfig, decisions: Record<string, Decision>, event: InboundEvent,
): ReplyChoice {
  const mode = cfg.ai?.mode ?? (cfg.brain?.length ? "fallback" : "off");
  const minConf = cfg.ai?.min_confidence ?? 0.7;
  const replies = cfg.replies ?? [];

  const matches = (r: typeof replies[number]): boolean => {
    if ("default" in r.when) return false;
    for (const [q, label] of Object.entries(r.when)) {
      const d = decisions[q];
      if (!d || d.label !== label || d.confidence < minConf) return false;  // Requirement 29.2
    }
    return true;
  };
  const firstMatch = () => replies.find(matches);
  const defaultReply = () => replies.find(r => "default" in r.when);

  if (mode === "always") return { tier: "tier3" };                          // Requirement 29.5
  if (mode === "off") {
    const m = firstMatch() ?? defaultReply();
    return m ? { tier: "tier1", reply: m } : { tier: "none" };              // Requirement 29.3
  }
  // fallback
  const m = firstMatch();
  if (m) return { tier: "tier1", reply: m };
  return { tier: "tier3" };                                                 // Requirement 29.4
}
```

### Prompt builder (Requirement 31)

#### `src/prompt/builder.ts`

```ts
import type { ObjectConfig } from "../schema/object-schema.js";
import type { Manifest } from "../manifest/manifest-types.js";

export interface Msg { role: "system" | "user" | "assistant"; content: string; }
export interface Menu { actions: string[]; expressions: string[]; parts: string[]; events: string[]; }

const SYS_MAX = 6000;

export function buildMenu(cfg: ObjectConfig, manifest: Manifest): Menu {
  const manifestActions = new Set(manifest.actions.map(a => a.name));
  const aliasKeys = new Set(Object.keys(cfg.alias ?? {}));
  const inActions = (n: string) => manifestActions.has(n) || aliasKeys.has(n);
  return {
    actions: (cfg.ai?.actions ?? []).filter(inActions),
    expressions: (cfg.ai?.expressions ?? []).filter(e => manifest.expressions.includes(e)),
    parts: (cfg.ai?.parts ?? []).filter(p => manifest.parts.some(mp => mp.name === p)),
    events: cfg.ai?.events ?? [],
  };
}

export function buildPrompt(input: {
  persona: string; menu: Menu; stateSummary: string;
  history: { user: string; assistant: string }[]; askAi?: string; userText: string;
}): Msg[] {
  const { persona, menu, stateSummary } = input;
  const menuText =
    `Begin your reply with tags, then plain sentences.\n` +
    `Valid tags (use ONLY these names):\n` +
    `  [action:<name>] one of: ${menu.actions.join(", ") || "(none)"}\n` +
    `  [face:<name>] one of: ${menu.expressions.join(", ") || "(none)"}\n` +
    `  [part:<name>] one of: ${menu.parts.join(", ") || "(none)"}\n` +
    `  [event:<name>] one of: ${menu.events.join(", ") || "(none)"}\n` +
    `Reply in at most 3 sentences. No markdown. No emoji.`;

  let history = input.history.slice();
  let personaText = persona;
  const buildSystem = () =>
    [personaText, menuText, `State: ${stateSummary}`, input.askAi ? `Instruction: ${input.askAi}` : ""]
      .filter(Boolean).join("\n\n");

  // Requirement 31.6: trim history first, then persona, to stay <= 6000 chars.
  let warned = false;
  while (buildSystem().length > SYS_MAX && history.length > 0) { history = history.slice(1); warned = true; }
  while (buildSystem().length > SYS_MAX && personaText.length > 200) {
    personaText = personaText.slice(0, personaText.length - 200); warned = true;
  }
  void warned; // surfaced via a returned warning in the real signature

  const msgs: Msg[] = [{ role: "system", content: buildSystem() }];
  for (const turn of history) {
    msgs.push({ role: "user", content: turn.user });
    msgs.push({ role: "assistant", content: turn.assistant });
  }
  msgs.push({ role: "user", content: input.userText });    // Requirement 31.5: user text only in user role
  return msgs;
}
```

> Security property (Requirement 31.7): `buildPrompt` receives only persona, menu, state summary, history, and user text — never a `brain` entry or a key name — so no environment value can appear in the output. The test places fake key values in the environment and asserts none appear in any message.

### Streaming tag parser (Requirement 32)

#### `src/stream/tag-parser.ts` — chunk-boundary safe

```ts
export type StreamItem = { type: "tag"; key: string; value: string } | { type: "text"; text: string };

const KEY_RE = /^[a-z]{1,16}$/;
const VAL_RE = /^[A-Za-z0-9 _.\-]{1,48}$/;
const MAX_TAG = 64;

export class StreamTagParser {
  private buf = "";         // holds a partial potential tag starting at '['
  private out: StreamItem[] = [];

  push(chunk: string): StreamItem[] {
    this.out = [];
    for (const ch of chunk) this.feed(ch);
    return this.out;
  }
  end(): StreamItem[] {
    this.out = [];
    if (this.buf) { this.emitText(this.buf); this.buf = ""; }  // Requirement 32.5
    return this.out;
  }

  private feed(ch: string): void {
    if (this.buf === "") {
      if (ch === "[") this.buf = "[";
      else this.emitText(ch);
      return;
    }
    // we are inside a potential tag
    this.buf += ch;
    if (ch === "]") {
      const parsed = tryParseTag(this.buf);
      if (parsed) this.out.push(parsed);
      else this.emitText(this.buf);    // not a valid tag: flush as text
      this.buf = "";
      return;
    }
    if (this.buf.length > MAX_TAG) {   // Requirement 32.4: cannot become a tag
      this.emitText(this.buf); this.buf = "";
    }
  }

  private emitText(s: string): void {
    const last = this.out[this.out.length - 1];
    if (last && last.type === "text") last.text += s;   // coalesce adjacent text
    else this.out.push({ type: "text", text: s });
  }
}

function tryParseTag(s: string): StreamItem | null {
  if (s[0] !== "[" || s[s.length - 1] !== "]") return null;
  const inner = s.slice(1, -1);
  const idx = inner.indexOf(":");
  if (idx < 0) return null;
  const key = inner.slice(0, idx).trim();
  const value = inner.slice(idx + 1).trim();
  if (!KEY_RE.test(key) || !VAL_RE.test(value)) return null;
  return { type: "tag", key, value };
}
```

> Confluence (Requirement 32.3): the parser holds only a single `[...]` candidate buffer and emits deterministically on `]`, end, or overflow. For any split of the same full text, the concatenation of emitted items is identical. `push` returning per-chunk items plus a final `end()` means the test concatenates all emitted items across every split and compares. `end()` flushes a dangling candidate as text (32.5). Invalid UTF-16 and control characters pass through as text because iteration is per code unit and no regex is applied to the raw stream, only to a completed candidate (32.7).

### Response validator (Requirement 33)

#### `src/stream/validator.ts`

```ts
import type { StreamItem } from "./tag-parser.js";
import type { ObjectConfig } from "../schema/object-schema.js";
import type { Manifest } from "../manifest/manifest-types.js";
import type { Menu } from "../prompt/builder.js";

export interface ValidatedItem {
  type: "action" | "face" | "part" | "event" | "text";
  value: string;
}
export interface ValidateResult { items: ValidatedItem[]; warnings: string[]; }

export function defaultAction(cfg: ObjectConfig, manifest: Manifest): string {
  if (cfg.ai?.default_action) return cfg.ai.default_action;
  if (cfg.idle_action) return cfg.idle_action;
  if (manifest.actions.some(a => a.name === "Idle")) return "Idle";
  return "idle-bob";                                   // Requirement 33.2 chain
}

export function validateStream(
  items: StreamItem[], cfg: ObjectConfig, manifest: Manifest, menu: Menu,
): ValidateResult {
  const warnings: string[] = [];
  const out: ValidatedItem[] = [];
  const actionSet = new Set(menu.actions.map(a => a.toLowerCase()));
  const aliasMap = new Map(Object.entries(cfg.alias ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const manifestActions = new Set(manifest.actions.map(a => a.name));
  const faceSet = new Set(menu.expressions);
  const partSet = new Set(menu.parts);
  const eventSet = new Set(menu.events);

  for (const it of items) {
    if (it.type === "text") { out.push({ type: "text", value: it.text }); continue; }
    const key = it.key; const val = it.value;
    if (key === "action") {
      const lc = val.toLowerCase();
      let resolved: string | undefined;
      if (actionSet.has(lc)) resolved = aliasMap.get(lc) ?? menu.actions.find(a => a.toLowerCase() === lc);
      if (resolved && manifestActions.has(resolved)) out.push({ type: "action", value: resolved });
      else {
        const def = defaultAction(cfg, manifest);
        out.push({ type: "action", value: def });        // Requirement 33.2
        warnings.push(`invalid action "${val}" -> ${def}`);
      }
    } else if (key === "face") {
      if (faceSet.has(val)) out.push({ type: "face", value: val });
      else warnings.push(`invalid face "${val}" dropped`);  // Requirement 33.3
    } else if (key === "part") {
      if (partSet.has(val)) out.push({ type: "part", value: val });
      else warnings.push(`invalid part "${val}" dropped`);
    } else if (key === "event") {
      if (eventSet.has(val)) out.push({ type: "event", value: val });
      else warnings.push(`invalid event "${val}" dropped`);
    } else {
      warnings.push(`unknown tag "${key}" dropped`);        // Requirement 33.4
    }
  }
  return { items: out, warnings };
}
```

> Invariant (Requirement 33.5): every `action` item in the output is in `manifestActions`, because an unresolved action is replaced by `defaultAction`, whose final fallback `idle-bob` is always a manifest action for a model with no clips and `Idle` exists otherwise. Robustness (33.8): parse → validate → sanitize over any LLM string yields a valid reply and never throws; an empty text stream triggers the runtime fallback line (33.7, Requirement 30).

### Sanitizer (Requirement 34)

#### `src/text/sanitizer.ts`

```ts
export interface DisplaySpan { text: string; bold?: boolean; italic?: boolean; br?: boolean; }
export interface Sanitized { display: DisplaySpan[]; speech: string; }

// Produces display spans (bold/italic/breaks kept) and speech text (no markup).
export function sanitize(text: string): Sanitized {
  const display = toDisplaySpans(text);
  const speech = toSpeech(text);
  return { display, speech };
}

function toSpeech(input: string): string {
  let s = input;
  s = s.replace(/```[\s\S]*?```/g, " ");          // fenced code
  s = s.replace(/`[^`]*`/g, " ");                 // inline code
  s = s.replace(/\[[a-z]{1,16}\s*:\s*[^\]]*\]/gi, " "); // our tags
  s = s.replace(/!?\[([^\]]*)\]\(([^)]*)\)/g, "$1"); // links: keep label, drop target
  s = s.replace(/<[^>]+>/g, " ");                 // html tags
  s = s.replace(/https?:\/\/\S+/g, " ");          // bare urls
  s = s.replace(/www\.\S+/g, " ");
  s = s.replace(/^#{1,6}\s*/gm, "");              // headings -> text
  s = s.replace(/^\s*[-*+]\s+/gm, ". ");          // bullets -> sentence breaks
  s = s.replace(/\p{Extended_Pictographic}/gu, " "); // emoji
  s = s.replace(/[*#\[\]`]/g, "");                // stray markup chars (Requirement 34.3)
  s = s.replace(/\s+/g, " ").trim();              // collapse whitespace (34.5)
  return s;
}

function toDisplaySpans(input: string): DisplaySpan[] {
  // Strip tags/code/headings, keep **bold**, *italic*, and line breaks as spans.
  const cleaned = input
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\[[a-z]{1,16}\s*:\s*[^\]]*\]/gi, "")
    .replace(/^#{1,6}\s*/gm, "");
  const spans: DisplaySpan[] = [];
  const lines = cleaned.split(/\n/);
  lines.forEach((line, i) => {
    let rest = line;
    const re = /(\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
    let last = 0; let m: RegExpExecArray | null;
    while ((m = re.exec(rest))) {
      if (m.index > last) spans.push({ text: rest.slice(last, m.index) });
      if (m[2] != null) spans.push({ text: m[2], bold: true });
      else if (m[3] != null) spans.push({ text: m[3], italic: true });
      last = re.lastIndex;
    }
    if (last < rest.length) spans.push({ text: rest.slice(last) });
    if (i < lines.length - 1) spans.push({ text: "", br: true });
  });
  return spans.filter(s => s.text !== "" || s.br);
}
```

> Idempotence (Requirement 34.6): `toSpeech(toSpeech(x)) === toSpeech(x)` because after one pass there is no markup, no URL, no emoji, and whitespace is already collapsed, so a second pass is a no-op. The property test checks this over markdown-heavy random strings. The "keep every letter and digit of plain prose" property (34.7) holds because plain prose matches none of the removal regexes except whitespace collapse. The App_Shell renders `DisplaySpan[]` as text nodes only (34.8, 75.5), so model output can never inject HTML.

### Sentence chunker (Requirement 38.1–38.3)

#### `src/text/chunker.ts`

```ts
const ABBR = new Set(["dr", "mr", "mrs", "ms", "e.g", "i.e", "vs", "st", "prof"]);

export class SentenceChunker {
  private buf = "";
  push(text: string): string[] {
    this.buf += text;
    const out: string[] = [];
    for (;;) {
      const cut = findCut(this.buf);
      if (cut < 0) break;
      out.push(this.buf.slice(0, cut).trim());
      this.buf = this.buf.slice(cut);
    }
    return out.filter(Boolean);
  }
  end(): string[] {
    const rest = this.buf.trim(); this.buf = "";
    return rest ? [rest] : [];
  }
}

function findCut(s: string): number {
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "\n") return i + 1;
    if (c === "." || c === "!" || c === "?" || c === "…") {
      if (i < 12) continue;                       // need >= 12 chars (Requirement 38.1)
      if (c === "." && /\d$/.test(s.slice(0, i)) && /\d/.test(s[i + 1] ?? "")) continue; // numbers
      const word = (s.slice(0, i).match(/([A-Za-z.]+)$/)?.[1] ?? "").toLowerCase().replace(/\.$/, "");
      if (ABBR.has(word)) continue;               // abbreviations
      return i + 1;
    }
  }
  if (s.length >= 200) {                           // force a cut (Requirement 38.2)
    const slice = s.slice(0, 200);
    const sp = Math.max(slice.lastIndexOf(" "), slice.lastIndexOf(","));
    return sp > 0 ? sp + 1 : 200;
  }
  return -1;
}
```

> Reconstruction property (Requirement 38.3): concatenating all emitted chunks plus the final `end()` output, with whitespace normalized, equals the input with whitespace normalized, for any chunk split. The chunker never drops characters; it only moves sentence boundaries.

### `src/index.ts` — public barrel (the `.` export)

```ts
export * from "./util/result.js";
export * from "./random/rng.js";
export * from "./schema/object-schema.js";
export * from "./schema/json-schema.js";
export * from "./manifest/manifest-types.js";
export * from "./manifest/manifest-schema.js";
export * from "./parse/parse-object.js";
export * from "./parse/serialize-object.js";
export * from "./guard/ast.js";
export { parseGuard } from "./guard/parser.js";
export { evalGuard, type EvalContext } from "./guard/evaluator.js";
export { printGuard } from "./guard/printer.js";
export * from "./rules/state.js";
export * from "./rules/reactions.js";
export { step, type InboundEvent, type StepResult } from "./rules/engine.js";
export * from "./rules/refs.js";
export { resolveEmits } from "./rules/emit.js";
export { fanoutSkips, matchesPattern } from "./rules/fanout.js";
export { handlerRef, guardRef, lookupEntry, type EntryLike } from "./rules/delayed.js";
export { timerIntervals, changedTimers } from "./rules/timers.js";
export {
  RESERVED_EVENT_AFTER, BUILTIN_NO_FANOUT, CLAIMABLE_EVENTS, MAX_PENDING, EVENT_NAME_RE,
} from "./schema/reserved.js";
export * from "./decider/types.js";
export { KeywordDecider } from "./decider/keyword-decider.js";
export { selectReply, type ReplyChoice } from "./reply/selector.js";
export { buildMenu, buildPrompt, type Msg, type Menu } from "./prompt/builder.js";
export { StreamTagParser, type StreamItem } from "./stream/tag-parser.js";
export { validateStream, defaultAction, type ValidatedItem } from "./stream/validator.js";
export { sanitize, type Sanitized, type DisplaySpan } from "./text/sanitizer.js";
export { SentenceChunker } from "./text/chunker.js";
```

## Components and interfaces: `@inob/runtime`

Browser-only. Imports `@inob/core`, `@inob/adapters`, and `@inob/proxy/client`. Holds all mutable per-object instances, routes events, and owns the two lanes.

### `src/event-bus.ts` — routing and object-to-object fan-out (Requirement 24, 35)

```ts
import type { InboundEvent, EmitOut } from "@inob/core";

export type EventSource = "text" | "voice" | "pointer" | "camera" | "timer" | "object" | "ai" | "app";
export interface BusEvent {
  name: string;
  source: EventSource;
  target: string | "*";          // object id or all
  payload: Record<string, unknown>;
  ts: number;
  depth?: number;                // fan-out chain depth (Requirement 24.4)
}

// ---- Bus_Channels (Requirement 35.7) ----
export interface ReactionMsg {                      // 35.8 (rules) and 35.9 (ai)
  object_id: string; source: "rules" | "ai"; kind: string; value: unknown; utterance_id?: string; ts: number;
}
export interface SpeechMsg {                        // 38.8, 38.9
  type: "speech_start" | "speech_end"; object_id: string; utterance_id: string;
  kind: "reply" | "ask_ai" | "bark"; reason?: "done" | "stopped" | "text_only" | "failed"; ts: number;
}
export interface ObjectsMsg { change: "added" | "removed"; object_id: string; name: string; tags: string[]; } // 39.7
export interface LifecycleMsg { state: "paused" | "running"; reason: "app" | "hidden"; }                   // 97.8
export interface SettingsMsg { key: string; value: unknown; previous: unknown; }                          // 76.12
export interface ChannelMap {
  reaction: ReactionMsg; state: { object_id: string; vars: Record<string, unknown> };
  decision: { object_id: string; decisions: Record<string, unknown> };
  tier: { object_id: string; tier: string; provider?: string };
  error: { object_id?: string; code: string; message: string };
  speech: SpeechMsg; gesture: BusEvent; hand_frame: unknown /* HandFrame, ./vision */;
  objects: ObjectsMsg; settings: SettingsMsg; lifecycle: LifecycleMsg;
}
export type Channel = keyof ChannelMap;

export interface BusClock { now(): number; }

export class EventBus {
  private queues = new Map<string, BusEvent[]>();   // objectId -> queue (arrival order)
  private known = new Set<string>();
  private subs = new Map<Channel, Set<(m: any) => void>>();
  private ring: BusEvent[] = [];                     // last 200 for debug (Requirement 35.6)
  debug = false;
  // The Runtime sets this so it can run the per-Object processing loop when an Event is queued.
  onEnqueue: (objectId: string) => void = () => {};

  constructor(private clock: BusClock = { now: () => performance.now() }) {}

  register(id: string) { this.known.add(id); if (!this.queues.has(id)) this.queues.set(id, []); }
  unregister(id: string) { this.known.delete(id); this.queues.delete(id); }
  ids(): string[] { return [...this.known]; }

  // ---- subscriptions: error-isolated (35.7) ----
  on<C extends Channel>(channel: C, handler: (m: ChannelMap[C]) => void): () => void {
    let set = this.subs.get(channel); if (!set) { set = new Set(); this.subs.set(channel, set); }
    set.add(handler);
    return () => { set!.delete(handler); };
  }
  emitChannel<C extends Channel>(channel: C, msg: ChannelMap[C]): void {
    for (const h of [...(this.subs.get(channel) ?? [])]) {
      try { h(msg); }
      catch (e) { if (channel !== "error") this.emitChannel("error", { code: "E_SUBSCRIBER", message: String(e) }); else console.error(e); }
    }
  }

  // ---- app / runtime publish ----
  publish(e: BusEvent, opts: { internal?: boolean } = {}): void {
    if (e.name === "after" && !opts.internal) {       // 98.10: only the Scheduler delivers `after`
      console.warn("[inob] apps may not publish the reserved Event 'after'; dropped"); return;
    }
    if (this.debug) { this.ring.push(e); if (this.ring.length > 200) this.ring.shift(); }
    const targets = e.target === "*" ? [...this.known] : (this.known.has(e.target) ? [e.target] : []);
    if (e.target !== "*" && targets.length === 0) { console.warn(`[inob] event ${e.name} for unknown object ${e.target}`); return; } // 35.5
    for (const id of targets) { this.queues.get(id)!.push({ ...e, target: id }); this.onEnqueue(id); }
  }

  drain(id: string): BusEvent[] { const q = this.queues.get(id) ?? []; this.queues.set(id, []); return q; }
  take(id: string): BusEvent | undefined { return this.queues.get(id)?.shift(); }
  requeueFront(id: string, events: BusEvent[]): void {         // resume (97.6)
    const q = this.queues.get(id); if (!q) return;
    this.queues.set(id, [...events, ...q]);
  }
  snapshot(): BusEvent[] { return [...this.ring]; }

  // Called by the runtime after an object handled `handledName` and produced resolved Emit_Entries.
  // `skipHandled` comes from Core `fanoutSkips(config, handledName)` (24.3, 24.8, 24.9).
  fanOut(
    sourceId: string, handledName: string, skipHandled: boolean, emit: EmitOut[],
    payload: Record<string, unknown>, depth: number,
  ): void {
    if (depth >= 3) { console.warn("[inob] event chain depth limit reached, dropping"); return; } // 24.4
    const send = (name: string, p: Record<string, unknown>) => {
      if (name.startsWith("others.")) return;        // 24.3 do not re-publish others.*
      for (const id of this.known) {
        if (id === sourceId) continue;
        this.queues.get(id)!.push({ name: `others.${name}`, source: "object", target: id,
          payload: { ...p, source_id: sourceId }, ts: this.clock.now(), depth: depth + 1 }); // 24.1, 24.6
        this.onEnqueue(id);
      }
    };
    if (!skipHandled) send(handledName, payload);    // 24.1 unless fanout.skip / built-in
    for (const e of emit) send(e.name, e.payload ?? {}); // 24.2, 24.6: only declared fields + source_id
  }
}
```

Changes from the first version: Emit_Entries carry resolved payloads, and `source_id` is spread last so a payload can never override it (Property 32). `fanout.skip` and the built-ins `after`/`pause`/`resume` suppress only the handled-Event re-publish; Emit_Entries are still sent (24.8). `on(channel, fn)` covers every Bus_Channel of 35.7, and one throwing subscriber is caught and reported on `error` while the others still run. The bus takes an injectable clock so tests use fake time.

### `src/object-instance.ts`

```ts
import type { ObjectConfig, Manifest, ObjectState, Menu } from "@inob/core";
import { initState, buildMenu, timerIntervals } from "@inob/core";
import type { RenderAdapter } from "@inob/adapters/render";
import { HeldQueue } from "./held-queue.js";
import type { BusEvent } from "./event-bus.js";

export interface ObjectInstance {
  id: string;
  config: ObjectConfig;
  manifest: Manifest;
  state: ObjectState;                  // threaded through step()
  menu: Menu;
  render: RenderAdapter;
  history: { user: string; assistant: string }[];
  lastLineIndex: Map<string, number>; // per say/bark list, for no-repeat pick
  abort?: AbortController;             // current tier-3 request
  quotaUntil: number;                  // skip tier-3 until this ts (Requirement 30.5)
  timers: number[];                    // legacy field; timers now live in the Scheduler
  // ---- gap closure ----
  intervals: Record<string, number | null>; // last timerIntervals() result (98.13)
  held: HeldQueue<BusEvent>;           // Events held while paused, max 32 (97.4)
  busy: boolean;                       // processing loop guard: one Event at a time (22.9)
  resolve: (rel: string) => string;    // model/sound/persona path resolver (95.3)
  objectUrls: string[];                // object URLs to revoke on removeObject (95.10)
  inMemory: boolean;
}

export function makeInstance(
  id: string, config: ObjectConfig, manifest: Manifest, render: RenderAdapter,
  resolve: (rel: string) => string, objectUrls: string[] = [],
): ObjectInstance {
  const state = initState(config);
  return {
    id, config, manifest, state, menu: buildMenu(config, manifest),
    render, history: [], lastLineIndex: new Map(), quotaUntil: 0, timers: [],
    intervals: timerIntervals(config, state), held: new HeldQueue(32), busy: false,
    resolve, objectUrls, inMemory: objectUrls.length > 0,
  };
}
```

#### `src/held-queue.ts` (Requirement 97.4) — pure bounded FIFO

```ts
export class HeldQueue<T> {
  private items: T[] = [];
  dropped = 0;
  constructor(readonly max: number) {}
  // Returns the dropped item when the queue was full (oldest first out, 97.4).
  push(item: T): T | undefined {
    this.items.push(item);
    if (this.items.length > this.max) { this.dropped++; return this.items.shift(); }
    return undefined;
  }
  drainAll(): T[] { const out = this.items; this.items = []; return out; }
  get size(): number { return this.items.length; }
}
```

### `src/fast-lane.ts` (Requirement 36)

```ts
import {
  step, selectReply, makeRng, pickIndex, fanoutSkips, timerIntervals, changedTimers,
  type InboundEvent, type Decision,
} from "@inob/core";
import type { ObjectInstance } from "./object-instance.js";
import type { EventBus, BusEvent } from "./event-bus.js";
import type { Scheduler } from "./scheduler.js";

export type ReplyHook = (objectId: string, event: BusEvent, decisions: Record<string, Decision>) => "continue" | "handled";

export interface FastLaneDeps {
  bus: EventBus;
  scheduler: Scheduler;
  replyHook?: ReplyHook;
  now(): number;
}

export interface FastResult {
  replyChoice: ReturnType<typeof selectReply>;
  // "claimed": Claim Reaction or "handled" Reply_Hook -> no Reply_Selector, no fallback, no Tier 3 (29.11, 29.12)
  replied: "claimed" | "selected" | "not_text";
  barkText?: string; tier1Text?: string;
  askAi?: { prompt: string; fallback?: string[] };
}

export function runFastLane(inst: ObjectInstance, e: BusEvent, deps: FastLaneDeps): FastResult {
  const t0 = deps.now();
  const event: InboundEvent = { name: e.name, payload: e.payload };
  const seed = hashSeed(inst.id, e.ts);
  const res = step(inst.config, inst.state, event, seed);
  inst.state = res.state;
  forwardLog(inst, res.log, deps.bus);                 // warnings -> error channel, D_* -> debug only

  // apply reactions with the merge rule already done inside step()
  const r = res.reactions;
  const pub = (kind: string, value: unknown) =>
    deps.bus.emitChannel("reaction", { object_id: inst.id, source: "rules", kind, value, ts: deps.now() }); // 35.8
  if (r.action) { inst.render.play(r.action, { hold: r.hold }); pub("action", r.action); }
  if (r.face) { inst.render.setExpression(r.face, 1); pub("face", r.face); }
  if (r.part) { inst.render.highlight(r.part, true); pub("part", r.part); }
  for (const s of r.sounds) { playSound(inst, s); pub("sound", s); }

  // schedule Reactions bypass the merge rule: every one goes to the Scheduler (98.3)
  for (const s of r.schedules) {
    deps.scheduler.scheduleEntry(inst.id, s, inst.state.pending[s.entry_ref]?.original ?? e.payload);
    pub("schedule", s);
  }

  // tier 2 bark (independent of tier 3, 29.8)
  let barkText: string | undefined;
  if (r.bark) { barkText = pickLine(inst, `bark:${r.bark}`, inst.config.barks?.[r.bark] ?? [], seed); pub("bark", r.bark); }
  if (r.askAi) pub("ask_ai", r.askAi.prompt);
  if (r.claim) pub("claim", true);

  // reply selection for text/voice (29.6, 29.11–29.13)
  let replyChoice = { tier: "none" } as ReturnType<typeof selectReply>;
  let replied: FastResult["replied"] = "not_text";
  let tier1Text: string | undefined;
  if (e.name === "text" || e.name === "voice") {
    const decisions = (e.payload["decisions"] as Record<string, Decision>) ?? {};
    let claimed = r.claim;
    if (!claimed && deps.replyHook) claimed = callReplyHook(deps, inst.id, e, decisions) === "handled";
    if (claimed) replied = "claimed";
    else {
      replied = "selected";
      replyChoice = selectReply(inst.config, decisions, event);
      if (replyChoice.tier === "tier1") {
        tier1Text = pickLine(inst, `say:${inst.config.replies!.indexOf(replyChoice.reply)}`, replyChoice.reply.say, seed);
        if (replyChoice.reply.action) inst.render.play(replyChoice.reply.action, {});
      }
    }
  }

  // fan out the handled Event (unless skipped) + resolved Emit_Entries (24.1, 24.2, 24.6, 24.8, 24.9)
  if (r.emit.length) for (const em of r.emit) pub("emit", em);
  deps.bus.fanOut(inst.id, e.name, fanoutSkips(inst.config, e.name), r.emit, e.payload, e.depth ?? 0);

  // per-state timer intervals (98.13)
  const next = timerIntervals(inst.config, inst.state);
  for (const name of changedTimers(inst.intervals, next)) deps.scheduler.setTimer(inst.id, name, next[name] ?? null);
  inst.intervals = next;

  recordFastLaneTime(inst.id, deps.now() - t0);  // Requirement 36.6 / 89.1
  return { replyChoice, replied, barkText, tier1Text, askAi: r.askAi };
}

// Requirement 29.12, 29.13: synchronous, error-isolated, anything but "handled"/"continue" -> "continue".
function callReplyHook(deps: FastLaneDeps, id: string, e: BusEvent, d: Record<string, Decision>): "continue" | "handled" {
  try {
    const v = deps.replyHook!(id, e, d);
    if (v === "handled" || v === "continue") return v;
    deps.bus.emitChannel("error", { object_id: id, code: "E_REPLY_HOOK", message: `onBeforeReply returned ${String(v)}` });
    return "continue";
  } catch (err) {
    deps.bus.emitChannel("error", { object_id: id, code: "E_REPLY_HOOK", message: String(err) });
    return "continue";
  }
}

function pickLine(inst: ObjectInstance, key: string, lines: string[], seed: number): string {
  if (lines.length === 0) return "";
  const prev = inst.lastLineIndex.get(key) ?? -1;
  const idx = pickIndex(makeRng(seed ^ hash(key)), lines.length, prev);
  inst.lastLineIndex.set(key, idx);
  return lines[idx]!;
}
```

The fast lane returns immediately with the tier-1/tier-2 text; the runtime decides whether to also start the slow lane (tier 3 or `ask_ai`). When `replied` is `"claimed"`, the runtime starts no Tier 3 request and plays no fallback line for that Event, but still plays the bark and starts any `ask_ai` (29.11). The "never silent" rule (30.6) applies only to `replied === "selected"`. All reaction application here is local (render + Web Audio), so the 16 ms budget is met (Requirement 89.1).

### `src/slow-lane.ts` (Requirement 37)

```ts
import { StreamTagParser, validateStream, sanitize, SentenceChunker, buildPrompt, type Menu } from "@inob/core";
import type { ObjectInstance } from "./object-instance.js";
import { streamLlm } from "@inob/proxy/client";
import type { SpeechArbiter } from "./speech-arbiter.js";
import type { LlmTransport } from "./transports.js";

export async function runSlowLane(
  inst: ObjectInstance, userText: string, askAi: string | undefined,
  arb: SpeechArbiter, proxyUrl: string, llm: LlmTransport = streamLlm,   // 39.10: injected transport wins
): Promise<void> {
  if (Date.now() < inst.quotaUntil) { fallback(inst, askAi, arb); return; }   // Requirement 30.5
  inst.abort?.abort();
  const ac = new AbortController(); inst.abort = ac;

  const msgs = buildPrompt({
    persona: inst.config.persona, menu: inst.menu, stateSummary: summarize(inst),
    history: inst.history.slice(-(inst.config.ai?.history ?? 6)), askAi, userText,
  });

  const tagParser = new StreamTagParser();
  const chunker = new SentenceChunker();
  const utteranceId = arb.newUtterance(inst.id, askAi ? "ask_ai" : "reply"); // 38.8
  let gotText = false;
  const timeout = setTimeout(() => ac.abort("timeout"), inst.config.ai?.timeout_ms ?? 2500); // 37 / 30.1

  try {
    const stream = llm(proxyUrl, { objectId: inst.id, brain: inst.config.brain ?? [], messages: msgs, max_tokens: inst.config.ai?.max_tokens ?? 150 }, ac.signal);
    let pendingTag: { type: string; value: string } | null = null;
    for await (const chunk of stream) {
      if (chunk.kind === "meta") { recordProvider(inst.id, chunk.provider, chunk.model); continue; }
      if (chunk.kind === "error") throw new ProxyError(chunk.error);
      const items = tagParser.push(chunk.delta);
      const validated = validateStream(items, inst.config, inst.manifest, inst.menu);
      for (const v of validated.items) {
        if (v.type === "text") {
          clearTimeout(timeout); gotText = true;
          const { speech, display } = sanitize(v.value);
          for (const sentence of chunker.push(speech)) {
            if (pendingTag?.type === "action") {
              inst.render.play(pendingTag.value, {});                  // apply tag at sentence start (37.3)
              aiReaction(inst, "action", pendingTag.value, utteranceId);  // 35.9, at the moment applied
            }
            pendingTag = null;
            arb.speak(inst, sentence, display, askAi ? "ask_ai" : "user", utteranceId);
          }
        } else if (v.type === "action") pendingTag = { type: "action", value: v.value };
        else if (v.type === "face") { inst.render.setExpression(v.value, 1); aiReaction(inst, "face", v.value, utteranceId); }
        else if (v.type === "part") { inst.render.highlight(v.value, true); aiReaction(inst, "part", v.value, utteranceId); }
        else if (v.type === "event") { emitAiEvent(inst, v.value); aiReaction(inst, "event", v.value, utteranceId); } // 24.5
      }
    }
    const tail = chunker.end();
    tail.forEach((sentence, i) =>
      arb.speak(inst, sentence, sanitize(sentence).display, askAi ? "ask_ai" : "user", utteranceId, i === tail.length - 1));
    if (tail.length === 0) arb.finish(utteranceId);   // ends on the playing sentence's onEnd, or now
    if (!gotText) fallback(inst, askAi, arb);                       // Requirement 33.7
    else inst.history.push({ user: userText, assistant: /* collected */ "" });
  } catch (e) {
    clearTimeout(timeout);
    if (e instanceof ProxyError && e.kind === "quota_exhausted") inst.quotaUntil = Date.now() + 60_000;
    fallback(inst, askAi, arb);                                    // Requirement 30.2
  }
}
```

`aiReaction(inst, kind, value, utteranceId)` publishes `{ object_id, source: "ai", kind, value, utterance_id, ts }` on the `reaction` Bus_Channel (Requirement 35.9), so apps can tell AI-applied Tags from rules Reactions. Apps clear AI part highlights with `render.clearHighlights()` (40.14). While the Runtime is paused, the loop keeps reading chunks and the arbiter queues the sentences; they play after `resume()` (97.5).

`fallback()` implements the Requirement 30.3 order: `ask_ai.fallback` → best tier-1 reply ignoring `min_confidence` → `{ default: true }` reply → `barks.idle` line → built-in `"Hmm."`. The "never silent" property (Requirement 30.6) is guaranteed because `fallback` always resolves to a non-empty string and `arb.speak` always shows a subtitle even when every TTS adapter fails (Requirement 46.4, 75.3).

### `src/speech-arbiter.ts` and `src/speech-queue.ts` (Requirement 38.4–38.10)

```ts
import { UtteranceTracker } from "./utterance-tracker.js";
import type { EventBus } from "./event-bus.js";

export type SpeechPriority = "user" | "ask_ai" | "bark";      // high -> low
const RANK: Record<SpeechPriority, number> = { user: 3, ask_ai: 2, bark: 1 };

export class SpeechArbiter {
  private speakingId: string | null = null;
  private currentRank = 0;
  private currentUtterance: string | null = null;
  private paused = false;
  private heldSpeech: (() => void)[] = [];                    // sentences that arrive while paused (97.5)
  readonly utterances: UtteranceTracker;

  constructor(
    private ttsFor: (inst: ObjectInstance) => TtsChain, private subtitle: SubtitleSink,
    bus: EventBus, now: () => number,
  ) {
    this.utterances = new UtteranceTracker((m) => bus.emitChannel("speech", m), now); // 38.8–38.10
  }

  newUtterance(objectId: string, kind: "reply" | "ask_ai" | "bark"): string {
    return this.utterances.create(objectId, kind);
  }

  speak(inst: ObjectInstance, sentence: string, display: DisplaySpan[], prio: SpeechPriority, utteranceId: string, last = false): void {
    if (this.paused) { this.heldSpeech.push(() => this.speak(inst, sentence, display, prio, utteranceId, last)); return; }
    const rank = RANK[prio];
    // one object speaks at a time (38.4); user reply preempts (38.7); lower prio shown as subtitle only (38.6)
    if (this.speakingId && this.speakingId !== inst.id && rank <= this.currentRank) {
      this.subtitle.show(inst.id, display, { subtitleOnly: true });
      this.utterances.started(utteranceId);                    // displayed counts as start (38.8)
      if (last) this.utterances.ended(utteranceId, "text_only");
      return;
    }
    if (this.speakingId && rank > this.currentRank) this.stopCurrent();
    this.speakingId = inst.id; this.currentRank = rank; this.currentUtterance = utteranceId;
    this.subtitle.show(inst.id, display, {});
    this.utterances.started(utteranceId);
    this.ttsFor(inst).speak(sentence, {
      onAudioNode: (n) => startLipSync(inst, n),
      onEnd: () => { this.onEnd(inst.id); if (last) this.utterances.ended(utteranceId, "done"); },
      onAllFailed: () => { if (last) this.utterances.ended(utteranceId, "text_only"); },   // 46.4: shown only
      onError: () => { this.onEnd(inst.id); this.utterances.ended(utteranceId, "failed"); },
    });
  }
  bargeIn(): void { this.stopCurrent(); }      // VAD speechStart (Requirement 37.5)
  // No more sentences will come for this Utterance.
  private finishOnEnd = new Set<string>();
  finish(utteranceId: string): void {
    if (this.currentUtterance === utteranceId) this.finishOnEnd.add(utteranceId); // checked in onEnd
    else this.utterances.ended(utteranceId, "done");
  }
  stopObject(objectId: string): void {          // removeObject (39.8) / new input cancels (37.4)
    if (this.speakingId === objectId) this.stopCurrent();
    this.utterances.endAllFor(objectId, "stopped");
  }
  pause(): void { this.paused = true; this.ttsForCurrent()?.pause?.(); }    // 97.2, 97.3 in TtsChain
  resume(): void {
    this.paused = false; this.ttsForCurrent()?.resume?.();
    const held = this.heldSpeech; this.heldSpeech = []; held.forEach(f => f());
  }
  private onEnd(id: string) {
    if (this.speakingId !== id) return;
    const u = this.currentUtterance;
    if (u && this.finishOnEnd.delete(u)) this.utterances.ended(u, "done");
    this.speakingId = null; this.currentRank = 0; this.currentUtterance = null;
  }
  private stopCurrent() {
    /* stop tts + lip sync */
    if (this.currentUtterance) this.utterances.ended(this.currentUtterance, "stopped");
    this.speakingId = null; this.currentRank = 0; this.currentUtterance = null;
  }
  private ttsForCurrent(): TtsChain | undefined { return undefined; /* chain of speakingId */ }
}
```

#### `src/utterance-tracker.ts` — `speech_start` / `speech_end` bookkeeping (Requirements 38.8–38.10, 39.8)

Pure state machine; the arbiter calls it and it publishes on the `speech` Bus_Channel. It guarantees exactly one `speech_end` after each `speech_start` with the same `utterance_id` (Property 39): `started` publishes only on the first call, `ended` publishes only after a start and only once, and an Utterance that never started publishes nothing.

```ts
import type { SpeechMsg } from "./event-bus.js";

type Kind = SpeechMsg["kind"]; type Reason = NonNullable<SpeechMsg["reason"]>;
interface U { objectId: string; kind: Kind; phase: "new" | "started" | "ended"; }

export class UtteranceTracker {
  private seq = 0;
  private all = new Map<string, U>();
  constructor(private publish: (m: SpeechMsg) => void, private now: () => number) {}

  create(objectId: string, kind: Kind): string {
    const id = `${objectId}:${++this.seq}`;
    this.all.set(id, { objectId, kind, phase: "new" });
    return id;
  }
  started(id: string): void {
    const u = this.all.get(id); if (!u || u.phase !== "new") return;
    u.phase = "started";
    this.publish({ type: "speech_start", object_id: u.objectId, utterance_id: id, kind: u.kind, ts: this.now() });
  }
  ended(id: string, reason: Reason): void {
    const u = this.all.get(id); if (!u) return;
    if (u.phase === "started") {
      this.publish({ type: "speech_end", object_id: u.objectId, utterance_id: id, kind: u.kind, reason, ts: this.now() });
    }
    u.phase = "ended"; this.all.delete(id);                  // never-started Utterances end silently
  }
  endAllFor(objectId: string, reason: Reason): void {
    for (const [id, u] of [...this.all]) if (u.objectId === objectId) this.ended(id, reason);
  }
  openCount(): number { let n = 0; for (const u of this.all.values()) if (u.phase === "started") n++; return n; }
}
```

The TTS chain gains `onAllFailed` (every adapter failed for that sentence, Requirement 46.4) and optional `pause()`/`resume()`. `TtsAdapter` gets optional `pause?(): void` and `resume?(): void`; when the active adapter lacks them, `TtsChain.pause()` stops the sentence and `resume()` replays it from its start (Requirement 97.3). The Web Speech adapter uses `speechSynthesis.pause()`/`resume()`; Kokoro and cloud adapters play through an `AudioContext` and use `ctx.suspend()`/`ctx.resume()`.

### `src/lip-sync.ts` (Requirement 50)

```ts
// Volume-based lip sync for TTS adapters that expose an audio node.
export function startLipSync(inst: ObjectInstance, node: AudioNode | null): () => void {
  // shapes from ManifestMouth[]: "aa" | "ih" | "ou" (VRM expressions or GLB morphs, 13.7) or "open" (sprite)
  const mouth = mouthShapes(inst.manifest);
  if (node && mouth.length) return volumeLipSync(inst, node, mouth);
  return boundaryLipSync(inst, mouth);               // Web Speech path (50.4)
}

function volumeLipSync(inst: ObjectInstance, node: AudioNode, mouth: string[]): () => void {
  const ctx = (node as any).context as AudioContext;
  const analyser = ctx.createAnalyser(); analyser.fftSize = 256;
  node.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  let smooth = 0; let raf = 0;
  const tick = () => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0; for (const v of buf) sum += v * v;
    const rms = Math.sqrt(sum / buf.length);
    smooth = smooth * 0.8 + Math.min(1, rms * 4) * 0.2;   // ~60ms smoothing (50.1)
    if (mouth.length >= 3) { inst.render.setMouth("aa", smooth); /* band split for ih/ou */ }
    else inst.render.setMouth(mouth[0] ?? "aa", smooth);   // 50.2/50.3
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(raf); rampMouthToZero(inst); };  // 50.5
}
```

### `src/scheduler.ts` — timers and Delayed_Entries (Requirements 11.1, 97.2, 97.6, 98.3, 98.4, 98.13)

The Scheduler is the only Runtime component that owns time for rules. It takes an injectable `Clock`, so tests drive it with a fake clock (Requirement 85.10, Property 43).

```ts
import type { ScheduleReaction } from "@inob/core";
import type { BusEvent } from "./event-bus.js";

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(handle: number): void;
}
export const browserClock: Clock = {
  now: () => performance.now(),
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (h) => window.clearTimeout(h),
};

interface Item {
  objectId: string; kind: "delay" | "timer"; key: string;   // key = entry_ref or timer name
  due: number; remaining: number; handle: number | null;
  interval?: number;                                          // timers only
  original?: Record<string, unknown>;                         // delays only
}

export class Scheduler {
  private items = new Map<string, Item>();
  private paused = false;

  constructor(private clock: Clock, private deliver: (e: BusEvent) => void) {}

  private id(objectId: string, kind: Item["kind"], key: string) { return `${objectId}\u0000${kind}\u0000${key}`; }

  // schedule Reaction from the Fast_Lane (98.3). replace: true restarts the delay (98.7).
  scheduleEntry(objectId: string, s: ScheduleReaction, original: Record<string, unknown>): void {
    const k = this.id(objectId, "delay", s.entry_ref);
    const old = this.items.get(k);
    if (old && !s.replace) return;
    if (old) this.disarm(old);
    const item: Item = { objectId, kind: "delay", key: s.entry_ref, due: this.clock.now() + s.after_ms,
      remaining: s.after_ms, handle: null, original };
    this.items.set(k, item);
    if (!this.paused) this.arm(k, item);
  }

  // Start, restart (new interval from now), or stop (null) a timer (11.1, 98.13).
  setTimer(objectId: string, name: string, intervalMs: number | null): void {
    const k = this.id(objectId, "timer", name);
    const old = this.items.get(k);
    if (old) { this.disarm(old); this.items.delete(k); }
    if (intervalMs === null) return;
    const item: Item = { objectId, kind: "timer", key: name, due: this.clock.now() + intervalMs,
      remaining: intervalMs, handle: null, interval: intervalMs };
    this.items.set(k, item);
    if (!this.paused) this.arm(k, item);
  }

  cancelObject(objectId: string): void {                     // removeObject (39.4, 39.8)
    for (const [k, it] of [...this.items]) if (it.objectId === objectId) { this.disarm(it); this.items.delete(k); }
  }

  // 97.2: hold every timer and delay with its remaining time.
  pause(): void {
    if (this.paused) return;
    this.paused = true;
    const now = this.clock.now();
    for (const it of this.items.values()) { it.remaining = Math.max(0, it.due - now); this.disarm(it); }
  }
  // 97.6: continue with the remaining time.
  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    const now = this.clock.now();
    for (const [k, it] of this.items) { it.due = now + it.remaining; this.arm(k, it); }
  }
  isPaused(): boolean { return this.paused; }
  pendingCount(objectId: string): number {
    let n = 0; for (const it of this.items.values()) if (it.objectId === objectId && it.kind === "delay") n++; return n;
  }

  private arm(k: string, it: Item): void {
    it.handle = this.clock.setTimeout(() => this.fire(k), Math.max(0, it.due - this.clock.now()));
  }
  private disarm(it: Item): void { if (it.handle !== null) this.clock.clearTimeout(it.handle); it.handle = null; }

  private fire(k: string): void {
    const it = this.items.get(k); if (!it || this.paused) return;
    it.handle = null;
    const ts = this.clock.now();
    if (it.kind === "delay") {
      this.items.delete(k);
      // 98.4: built-in Event `after`, source timer, payload { entry_ref, original }
      this.deliver({ name: "after", source: "timer", target: it.objectId, ts,
        payload: { entry_ref: it.key, original: it.original ?? {} } });
    } else {
      this.deliver({ name: `timer.${it.key}`, source: "timer", target: it.objectId, ts, payload: {} });
      it.due = ts + it.interval!; it.remaining = it.interval!;
      this.arm(k, it);
    }
  }
}
```

`setTimeout` fires no earlier than its delay and, in a visible tab, within a few milliseconds of it, which meets the `after_ms` to `after_ms + 50` window of Requirement 98.4. Background tabs throttle timers, which is why the Runtime pauses on `hidden` by default (97.9). `timers.ts` from the first file tree becomes a thin wrapper that calls `scheduler.setTimer` for every entry of `timerIntervals(config, state)` when an Object loads.

### `src/transports.ts` — injectable transports (Requirements 39.9–39.11)

Apps pass the Proxy_Client explicitly through `transports.llm`; tests pass mocks for all four fields. Each type matches its default exactly, so `opts.transports?.llm ?? streamLlm` type-checks with no adapter code.

```ts
import type { ObjectConfig } from "@inob/core";
import type { LlmChunk } from "@inob/proxy/client";
import type { SttAdapter, VadAdapter } from "@inob/adapters/stt";
import type { TtsChain } from "@inob/adapters/tts";

/** Same signature as `streamLlm` from `@inob/proxy/client` (the default). */
export type LlmTransport = (proxyUrl: string, body: unknown, signal: AbortSignal) => AsyncIterable<LlmChunk>;
export interface TtsContext { objectId: string; kokoroEnabled: boolean; hosted: boolean; }
/** Builds one Object's Voice_Chain. Default: `buildVoiceChain` from `@inob/adapters/tts` with `requestTts`. */
export type TtsFactory = (voice: ObjectConfig["voice"], ctx: TtsContext) => TtsChain;
export interface RuntimeTransports { llm?: LlmTransport; tts?: TtsFactory; stt?: SttAdapter; vad?: VadAdapter; }
```

The runtime barrel exports `RuntimeTransports`, `LlmTransport`, `TtsFactory`, and `TtsContext`. The internal test seams `AudioSink`, `SpeechOutput`, and `DeciderProvider` (tasks.md 20.2) stay in this file but are not part of `RuntimeTransports`.

### `src/runtime.ts` — public Runtime API (Requirements 29.11–29.13, 39, 95, 97, 53, 94)

```ts
import { parseObjectYaml, parseManifest, type Decision, type ObjectConfig, type Manifest } from "@inob/core";
import { streamLlm, requestTts } from "@inob/proxy/client";
import { buildVoiceChain, type TtsChain } from "@inob/adapters/tts";
import { WebSpeechStt, SileroVad, type SttAdapter, type VadAdapter } from "@inob/adapters/stt";
import type { RuntimeTransports, LlmTransport, TtsFactory } from "./transports.js";
import { getSettingsStore } from "./ui/settings-store.js";   // pure module (zod only), no custom elements
import { createRenderer, type StageContext } from "@inob/adapters/render";
import { EventBus, type BusEvent, type Channel, type ChannelMap } from "./event-bus.js";
import { Scheduler, browserClock, type Clock } from "./scheduler.js";
import { makeInstance, type ObjectInstance } from "./object-instance.js";
import { runFastLane, type ReplyHook } from "./fast-lane.js";
import { runSlowLane } from "./slow-lane.js";
import { SpeechArbiter } from "./speech-arbiter.js";
import { prepareInMemory, revokeAll, type InMemoryFiles } from "./in-memory.js";
import { CameraPipeline } from "./camera-pipeline.js";
import { lookAt, type LookOptions } from "./look.js";

export interface StageHost {                    // implemented by <inob-stage>
  context(): StageContext;                      // scene, camera, size, layers
  attachObject(id: string, render: import("@inob/adapters/render").RenderAdapter): void;
  detachObject(id: string): void;
  setFrozen(frozen: boolean): void;             // 97.2, 97.10: stop update(dt), keep last frame
  toPixels(nx: number, ny: number): { x: number; y: number };
  toNormalized(px: number, py: number): { x: number; y: number };
  setErrorSink?(fn: (m: { object_id: string | null; code: string; message: string }) => void): void; // 92.9
}

export interface RuntimeOptions {
  proxyUrl: string;
  stage: StageHost;
  decide: (inst: ObjectInstance, text: string) => Promise<Record<string, Decision>>;
  pauseOnHidden?: boolean;                      // default true (97.9)
  clock?: Clock;
  look?: LookOptions;                           // Gemini image plugin; off unless enabled (53.10)
  transports?: RuntimeTransports;               // 39.9: { llm?, tts?, stt?, vad? }; each absent field uses its default
}

export interface Runtime {
  bus: EventBus;
  on<C extends Channel>(channel: C, fn: (m: ChannelMap[C]) => void): () => void;
  publish(e: Omit<BusEvent, "ts"> & { ts?: number }): void;
  addObject(folderUrl: string): Promise<string>;
  addObjectFromFiles(files: InMemoryFiles, opts?: { id?: string }): Promise<string>;
  removeObject(id: string): Promise<void>;
  getObject(id: string): ObjectInstance | undefined;
  listObjects(): { id: string; name: string; tags: string[] }[];
  onBeforeReply(fn: ReplyHook | null): void;
  pause(): void; resume(): void; isPaused(): boolean;
  camera: CameraPipeline;
  /** Plays the reply AND resolves to the validated reply (53.11); null when the user cancels consent (53.4). */
  look(objectId: string, image: unknown, prompt?: string): Promise<LookReply | null>;
  /** Injected or default STT_Adapter / VAD, created on first read without touching the mic (39.11). `connectMic` uses them. */
  readonly stt: SttAdapter;
  readonly vad: VadAdapter;
}

export function createRuntime(opts: RuntimeOptions): Runtime {
  const clock = opts.clock ?? browserClock;
  const bus = new EventBus({ now: () => clock.now() });
  const objects = new Map<string, ObjectInstance>();
  const scheduler = new Scheduler(clock, (e) => bus.publish(e, { internal: true }));

  // 39.9, 39.10: an injected transport wins; its default is never called.
  const llm: LlmTransport = opts.transports?.llm ?? streamLlm;
  const tts: TtsFactory = opts.transports?.tts
    ?? ((voice, ctx) => buildVoiceChain(voice, { ...ctx, transports: { tts: (b) => requestTts(opts.proxyUrl, b) } }));
  let stt: SttAdapter | undefined = opts.transports?.stt;      // default WebSpeechStt, created on first read (39.11)
  let vad: VadAdapter | undefined = opts.transports?.vad;      // default SileroVad; MicVAD only inside start()

  // 76.13, 76.14: the page-wide store; its changes also go to this Runtime's `settings` channel.
  const settings = getSettingsStore();
  settings.addSink((m) => bus.emitChannel("settings", m));

  const HOSTED = import.meta.env?.VITE_INOB_PUBLIC_HOSTED === "true";   // hosted skips local TTS (49.4)
  const chains = new Map<string, TtsChain>();                  // one Voice_Chain per Object
  const ttsFor = (inst: ObjectInstance): TtsChain => {
    let c = chains.get(inst.id);
    if (!c) {
      c = tts(inst.config.voice, { objectId: inst.id, kokoroEnabled: settings.get("kokoroEnabled"), hosted: HOSTED });
      chains.set(inst.id, c);
    }
    return c;
  };
  const arb = new SpeechArbiter(ttsFor, subtitleSink, bus, () => clock.now());
  let pausedReason: "app" | "hidden" | null = null;
  let replyHook: ReplyHook | undefined;
  let memCounter = 0;

  bus.onEnqueue = (id) => { void pump(id); };

  // One Event at a time per Object, in arrival order (22.9). Async only for the Decider.
  async function pump(id: string): Promise<void> {
    const inst = objects.get(id); if (!inst || inst.busy) return;
    inst.busy = true;
    try {
      for (let e = bus.take(id); e; e = bus.take(id)) {
        if (frozen.has(id) && e.name !== "resume") {          // 97.4: hold while paused
          const dropped = inst.held.push(e);
          if (dropped) bus.emitChannel("error", { object_id: id, code: "W_HELD_DROPPED", message: `dropped held ${dropped.name}` });
          continue;
        }
        await processEvent(inst, e);
        if (e.name === "pause") frozen.add(id);               // deliver `pause`, then freeze (97.2)
      }
    } finally { inst.busy = false; }
  }
  const frozen = new Set<string>();

  async function processEvent(inst: ObjectInstance, e: BusEvent): Promise<void> {
    if (e.name === "text" || e.name === "voice") {
      const text = String(e.payload["text"] ?? "");
      inst.abort?.abort();                                    // barge-in (37.4)
      arb.stopObject(inst.id);
      const decisions = await opts.decide(inst, text);
      bus.emitChannel("decision", { object_id: inst.id, decisions });
      e = { ...e, payload: { ...e.payload, decisions, decide: labels(decisions) } };
    }
    const r = runFastLane(inst, e, { bus, scheduler, replyHook, now: () => clock.now() });
    if (r.barkText) speakBark(inst, r.barkText);              // Tier 2
    if (r.askAi) void runSlowLane(inst, "", r.askAi.prompt, arb, opts.proxyUrl, llm);  // 29.7, still runs when claimed
    if (r.replied !== "selected") return;                     // claimed or not text: no reply (29.11)
    const text = String(e.payload["text"] ?? "");
    if (r.replyChoice.tier === "tier1") speakReply(inst, r.tier1Text!);
    else if (r.replyChoice.tier === "tier3") void runSlowLane(inst, text, undefined, arb, opts.proxyUrl, llm);
    else speakReply(inst, fallbackLine(inst, undefined));     // 29.9
  }

  async function finishAdd(id: string, config: ObjectConfig, manifest: Manifest,
                           resolve: (rel: string) => string, objectUrls: string[]): Promise<string> {
    if (objects.has(id)) { revokeAll(objectUrls); throw new Error(`object id "${id}" is already loaded`); } // 95.5
    const render = createRenderer(manifest.model_type);
    await render.load(resolve(""), manifest, { stage: opts.stage.context(), resolve });
    const inst = makeInstance(id, config, manifest, render, resolve, objectUrls);
    await preloadSounds(inst);                                // 36.5
    objects.set(id, inst); bus.register(id); opts.stage.attachObject(id, render);
    for (const [name, ms] of Object.entries(inst.intervals)) scheduler.setTimer(id, name, ms);
    bus.emitChannel("objects", { change: "added", object_id: id, name: config.name, tags: config.tags ?? [] }); // 39.7
    if (pausedReason) frozen.add(id);                         // added while paused: start is held
    bus.publish({ name: "start", source: "app", target: id, payload: {}, ts: clock.now() });  // 22.7
    return id;
  }

  const rt: Runtime = {
    bus,
    on: (c, fn) => bus.on(c, fn),
    publish: (e) => bus.publish({ ...e, ts: e.ts ?? clock.now() } as BusEvent),   // `after` dropped (98.10)

    async addObject(folderUrl) {
      const base = folderUrl.endsWith("/") ? folderUrl : folderUrl + "/";
      const errs: string[] = [];
      const [yamlText, manText] = await Promise.all([fetchText(base + "object.yaml"), fetchText(base + "manifest.json")])
        .catch((e) => { throw new Error(`${base}: ${String(e)}`); });                    // 39.3
      const cfg = parseObjectYaml(yamlText); const man = parseManifest(manText);
      if (!cfg.ok) errs.push(...cfg.errors.map(i => `object.yaml ${i.path}: ${i.message}`));
      if (!man.ok) errs.push(...man.errors.map(i => `manifest.json ${i.path}: ${i.message}`));
      if (!cfg.ok || !man.ok) throw new Error(`${base}\n${errs.join("\n")}`);
      const id = cfg.value.id ?? folderName(base);
      return finishAdd(id, cfg.value, man.value, (rel) => new URL(rel, base).href, []);
    },

    async addObjectFromFiles(files, o = {}) {                  // Requirement 95
      const p = await prepareInMemory(files, { id: o.id, nextId: () => `mem-${++memCounter}` }); // throws listing every problem
      for (const w of p.staleWarnings) console.warn(w);       // 95.9 (same as 16.5)
      return finishAdd(p.id, p.config, p.manifest, p.resolve, p.objectUrls);
    },

    async removeObject(id) {                                  // 39.4, 39.8, 95.10
      const inst = objects.get(id); if (!inst) return;
      scheduler.cancelObject(id);                             // timers + pending Delayed_Entries
      inst.abort?.abort();
      arb.stopObject(id);                                     // speech_end reason "stopped"
      opts.stage.detachObject(id);
      inst.render.dispose();
      bus.unregister(id); objects.delete(id); frozen.delete(id); chains.delete(id);
      revokeAll(inst.objectUrls);
      bus.emitChannel("objects", { change: "removed", object_id: id, name: inst.config.name, tags: inst.config.tags ?? [] });
    },

    getObject: (id) => objects.get(id),
    listObjects: () => [...objects.values()].map(i => ({ id: i.id, name: i.config.name, tags: i.config.tags ?? [] })),
    onBeforeReply(fn) { replyHook = fn ?? undefined; },      // 29.12

    pause() { doPause("app"); },
    resume() { doResume("app"); },
    isPaused: () => pausedReason !== null,
    camera: undefined as unknown as CameraPipeline,
    look: (objectId, image, prompt) => lookAt(rt, objects.get(objectId), image, prompt, opts, arb),
    get stt() { return (stt ??= new WebSpeechStt()); },      // 39.11: lazy, no getUserMedia
    get vad() { return (vad ??= new SileroVad()); },
  };
  rt.camera = new CameraPipeline(bus, opts.stage, clock, () => pausedReason !== null || document.hidden);
  opts.stage.setErrorSink?.((m) => bus.emitChannel("error", m));   // E_SLOT_UNKNOWN from <inob-stage> (92.9)

  function doPause(reason: "app" | "hidden"): void {
    if (pausedReason) return;                                 // 97.7 idempotent
    pausedReason = reason;
    for (const id of objects.keys())                          // 97.2: deliver `pause` first
      bus.publish({ name: "pause", source: "app", target: id, payload: { reason }, ts: clock.now() });
    scheduler.pause(); arb.pause(); opts.stage.setFrozen(true);
    bus.emitChannel("lifecycle", { state: "paused", reason });   // 97.8
  }
  function doResume(reason: "app" | "hidden"): void {
    if (!pausedReason) return;                                // 97.7
    if (reason === "hidden" && pausedReason !== "hidden") return; // 97.9: only undo a hidden pause
    pausedReason = null;
    opts.stage.setFrozen(false); arb.resume(); scheduler.resume();
    for (const inst of objects.values()) {
      frozen.delete(inst.id);
      // 97.6: `resume` first, then held Events in arrival order.
      bus.requeueFront(inst.id, [
        { name: "resume", source: "app", target: inst.id, payload: { reason }, ts: clock.now() },
        ...inst.held.drainAll(),
      ]);
      void pump(inst.id);
    }
    bus.emitChannel("lifecycle", { state: "running", reason });
  }

  if (opts.pauseOnHidden ?? true) {                           // 97.9
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") doPause("hidden"); else doResume("hidden");
    });
  }
  return rt;
}
```

`EventBus.requeueFront(id, events)` prepends events to that Object's queue (`queues.set(id, [...events, ...queue])`). Events that arrive while an Object is frozen are moved into `held` by `pump`, so after `resume()` the order is: `resume`, held Events in arrival order, then anything newer (Requirement 97.6). The Slow_Lane is never frozen; it keeps reading chunks and the arbiter queues the sentences (97.5).

### `src/in-memory.ts` — In_Memory_Objects (Requirement 95)

```ts
import { parseObjectYaml, parseManifest, type ObjectConfig, type Manifest } from "@inob/core";

export type InMemoryFiles = { "object.yaml": string; "manifest.json": string } & Record<string, string | Blob>;
export const MAX_IN_MEMORY_BYTES = 25 * 1024 * 1024;                     // 95.7

// Requirement 95.6: relative, forward slashes, no "..", no empty segments.
export function checkFileKey(key: string): string | null {
  if (key.length === 0 || key.length > 256) return `invalid file key "${key}"`;
  if (key.startsWith("/") || /^[A-Za-z]:/.test(key) || /^[a-z][a-z0-9+.-]*:\/\//i.test(key)) return `file key "${key}" is absolute`;
  if (key.includes("\\")) return `file key "${key}" contains a backslash`;
  const segs = key.split("/");
  if (segs.some(s => s === "..")) return `file key "${key}" contains a ".." segment`;
  if (segs.some(s => s === "" || s === ".")) return `file key "${key}" has an empty or "." segment`;
  return null;
}

// Files the Object_Yaml and Manifest reference (95.2).
export function referencedFiles(cfg: ObjectConfig, man: Manifest): string[] {
  const refs = new Set<string>([cfg.model, ...Object.keys(man.source_hashes)]);
  for (const p of Object.values(cfg.sounds ?? {})) refs.add(p);
  if (/\.(md|txt)$/.test(cfg.persona.trim()) && !cfg.persona.includes("\n")) refs.add(cfg.persona.trim());
  if (man.has_voice_ref) { refs.add("voice/ref.wav"); refs.add("voice/ref.txt"); }
  return [...refs].sort();
}

export async function sha256Blob(b: Blob): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", await b.arrayBuffer());
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join("");
}

export function revokeAll(urls: string[]): void { for (const u of urls) URL.revokeObjectURL(u); }

export async function prepareInMemory(
  files: InMemoryFiles, o: { id?: string; nextId: () => string },
): Promise<{ id: string; config: ObjectConfig; manifest: Manifest; resolve: (rel: string) => string; objectUrls: string[]; staleWarnings: string[] }> {
  const problems: string[] = [];
  for (const k of Object.keys(files)) { const e = checkFileKey(k); if (e) throw new Error(e); }   // 95.6
  let total = 0;
  for (const v of Object.values(files)) if (v instanceof Blob) total += v.size;
  if (total > MAX_IN_MEMORY_BYTES)
    throw new Error(`in-memory object is ${total} bytes; the limit is ${MAX_IN_MEMORY_BYTES} bytes (25 MB)`); // 95.7

  const cfg = parseObjectYaml(String(files["object.yaml"] ?? ""));
  const man = parseManifest(String(files["manifest.json"] ?? ""));
  if (!cfg.ok) problems.push(...cfg.errors.map(i => `object.yaml ${i.path}: ${i.message}`));
  if (!man.ok) problems.push(...man.errors.map(i => `manifest.json ${i.path}: ${i.message}`));
  if (cfg.ok && man.ok)
    for (const f of referencedFiles(cfg.value, man.value)) if (!(f in files)) problems.push(`missing file: ${f}`);
  if (problems.length || !cfg.ok || !man.ok) throw new Error(`addObjectFromFiles failed:\n${problems.join("\n")}`); // 95.8

  const objectUrls: string[] = []; const urlFor = new Map<string, string>();
  for (const [k, v] of Object.entries(files)) {
    if (!(v instanceof Blob)) continue;
    const u = URL.createObjectURL(v); objectUrls.push(u); urlFor.set(k, u);
  }
  // 95.3: zero network requests, zero Service Workers. "" resolves to a pseudo base for logging.
  const resolve = (rel: string) => urlFor.get(rel) ?? (rel === "" ? "inob-mem:/" : `inob-mem:/missing/${rel}`);

  // 95.9: stale check with Blob hashes (same warning text as 16.5).
  const staleWarnings: string[] = [];
  for (const [path, hash] of Object.entries(man.value.source_hashes)) {
    const b = files[path];
    if (b instanceof Blob && (await sha256Blob(b)) !== hash) staleWarnings.push(`[inob] manifest of ${cfg.value.name} is stale for ${path}`);
  }
  const id = o.id ?? cfg.value.id ?? o.nextId();                     // 95.4
  return { id, config: cfg.value, manifest: man.value, resolve, objectUrls, staleWarnings };
}
```

Renderers fetch through `opts.resolve(rel)`, so a sprite's `meta.image`, a GLB's external textures, and sound files all map to object URLs. `persona.md` and `voice/ref.txt` are read with `await blob.text()`. In_Memory_Objects then go through `finishAdd`, the same path as folder Objects, so Events, rules, Fanout, the Speech_Arbiter, Bus_Channels, and the Chat_Box target list treat them identically (95.11).

### `src/camera-pipeline.ts` — `runtime.camera` (Requirement 94, 52.3–52.5, 62.1–62.3)

```ts
import { MediaPipeHands, mapHandFrame, initDetector, detectGestures, type DetectorConfig, DEFAULT_DETECTOR } from "@inob/adapters/vision";
import type { EventBus } from "./event-bus.js";
import type { StageHost } from "./runtime.js";
import type { Clock } from "./scheduler.js";

export class CameraPipeline {
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private vision: MediaPipeHands | null = null;
  private cfg: DetectorConfig = { ...DEFAULT_DETECTOR };
  private detector = initDetector();
  private mirror = true;

  constructor(private bus: EventBus, private stage: StageHost, private clock: Clock, private blocked: () => boolean) {}

  isActive(): boolean { return this.stream !== null; }
  getPreviewElement(): HTMLVideoElement | null { return this.video; }
  configure(t: Partial<DetectorConfig>): void { this.cfg = { ...this.cfg, ...t }; }           // 94.12

  // Call only from a user click handler (62.1). Camera frames never leave this function's scope (62.3).
  async start(o: { mirror?: boolean; fps?: number } = {}): Promise<void> {
    if (this.stream) return;
    this.mirror = o.mirror ?? true;
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    const v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.srcObject = this.stream;
    if (this.mirror) v.style.transform = "scaleX(-1)";          // preview matches the mirrored coordinates
    await v.play(); this.video = v;
    showCameraIndicator(true);                                  // 62.2
    this.vision = new MediaPipeHands();
    try {
      await this.vision.start(v, { fps: o.fps ?? 30, gate: () => !this.blocked() });   // 94.2, 94.14
    } catch (e) {
      const assetId = (e as { assetId?: string }).assetId ?? "vision.hand-landmarker";
      this.bus.emitChannel("error", { code: "E_CAMERA_ASSET", message: `failed to load ${assetId}` });  // 94.13
      showMessage("Camera play is unavailable. Use your mouse or keyboard.");
      this.stop(); return;                                      // Pointer_Fallback stays enabled
    }
    this.vision.onHands((obs, ts) => {
      const s = this.stage.context().size();
      const frame = mapHandFrame(obs, { w: v.videoWidth, h: v.videoHeight }, { w: s.w, h: s.h }, this.mirror, ts); // 94.4
      this.bus.emitChannel("hand_frame", frame);                // 94.3
      const r = detectGestures(frame, this.detector, { ...this.cfg, aspect: s.h / s.w });
      this.detector = r.state;
      for (const g of r.gestures)                               // 94.5, 94.11: channel only
        this.bus.emitChannel("gesture", { name: "gesture", source: "camera", target: "*", ts, payload: { ...g, input: "camera", ts } });
    });
  }

  stop(): void {                                                // 94.15: every track stopped within 500 ms
    this.vision?.stop(); this.vision = null;
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null;
    if (this.video) { this.video.srcObject = null; this.video = null; }
    this.detector = initDetector();
    showCameraIndicator(false);
  }
}
```

The pipeline publishes gestures only on the `gesture` Bus_Channel (94.11). An app forwards the ones it wants, for example `rt.on("gesture", g => rt.publish({ ...g, target: monsterUnder(g.payload.x, g.payload.y) }))`. `getUserMedia` is called only inside `start`, and apps call `start` from a click handler (62.1). No HandFrame or video frame is passed to any network module; the Boundary_Check rule for `@inob/adapters/look` (below) and the `user-image.test.ts` rejection cases enforce this (62.3).

### `src/look.ts` — Gemini image look requests (Requirement 53)

```ts
import { assertUserImage, prepareUserImage, CameraInputError } from "@inob/adapters/look";
import { askImageConsent } from "./ui/consent-dialog.js";

export interface LookOptions { enabled: boolean; }
/** One validated Tag from the reply. action/face/part values are Menu names; event values are in ai.events (53.12). */
export interface LookTag { type: "action" | "face" | "part" | "event"; value: string; }
export interface LookReply { displayText: string; speechText: string; tags: LookTag[]; }

export async function lookAt(rt, inst, image: unknown, prompt: string | undefined, opts, arb): Promise<LookReply | null> {
  if (!opts.look?.enabled) throw new Error("image input is not enabled for this app");      // 53.10
  if (!inst) throw new Error("unknown object");
  const img = assertUserImage(image);                       // throws CameraInputError for camera inputs (53.1, 53.2)
  if (!(inst.config.brain ?? []).some(b => b.provider === "gemini"))
    throw new Error(`object ${inst.id} has no gemini brain entry; image input needs provider "gemini"`); // 53.9
  const previewUrl = URL.createObjectURL(img.blob);
  let ok = false;
  try { ok = await askImageConsent(previewUrl); }           // 53.3: per image, every time
  finally { URL.revokeObjectURL(previewUrl); }
  if (!ok) return null;                                     // 53.4: discarded, zero bytes sent
  const jpeg = await prepareUserImage(img);                 // 53.5: JPEG <= 768 px wide, metadata removed
  // 53.6: image part, POST /llm. Plays the reply as it streams, then resolves to the same validated reply (53.11).
  return runSlowLaneWithImage(inst, prompt ?? "Look at this image.", jpeg, arb);
}
```

```ts
// src/look-reply.ts — PURE (Requirements 53.11, 53.12)
import { StreamTagParser, validateStream, sanitize, type Menu, type ObjectConfig, type Manifest } from "@inob/core";
import type { LookReply, LookTag } from "./look.js";

// Runs the SAME parser + Response_Validator as chat replies, so tags outside the Menu or ai.events are dropped.
export function collectLookReply(chunks: string[], config: ObjectConfig, manifest: Manifest, menu: Menu): LookReply {
  const parser = new StreamTagParser();
  let raw = ""; const tags: LookTag[] = [];
  const take = (items: ReturnType<StreamTagParser["push"]>) => {
    for (const v of validateStream(items, config, manifest, menu).items) {
      if (v.type === "text") raw += v.value;
      else tags.push({ type: v.type, value: v.value });
    }
  };
  for (const c of chunks) take(parser.push(c));
  take(parser.end());
  const { speech, display } = sanitize(raw);
  return { displayText: display, speechText: speech, tags };
}
```

README privacy text (Requirement 62.5), placed in the root README "Privacy" section: "What leaves your device: text you type or say is sent to the AI model through the inob proxy. An image leaves your device only when you choose it, press Send in the consent dialog for that image, and the app enabled image input; it is re-encoded and its metadata is removed first. Camera frames and hand-tracking data never leave the browser."

`runSlowLaneWithImage` is `runSlowLane` with `image: { mime: "image/jpeg", dataB64 }` added to the `POST /llm` body and the Brain filtered to its Gemini entries. It plays the reply exactly like `runSlowLane` and also records every text delta; when the stream ends it returns `collectLookReply(deltas, inst.config, inst.manifest, inst.menu)` (53.11). The resolved `tags` therefore pass the same Response_Validator and `ai.events` allow-list as chat replies (53.12). When the slow lane falls back (timeout, error, no text), it resolves to `{ displayText: line, speechText: line, tags: [] }` with the fallback line it played. The Proxy maps the image to a Gemini `inlineData` part of the user message (`{ inlineData: { mimeType: "image/jpeg", data } }`).

### `src/object-loader.ts` (Requirement 73.1, 73.2)

```ts
import { parseObjectYaml } from "@inob/core";
import type { Runtime } from "./runtime.js";

interface IndexEntry { id: string; folder: string; name: string; tags: string[]; model_type: string; }

export async function loadObjectsByTag(
  rt: Runtime, indexUrl: string, tags: string[], opts: { limit?: number } = {},
): Promise<{ loaded: string[]; failed: { folder: string; error: string }[] }> {
  const limit = opts.limit ?? 8;
  const index = (await (await fetch(indexUrl)).json()) as IndexEntry[];
  const base = indexUrl.replace(/[^/]*$/, "");
  const want = index.filter(e => tags.every(t => e.tags.includes(t))).slice(0, limit); // all tags, index order
  const loaded: string[] = []; const failed: { folder: string; error: string }[] = [];
  for (const e of want) {
    try { await rt.addObject(base + e.folder + "/"); loaded.push(e.id); }
    catch (err) { failed.push({ folder: e.folder, error: String(err) }); } // 73.5 continue on failure
  }
  return { loaded, failed };
}
```

### UI kit (`@inob/runtime/ui`) — framework-free Web Components (Requirements 73–79)

All components are custom elements; they read every color, font, and spacing value from Theme_Tokens (Requirement 78.2) and render model text as text nodes only (Requirement 34.8). Base class:

```ts
// src/ui/base-element.ts
export abstract class InobElement extends HTMLElement {
  protected root: ShadowRoot;
  constructor() { super(); this.root = this.attachShadow({ mode: "open" }); }
  protected css(s: string) { const st = document.createElement("style"); st.textContent = s; this.root.appendChild(st); }
  protected on<E extends Event>(el: EventTarget, type: string, fn: (e: E) => void) { el.addEventListener(type, fn as EventListener); }
  protected emit(name: string, detail: unknown) { this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true })); }
}
```

Component responsibilities:

| Element | Requirement | Key behavior |
|---|---|---|
| `<inob-stage>` | 73.3, 73.4, 91, 92 | Hosts one shared three.js renderer (3D) + one PixiJS layer (2D); slot-based placement; resize updates camera aspect + renderer size within one animation frame. Attributes `background`, `lighting`, `fog`, `fog-color`, `slot-fit`; methods `focus`, `resetCamera`, `listSlots`, `getSlotRect`, `getObjectSlot`, `assignSlot`, `setSlots`, `toPixels`, `toNormalized`; `slotschange` event. |
| `<inob-chat>` | 74 | Text input (max 500 chars, remaining count after 400), send + mic buttons, target selector with "everyone" when >1 object, live partial transcripts in the input. Enter/send emits `text` event, clears input. Target API: `default-target`/`defaultTarget`, `target-tags`, `setExcluded(ids)`, refresh on the `objects` channel (74.7–74.11). |
| `<inob-subtitle>` | 75 | ARIA live region `aria-live="polite"`; reveals Display_Text sentence by sentence synced to speech start; for `voice:none`/all-TTS-failed shows full sentence for `1500 + 50*chars` ms; renders spans as text nodes with bold/italic only. Honors the Captions setting (75.6, 75.7) read from `getSettingsStore()` (76.13). |
| `<inob-settings>` | 76 | Controls for voice on/off, provider order, Kokoro enable (with ~100 MB confirmation), Web Speech voice choice, AI mode override, mic/camera on/off, debug overlay, reduced motion, captions. Applies within 100 ms; persists to `localStorage` key `inob.settings.v1`; resets to defaults on invalid stored data; keyboard-only usable. `hide` attribute; "App" section and `app` slot for App_Settings (76.6–76.12). Uses the page-wide `getSettingsStore()` instance (76.13, 76.14). |
| `<inob-consent>` | 53.3, 53.4 | Modal dialog (`<dialog>` with focus trap) showing the image preview and the text "This image will be sent to Google Gemini through the inob proxy. Send it?" with Send and Cancel buttons; Escape cancels. |

#### `src/ui/stage-geometry.ts` — slots and coordinate converters (Requirements 92.3–92.6)

Pure functions; `<inob-stage>` calls them with its current size. All rectangles are Stage_Pixels.

```ts
export interface Size { w: number; h: number; }
export interface Rect { x: number; y: number; w: number; h: number; }
// A slot in Normalized_Stage_Coordinates; the default layout is N equal columns.
export interface SlotDef { id: string; nx: number; ny: number; nw: number; nh: number; }

export function defaultSlots(n: number): SlotDef[] {
  const k = Math.max(1, Math.min(8, n));
  return Array.from({ length: k }, (_, i) => ({ id: `slot-${i}`, nx: i / k, ny: 0, nw: 1 / k, nh: 1 }));
}
export function slotRect(s: SlotDef, size: Size): Rect {
  return { x: s.nx * size.w, y: s.ny * size.h, w: s.nw * size.w, h: s.nh * size.h };
}
export function toPixels(nx: number, ny: number, size: Size): { x: number; y: number } {
  return { x: nx * size.w, y: ny * size.h };                       // 92.5
}
export function toNormalized(px: number, py: number, size: Size): { x: number; y: number } {
  return { x: px / size.w, y: py / size.h };                       // size >= 1x1 (92.6)
}
// slot-fit "contain": uniform scale so the object's projected box fits the slot with a 5% margin (91.6).
export function containScale(objectBox: Rect, slot: Rect, margin = 0.05): { scale: number; dx: number; dy: number } {
  const availW = slot.w * (1 - 2 * margin), availH = slot.h * (1 - 2 * margin);
  const scale = Math.min(availW / Math.max(objectBox.w, 1e-6), availH / Math.max(objectBox.h, 1e-6));
  const cx = slot.x + slot.w / 2, cy = slot.y + slot.h / 2;
  return { scale, dx: cx - (objectBox.x + objectBox.w / 2) * scale, dy: cy - (objectBox.y + objectBox.h / 2) * scale };
}

// 92.10: the slot with the fewest Objects, lowest layout index on ties (so the first empty slot when one exists).
export function pickAutoSlot(slotIds: readonly string[], assignment: ReadonlyMap<string, string>): string {
  const count = new Map(slotIds.map((id) => [id, 0] as const));
  for (const s of assignment.values()) if (count.has(s)) count.set(s, count.get(s)! + 1);
  let best = slotIds[0]!, bestN = Infinity;
  for (const id of slotIds) { const n = count.get(id)!; if (n < bestN) { best = id; bestN = n; } }
  return best;
}

// Pure slot bookkeeping behind <inob-stage> (92.8–92.11). No DOM, so Property 50 runs in Node.
export class SlotAssigner {
  slots: SlotDef[] = defaultSlots(1);
  private order: string[] = [];                  // attached Object ids, in attach order
  private map = new Map<string, string>();       // objectId -> slot id
  private custom = false;                        // true after the first setSlots (92.11)

  slotOf(objectId: string): string | null { return this.map.get(objectId) ?? null; }
  attach(objectId: string): void {
    if (this.order.includes(objectId)) return;
    this.order.push(objectId);
    if (!this.custom) this.slots = defaultSlots(this.order.length);   // one column per Object, 1..8
    this.map.set(objectId, pickAutoSlot(this.ids(), this.map));
  }
  detach(objectId: string): void {
    this.order = this.order.filter((x) => x !== objectId); this.map.delete(objectId);
    if (!this.custom) this.slots = defaultSlots(this.order.length);
    this.reassignOrphans();
  }
  setSlots(defs: SlotDef[]): void {
    if (defs.length === 0) throw new RangeError("setSlots needs at least one slot");
    this.custom = true; this.slots = defs; this.reassignOrphans();
  }
  /** 92.8, 92.9: returns the unknown id (assignment unchanged), or null after the move. */
  assign(objectId: string, slotId: string): string | null {
    if (!this.order.includes(objectId)) return objectId;
    if (!this.ids().includes(slotId)) return slotId;
    this.map.set(objectId, slotId); return null;
  }
  private ids(): string[] { return this.slots.map((s) => s.id); }
  private reassignOrphans(): void {                                    // 92.11, in attach order
    for (const id of this.order) {
      const s = this.map.get(id);
      if (s === undefined || !this.ids().includes(s)) { this.map.delete(id); this.map.set(id, pickAutoSlot(this.ids(), this.map)); }
    }
  }
}
```

Auto-assignment order (92.10, 92.11): every Object is placed when `attachObject` runs, so Objects added by `addObject`, `addObjectFromFiles`, or `mountObjectsByTag` without an explicit slot fill slots in the order they finish loading (index order for `mountObjectsByTag`, which awaits each load in turn). Until the app calls `setSlots`, the layout is `defaultSlots(n)` for n attached Objects: the k-th attached Object takes `slot-(k-1)`, and the columns narrow as Objects are added. After `setSlots(defs)`, new Objects take the least-occupied slot (first empty slot in `defs` order). When `setSlots` or a detach removes an Object's slot, that Object is re-placed by the same rule, in attach order. To choose a slot explicitly, the app calls `assignSlot(objectId, slotId)` after `addObject` resolves or in its `objects` `added` handler; both run before the next animation frame, so the Object is never drawn in the auto slot.

The round trip `toNormalized(toPixels(p))` multiplies then divides by the same finite size, so the error is at most a few ULPs, far below the 1e-9 bound of Property 36.

`<inob-stage>` geometry API:

```ts
class InobStage extends InobElement {
  private layout = new SlotAssigner();                         // slots + objectId -> slot id (92.8–92.11)
  private size: Size = { w: 1, h: 1 };
  private ro = new ResizeObserver(([e]) => this.onResize(e!.contentRect));
  private errorSink: (m: { object_id: string | null; code: string; message: string }) => void =
    (m) => console.warn(`[inob] ${m.code}: ${m.message}`);    // replaced by createRuntime (StageHost.setErrorSink)

  listSlots(): { id: string; rect: Rect }[] { return this.layout.slots.map(s => ({ id: s.id, rect: slotRect(s, this.size) })); }
  getSlotRect(id: string): Rect | null { const s = this.layout.slots.find(x => x.id === id); return s ? slotRect(s, this.size) : null; }
  getObjectSlot(objectId: string): string | null { return this.layout.slotOf(objectId); }
  setSlots(defs: SlotDef[]): void { this.layout.setSlots(defs); this.relayout(); this.queueSlotsChange(); }  // app layout change
  // 92.8, 92.9: move an attached Object's render to a named slot.
  assignSlot(objectId: string, slotId: string): void {
    const unknown = this.layout.assign(objectId, slotId);
    if (unknown !== null) {
      const what = unknown === objectId ? `object "${objectId}"` : `slot "${slotId}"`;
      this.errorSink({ object_id: objectId, code: "E_SLOT_UNKNOWN", message: `assignSlot: unknown ${what}` });
      return;
    }
    this.relayout(); this.queueSlotsChange();
  }
  setErrorSink(fn: (m: { object_id: string | null; code: string; message: string }) => void): void { this.errorSink = fn; }
  // StageHost.attachObject / detachObject also call layout.attach(id) / layout.detach(id), then relayout + queueSlotsChange.
  toPixels(nx: number, ny: number) { return toPixels(nx, ny, this.size); }
  toNormalized(px: number, py: number) { return toNormalized(px, py, this.size); }

  private onResize(r: DOMRectReadOnly) {
    this.size = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
    this.renderer3d.setSize(this.size.w, this.size.h, false); this.pixi.renderer.resize(this.size.w, this.size.h);
    this.relayout(); this.queueSlotsChange();
  }
  // 92.4: one `slotschange` per animation frame, carrying every slot.
  private slotsRaf = 0;
  private queueSlotsChange() {
    if (this.slotsRaf) return;
    this.slotsRaf = requestAnimationFrame(() => { this.slotsRaf = 0; this.emit("slotschange", { slots: this.listSlots() }); });
  }
}
```

#### `src/ui/stage-presentation.ts` — background, lighting, fog, framing (Requirement 91)

```ts
import * as THREE from "three";

export type LightingPreset = "studio" | "candle" | "moonlight";
export type FogLevel = "none" | "light" | "dense";

// Pure: candle intensity at time t (s). Mean 1.2, two incommensurate sines, never below 0.9.
export function candleIntensity(tSec: number, reducedMotion: boolean): number {
  if (reducedMotion) return 1.2;                                           // 91.4: mean, no flicker
  return 1.2 * (1 + 0.08 * Math.sin(tSec * 7.3) + 0.05 * Math.sin(tSec * 13.1 + 1.7));
}

export function buildLights(preset: LightingPreset): { group: THREE.Group; flicker?: THREE.PointLight } {
  const g = new THREE.Group(); g.name = `inob-lights-${preset}`;
  switch (preset) {
    case "studio": {                                                       // neutral key + fill + ambient
      const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(2, 3, 4);
      const fill = new THREE.DirectionalLight(0xffffff, 0.8); fill.position.set(-3, 1, 2);
      g.add(key, fill, new THREE.AmbientLight(0xffffff, 0.4));
      return { group: g };
    }
    case "candle": {                                                       // warm, low, flickers
      const p = new THREE.PointLight(0xffa64d, 1.2, 0, 2); p.position.set(0.6, 0.4, 1.2);
      g.add(p, new THREE.AmbientLight(0x3a2210, 0.25));
      return { group: g, flicker: p };
    }
    case "moonlight": {                                                    // cool blue, low ambient
      const m = new THREE.DirectionalLight(0x8fb3ff, 1.1); m.position.set(-2, 4, 1);
      g.add(m, new THREE.AmbientLight(0x203050, 0.15));
      return { group: g };
    }
  }
}

export function applyFog(scene: THREE.Scene, level: FogLevel, color: THREE.ColorRepresentation): void {
  scene.fog = level === "none" ? null : new THREE.FogExp2(color, level === "light" ? 0.035 : 0.09); // 91.5
}

// background="transparent": renderer is created once with alpha:true, so switching needs no new context.
export function applyBackground(renderer: THREE.WebGLRenderer, pixi: { renderer: { background: { alpha: number } } },
                                mode: "theme" | "transparent", themeColor: string): void {
  if (mode === "transparent") { renderer.setClearColor(0x000000, 0); pixi.renderer.background.alpha = 0; }  // 91.2
  else { renderer.setClearColor(new THREE.Color(themeColor), 1); pixi.renderer.background.alpha = 0; }
}

// focus / resetCamera tween (91.7–91.9). Pure target computation + eased interpolation.
export function frameSphere(center: THREE.Vector3, radius: number, cam: THREE.PerspectiveCamera, viewDir: THREE.Vector3) {
  const fov = THREE.MathUtils.degToRad(cam.fov);
  const dist = (radius * 1.15) / Math.sin(Math.min(fov, fov * cam.aspect) / 2);
  return { position: center.clone().addScaledVector(viewDir.clone().normalize().negate(), dist), target: center.clone() };
}
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
```

Stage wiring:

- `observedAttributes = ["background", "lighting", "fog", "fog-color", "slot-fit"]`; `attributeChangedCallback` sets a dirty flag and applies changes in the next `requestAnimationFrame` (91.11).
- `background` default `theme` reads `--inob-bg` with `getComputedStyle(this)`; PixiJS is always created with `backgroundAlpha: 0` so 2D sits on top of 3D, and `transparent` sets the three.js clear alpha to 0 (91.1, 91.2). The page behind the element shows through because the host element has `background: transparent` in that mode.
- `lighting` swaps the `inob-lights-*` group (91.3). The render loop sets `flicker.intensity = candleIntensity(t, reducedMotion)` each frame (91.4).
- `fog` + `fog-color` (default `--inob-night`) call `applyFog` (91.5); fog applies to 3D Objects only.
- `slot-fit="contain"` scales each Object with `containScale(render.getScreenBounds(), slotRect)` after load and on every `slotschange` (91.6).
- `focus(objectId, { part, durationMs = 600 })`: unknown id or a `part` not in that Object's Manifest Parts → `console.warn` and no camera change (91.10). Else compute the world bounding sphere of the Object root or the Part node, `frameSphere`, and tween camera position + look target with `easeInOutCubic` over `durationMs`, or set them at once when reduced motion is on (91.7, 91.9). `resetCamera({ durationMs })` tweens back to the stored default framing of all slots (91.8).
- `setFrozen(true)` stops calling `render.update(dt)` and stops re-rendering, so the canvas keeps the last frame (97.10); `setFrozen(false)` restarts the loop with `dt` measured from the resume moment, so animations do not jump.
- Click routing: `pointerdown` coordinates are converted to Stage_Pixels (`event.clientX - rect.left`, `event.clientY - rect.top`) and passed to each Object's `pick(x, y)` (40.6, 40.7).

#### `src/ui/chat-targets.ts` — Chat_Box target list (Requirements 74.5, 74.7–74.11)

```ts
export interface TargetObject { id: string; name: string; tags: string[]; }
export interface TargetOptions { tags: string[]; excluded: Set<string>; defaultTarget: string | null; current: string | null; }
export interface TargetView { listed: TargetObject[]; everyone: string[]; selected: string | null; sendEnabled: boolean; }

// Pure: the selector content and selection for the current objects and options.
export function computeTargets(objects: TargetObject[], o: TargetOptions): TargetView {
  const listed = objects.filter(ob => !o.excluded.has(ob.id) && o.tags.every(t => ob.tags.includes(t))); // 74.8, 74.9
  const has = (id: string | null) => id !== null && listed.some(l => l.id === id);
  let selected: string | null;
  if (o.current === "*" && listed.length > 1) selected = "*";                   // "everyone" kept
  else if (has(o.current)) selected = o.current;                                // 74.10 keep selection
  else if (has(o.defaultTarget)) selected = o.defaultTarget;                    // 74.7, 74.11
  else selected = listed[0]?.id ?? null;                                        // 74.11
  return { listed, everyone: listed.map(l => l.id), selected, sendEnabled: selected !== null };
}
```

`<inob-chat>` keeps `defaultTarget` (attribute `default-target` reflects the property), parses `target-tags` on change, stores `setExcluded(ids)` in a `Set`, and subscribes to the `objects` Bus_Channel. On each change it schedules one `requestAnimationFrame` that calls `computeTargets` and re-renders the `<select>` (74.10). "everyone" (`*`) sends one `text` Event per id in `everyone`, so excluded Objects never receive it (74.9). When `sendEnabled` is false the send button gets `disabled` (74.11).

#### `<inob-subtitle>` captions (Requirements 75.6, 75.7)

The element renders two regions: a visible `div.caption` and a visually hidden `div[aria-live="polite"]`. Every sentence is written to the live region. The visible region is shown only while `settings.captions` is `true`. The element subscribes with `store.onChange("captions", v => this.toggleAttribute("captions-off", !v))`, and the CSS `:host([captions-off]) .caption { display: none }` hides it at once, including the sentence on screen (75.7). The live region is a separate element and is not hidden, so screen readers still get each sentence (75.6).

#### `<inob-settings hide="…">` (Requirement 76.7)

Control ids: `voice`, `providers`, `kokoro`, `webspeech-voice`, `ai-mode`, `mic`, `camera`, `debug`, `reduced-motion`, `captions`. `hide` is parsed as a space-separated list; hidden controls are not rendered at all (so they leave the tab order), and their stored values are untouched because the panel only writes a key when its control changes.
| `<inob-loading>` | 77 | Per-line progress for models, sounds, Local_Decider, Kokoro; closes when initial models+sounds load even if decider/Kokoro still loading; shows a progress chip after close; failed item + retry button. |
| `<inob-source-badge>` | 79 | Shows reply tier (`instant`/`bark`/`AI`/`fallback`) and provider; debug overlay with last 200 events, fast-lane time, decider time/decisions, TTFT, TTFA, validator warnings; shows "AI offline, using built-in replies" when tier-3 is skipped. |

#### `src/ui/settings-store.ts` (Requirement 76.3, 76.4, 76.6, 76.8–76.14)

```ts
import { z } from "zod";
const SettingsSchema = z.object({
  voiceOn: z.boolean().default(true),
  providerOrder: z.array(z.string()).default([]),
  kokoroEnabled: z.boolean().default(false),
  webSpeechVoice: z.string().default(""),
  aiMode: z.enum(["off", "fallback", "always", "auto"]).default("auto"),
  micOn: z.boolean().default(false),
  cameraOn: z.boolean().default(false),
  debug: z.boolean().default(false),
  reducedMotion: z.boolean().default(false),
  captions: z.boolean().default(true),                      // 76.6, default on
}).strict();
export type Settings = z.infer<typeof SettingsSchema>;
const KEY = "inob.settings.v1";
const NAMESPACE_RE = /^[a-z][a-z0-9-]{0,31}$/;              // 76.8

// Stored JSON: { ...Settings, apps: { <namespace>: {...} } }
export function loadSettings(raw = localStorage.getItem(KEY)): Settings {
  try {
    const { apps: _apps, ...builtIn } = JSON.parse(raw ?? "{}") as Record<string, unknown>;
    return SettingsSchema.parse(builtIn);
  } catch { console.warn("[inob] bad stored settings, resetting"); return SettingsSchema.parse({}); }
}

export type AppControl =
  | { key: string; label: string; type: "boolean" }
  | { key: string; label: string; type: "enum"; options: { value: string; label: string }[] }
  | { key: string; label: string; type: "range"; min: number; max: number; step: number };

interface AppNs { schema: z.ZodObject<z.ZodRawShape>; defaults: Record<string, unknown>; controls: AppControl[]; values: Record<string, unknown>; }
type ChangeFn = (value: unknown, previous: unknown) => void;
type Sink = (m: { key: string; value: unknown; previous: unknown }) => void;

export class SettingsStore {
  private builtIn: Settings;
  private apps = new Map<string, AppNs>();
  private rawApps: Record<string, unknown>;
  private subs = new Map<string, Set<ChangeFn>>();
  private sinks = new Set<Sink>();                         // one per Runtime `settings` channel (76.14)

  constructor(private storage: Pick<Storage, "getItem" | "setItem"> = localStorage, publish?: Sink) {
    if (publish) this.sinks.add(publish);
    const raw = storage.getItem(KEY);
    this.builtIn = loadSettings(raw);
    try { this.rawApps = ((JSON.parse(raw ?? "{}") as { apps?: Record<string, unknown> }).apps) ?? {}; }
    catch { this.rawApps = {}; }
  }

  get<K extends keyof Settings>(k: K): Settings[K] { return this.builtIn[k]; }
  set<K extends keyof Settings>(k: K, v: Settings[K]): void {
    const prev = this.builtIn[k]; if (Object.is(prev, v)) return;
    this.builtIn = SettingsSchema.parse({ ...this.builtIn, [k]: v });
    this.save(); this.notify(k, v, prev);
  }

  // 76.8: app-defined settings in their own namespace.
  registerAppSettings<S extends z.ZodRawShape>(namespace: string, schema: z.ZodObject<S>,
      defaults: z.infer<z.ZodObject<S>>, controls: AppControl[] = []): void {
    if (!NAMESPACE_RE.test(namespace)) throw new Error(`invalid settings namespace "${namespace}"`);
    if (this.apps.has(namespace)) throw new Error(`settings namespace "${namespace}" already registered`);
    const stored = this.rawApps[namespace];
    let values: Record<string, unknown> = { ...defaults };
    if (stored !== undefined) {
      const r = schema.safeParse(stored);
      if (r.success) values = r.data;
      else console.warn(`[inob] stored app settings for "${namespace}" are invalid; reset to defaults`); // 76.10
    }
    this.apps.set(namespace, { schema: schema as unknown as z.ZodObject<z.ZodRawShape>, defaults, controls, values });
    this.save();
  }
  getApp(namespace: string, key: string): unknown { return this.apps.get(namespace)?.values[key]; }
  setApp(namespace: string, key: string, value: unknown): void {
    const ns = this.apps.get(namespace); if (!ns) throw new Error(`unknown settings namespace "${namespace}"`);
    const next = ns.schema.parse({ ...ns.values, [key]: value });        // throws on invalid value
    const prev = ns.values[key]; ns.values = next;
    this.save(); this.notify(`${namespace}.${key}`, next[key], prev);
  }
  appControls(): { namespace: string; controls: AppControl[] }[] {
    return [...this.apps].map(([namespace, ns]) => ({ namespace, controls: ns.controls }));
  }

  // 76.12: key is a built-in name or "<namespace>.<key>"; returns unsubscribe.
  onChange(key: string, fn: ChangeFn): () => void {
    let s = this.subs.get(key); if (!s) { s = new Set(); this.subs.set(key, s); }
    s.add(fn); return () => { s!.delete(fn); };
  }

  /** createRuntime adds its `settings` channel here; returns a remove function. */
  addSink(fn: Sink): () => void { this.sinks.add(fn); return () => { this.sinks.delete(fn); }; }

  private notify(key: string, value: unknown, previous: unknown): void {
    for (const p of [...this.sinks]) { try { p({ key, value, previous }); } catch (e) { console.error(e); } } // `settings` Bus_Channel
    for (const fn of [...(this.subs.get(key) ?? [])]) { try { fn(value, previous); } catch (e) { console.error(e); } }
  }
  private save(): void {                                                 // 76.9: apps.<namespace>
    const apps: Record<string, unknown> = { ...this.rawApps };
    for (const [n, ns] of this.apps) apps[n] = ns.values;
    this.rawApps = apps;
    this.storage.setItem(KEY, JSON.stringify({ ...this.builtIn, apps }));
  }
}
export function saveSettings(s: Settings): void { localStorage.setItem(KEY, JSON.stringify(s)); } // legacy helper

// 76.13: the single page-wide store, created on the first call (reads inob.settings.v1 then).
let shared: SettingsStore | null = null;
export function getSettingsStore(): SettingsStore {
  return (shared ??= new SettingsStore(globalThis.localStorage ?? memoryStorage()));
}
function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {      // Node tests without a DOM
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } };
}
```

`getSettingsStore` is exported from `@inob/runtime/ui` (`src/ui/index.ts`). Apps call `getSettingsStore().registerAppSettings("slasher", schema, defaults, controls)` once at startup, then `getApp`, `setApp`, and `onChange` on the same instance. `<inob-settings>` and `<inob-subtitle>` read `getSettingsStore()` in `connectedCallback` and never construct a store; `createRuntime` calls it too and adds its `settings` channel with `addSink` (76.14). Tests that need a fresh store call `vi.resetModules()` and re-import the module, or construct `new SettingsStore(fakeStorage)` directly.

Notes:

- Unregistered namespaces found in storage are kept as they are (`rawApps`), so one app never deletes another app's values.
- A corrupt namespace resets only itself (76.10, Property 45); a corrupt built-in block resets only the built-in settings, and `apps` is read separately.
- Notification is synchronous inside `set`/`setApp`, well within 100 ms (76.12).
- `<inob-settings>` renders `appControls()` in an "App" `<fieldset>` after the built-in controls, with the same `<label for>` pairing, native `<input type="checkbox">`, `<select>`, and `<input type="range">` elements so keyboard and screen reader behavior match (76.11). It also renders `<slot name="app"></slot>` inside that fieldset for app-owned elements.

#### `src/ui/consent-dialog.ts` — per-image consent (Requirements 53.3, 53.4)

```ts
export const CONSENT_TEXT = "This image will be sent to Google Gemini through the inob proxy. Send it?";

// Resolves true only when the user clicks Send for THIS image. Any other close resolves false.
export function askImageConsent(previewUrl: string, doc: Document = document): Promise<boolean> {
  return new Promise((resolve) => {
    const dlg = doc.createElement("dialog");
    dlg.setAttribute("aria-labelledby", "inob-consent-title");
    const title = doc.createElement("h2"); title.id = "inob-consent-title"; title.textContent = CONSENT_TEXT;
    const img = doc.createElement("img"); img.src = previewUrl; img.alt = "Image to send"; img.style.maxWidth = "320px";
    const send = doc.createElement("button"); send.textContent = "Send";
    const cancel = doc.createElement("button"); cancel.textContent = "Cancel";
    let result = false;
    send.addEventListener("click", (e) => { if (e.isTrusted) { result = true; dlg.close(); } });
    cancel.addEventListener("click", () => dlg.close());
    dlg.addEventListener("close", () => { dlg.remove(); resolve(result); });   // Escape -> close -> false
    dlg.append(title, img, cancel, send);
    doc.body.appendChild(dlg); dlg.showModal(); cancel.focus();                // safe default focus
  });
}
```

#### `src/ui/theme.css` — Halloween Theme_Tokens (Requirement 78.1, 78.3)

```css
:root {
  --inob-pumpkin: #ff7518;
  --inob-night: #2a1a40;
  --inob-night-2: #3b2357;
  --inob-bone: #f4f1e8;
  --inob-slime: #8bff3b;
  --inob-bg: var(--inob-night);
  --inob-fg: var(--inob-bone);           /* bone on night >= 4.5:1 */
  --inob-accent: var(--inob-pumpkin);
  --inob-font-body: "Atkinson Hyperlegible", system-ui, sans-serif;
  --inob-font-display: "Creepster", var(--inob-font-body);
  --inob-size-sm: 0.875rem; --inob-size-md: 1rem; --inob-size-lg: 1.5rem;
  --inob-space-1: 4px; --inob-space-2: 8px; --inob-space-3: 16px; --inob-space-4: 24px;
  --inob-radius: 10px;
  --inob-shadow: 0 6px 24px rgba(0,0,0,0.4);
  --inob-dur-fast: 120ms; --inob-dur-med: 240ms;
}
@media (prefers-reduced-motion: reduce) {
  :root { --inob-dur-fast: 0ms; --inob-dur-med: 0ms; }   /* Requirement 78.5 */
}
```

Fonts ship with open licenses and are listed in `ASSETS-LICENSE.md` (Requirement 78.6). All focus outlines are visible and components are fully keyboard operable (Requirement 78.4).

## Components and interfaces: `@inob/adapters`

Six independent subpath exports. `./llm` must stay free of browser globals (it runs in the proxy under Node). Everything else is browser-first.

### `./render` — render adapter interface (Requirement 40)

```ts
// src/render/render-adapter.ts
import type { Manifest } from "@inob/core";
import type * as THREE from "three";
import type { Container } from "pixi.js";

export interface PlayOptions { loop?: boolean; hold?: boolean; }

/** Rectangle in Stage_Pixels: CSS pixels, origin at the top-left of <inob-stage>. */
export interface StageRect { x: number; y: number; w: number; h: number; }

/** What <inob-stage> gives each renderer. */
export interface StageContext {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera;   // shared 3D layer
  layer2d: Container;                                    // shared PixiJS layer
  size(): { w: number; h: number };                      // current Stage size in CSS pixels
  reducedMotion(): boolean;
}
export interface LoadOptions {
  stage?: StageContext;
  /** Maps a path relative to the Object_Folder to a fetchable URL (folder URL or object URL, 95.3). */
  resolve?: (rel: string) => string;
}
export interface DetachOptions { slot?: number; instant?: boolean; }   // slot: integer 0..15 (40.8)
export interface PickResult { hit: boolean; part: string | null; }

export interface RenderAdapter {
  load(folderUrl: string, manifest: Manifest, opts?: LoadOptions): Promise<void>;
  play(action: string, opts: PlayOptions): void;
  setExpression(name: string, weight: number): void;
  /** shape: "aa" | "ih" | "ou" (VRM expressions or GLB morph targets, 42.7) or "open" (sprite). */
  setMouth(shape: string, weight: number): void;
  highlight(part: string, on: boolean): void;
  /** Turn off every Part highlight, including AI `part` Tags (40.14). */
  clearHighlights(): void;
  getParts(): string[];
  /**
   * x, y are Stage_Pixels for EVERY renderer type: the same space the Runtime uses for click
   * routing (40.7). Returns hit = the Object was hit; part = the nearest hit Manifest Part or null.
   */
  pick(x: number, y: number): PickResult;
  /** Whole-Object opacity, clamped to [0, 1]; 1 restores original material settings (40.11, 40.12). */
  setOpacity(value: number): void;
  /** Screen_Bounds for the current frame, or null while not visible (92.1). */
  getScreenBounds(): StageRect | null;
  update(dt: number): void;                      // per-frame
  dispose(): void;

  // ---- optional Part methods (40.8, 40.11); detect with `"detach" in r` / hasPartMotion(r) ----
  detach?(part: string, opts?: DetachOptions): void;
  attach?(part: string): void;
  isDetached?(part: string): boolean;
  /** x, y in Stage_Pixels. */
  movePart?(part: string, x: number, y: number): void;
  setPartOpacity?(part: string, value: number): void;
}

/** Type-safe support checks for apps (40.8). */
export type PartMotion = Required<Pick<RenderAdapter, "detach" | "attach" | "isDetached" | "movePart">>;
export const hasPartMotion = (r: RenderAdapter): r is RenderAdapter & PartMotion =>
  typeof r.detach === "function" && typeof r.attach === "function" &&
  typeof r.isDetached === "function" && typeof r.movePart === "function";
export const hasPartOpacity = (r: RenderAdapter): r is RenderAdapter & Required<Pick<RenderAdapter, "setPartOpacity">> =>
  typeof r.setPartOpacity === "function";

export const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1);
export function createRenderer(modelType: Manifest["model_type"]): RenderAdapter {
  switch (modelType) {
    case "vrm": return new VrmRenderer();
    case "glb": return new GlbRenderer();
    case "sprite": return new SpriteRenderer();
  }
}
```

- **VrmRenderer** (Requirement 41): loads `.vrm` with `three` + `@pixiv/three-vrm` (VRM 0.x and 1.0); loads `.vrma` actions with `@pixiv/three-vrm-animation` and plays them on humanoid bones; sets expressions through the VRM expression manager; auto-blink every 2–6 s while idle; look-at camera when the model has a look-at setup. Unknown `play` name falls back to the idle action with a warning (40.3). New clip actions cross-fade over 200 ms (40.4).
- **GlbRenderer** (Requirement 42): `GLTFLoader` + `AnimationMixer`; morph-target expressions by name (weights 0–1); `highlight` adds/removes an emissive tint and restores original materials; `pick` raycasts and returns the nearest hit part; `detach(part)`/`attach(part)` move a part away and back (needed by project-1's organ detaching).
- **SpriteRenderer** (Requirement 43): `pixi.js`; plays a sprite-tag action over its frame range at JSON frame durations, honoring Aseprite `forward`/`reverse`/`pingpong`; `setMouth(weight>0.3)` shows the mouth-open frame; `pick` is a per-pixel alpha hit test (alpha > 0.1); `setExpression` switches to a sprite action named after the expression when one exists.

All three route procedural actions to the Procedural_Animator (40.5), and the runtime uses `pick` to emit `click`/`part_click` events (40.6): `hit` → `click`; `hit && part` → also `part_click { part }`.

Optional-method support (this table is copied into the Adapters README, Requirement 40.15):

| Method | VRM_Renderer | GLB_Renderer | Sprite_Renderer |
|---|---|---|---|
| `detach` / `attach` / `isDetached` / `movePart` | yes, non-skinned Parts only (41.7) | yes (42.6) | no |
| `setPartOpacity` | yes (41.6) | yes (42.6) | no |
| `setOpacity`, `clearHighlights`, `getScreenBounds` (required) | yes | yes | yes |

#### `./render/part-tray.ts` — tray slots and tweens (pure, Requirement 40.9)

```ts
export interface Vec3 { x: number; y: number; z: number; }
export interface Box { min: Vec3; max: Vec3; }

export const TRAY_COLS = 4;          // 16 slots = 4 columns x 4 rows
export const DETACH_MS = 400;

// Tray position for slot 0..15 in the Object's local space: a grid to the right of the bounding box.
// Different slots give different positions (40.9).
export function trayPosition(box: Box, slot: number): Vec3 {
  const s = Math.max(0, Math.min(15, Math.trunc(slot)));
  const size = Math.max(box.max.x - box.min.x, box.max.y - box.min.y, 1e-3);
  const cell = size / 4;
  const col = s % TRAY_COLS, row = Math.floor(s / TRAY_COLS);
  return { x: box.max.x + cell * (0.75 + col), y: box.max.y - cell * (0.5 + row), z: (box.min.z + box.max.z) / 2 };
}

export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
export function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}
```

#### `./render/screen-bounds.ts` — projected bounds (pure, Requirement 92.1, 92.2)

```ts
import type { StageRect } from "./render-adapter.js";

// points: already projected to NDC (x, y in [-1, 1] when on screen, z in [-1, 1] in front of the camera).
export function projectBounds(points: Iterable<{ x: number; y: number; z: number }>, size: { w: number; h: number },
                              marginPx = 2): StageRect | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, any = false;
  for (const p of points) {
    if (p.z < -1 || p.z > 1) continue;                     // behind the camera or past far plane
    const sx = (p.x + 1) / 2 * size.w, sy = (1 - p.y) / 2 * size.h;
    if (sx < minX) minX = sx; if (sx > maxX) maxX = sx;
    if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
    any = true;
  }
  if (!any) return null;
  const x0 = Math.max(0, minX - marginPx), y0 = Math.max(0, minY - marginPx);
  const x1 = Math.min(size.w, maxX + marginPx), y1 = Math.min(size.h, maxY + marginPx);
  if (x1 <= x0 || y1 <= y0) return null;                   // fully off screen -> not visible
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
```

Bounds strategy per renderer (92.2, 92.7): perspective projection maps a convex hull onto a convex polygon whose corners are projected hull vertices, so projecting only hull vertices gives exact bounds for rigid meshes. At load, each mesh's convex hull is computed once with `ConvexHull` from `three/addons/math/ConvexHull.js` and its vertices are kept (typically under 300 per mesh). For skinned meshes (VRM bodies, skinned GLBs), the hull is computed per bone from vertices whose largest skin weight belongs to that bone, and each bone hull is transformed by `bone.matrixWorld × boneInverse`; blended vertices can move slightly outside these hulls, so skinned bounds add a 2 px margin on top of the base 2 px (total ≤ 4 px, the 92.2 limit). The fixture test checks containment of every CPU-skinned vertex (`SkinnedMesh.getVertexPosition`). The Sprite_Renderer stores each frame's alpha bounding box (alpha > 0.1) at load and maps its 4 corners through the sprite's world transform, which is exact. `getScreenBounds` returns `null` when `visible === false`, opacity is 0, or every point is off screen.

#### `GlbRenderer` Part methods (Requirements 40.8–40.14, 42.3–42.7)

```ts
// src/render/glb-renderer.ts (excerpt: parts, opacity, highlights, mouth, pick, bounds)
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Manifest } from "@inob/core";
import { trayPosition, lerp3, easeOutCubic, DETACH_MS } from "./part-tray.js";
// manifestModelPath(m): the model file key in m.source_hashes (.glb/.vrm); relativeTo(base, url): url minus base.
import { projectBounds } from "./screen-bounds.js";
import { clamp01, type RenderAdapter, type DetachOptions, type PickResult, type LoadOptions, type StageContext } from "./render-adapter.js";

interface PartState {
  obj: THREE.Object3D;
  home: { parent: THREE.Object3D; pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 };
  detached: boolean;
  tween?: { from: THREE.Vector3; to: THREE.Vector3; t: number; ms: number };
  highlighted: boolean;
}
interface MatBackup { material: THREE.Material | THREE.Material[] }

export class GlbRenderer implements RenderAdapter {
  protected root = new THREE.Group();
  protected stage!: StageContext;
  protected parts = new Map<string, PartState>();
  private matBackup = new Map<THREE.Mesh, MatBackup>();      // original material refs (40.12, 42.3)
  private partOpacity = new Map<string, number>();
  private objectOpacity = 1;
  private mouthMeshes = new Map<string, THREE.Mesh[]>();     // shape -> meshes with that morph (42.7)
  private manifestParts = new Set<string>();
  private raycaster = new THREE.Raycaster();

  async load(folderUrl: string, manifest: Manifest, opts: LoadOptions = {}): Promise<void> {
    this.stage = opts.stage!;
    const resolve = opts.resolve ?? ((rel: string) => new URL(rel, folderUrl).href);
    const loader = new GLTFLoader();
    loader.manager.setURLModifier((url) => url.startsWith("blob:") || url.startsWith("data:") ? url : resolve(relativeTo(folderUrl, url)));
    const gltf = await loader.loadAsync(resolve(manifestModelPath(manifest)));
    this.root.add(gltf.scene);
    this.stage.scene.add(this.root);
    this.manifestParts = new Set(manifest.parts.map(p => p.name));
    gltf.scene.traverse((o) => {
      if (this.manifestParts.has(o.name) && !this.parts.has(o.name)) {
        this.parts.set(o.name, { obj: o, detached: false, highlighted: false,
          home: { parent: o.parent!, pos: o.position.clone(), quat: o.quaternion.clone(), scale: o.scale.clone() } });
      }
    });
    for (const m of manifest.mouth) {                        // 13.7 / 42.7
      if (m.shape === "open") continue;
      const meshes: THREE.Mesh[] = [];
      // multi-primitive meshes load as a Group (node name) with child Meshes, so also match the parent name
      gltf.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && (m.meshes.includes(o.name) || m.meshes.includes(o.parent?.name ?? ""))) meshes.push(o as THREE.Mesh);
      });
      this.mouthMeshes.set(m.shape, meshes);
    }
    this.buildHulls(gltf.scene);
    /* mixer + clips + expressions as in Requirement 42.1, 42.2 */
  }

  // ---- Part motion (40.8–40.10) ----
  detach(part: string, opts: DetachOptions = {}): void {
    const p = this.part(part, "detach"); if (!p) return;
    const box = new THREE.Box3().setFromObject(this.root);
    const local = this.root.worldToLocal(box.min.clone()), localMax = this.root.worldToLocal(box.max.clone());
    const target = trayPosition({ min: local, max: localMax }, opts.slot ?? 0);
    this.root.attach(p.obj);                                 // reparent, keep world transform
    const to = new THREE.Vector3(target.x, target.y, target.z);
    const instant = opts.instant || this.stage.reducedMotion();
    if (instant) { p.obj.position.copy(to); p.tween = undefined; }
    else p.tween = { from: p.obj.position.clone(), to, t: 0, ms: DETACH_MS };   // 400 ms (40.9)
    p.detached = true;
  }
  attach(part: string): void {
    const p = this.parts.get(part); if (!p) return;
    p.home.parent.add(p.obj);                                // back to the original parent
    p.obj.position.copy(p.home.pos); p.obj.quaternion.copy(p.home.quat); p.obj.scale.copy(p.home.scale); // 40.10
    p.tween = undefined; p.detached = false;
  }
  isDetached(part: string): boolean { return this.parts.get(part)?.detached ?? false; }
  movePart(part: string, x: number, y: number): void {
    const p = this.part(part, "movePart"); if (!p) return;
    if (!p.detached) this.detach(part, { instant: true });
    // Unproject the Stage_Pixel onto the camera-facing plane through the Part's current position.
    const { w, h } = this.stage.size();
    const ndc = new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1);
    const world = p.obj.getWorldPosition(new THREE.Vector3());
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(this.stage.camera.getWorldDirection(new THREE.Vector3()).negate(), world);
    this.raycaster.setFromCamera(ndc, this.stage.camera);
    const hit = this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    if (hit) { p.tween = undefined; p.obj.position.copy(p.obj.parent!.worldToLocal(hit)); }
  }

  // ---- opacity (40.11, 40.12) ----
  setOpacity(value: number): void { this.objectOpacity = clamp01(value); this.applyOpacity(); }
  setPartOpacity(part: string, value: number): void {
    if (!this.part(part, "setPartOpacity")) return;
    this.partOpacity.set(part, clamp01(value)); this.applyOpacity();
  }
  private applyOpacity(): void {
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
      const partName = this.owningPart(mesh);
      const v = this.objectOpacity * (partName ? this.partOpacity.get(partName) ?? 1 : 1);
      if (v >= 1) { this.restoreMaterial(mesh, "opacity"); return; }       // 40.12: original settings back
      const mats = this.ownMaterials(mesh);                                  // clone once; materials may be shared
      for (const m of mats) { m.transparent = true; m.opacity = v; m.depthWrite = false; m.needsUpdate = true; }
    });
  }

  // ---- highlights (42.3, 40.13, 40.14) ----
  highlight(part: string, on: boolean): void {
    const p = this.part(part, "highlight"); if (!p) return;
    p.highlighted = on;
    p.obj.traverse((o) => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
      if (!on) { this.restoreMaterial(mesh, "highlight"); return; }
      for (const m of this.ownMaterials(mesh) as THREE.MeshStandardMaterial[])
        if ("emissive" in m) { m.emissive = new THREE.Color(0xff7518); m.emissiveIntensity = 0.6; }
    });
  }
  clearHighlights(): void { for (const [name, p] of this.parts) if (p.highlighted) this.highlight(name, false); }

  // ---- mouth (42.7) ----
  setMouth(shape: string, weight: number): void {
    const w = clamp01(weight);
    for (const mesh of this.mouthMeshes.get(shape) ?? []) {
      const i = mesh.morphTargetDictionary?.[shape];
      if (i !== undefined && mesh.morphTargetInfluences) mesh.morphTargetInfluences[i] = w;
    }
  }

  // ---- pick (40.7, 42.4) ----
  pick(x: number, y: number): PickResult {
    const { w, h } = this.stage.size();
    this.raycaster.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.stage.camera);
    const hits = this.raycaster.intersectObject(this.root, true);
    if (!hits.length) return { hit: false, part: null };
    for (const hObj of hits) { const part = this.owningPart(hObj.object); if (part) return { hit: true, part }; }
    return { hit: true, part: null };
  }

  getScreenBounds() { return projectBounds(this.projectedHullPoints(), this.stage.size(), this.hasSkin ? 4 : 2); }

  update(dt: number): void {
    for (const p of this.parts.values()) {
      if (!p.tween) continue;
      p.tween.t = Math.min(1, p.tween.t + (dt * 1000) / p.tween.ms);
      const v = lerp3(p.tween.from, p.tween.to, easeOutCubic(p.tween.t));
      p.obj.position.set(v.x, v.y, v.z);
      if (p.tween.t >= 1) p.tween = undefined;
    }
    /* mixer.update(dt), procedural animator */
  }

  // ---- helpers ----
  protected part(name: string, op: string): PartState | undefined {
    const p = this.parts.get(name);
    if (!p) console.warn(`[inob] ${op}: "${name}" is not a Manifest Part; model unchanged`);   // 40.13
    return p;
  }
  private owningPart(o: THREE.Object3D): string | null {
    for (let c: THREE.Object3D | null = o; c; c = c.parent) if (this.parts.has(c.name)) return c.name;
    return null;
  }
  private ownMaterials(mesh: THREE.Mesh): THREE.Material[] {
    if (!this.matBackup.has(mesh)) {
      this.matBackup.set(mesh, { material: mesh.material });
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(m => m.clone()) : mesh.material.clone();
    }
    return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  }
  // Restore the original material once neither opacity < 1 nor a highlight needs the clone.
  private restoreMaterial(mesh: THREE.Mesh, _why: "opacity" | "highlight"): void {
    const part = this.owningPart(mesh);
    const stillHighlighted = part ? this.parts.get(part)!.highlighted : false;
    const v = this.objectOpacity * (part ? this.partOpacity.get(part) ?? 1 : 1);
    if (stillHighlighted || v < 1) { this.reapply(mesh, stillHighlighted, v); return; }
    const b = this.matBackup.get(mesh); if (!b) return;
    const clones = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    clones.forEach(m => m.dispose());
    mesh.material = b.material; this.matBackup.delete(mesh);
  }
  /* reapply(), buildHulls(), projectedHullPoints(), hasSkin, dispose(): straightforward */
}
```

Cloning on first change and restoring the stored reference is what makes "value 1 restores the original transparency settings" exact (40.12): the original material object was never modified. The Part-name check runs before any change, so an unknown name leaves the model untouched (40.13).

#### `VrmRenderer` Parts (Requirements 41.6, 41.7)

`VrmRenderer extends GlbRenderer` for the Part, opacity, highlight, pick, and bounds code, and overrides `load` (VRM loader plugin), `setExpression`, and `setMouth` (expression manager). `detach` adds the skinning check:

```ts
detach(part: string, opts: DetachOptions = {}): void {
  const p = this.part(part, "detach"); if (!p) return;
  let skinned = false;
  p.obj.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned = true; });
  if (skinned) { console.warn(`[inob] detach: Part "${part}" is skinned to humanoid bones; model unchanged`); return; } // 41.7
  super.detach(part, opts);
}
setMouth(shape: string, weight: number): void { this.vrm.expressionManager?.setValue(shape, clamp01(weight)); }
```

`movePart` on a skinned Part hits the same guard through `detach` and leaves the model unchanged.

#### `SpriteRenderer` additions (Requirements 40.11, 40.14, 92.2)

`setOpacity(v)` sets `sprite.alpha = clamp01(v)` and restores `alpha = 1` (the original) at 1. `clearHighlights()` is a no-op, because sprites have no Manifest Parts, and `highlight` warns for every name (40.13). `getScreenBounds()` maps the current frame's stored alpha box through `sprite.worldTransform` (exact, margin 0). `pick(x, y)` converts Stage_Pixels to the sprite's local space with `sprite.toLocal({ x, y })` and tests the frame pixel alpha > 0.1 (43.4); it returns `{ hit, part: null }`.

### `./render/procedural-animator.ts` — pure transform function (Requirement 44.5)

```ts
export interface Transform { px: number; py: number; pz: number; rx: number; ry: number; rz: number; sx: number; sy: number; sz: number; }
export const IDENTITY: Transform = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };

const DURATION: Record<string, number> = { lunge: 400, shake: 350, hop: 450, spin: 600, squash: 300, "idle-bob": 2000 };
const easeOutBack = (t: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; };
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

// Pure function of (action, elapsed_ms, reducedMotion). Tests check it with no browser.
export function proceduralTransform(action: string, elapsed: number, reducedMotion = false): Transform {
  const dur = DURATION[action] ?? 400;
  const scale = reducedMotion ? 0.3 : 1;                      // Requirement 44.4
  const t = action === "idle-bob" ? (elapsed % dur) / dur : Math.min(1, elapsed / dur);
  const T = { ...IDENTITY };
  switch (action) {
    case "lunge":  T.pz = Math.sin(easeOutBack(t) * Math.PI) * 0.3 * scale; break;
    case "shake":  T.px = Math.sin(t * Math.PI * 8) * (1 - t) * 0.1 * scale; break;
    case "hop":    T.py = Math.sin(t * Math.PI) * 0.4 * scale; break;
    case "spin":   T.ry = easeInOut(t) * Math.PI * 2 * scale; break;
    case "squash": { const s = Math.sin(t * Math.PI); T.sy = 1 - 0.3 * s * scale; T.sx = 1 + 0.2 * s * scale; break; }
    case "idle-bob": T.py = Math.sin(t * Math.PI * 2) * 0.03 * scale; break;
  }
  return T;
}
// A one-shot action restores IDENTITY at elapsed >= duration (Requirement 44.2).
```

### `./stt` — speech-to-text and VAD (Requirement 45)

```ts
// src/stt/stt-adapter.ts
export interface SttAdapter {
  start(): Promise<void>; stop(): void;
  onPartial(cb: (t: string) => void): void;
  onFinal(cb: (t: string) => void): void;
  onError(cb: (e: unknown) => void): void;
}
// Requirement 39.9: the `vad` field of RuntimeTransports. `SileroVad` (vad.ts) is the default.
export interface VadAdapter {
  start(): Promise<void>; stop(): void;          // MicVAD is created inside start(), never before (45.7, 39.11)
  onSpeechStart(cb: () => void): void;
  onSpeechEnd(cb: (audio: Float32Array) => void): void;
}
```

`./stt` exports `SttAdapter`, `VadAdapter`, `WebSpeechStt implements SttAdapter`, `WhisperStt implements SttAdapter`, `SileroVad implements VadAdapter`, and `isWebSpeechSttSupported()`. Neither constructor touches the microphone.

- **WebSpeechStt** (default): wraps `SpeechRecognition`; emits partial + final transcripts. When unsupported and Whisper is off, the chat box disables the mic and shows the "type instead" message (45.6).
- **WhisperStt** (opt-in): `@huggingface/transformers` ASR in a worker; the runtime sends only the audio segment between VAD `speechStart` and `speechEnd` (45.5).
- **Vad**: `@ricky0123/vad-web` (Silero); emits `speechStart`/`speechEnd`. On `speechEnd` the runtime finalizes and sends a `voice` event within 300 ms (45.4). The mic stays off until the user clicks the mic button (45.7, 62.1).

### `./tts` — TTS chain (Requirements 46–49)

```ts
// src/tts/tts-adapter.ts
export interface SpeakOptions {
  onStart?(): void; onBoundary?(i: number): void; onEnd?(): void; onError?(e: unknown): void;
  onAudioNode?(n: AudioNode | null): void;
  onAllFailed?(): void;            // TtsChain only: every adapter failed, sentence shown as text (46.4)
}
export interface TtsAdapter {
  isAvailable(): boolean;
  speak(text: string, opts: SpeakOptions, signal?: AbortSignal): Promise<void>;
  stop(): void;
  pause?(): void;                  // 97.2; absent -> TtsChain stops and replays the sentence (97.3)
  resume?(): void;
}
```

```ts
// src/tts/voice-chain.ts — the Voice_Chain builder (default `tts` transport, Requirement 39.9)
export type ProxyTtsTransport = (body: unknown) => Promise<ArrayBuffer>;
export interface VoiceChainOptions { kokoroEnabled: boolean; hosted: boolean; transports: { tts: ProxyTtsTransport }; }
export interface TtsChain {
  speakSentence(text: string, opts: SpeakOptions, signal?: AbortSignal): Promise<{ displayOnly: boolean }>;
  stop(): void; pause(): void; resume(): void;   // 97.2, 97.3
}
export function buildVoiceChain(voice: ObjectConfig["voice"], opts: VoiceChainOptions): TtsChain;
```

`voice-chain.ts` builds the ordered chain per object (Requirement 46.2): configured `voice.provider` → Kokoro (if enabled) → Web Speech. A sentence that fails or produces no audio within 3000 ms falls to the next adapter (46.3); if all fail, the sentence is shown as display text only and the next sentence continues (46.4). Only Speech_Text is ever sent to a TTS adapter (46.5).

- **WebSpeechTts** + **voice-presets.ts** (Requirement 47): presets `boy|girl|man|woman|old|robot`, each with pitch/rate/name-hint defaults. Voice selection filters by `fallback.lang`, then ranks by `name_hint` + preset hints, picks the top; browser default when no language match.

```ts
// src/tts/voice-presets.ts
export interface VoicePresetDef { pitch: number; rate: number; nameHints: string[]; }
export const VOICE_PRESETS: Record<string, VoicePresetDef> = {
  boy:   { pitch: 1.5, rate: 1.1, nameHints: ["child", "kid", "boy"] },
  girl:  { pitch: 1.6, rate: 1.1, nameHints: ["child", "kid", "girl", "female"] },
  man:   { pitch: 0.9, rate: 1.0, nameHints: ["male", "man", "guy", "david", "fred"] },
  woman: { pitch: 1.2, rate: 1.0, nameHints: ["female", "woman", "samantha", "victoria"] },
  old:   { pitch: 0.8, rate: 0.85, nameHints: ["male", "senior"] },
  robot: { pitch: 0.5, rate: 0.9, nameHints: ["robot", "zarvox", "trinoids"] },
};
export function rankVoice(voices: { name: string; lang: string }[], lang: string, hints: string[]): number {
  let best = -1, bestScore = -1;
  voices.forEach((v, i) => {
    if (lang && !v.lang.toLowerCase().startsWith(lang.toLowerCase().slice(0, 2))) return;
    const score = hints.reduce((n, h) => n + (v.name.toLowerCase().includes(h) ? 1 : 0), 0);
    if (score > bestScore) { bestScore = score; best = i; }
  });
  return best;    // -1 => use browser default (Requirement 47.3)
}
```

- **KokoroTts** (Requirement 48): `kokoro-js` in a worker; no download until the user enables Kokoro (shows ~100 MB confirmation); cached for later visits; voice from `voice.kokoro_voice` or mapped from the preset.
- **ElevenLabsTts** / **OpenAiTts** (Requirement 49.1): call the proxy `POST /tts`; the proxy adds the key named by `voice.key` server-side.
- **GptSovitsTts** / **AllTalkTts** (Requirement 49.2–49.4): call a local server URL read by the dev proxy from `voice.url_env`; GPT-SoVITS includes the object's `voice/ref.wav` path and `voice/ref.txt` text as reference; both are skipped in hosted mode and the chain moves on.

### `./vision` — gesture detection (Requirement 51, 52)

The first version of this section had a two-frame speed check and no pose phases. The gap closure (Requirements 52.5–52.8, 94) replaces it with the code below. All detection runs on HandFrames that are already mapped to Normalized_Stage_Coordinates, so gesture positions, `dx`, `dy`, and `path` share one space with the Pointer_Fallback (52.8, 94.5).

```ts
// src/vision/vision-adapter.ts
export interface Landmark { x: number; y: number; z: number; }
/** Raw MediaPipe output: landmarks normalized to the VIDEO frame (0..1), not mirrored. */
export interface HandObservation { handedness: "left" | "right"; score: number; landmarks: Landmark[]; }
/** Glossary HandFrame: timestamp + per hand handedness, score, 21 landmarks in Normalized_Stage_Coordinates. */
export interface HandFrame { ts: number; hands: HandObservation[]; }
export interface VisionStartOptions { fps?: number; gate?: () => boolean; }   // gate false -> skip frame (94.14)
export interface VisionAdapter {
  start(video: HTMLVideoElement, opts?: VisionStartOptions): Promise<void>;
  stop(): void;
  onHands(cb: (hands: HandObservation[], ts: number) => void): void;
}
```

```ts
// src/vision/landmark-map.ts — PURE (Requirement 94.4, 94.16)
import type { HandObservation, HandFrame } from "./vision-adapter.js";
export interface Size { w: number; h: number; }

// The preview fills the Stage with object-fit: cover. Map a video-normalized point to the Stage.
export function mapLandmark(p: { x: number; y: number; z: number }, video: Size, stage: Size, mirror: boolean) {
  const scale = Math.max(stage.w / video.w, stage.h / video.h);
  const dw = video.w * scale, dh = video.h * scale;
  const ox = (stage.w - dw) / 2, oy = (stage.h - dh) / 2;
  let nx = (ox + p.x * dw) / stage.w;
  const ny = (oy + p.y * dh) / stage.h;
  if (mirror) nx = 1 - nx;                               // selfie preview (94.4)
  return { x: nx, y: ny, z: p.z };
}
export function mapHandFrame(obs: HandObservation[], video: Size, stage: Size, mirror: boolean, ts: number): HandFrame {
  return { ts, hands: obs.map(h => ({ ...h, landmarks: h.landmarks.map(l => mapLandmark(l, video, stage, mirror)) })) };
}
```

```ts
// src/vision/pose-tracker.ts — PURE pose classification + start/hold/end state machine (94.7–94.10)
import type { Landmark } from "./vision-adapter.js";
export type Pose = "point" | "pinch" | "open_palm";
const TIP = [8, 12, 16, 20], PIP = [6, 10, 14, 18];      // index, middle, ring, pinky
const d = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y);

export function classifyPose(lm: Landmark[], pinchRatio: number): Pose | null {
  if (lm.length < 21) return null;
  const palm = Math.max(d(lm[0]!, lm[9]!), 1e-6);        // wrist to middle MCP: hand size
  const extended = TIP.map((t, i) => d(lm[t]!, lm[0]!) > d(lm[PIP[i]!]!, lm[0]!) * 1.15);
  if (d(lm[4]!, lm[8]!) / palm < pinchRatio) return "pinch";            // thumb tip to index tip
  if (extended.every(Boolean)) return "open_palm";
  if (extended[0] && !extended[1] && !extended[2] && !extended[3]) return "point";
  return null;
}

export interface PoseCfg { startMs: number; holdEveryMs: number; endMs: number; pinchRatio: number; }
export interface HandPose {
  candidate: Pose | null; candidateSince: number;        // debounce before start (100 ms)
  active: Pose | null; lastSeen: number; lastEmit: number;
}
export const emptyHandPose = (): HandPose => ({ candidate: null, candidateSince: 0, active: null, lastSeen: 0, lastEmit: 0 });

export interface PoseEvent { kind: Pose; phase: "start" | "hold" | "end"; }

// One step for one hand. `pose` is null when the hand shows no pose OR is lost (lost = present false).
export function stepPose(s: HandPose, pose: Pose | null, present: boolean, t: number, c: PoseCfg): { s: HandPose; out: PoseEvent[] } {
  const n = { ...s }; const out: PoseEvent[] = [];
  if (!present) {                                         // hand lost -> end at once (94.9)
    if (n.active) out.push({ kind: n.active, phase: "end" });
    return { s: emptyHandPose(), out };
  }
  if (n.active) {
    if (pose === n.active) {
      n.lastSeen = t;
      if (t - n.lastEmit >= c.holdEveryMs) { out.push({ kind: n.active, phase: "hold" }); n.lastEmit = t; } // 94.8
      return { s: n, out };
    }
    if (pose !== null && pose !== n.active) {             // pose change: end old, then debounce new (94.9)
      out.push({ kind: n.active, phase: "end" });
      n.active = null; n.candidate = pose; n.candidateSince = t;
      return { s: n, out };
    }
    if (t - n.lastSeen >= c.endMs) { out.push({ kind: n.active, phase: "end" }); n.active = null; } // absent 150 ms
    return { s: n, out };
  }
  if (pose === null) { n.candidate = null; return { s: n, out }; }
  if (n.candidate !== pose) { n.candidate = pose; n.candidateSince = t; return { s: n, out }; }
  if (t - n.candidateSince >= c.startMs) {                // held >= 100 ms in consecutive frames (94.7)
    n.active = pose; n.lastSeen = t; n.lastEmit = t; n.candidate = null;
    out.push({ kind: pose, phase: "start" });
  }
  return { s: n, out };                                   // at most one active pose per hand (94.10)
}
```

```ts
// src/vision/gesture-detector.ts — PURE function of the HandFrame sequence (Requirements 51.3–51.6, 94.5–94.10)
import { classifyPose, stepPose, emptyHandPose, type HandPose, type Pose } from "./pose-tracker.js";
import type { HandFrame } from "./vision-adapter.js";

export interface DetectorConfig {
  swipeSpeed: number;   // Stage widths per second (51.4, default 1.2)
  swipeMinMs: number;   // 80
  cooldownMs: number;   // 150 (51.5)
  pinchRatio: number;   // thumb-index distance / hand size, 0.35
  poseStartMs: number;  // 100 (94.7)
  poseHoldMs: number;   // 200 (94.8)
  poseEndMs: number;    // 150 (94.9)
  aspect?: number;      // Stage h / w, to measure y in Stage widths
}
export const DEFAULT_DETECTOR: DetectorConfig = {
  swipeSpeed: 1.2, swipeMinMs: 80, cooldownMs: 150, pinchRatio: 0.35, poseStartMs: 100, poseHoldMs: 200, poseEndMs: 150,
};

export interface PathPoint { x: number; y: number; t: number; }
export interface Gesture {
  kind: "swipe" | Pose; phase: "once" | "start" | "hold" | "end";
  x: number; y: number; dx: number; dy: number; speed: number; hand: string;
  x0?: number; y0?: number; path?: PathPoint[];
}
interface HandTrack { trail: PathPoint[]; lastSwipeT: number; pose: HandPose; }
export interface DetectorState { hands: Record<string, HandTrack>; }
export const initDetector = (): DetectorState => ({ hands: {} });

const TRAIL_MS = 400;
const MAX_PATH = 32;                                        // 94.6

export function detectGestures(frame: HandFrame, state: DetectorState, cfg: DetectorConfig = DEFAULT_DETECTOR)
  : { gestures: Gesture[]; state: DetectorState } {
  const out: Gesture[] = [];
  const hands: Record<string, HandTrack> = {};
  const ar = cfg.aspect ?? 1;
  const seen = new Set<string>();

  for (const h of frame.hands) {
    const key = h.handedness; seen.add(key);
    const prev = state.hands[key] ?? { trail: [], lastSwipeT: -Infinity, pose: emptyHandPose() };
    const tip = h.landmarks[8]; if (!tip) continue;
    const trail = [...prev.trail, { x: tip.x, y: tip.y, t: frame.ts }].filter(p => frame.ts - p.t <= TRAIL_MS);
    let lastSwipeT = prev.lastSwipeT;

    // swipe: average speed over a window of at least swipeMinMs (51.4)
    const startIdx = findWindowStart(trail, frame.ts, cfg.swipeMinMs);
    if (startIdx >= 0) {
      const a = trail[startIdx]!, dtS = (frame.ts - a.t) / 1000;
      const dx = tip.x - a.x, dy = tip.y - a.y;
      const speed = Math.hypot(dx, dy * ar) / Math.max(dtS, 1e-3);
      if (speed > cfg.swipeSpeed && frame.ts - lastSwipeT >= cfg.cooldownMs) {     // cooldown (51.5)
        const path = downsample(trail.slice(startIdx), MAX_PATH);
        out.push({ kind: "swipe", phase: "once", x: tip.x, y: tip.y, dx, dy, speed, hand: key,
                   x0: path[0]!.x, y0: path[0]!.y, path });                       // 94.6
        lastSwipeT = frame.ts;
      }
    }

    // poses (94.7–94.10)
    const pose = classifyPose(h.landmarks, cfg.pinchRatio);
    const r = stepPose(prev.pose, pose, true, frame.ts,
      { startMs: cfg.poseStartMs, holdEveryMs: cfg.poseHoldMs, endMs: cfg.poseEndMs, pinchRatio: cfg.pinchRatio });
    for (const ev of r.out) out.push({ kind: ev.kind, phase: ev.phase, x: tip.x, y: tip.y, dx: 0, dy: 0, speed: 0, hand: key });
    hands[key] = { trail, lastSwipeT, pose: r.s };
  }
  // lost hands: end the active pose once (94.9)
  for (const [key, prev] of Object.entries(state.hands)) {
    if (seen.has(key)) continue;
    const r = stepPose(prev.pose, null, false, frame.ts, { startMs: 0, holdEveryMs: 0, endMs: 0, pinchRatio: 0 });
    const last = prev.trail[prev.trail.length - 1];
    for (const ev of r.out) out.push({ kind: ev.kind, phase: ev.phase, x: last?.x ?? 0, y: last?.y ?? 0, dx: 0, dy: 0, speed: 0, hand: key });
  }
  return { gestures: out, state: { hands } };
}

// Oldest trail index whose age is >= minMs, scanning from the newest backward, so the window is the shortest one >= minMs.
function findWindowStart(trail: PathPoint[], now: number, minMs: number): number {
  for (let i = trail.length - 1; i >= 0; i--) if (now - trail[i]!.t >= minMs) return i;
  return -1;
}
function downsample(pts: PathPoint[], max: number): PathPoint[] {
  if (pts.length <= max) return pts;
  const out: PathPoint[] = [];
  for (let i = 0; i < max; i++) out.push(pts[Math.round((i * (pts.length - 1)) / (max - 1))]!);
  return out;                                               // keeps first and last points
}
```

- **MediaPipeHands** (Requirement 51.2): `@mediapipe/tasks-vision` `HandLandmarker` in `VIDEO` mode, created with `FilesetResolver.forVisionTasks(assetUrl("vision.wasm-dir"))` and `baseOptions.modelAssetPath = assetUrl("vision.hand-landmarker")`, so both load only from the configured asset URLs (93.7). It runs `detectForVideo(video, ts)` at most `fps` times per second and only while `gate()` returns true, then calls `onHands`. A load failure throws an error carrying `assetId` (94.13).
- **Camera_Pipeline** (Requirement 94) lives in `@inob/runtime` (`camera-pipeline.ts` above) and composes `MediaPipeHands` → `mapHandFrame` → `detectGestures`.

#### `src/vision/pointer-fallback.ts` (Requirements 52.1–52.8)

```ts
import type { Gesture, PathPoint } from "./gesture-detector.js";

export type PointerInput = "mouse" | "touch" | "keyboard";
export interface PointerGesture extends Gesture { input: PointerInput; ts: number; }
export interface StageGeom { size(): { w: number; h: number }; rect(): DOMRect; }

const KEY_DIR: Record<string, { dx: number; dy: number }> = {
  ArrowLeft: { dx: -1, dy: 0 }, ArrowRight: { dx: 1, dy: 0 }, ArrowUp: { dx: 0, dy: -1 }, ArrowDown: { dx: 0, dy: 1 },
  " ": { dx: 0, dy: 1 },                                     // space = downward chop
};
export const KEY_SWIPE_LEN = 0.2;                            // Stage widths (52.7)
export const KEY_PATH_POINTS = 8;

// PURE: keyboard swipe from the anchor (52.7). Lengths in Stage widths; y converted with the aspect.
export function keyboardSwipe(key: string, anchor: { x: number; y: number }, size: { w: number; h: number }, ts: number)
  : PointerGesture | null {
  const dir = KEY_DIR[key]; if (!dir) return null;
  const ar = size.w / size.h;                                // 1 Stage width in normalized y units
  const dx = dir.dx * KEY_SWIPE_LEN, dy = dir.dy * KEY_SWIPE_LEN * ar;
  const path: PathPoint[] = Array.from({ length: KEY_PATH_POINTS }, (_, i) => {
    const f = i / (KEY_PATH_POINTS - 1);
    return { x: anchor.x + dx * f, y: anchor.y + dy * f, t: ts + f * 120 };
  });
  return { kind: "swipe", phase: "once", x: anchor.x + dx, y: anchor.y + dy, dx, dy, speed: KEY_SWIPE_LEN / 0.12,
           hand: "pointer", input: "keyboard", ts, x0: anchor.x, y0: anchor.y, path };
}

// PURE: validate a new anchor (52.6). Returns the anchor to keep.
export function nextAnchor(prev: { x: number; y: number }, x: number, y: number): { anchor: { x: number; y: number }; ok: boolean } {
  const okv = (v: number) => Number.isFinite(v) && v >= 0 && v <= 1;
  return okv(x) && okv(y) ? { anchor: { x, y }, ok: true } : { anchor: prev, ok: false };
}

export class PointerFallback {
  private anchor = { x: 0.5, y: 0.5 };                       // Stage center (52.2)
  private trail: PathPoint[] = [];
  private kind: PointerInput = "mouse";
  constructor(private stage: StageGeom, private emit: (g: PointerGesture) => void, private now: () => number,
              private cfg = { swipeSpeed: 1.2, minMs: 80 }) {}

  setKeyboardAnchor(x: number, y: number): void {
    const r = nextAnchor(this.anchor, x, y);
    if (!r.ok) console.warn(`[inob] setKeyboardAnchor(${x}, ${y}) ignored: needs finite values in [0, 1]`);
    this.anchor = r.anchor;
  }
  onPointerDown(e: PointerEvent): void { this.kind = e.pointerType === "touch" ? "touch" : "mouse"; this.trail = [this.norm(e)]; }
  onPointerMove(e: PointerEvent): void { if (this.trail.length) this.trail.push(this.norm(e)); }
  onPointerUp(e: PointerEvent): void {
    if (!this.trail.length) return;
    const pts = [...this.trail, this.norm(e)]; this.trail = [];
    const a = pts[0]!, b = pts[pts.length - 1]!; const dtS = (b.t - a.t) / 1000;
    const { w, h } = this.stage.size();
    const dx = b.x - a.x, dy = b.y - a.y, speed = Math.hypot(dx, dy * (h / w)) / Math.max(dtS, 1e-3);
    if (b.t - a.t < this.cfg.minMs || speed <= this.cfg.swipeSpeed) return;
    const path = pts.length > 32 ? pts.filter((_, i) => i % Math.ceil(pts.length / 32) === 0).slice(0, 31).concat([b]) : pts;
    this.emit({ kind: "swipe", phase: "once", x: b.x, y: b.y, dx, dy, speed, hand: "pointer",
                input: this.kind, ts: b.t, x0: a.x, y0: a.y, path });        // 52.1, 52.5, 52.8
  }
  onKeyDown(e: KeyboardEvent): void {
    const g = keyboardSwipe(e.key, this.anchor, this.stage.size(), this.now());
    if (g) { e.preventDefault(); this.emit(g); }             // 52.2, 52.7
  }
  private norm(e: PointerEvent): PathPoint {                 // Stage_Pixels -> Normalized_Stage_Coordinates (52.8)
    const r = this.stage.rect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, t: this.now() };
  }
}
```

The Runtime creates one `PointerFallback` per Stage, attaches the pointer listeners to `<inob-stage>` and the key listener to the Stage when it has focus, publishes every gesture on the `gesture` Bus_Channel, and keeps it enabled while the camera runs (52.4). When `getUserMedia` rejects with `NotAllowedError` or `NotFoundError`, the Runtime shows "No camera found. Use your mouse or keyboard." (52.3).

#### `src/vision/segmenter.ts` — `createSegmenter()` (Requirements 51.7, 93.12)

`@inob/adapters/vision` exports `createSegmenter()` for in-browser background removal of a user-supplied image (for example a photo the user picked). It wraps the `@mediapipe/tasks-vision` `InteractiveSegmenter` with the MagicTouch model, loads the WASM and model only from the `segmenter` asset group through `assetUrl` (93.7), and makes no other network call. The code uses the `segment(image, roi, callback)` API of the pinned `@mediapipe/tasks-vision` version ([InteractiveSegmenter API](https://ai.google.dev/edge/api/mediapipe/js/tasks-vision.interactivesegmenter)); the mask is copied inside the callback because MediaPipe frees it when the callback returns.

```ts
// src/vision/segmenter.ts
import { FilesetResolver, InteractiveSegmenter } from "@mediapipe/tasks-vision";
import { assetUrl } from "../assets/index.js";

export type SegmentImage = HTMLImageElement | HTMLCanvasElement | ImageBitmap | ImageData | OffscreenCanvas;
/** Row-major, one byte per pixel: 255 = selected object, 0 = background. */
export interface SegmentMask { width: number; height: number; mask: Uint8Array; }
export interface SegmentOptions {
  keypoint?: { x: number; y: number };   // normalized to the image, default center { x: 0.5, y: 0.5 }
  threshold?: number;                    // confidence cut-off, default 0.5
}
export interface Segmenter { segment(image: SegmentImage, opts?: SegmentOptions): Promise<SegmentMask>; close(): void; }

export async function createSegmenter(): Promise<Segmenter> {
  let seg: InteractiveSegmenter;
  try {
    const fileset = await FilesetResolver.forVisionTasks(assetUrl("segmenter.wasm-dir"));
    seg = await InteractiveSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: assetUrl("segmenter.magic-touch") },
      outputCategoryMask: false, outputConfidenceMasks: true,
    });
  } catch (e) {
    throw Object.assign(new Error(`segmenter assets failed to load: ${String(e)}`), { assetId: "segmenter.magic-touch" });
  }
  let closed = false;
  return {
    async segment(image, opts = {}) {
      if (closed) throw new Error("segmenter is closed");
      const kp = opts.keypoint ?? { x: 0.5, y: 0.5 };
      if (!(kp.x >= 0 && kp.x <= 1 && kp.y >= 0 && kp.y <= 1)) throw new RangeError("keypoint must be in [0, 1]");
      let out = null as SegmentMask | null;
      seg.segment(image, { keypoint: kp }, (r) => {           // masks are valid only inside the callback
        const m = r.confidenceMasks?.[0];
        if (m) out = toMask(m.getAsFloat32Array(), m.width, m.height, opts.threshold ?? 0.5);
      });
      if (!out) throw new Error("segmenter returned no mask");
      return out;
    },
    close() { if (!closed) { closed = true; seg.close(); } },   // idempotent
  };
}

// PURE: confidence values -> binary mask of the same size.
export function toMask(conf: Float32Array, width: number, height: number, threshold = 0.5): SegmentMask {
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) mask[i] = (conf[i] ?? 0) >= threshold ? 255 : 0;
  return { width, height, mask };
}
```

Apps apply the mask themselves, for example by drawing the photo to a canvas and setting alpha to `mask[i]`. The segmenter is separate from the `./look` path; the Boundary_Check rule that `src/look/**` may not import `./vision` stays unchanged.

### `./llm` — hand-written provider clients (Requirement 54), no AI SDK

```ts
// src/llm/provider-client.ts
export interface StreamArgs { model: string; maxTokens: number; temperature?: number; signal?: AbortSignal; }
export interface ProviderClient { stream(messages: { role: string; content: string }[], args: StreamArgs): AsyncIterable<string>; }

// src/llm/errors.ts
export type LlmErrorKind = "rate_limit" | "provider_error";
export class LlmError extends Error { constructor(public kind: LlmErrorKind, public status?: number, msg?: string) { super(msg ?? kind); } }
```

```ts
// src/llm/sse-parse.ts — pure, chunk-boundary safe SSE line reader (Requirement 54.6)
export class SseBuffer {
  private buf = "";
  push(chunk: string): string[] {
    this.buf += chunk;
    const events: string[] = [];
    let idx: number;
    // SSE events are separated by a blank line; data lines start with "data:"
    while ((idx = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, idx).replace(/\r$/, "");
      this.buf = this.buf.slice(idx + 1);
      if (line.startsWith("data:")) events.push(line.slice(5).trim());
      else if (line === "") { /* event boundary */ }
    }
    return events;
  }
}
```

```ts
// src/llm/openai-client.ts (Anthropic and Gemini follow the same shape)
import { LlmError } from "./errors.js";
import { SseBuffer } from "./sse-parse.js";

export function openAiClient(baseUrl: string, apiKey: string): ProviderClient {
  return {
    async *stream(messages, { model, maxTokens, temperature, signal }) {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST", signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature, stream: true }),
      });
      if (res.status === 429) throw new LlmError("rate_limit", 429);
      if (res.status >= 500 || !res.ok || !res.body) throw new LlmError("provider_error", res.status);
      const reader = res.body.getReader(); const dec = new TextDecoder(); const sse = new SseBuffer();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          for (const data of sse.push(dec.decode(value, { stream: true }))) {
            if (data === "[DONE]") return;
            try { const j = JSON.parse(data); const delta = j.choices?.[0]?.delta?.content; if (delta) yield delta as string; }
            catch { /* skip keep-alive / partial */ }
          }
        }
      } finally { reader.cancel().catch(() => {}); }   // close within 100ms of abort (Requirement 54.7)
    },
  };
}
```

The three clients share `ProviderClient`. Anthropic uses `/v1/messages` with `anthropic-version` header and `event: content_block_delta`; Gemini uses `streamGenerateContent?alt=sse` with `candidates[0].content.parts[0].text`. All three map HTTP 429 → `rate_limit`, HTTP 5xx / network / malformed SSE → `provider_error` (54.4, 54.5), and stop within 100 ms of `signal` abort (54.7). The SSE parser is tested for correctness across every byte-chunk split (54.6).

The Gemini client also accepts an optional image on the last user message: `geminiClient.stream(messages, { ..., image })` sends `contents[i].parts = [{ text }, { inlineData: { mimeType: "image/jpeg", data } }]` (Requirement 53.6). OpenAI-compatible and Anthropic clients reject an `image` argument with `provider_error`, which is why the Runtime and the Proxy require a Gemini Brain_Entry for look requests (53.9).

### `./look` — Gemini image input plugin, User_Images only (Requirements 53.1, 53.2, 53.5, 62.3)

```ts
// src/look/user-image.ts
declare const USER_IMAGE: unique symbol;
/** Branded: only the two factories below can create one. */
export interface UserImage { readonly [USER_IMAGE]: true; readonly blob: Blob; readonly source: "file" | "canvas"; }

export class CameraInputError extends Error {
  constructor() { super("camera input never leaves the browser; only user-chosen images can be sent"); }
}

const brand = (blob: Blob, source: UserImage["source"]) => Object.freeze({ blob, source }) as unknown as UserImage;
const minted = new WeakSet<object>();

// A file the user picked or dropped (53.1).
export function userImageFromFile(file: Blob): UserImage {
  rejectCamera(file);
  if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) throw new Error(`unsupported image type ${file.type || "unknown"}`);
  const u = brand(file, "file"); minted.add(u); return u;
}
// A canvas the user submitted with an explicit submit action: the click/submit event must be trusted (53.1).
export async function userImageFromCanvas(canvas: HTMLCanvasElement, submit: Event): Promise<UserImage> {
  if (!submit.isTrusted || !(submit.type === "click" || submit.type === "submit"))
    throw new Error("a canvas can be sent only after an explicit user submit action");
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error("empty canvas"))), "image/png"));
  const u = brand(blob, "canvas"); minted.add(u); return u;
}

// 53.2: reject every camera-shaped input with the same error.
export function rejectCamera(x: unknown): void {
  const g = globalThis as Record<string, unknown>;
  const isA = (name: string) => typeof g[name] === "function" && x instanceof (g[name] as new () => unknown);
  if (isA("MediaStream") || isA("MediaStreamTrack") || isA("HTMLVideoElement") || isA("VideoFrame") || isA("ImageCapture"))
    throw new CameraInputError();
  if (x && typeof x === "object" && "hands" in x && "ts" in x) throw new CameraInputError();   // HandFrame
  if (x && typeof x === "object" && "landmarks" in x) throw new CameraInputError();            // HandObservation
}
export function assertUserImage(x: unknown): UserImage {
  rejectCamera(x);
  if (!x || typeof x !== "object" || !minted.has(x)) throw new Error("look requests accept only UserImage values (userImageFromFile / userImageFromCanvas)");
  return x as UserImage;
}

// 53.5: re-encode as JPEG, at most 768 px wide. Drawing to a canvas drops every metadata block (EXIF, GPS, XMP).
export async function prepareUserImage(img: UserImage, maxW = 768, quality = 0.85): Promise<{ mime: "image/jpeg"; dataB64: string; width: number; height: number }> {
  const bmp = await createImageBitmap(img.blob, { imageOrientation: "from-image" });   // apply EXIF rotation, then drop it
  const scale = Math.min(1, maxW / bmp.width);
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
  const c = new OffscreenCanvas(w, h);
  c.getContext("2d")!.drawImage(bmp, 0, 0, w, h); bmp.close();
  const out = await c.convertToBlob({ type: "image/jpeg", quality });
  if (out.size > 1024 * 1024) return prepareUserImage(img, Math.round(maxW * 0.75), quality);   // stay under the 1 MB proxy cap (53.7)
  const bytes = new Uint8Array(await out.arrayBuffer());
  let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
  return { mime: "image/jpeg", dataB64: btoa(bin), width: w, height: h };
}
```

The Boundary_Check adds one rule for this subpath: `src/look/**` may not import `./vision` or reference `getUserMedia`, so camera code cannot reach the image path (62.3). Apps call `rt.look(objectId, userImageFromFile(file))` from an `<input type="file">` change handler, or `rt.look(id, await userImageFromCanvas(canvas, clickEvent))` from a "Show the monster" button.

### `./assets` — Runtime_Asset_List and `configureAssets` (Requirements 93.1, 93.2, 93.7, 93.8, 93.11, 93.12)

`runtime-assets.json` is the single source of truth. Versions are pinned to the exact installed versions when Phase 8 runs (`scripts/pin-runtime-assets.mjs` reads `package-lock.json` and rewrites the `version` fields); `remote` URLs pin a Hugging Face commit or a versioned path. Sizes are approximate. Shape:

```json
[
  { "id": "vision.wasm-dir", "group": "vision", "kind": "wasm",
    "source": { "type": "npm-copy", "package": "@mediapipe/tasks-vision", "files": ["wasm/vision_wasm_internal.js", "wasm/vision_wasm_internal.wasm", "wasm/vision_wasm_nosimd_internal.js", "wasm/vision_wasm_nosimd_internal.wasm"] },
    "version": "<exact @mediapipe/tasks-vision version>", "size": "~10 MB", "license": "Apache-2.0", "loader": "MediaPipeHands" },
  { "id": "vision.hand-landmarker", "group": "vision", "kind": "model",
    "source": { "type": "remote", "url": "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task" },
    "version": "float16/1", "size": "~7.5 MB", "license": "Apache-2.0", "loader": "MediaPipeHands" },
  { "id": "vision.image-segmenter", "group": "vision", "kind": "model",
    "source": { "type": "remote", "url": "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite" },
    "version": "float16/1", "size": "~0.3 MB", "license": "Apache-2.0", "loader": "MediaPipeSegmenter" },
  { "id": "segmenter.wasm-dir", "group": "segmenter", "kind": "wasm",
    "source": { "type": "npm-copy", "package": "@mediapipe/tasks-vision", "files": ["wasm/vision_wasm_internal.js", "wasm/vision_wasm_internal.wasm", "wasm/vision_wasm_nosimd_internal.js", "wasm/vision_wasm_nosimd_internal.wasm"] },
    "version": "<exact @mediapipe/tasks-vision version>", "size": "~10 MB", "license": "Apache-2.0", "loader": "createSegmenter" },
  { "id": "segmenter.magic-touch", "group": "segmenter", "kind": "model",
    "source": { "type": "remote", "url": "https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite" },
    "version": "float32/1", "size": "~6 MB", "license": "Apache-2.0", "loader": "createSegmenter" },
  { "id": "vad.silero", "group": "vad", "kind": "model",
    "source": { "type": "npm-copy", "package": "@ricky0123/vad-web", "files": ["dist/silero_vad_legacy.onnx", "dist/silero_vad_v5.onnx"] },
    "version": "<exact>", "size": "~4 MB", "license": "MIT", "loader": "Vad" },
  { "id": "vad.worklet", "group": "vad", "kind": "worklet",
    "source": { "type": "npm-copy", "package": "@ricky0123/vad-web", "files": ["dist/vad.worklet.bundle.min.js"] },
    "version": "<exact>", "size": "~10 KB", "license": "ISC", "loader": "Vad" },
  { "id": "ort.wasm", "group": "vad", "kind": "wasm",
    "source": { "type": "npm-copy", "package": "onnxruntime-web", "files": ["dist/ort-wasm-simd-threaded.wasm", "dist/ort-wasm-simd-threaded.mjs"] },
    "version": "<exact>", "size": "~11 MB", "license": "MIT", "loader": "Vad, LocalDecider, WhisperStt, KokoroTts" },
  { "id": "decider.minilm", "group": "decider", "kind": "model",
    "source": { "type": "remote", "url": "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/<commit>/" },
    "version": "<commit>", "size": "~23 MB", "license": "Apache-2.0", "loader": "LocalDecider" },
  { "id": "whisper.tiny-en", "group": "whisper", "kind": "model",
    "source": { "type": "remote", "url": "https://huggingface.co/Xenova/whisper-tiny.en/resolve/<commit>/" },
    "version": "<commit>", "size": "~40 MB", "license": "MIT", "loader": "WhisperStt" },
  { "id": "kokoro.model", "group": "kokoro", "kind": "model",
    "source": { "type": "remote", "url": "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/<commit>/" },
    "version": "<commit>", "size": "~90 MB", "license": "Apache-2.0", "loader": "KokoroTts" },
  { "id": "kokoro.voices", "group": "kokoro", "kind": "model",
    "source": { "type": "remote", "url": "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/<commit>/voices/" },
    "version": "<commit>", "size": "~0.5 MB per voice", "license": "Apache-2.0", "loader": "KokoroTts" },
  { "id": "decider.worker", "group": "decider", "kind": "worker",
    "source": { "type": "npm-copy", "package": "@inob/adapters", "files": ["dist/decider/embed-worker.js"] },
    "version": "<workspace>", "size": "~5 KB", "license": "MIT", "loader": "LocalDecider" }
]
```

```ts
// src/assets/index.ts
import RAW from "../../runtime-assets.json" with { type: "json" };

export type AssetGroup = "vision" | "segmenter" | "vad" | "decider" | "whisper" | "kokoro";   // 93.1
export interface RuntimeAsset {
  id: string; group: AssetGroup; kind: "wasm" | "worker" | "worklet" | "model";
  source: { type: "npm-copy"; package: string; files: string[] } | { type: "remote"; url: string };
  version: string; size: string; license: string; loader: string;
}
export const RUNTIME_ASSETS = RAW as RuntimeAsset[];
export interface AssetConfig { base: string; urls: Record<string, string>; }    // id -> URL (dir URLs end in "/")

let config: AssetConfig | null = null;
export function configureAssets(c: AssetConfig): void { config = c; }          // 93.7

// The ONLY way an adapter gets an asset URL (93.7). Throws for a group the build did not include.
export function assetUrl(id: string): string {
  const u = config?.urls[id];
  if (!u) throw Object.assign(new Error(`runtime asset "${id}" is not configured; add its group to inobAssets({ include })`), { assetId: id });
  return u;
}
// Default URLs for a build: npm-copy -> <base>inob-assets/<group>/ ; remote -> pinned URL ; overrides win.
export function defaultAssetConfig(base: string, include: AssetGroup[], overrides: Record<string, string> = {}): AssetConfig {
  const urls: Record<string, string> = {};
  for (const a of RUNTIME_ASSETS) {
    if (!include.includes(a.group)) continue;
    urls[a.id] = overrides[a.id] ?? (a.source.type === "remote" ? a.source.url : `${base}inob-assets/${a.group}/`);
  }
  return { base, urls };
}
```

Each adapter reads its URLs only from `assetUrl`: MediaPipe `FilesetResolver.forVisionTasks(assetUrl("vision.wasm-dir"))`; `createSegmenter()` `assetUrl("segmenter.wasm-dir")` and `assetUrl("segmenter.magic-touch")`, fetched only when the app calls `createSegmenter()` (93.8, 93.12). The `segmenter` group copies its own WASM files to `inob-assets/segmenter/`, so an app can include it without the `vision` group; VAD `MicVAD.new({ baseAssetPath: assetUrl("vad.worklet"), onnxWASMBasePath: assetUrl("ort.wasm") })`; Transformers.js `env.allowLocalModels = false; env.remoteHost/remotePathTemplate` derived from `assetUrl("decider.minilm")` and `env.backends.onnx.wasm.wasmPaths = assetUrl("ort.wasm")`; Kokoro the same. Remote model fetches start only when the feature is used: the Local_Decider after initial load (26.5), Whisper when the user enables it, Kokoro after the user confirms the download (48.2, 93.8). A README generator (`scripts/gen-assets-readme.mjs`) turns the JSON into the README table and the per-group CSP list (93.1, 93.11).

`src/assets/csp.ts` (pure, shared by the plugin and tests):

```ts
import { RUNTIME_ASSETS, type AssetGroup } from "./index.js";

export interface CspOptions { include: AssetGroup[]; proxyUrl?: string; overrides?: Record<string, string>; dev?: boolean; }

// Hosts that serve the Hugging Face "resolve" redirects; added whenever a huggingface.co asset is included.
const HF_REDIRECT_HOSTS = ["https://cdn-lfs.huggingface.co", "https://cdn-lfs-us-1.hf.co", "https://cas-bridge.xethub.hf.co"];

export function remoteOrigins(o: CspOptions): string[] {
  const set = new Set<string>();
  for (const a of RUNTIME_ASSETS) {
    if (!o.include.includes(a.group)) continue;
    const url = o.overrides?.[a.id] ?? (a.source.type === "remote" ? a.source.url : null);
    if (!url || url.startsWith("/")) continue;                // self-hosted override -> 'self'
    const origin = new URL(url).origin; set.add(origin);
    if (origin === "https://huggingface.co") HF_REDIRECT_HOSTS.forEach(h => set.add(h));
  }
  return [...set].sort();
}

export function buildCsp(o: CspOptions): string {
  const connect = ["'self'", ...(o.proxyUrl ? [new URL(o.proxyUrl).origin] : []), ...remoteOrigins(o), ...(o.dev ? ["ws:", "wss:"] : [])];
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",                    // 93.9
    "worker-src 'self' blob:",
    `connect-src ${[...new Set(connect)].join(" ")}`,          // self + proxy origin + included remote hosts
    "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",                        // shadow-DOM <style> elements
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
  ].join("; ");
}
```

This also satisfies Requirement 61.6: scripts only from the app origin, connections only to the app origin, the Proxy, and the listed model hosts.

### `./vite` — Asset_Plugin (Requirements 93.3–93.6, 93.9, 93.10)

```ts
// src/vite/index.ts — Node only; imported only from vite.config.* (2.12)
import { createRequire } from "node:module";
import { readFileSync, existsSync, createReadStream } from "node:fs";
import { dirname, join, basename, extname } from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
import { RUNTIME_ASSETS, defaultAssetConfig, type AssetGroup } from "../assets/index.js";
import { buildCsp, type CspOptions } from "../assets/csp.js";

// include: any of "vision" | "segmenter" | "vad" | "decider" | "whisper" | "kokoro" (AssetGroup, 93.1, 93.3)
export interface InobAssetsOptions { include: AssetGroup[]; proxyUrl?: string; overrides?: Record<string, string>; }

const VIRTUAL = "virtual:inob-assets", RESOLVED = "\0" + VIRTUAL;
const MIME: Record<string, string> = { ".wasm": "application/wasm", ".js": "text/javascript", ".mjs": "text/javascript", ".onnx": "application/octet-stream" };

interface CopyFile { group: AssetGroup; id: string; from: string; to: string; }   // to = "inob-assets/<group>/<file>"

export function inobAssets(opts: InobAssetsOptions): Plugin {
  let cfg: ResolvedConfig; let files: CopyFile[] = [];

  const collect = (root: string, warn: (m: string) => void, fail: (m: string) => never): CopyFile[] => {
    const req = createRequire(join(root, "package.json"));
    const out: CopyFile[] = [];
    for (const a of RUNTIME_ASSETS) {
      if (!opts.include.includes(a.group) || a.source.type !== "npm-copy" || opts.overrides?.[a.id]) continue;
      let pkgDir: string;
      try { pkgDir = dirname(req.resolve(`${a.source.package}/package.json`)); }
      catch { fail(`inob asset "${a.id}": package ${a.source.package} is not installed`); }
      const installed = JSON.parse(readFileSync(join(pkgDir!, "package.json"), "utf8")).version as string;
      if (!a.version.startsWith("<") && installed !== a.version)                       // 93.6
        warn(`inob assets: ${a.source.package} installed ${installed}, Runtime_Asset_List pins ${a.version}`);
      for (const f of a.source.files) {
        const from = join(pkgDir!, f);
        if (!existsSync(from)) fail(`inob asset "${a.id}": expected file ${from} is missing`);  // 93.5
        out.push({ group: a.group, id: a.id, from, to: `inob-assets/${a.group}/${basename(f)}` });
      }
    }
    return out;
  };

  return {
    name: "inob-assets",
    configResolved(c) { cfg = c; },
    buildStart() { files = collect(cfg.root, (m) => this.warn(m), (m) => this.error(m)); },
    resolveId(id) { return id === VIRTUAL ? RESOLVED : null; },
    load(id) {                                                                          // 93.7
      if (id !== RESOLVED) return null;
      return `export default ${JSON.stringify(defaultAssetConfig(cfg.base, opts.include, opts.overrides))};`;
    },
    generateBundle() {                                                                  // 93.4 build copy
      for (const f of files) this.emitFile({ type: "asset", fileName: f.to, source: readFileSync(f.from) });
    },
    configureServer(server) {                                                           // 93.4 dev serve
      const prefix = `${cfg.base}inob-assets/`;
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith(prefix)) return next();
        const rel = req.url.slice(cfg.base.length).split("?")[0];
        const f = files.find(x => x.to === rel);
        if (!f) return next();
        res.setHeader("Content-Type", MIME[extname(f.from)] ?? "application/octet-stream");
        createReadStream(f.from).pipe(res);
      });
    },
    transformIndexHtml(_html, ctx) {                                                    // 93.9 meta tag
      const csp = buildCsp({ ...opts, dev: Boolean(ctx.server) } as CspOptions);
      return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: csp }, injectTo: "head-prepend" }];
    },
  };
}

// 93.10: the same policy as a header value, e.g. for Amplify customHeaders.
export function cspHeader(opts: InobAssetsOptions): string { return buildCsp({ ...opts, dev: false }); }
```

App usage (`project-2/vite.config.ts` and `project-2/src/main.ts`):

```ts
// vite.config.ts
import { defineConfig } from "vite";
import { inobAssets } from "@inob/adapters/vite";
export default defineConfig({ plugins: [inobAssets({ include: ["vision", "vad", "decider"], proxyUrl: process.env.VITE_INOB_PUBLIC_PROXY_URL })] });

// main.ts
import assets from "virtual:inob-assets";
import { configureAssets } from "@inob/adapters/assets";
configureAssets(assets);
```

A `virtual:inob-assets` module is used instead of an inline `<script>`, because the policy's `script-src 'self'` forbids inline scripts. `@inob/adapters` ships `virtual-inob-assets.d.ts` so TypeScript knows the module. `amplify.yml` adds the `cspHeader(...)` output as a `customHeaders` entry generated at build time.

### `./decider` — local and Jev deciders (Requirements 26, 28)

- **LocalDecider** (Requirement 26): runs a sentence-embedding model (`Xenova/all-MiniLM-L6-v2`, quantized, ~23 MB) via `@huggingface/transformers` in a Web Worker (`embed-worker.ts`). Precomputes and caches embeddings for every label, choice example, yesno statement, and yesno example. `choice`: cosine similarity to each label's best example, softmax temperature 0.05, top label + probability as confidence. `yesno`: compares input to yes-side texts (statement counts as yes-side) and no-side texts, softmax of the two best. Starts its download after initial object models/sounds load (26.5), reports progress through the loading UI, and uses browser cache on later visits. While loading, the runtime answers with the `KeywordDecider` (26.6).
- **JevDecider** (Requirement 28): sends questions to the proxy `POST /decide`, which forwards to `POST https://api.typesafe.ai/v1/systemone`. `choice` → Jev `choice`; `yesno` → Jev `choice` with labels `["yes","no"]` (the design confirms the exact Jev mapping from the `@typesafe-ai/sdk` docs during build; `choice` over two labels is the safe default). On proxy error or missing key, the runtime falls back to Local/Keyword (28.4).

```ts
// src/decider/local-decider.ts (cosine + softmax core shown; model I/O via worker)
export function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i]! * b[i]!; na += a[i]! ** 2; nb += b[i]! ** 2; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}
export function softmax(scores: number[], temp = 0.05): number[] {
  const m = Math.max(...scores);
  const exps = scores.map(s => Math.exp((s - m) / temp));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map(e => e / sum);
}
```

`npm run bench:decider` (Requirement 28.5): runs ≥50 labeled inputs through Local and Jev deciders, writes median latency, p95 latency, and accuracy for each into the README table; marks Jev "not measured" when no key is present (Requirement 88.3).

## Components and interfaces: `@inob/proxy`

Node package. One shared `handler.ts` is used by both the Lambda entry point and the dev server (Requirement 57.6). `./client` is the only browser-facing module and imports no server code or Node built-ins (Requirement 2.8).

### `src/presets.ts` — provider preset table (Requirement 55)

```ts
export type Protocol = "openai" | "anthropic" | "gemini" | "gemini-openai";
export interface Preset { protocol: Protocol; baseUrl: string; local: boolean; }

export const PRESETS: Record<string, Preset> = {
  openai:        { protocol: "openai",        baseUrl: "https://api.openai.com/v1", local: false },
  gemini:        { protocol: "gemini",        baseUrl: "https://generativelanguage.googleapis.com/v1beta", local: false },
  "gemini-openai": { protocol: "gemini-openai", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", local: false },
  nvidia:        { protocol: "openai",        baseUrl: "https://integrate.api.nvidia.com/v1", local: false },
  groq:          { protocol: "openai",        baseUrl: "https://api.groq.com/openai/v1", local: false },
  openrouter:    { protocol: "openai",        baseUrl: "https://openrouter.ai/api/v1", local: false },
  anthropic:     { protocol: "anthropic",     baseUrl: "https://api.anthropic.com", local: false },
  ollama:        { protocol: "openai",        baseUrl: "http://localhost:11434/v1", local: true },
  lmstudio:      { protocol: "openai",        baseUrl: "http://localhost:1234/v1", local: true },
  llamacpp:      { protocol: "openai",        baseUrl: "http://localhost:8080/v1", local: true },
  koboldcpp:     { protocol: "openai",        baseUrl: "http://localhost:5001/v1", local: true },
  oobabooga:     { protocol: "openai",        baseUrl: "http://localhost:5000/v1", local: true },
};
```

Adding an OpenAI-compatible provider is one new table row and zero client code (Requirement 55.4).

### `src/keys.ts` — allow-list resolution (Requirement 60.3, 60.4)

```ts
export interface KeyStore { get(name: string): string | undefined; allowed(name: string): boolean; }

export function makeKeyStore(env: NodeJS.ProcessEnv): KeyStore {
  const allow = new Set((env.INOB_ALLOWED_KEY_NAMES ?? "").split(",").map(s => s.trim()).filter(Boolean));
  return {
    allowed: (name) => allow.has(name),
    get: (name) => (allow.has(name) ? env[name] : undefined),
  };
}
// Returns {reason} the stream `meta` event reports when a brain entry is skipped.
export function keyStatus(store: KeyStore, name?: string): "ok" | "key_not_allowed" | "key_missing" {
  if (!name) return "ok";
  if (!store.allowed(name)) return "key_not_allowed";
  return store.get(name) ? "ok" : "key_missing";
}
```

### `src/rate-limiter.ts` — store interface + in-memory store (Requirement 58.1–58.3)

```ts
export interface RateStore {
  incr(key: string, windowMs: number): Promise<number>;   // returns count in window
  incrDay(key: string): Promise<number>;                   // returns count this UTC day
}

export class MemoryRateStore implements RateStore {
  private m = new Map<string, { n: number; reset: number }>();
  private day = { key: "", n: 0 };
  async incr(key: string, windowMs: number) {
    const now = Date.now(); const e = this.m.get(key);
    if (!e || now > e.reset) { this.m.set(key, { n: 1, reset: now + windowMs }); return 1; }
    e.n++; return e.n;
  }
  async incrDay(_key: string) {
    const d = new Date().toISOString().slice(0, 10);
    if (this.day.key !== d) this.day = { key: d, n: 0 };
    return ++this.day.n;
  }
}

export async function checkLimits(store: RateStore, ip: string, env: NodeJS.ProcessEnv):
  Promise<{ ok: true } | { ok: false; kind: "rate_limit_ip" | "daily_cap" }> {
  const perMin = Number(env.INOB_RATE_PER_MIN ?? 20);
  const dailyCap = Number(env.INOB_DAILY_CAP ?? 3000);
  if (await store.incr(`ip:${ip}`, 60_000) > perMin) return { ok: false, kind: "rate_limit_ip" };
  if (await store.incrDay("global") > dailyCap) return { ok: false, kind: "daily_cap" };
  return { ok: true };
}
```

### `src/schema.ts` — request bodies (Requirement 57.2, 57.4)

```ts
import { z } from "zod";
export const LlmBody = z.object({
  objectId: z.string(),
  brain: z.array(z.object({ provider: z.string(), model: z.string(), key: z.string().optional(), base_url_env: z.string().optional(), temperature: z.number().optional() })).min(1),
  messages: z.array(z.object({ role: z.enum(["system", "user", "assistant"]), content: z.string() })).max(24),
  max_tokens: z.number().int().max(1024),
  // Requirement 53.6: User_Image only, re-encoded JPEG; size checked again in routeLlm (53.7).
  image: z.object({ mime: z.literal("image/jpeg"), dataB64: z.string().max(1_400_000) }).strict().optional(),
}).strict();
export const TtsBody = z.object({ provider: z.enum(["elevenlabs", "openai"]), key: z.string(), voiceId: z.string().optional(), text: z.string().max(600) }).strict();
export const DecideBody = z.object({ text: z.string(), questions: z.record(z.any()) }).strict();
```

### `src/brain-chain.ts` (Requirement 56)

```ts
import { PRESETS } from "./presets.js";
import { openAiClient, anthropicClient, geminiClient, LlmError } from "@inob/adapters/llm";
import type { KeyStore } from "./keys.js";

interface Entry { provider: string; model: string; key?: string; base_url_env?: string; temperature?: number; }
export type ChainEvent = { kind: "meta"; provider: string; model: string } | { kind: "delta"; text: string } | { kind: "error"; kind2: string } | { kind: "done" };

const cooldown = new Map<string, number>();   // provider:model -> until ts (Requirement 56.4)

export async function* runBrainChain(
  brain: Entry[], messages: { role: string; content: string }[], maxTokens: number,
  store: KeyStore, hosted: boolean, env: NodeJS.ProcessEnv, signal: AbortSignal,
): AsyncGenerator<ChainEvent> {
  let allRateLimited = true; let anySent = false;
  for (const e of brain) {
    const preset = PRESETS[e.provider];
    if (!preset) continue;
    if (hosted && preset.local) continue;                // Requirement 58.3 / 61.3
    const ckey = `${e.provider}:${e.model}`;
    if ((cooldown.get(ckey) ?? 0) > Date.now()) continue;
    const key = e.key ? store.get(e.key) : (preset.local ? "" : undefined);
    if (e.key && key === undefined) continue;            // key not allowed/missing -> skip (60.4)
    const baseUrl = e.base_url_env ? (env[e.base_url_env] ?? preset.baseUrl) : preset.baseUrl;
    const client = clientFor(preset.protocol, baseUrl, key ?? "");
    yield { kind: "meta", provider: e.provider, model: e.model };  // Requirement 56.6
    try {
      for await (const delta of client.stream(messages, { model: e.model, maxTokens, temperature: e.temperature, signal })) {
        anySent = true; allRateLimited = false; yield { kind: "delta", text: delta };
      }
      yield { kind: "done" }; return;                    // success
    } catch (err) {
      if (err instanceof LlmError && err.kind === "rate_limit") cooldown.set(ckey, Date.now() + 60_000);
      else allRateLimited = false;
      if (anySent) { yield { kind: "error", kind2: "provider_error" }; return; } // 56.3 no retry mid-stream
      // else try next entry (56.2)
    }
  }
  yield { kind: "error", kind2: allRateLimited ? "quota_exhausted" : "all_failed" }; // 56.5
}
```

### `src/handler.ts` — shared route handler (Requirement 57)

```ts
import { LlmBody, TtsBody, DecideBody } from "./schema.js";
import { makeKeyStore } from "./keys.js";
import { checkLimits, type RateStore } from "./rate-limiter.js";
import { corsHeaders, originAllowed } from "./cors.js";
import { runBrainChain } from "./brain-chain.js";

export interface ProxyRequest { method: string; path: string; headers: Record<string, string>; rawBody: Buffer; ip: string; }
export interface ProxyResponse { status: number; headers: Record<string, string>; body?: string; sse?: AsyncIterable<string>; }

export interface HandlerDeps { env: NodeJS.ProcessEnv; store: RateStore; hosted: boolean; }

export async function handleRequest(req: ProxyRequest, deps: HandlerDeps): Promise<ProxyResponse> {
  const { env } = deps;
  const origin = req.headers["origin"] ?? "";
  if (req.path === "/health" && req.method === "GET") return health(env, origin);     // Requirement 57.5
  if (!originAllowed(origin, env)) return json(403, { kind: "forbidden_origin" }, origin, env); // 58.4

  const hasImage = req.path === "/llm" && req.rawBody.length > 64 * 1024;
  const maxBody = req.path === "/llm" ? (1.5 * 1024 * 1024) : (64 * 1024);
  if (req.rawBody.length > maxBody) return json(413, { kind: "too_large" }, origin, env); // 58.5

  const limit = await checkLimits(deps.store, req.ip, env);
  if (!limit.ok) return json(429, { kind: limit.kind }, origin, env);                   // 58.1/58.2

  if (req.path === "/llm" && req.method === "POST") return routeLlm(req, deps, origin);
  if (req.path === "/tts" && req.method === "POST") return routeTts(req, deps, origin);
  if (req.path === "/decide" && req.method === "POST") return routeDecide(req, deps, origin);
  return json(404, { kind: "not_found" }, origin, env);
}

function health(env: NodeJS.ProcessEnv, origin: string): ProxyResponse {
  const store = makeKeyStore(env);
  const configured = (env.INOB_ALLOWED_KEY_NAMES ?? "").split(",").map(s => s.trim()).filter(n => store.get(n));
  return json(200, { ok: true, version: "0.1.0", providers_configured: configured.map(() => "configured") }, origin, env); // zero key values (57.5, 60.7)
}
```

`routeLlm` validates `LlmBody` (400 on failure), enforces the 24-message / 16000-char limits (413, Requirement 58.6), rejects >1 MB images (413, Requirement 53.7), rejects an `image` part unless the chosen Brain_Entry is a Gemini entry (400, Requirement 53.6, 53.9), builds the SSE stream from `runBrainChain` with event types `meta`/`delta`/`error`/`done` (57.3), and ends any single upstream request after 30 s (58.7). It logs route, status, provider, duration, and a truncated hashed IP, and writes zero message text, key values, or image data (58.8, 53.8, 60.7). Image bytes live only in the request's memory and are dropped when the response ends (53.8).

### `src/lambda.ts` — streaming Function URL entry (Requirement 64.1, 64.2)

```ts
import { handleRequest, type ProxyRequest } from "./handler.js";
import { MemoryRateStore } from "./rate-limiter.js";

declare const awslambda: {
  streamifyResponse(fn: (event: any, responseStream: any, context: any) => Promise<void>): any;
  HttpResponseStream: { from(stream: any, meta: { statusCode: number; headers: Record<string, string> }): any };
};

const store = new MemoryRateStore();

export const handler = awslambda.streamifyResponse(async (event, responseStream) => {
  const req: ProxyRequest = {
    method: event.requestContext.http.method,
    path: new URL(event.rawPath ?? "/", "http://x").pathname,
    headers: lower(event.headers ?? {}),
    rawBody: Buffer.from(event.body ?? "", event.isBase64Encoded ? "base64" : "utf8"),
    ip: event.requestContext.http.sourceIp ?? "0.0.0.0",
  };
  const res = await handleRequest(req, { env: process.env, store, hosted: process.env.INOB_HOSTED === "true" });
  const out = awslambda.HttpResponseStream.from(responseStream, { statusCode: res.status, headers: res.headers });
  if (res.sse) { for await (const chunk of res.sse) out.write(chunk); }
  else if (res.body) out.write(res.body);
  out.end();
});
```

### `src/dev-server.ts` — same handler, local Node http (Requirement 59)

```ts
import { createServer } from "node:http";
import { config as loadEnv } from "./env.js";   // tiny .env reader, no dependency on dotenv required
import { handleRequest } from "./handler.js";
import { MemoryRateStore } from "./rate-limiter.js";

export function startDevProxy() {
  const env = loadEnv(".env");                   // Requirement 59.2; missing file is fine (59.5)
  if (!Object.keys(env).some(k => k.endsWith("_KEY") || k.endsWith("KEY_1"))) console.log("[inob] no keys configured; serving local providers only");
  const store = new MemoryRateStore();
  const port = Number(env.INOB_PROXY_PORT ?? 8787);
  createServer(async (r, w) => {
    const chunks: Buffer[] = []; for await (const c of r) chunks.push(c as Buffer);
    const res = await handleRequest(
      { method: r.method ?? "GET", path: (r.url ?? "/").split("?")[0]!, headers: r.headers as any, rawBody: Buffer.concat(chunks), ip: r.socket.remoteAddress ?? "127.0.0.1" },
      { env: { ...process.env, ...env } as NodeJS.ProcessEnv, store, hosted: false },  // dev allows local providers (59.3)
    );
    w.writeHead(res.status, res.headers);
    if (res.sse) { for await (const chunk of res.sse) w.write(chunk); w.end(); }
    else w.end(res.body ?? "");
  }).listen(port, () => console.log(`[inob] dev proxy on :${port}`));
}
```

### `src/client.ts` — browser proxy client (Requirement 57.7) — no Node, no server imports

```ts
import { SseBuffer } from "@inob/adapters/llm";   // pure, browser-safe SSE reader

export type LlmChunk = { kind: "meta"; provider: string; model: string } | { kind: "delta"; delta: string } | { kind: "error"; error: string } | { kind: "done" };

export async function* streamLlm(proxyUrl: string, body: unknown, signal: AbortSignal): AsyncIterable<LlmChunk> {
  const res = await fetch(`${proxyUrl}/llm`, { method: "POST", signal, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok || !res.body) { yield { kind: "error", error: `HTTP ${res.status}` }; return; }
  const reader = res.body.getReader(); const dec = new TextDecoder(); const sse = new SseBuffer();
  let event = "delta";
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    for (const line of dec.decode(value, { stream: true }).split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) {
        const data = line.slice(5).trim();
        if (event === "meta") { const m = JSON.parse(data); yield { kind: "meta", provider: m.provider, model: m.model }; }
        else if (event === "delta") { const m = JSON.parse(data); yield { kind: "delta", delta: m.text ?? "" }; }
        else if (event === "error") { const m = JSON.parse(data); yield { kind: "error", error: m.kind ?? "error" }; }
        else if (event === "done") { yield { kind: "done" }; return; }
      }
    }
  }
}
export async function requestTts(proxyUrl: string, body: unknown): Promise<ArrayBuffer> { /* POST /tts -> audio bytes */ return new ArrayBuffer(0); }
export async function requestDecide(proxyUrl: string, body: unknown): Promise<unknown> { /* POST /decide */ return {}; }
```

## Components and interfaces: `@inob/scan`

Node tool. Reads models with `@gltf-transform/core` (no `three`, no browser, Requirement 13.1), writes deterministic manifests, builds `objects-index.json`, and runs cross-reference validation. Also ships the `inob-scan` and `inob-validate` bins.

### `src/hash.ts` and `src/manifest-write.ts` (Requirement 16.2)

```ts
// hash.ts
import { createHash } from "node:crypto";
export const sha256 = (buf: Buffer | Uint8Array) => createHash("sha256").update(buf).digest("hex");

// hash-web.ts — browser + Node 22 (globalThis.crypto.subtle), no Node built-in import (96.1, 96.8)
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
}

// manifest-core.ts (was manifest-write.ts; manifest-write.ts now re-exports it) — PURE, no Node imports.
// Canonical JSON: sorted keys, sorted lists, 2-space indent, trailing newline.
import type { Manifest } from "@inob/core";
export function serializeManifest(m: Manifest): string {
  const sorted = sortDeep({
    ...m,
    actions: [...m.actions].sort((a, b) => a.name.localeCompare(b.name)),
    expressions: [...m.expressions].sort(),
    parts: [...m.parts].sort((a, b) => a.name.localeCompare(b.name)),
    bones: [...m.bones].sort(),
    mouth: [...m.mouth].map(e => ({ ...e, meshes: [...e.meshes].sort() })).sort((a, b) => a.shape.localeCompare(b.shape)),
    sounds: [...m.sounds].sort(),
    warnings: [...m.warnings].sort(),
  });
  return JSON.stringify(sorted, null, 2) + "\n";
}
function sortDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v as object).sort().map(k => [k, sortDeep((v as any)[k])]));
  return v;
}
```

Because there are no timestamps and every list is sorted, identical inputs produce byte-identical `manifest.json` (Requirement 16.2) — the determinism property test writes twice and compares bytes.

### `src/scan-glb.ts` (Requirement 13)

```ts
import { WebIO, type Document } from "@gltf-transform/core";
import type { Manifest, ManifestAction, ManifestPart, ManifestMouth, MouthShape } from "@inob/core";

export async function scanGlb(bytes: Uint8Array): Promise<{ actions: ManifestAction[]; parts: ManifestPart[]; expressions: string[]; mouth: ManifestMouth[]; warnings: string[] }> {
  const io = new WebIO();
  const doc: Document = await io.readBinary(bytes);
  const root = doc.getRoot();
  const warnings: string[] = [];

  const seenAction = new Set<string>(); const actions: ManifestAction[] = [];
  for (const anim of root.listAnimations()) {
    const name = anim.getName();
    if (seenAction.has(name)) { warnings.push(`duplicate clip "${name}" ignored`); continue; } // 13.5
    seenAction.add(name);
    const dur = Math.max(0, ...anim.listSamplers().map(s => s.getInput()?.getMax([])?.[0] ?? 0));
    actions.push({ name, source: "clip", duration_ms: Math.round(dur * 1000) });
  }
  const seenPart = new Set<string>(); const parts: ManifestPart[] = [];
  for (const mesh of root.listMeshes()) {
    const name = mesh.getName(); if (name && !seenPart.has(name)) { seenPart.add(name); parts.push({ name, kind: "mesh" }); }
  }
  for (const node of root.listNodes()) {
    const name = node.getName();
    if (name && node.getMesh() && !seenPart.has(name)) { seenPart.add(name); parts.push({ name, kind: "node" }); }
  }
  const expressions = new Set<string>();
  const mouthMeshes: Record<MouthShape, Set<string>> = { aa: new Set(), ih: new Set(), ou: new Set() };
  for (const mesh of root.listMeshes()) {
    const names = (mesh.getExtras() as any)?.targetNames as string[] | undefined;    // 13.4
    names?.forEach(n => {
      expressions.add(n);
      if (n === "aa" || n === "ih" || n === "ou") mouthMeshes[n].add(meshPartName(root, mesh)); // 13.7
    });
  }
  const mouth: ManifestMouth[] = (["aa", "ih", "ou"] as const)
    .filter(s => mouthMeshes[s].size > 0)
    .map(s => ({ shape: s, meshes: [...mouthMeshes[s]].sort() }));
  return { actions, parts, expressions: [...expressions], mouth, warnings };
}

// The name the GLB_Renderer finds at runtime: the node that holds the mesh if named, else the mesh name.
// GLTFLoader names a single-primitive mesh object after its node, so the node name is what three.js sees.
function meshPartName(root: ReturnType<Document["getRoot"]>, mesh: ReturnType<ReturnType<Document["getRoot"]>["listMeshes"]>[number]): string {
  const node = root.listNodes().find(n => n.getMesh() === mesh);
  return node?.getName() || mesh.getName();
}
```

`scan-vrm.ts` writes `mouth` as `{ shape, meshes: [] }` for each of `aa`/`ih`/`ou` present as a VRM expression (14.4). `scan-sprite.ts` writes `{ shape: "open", meshes: [], action: "mouth_open" | "talk" }` (15.3).

#### `src/sprite-core.ts` — pure sprite scanning shared by Node and browser (Requirements 15, 96.1, 96.3)

```ts
import type { ManifestAction, ManifestMouth } from "@inob/core";

export const UNSUPPORTED_SPRITE = "only Aseprite JSON and TexturePacker JSON are supported";   // 15.4 text
const TP_RE = /^(.+?)[_-]?(\d+)(\.\w+)?$/;

export interface SpriteScan { actions: ManifestAction[]; mouth: ManifestMouth[]; image: string; warnings: string[]; }

export function scanSpriteJson(json: unknown): SpriteScan {
  const j = json as { frames?: unknown; meta?: { image?: string; frameTags?: { name: string; from: number; to: number; direction?: string }[] } };
  if (!j || typeof j !== "object" || !j.frames || !j.meta || typeof j.meta.image !== "string") throw new Error(UNSUPPORTED_SPRITE);
  const frames = Array.isArray(j.frames)
    ? (j.frames as { filename: string; duration?: number }[])
    : Object.entries(j.frames as Record<string, { duration?: number }>).map(([filename, f]) => ({ filename, ...f }));
  const durations = frames.map(f => f.duration ?? 100);
  const actions: ManifestAction[] = [];
  if (Array.isArray(j.meta.frameTags) && j.meta.frameTags.length) {               // Aseprite (15.1)
    for (const t of j.meta.frameTags) {
      const dur = durations.slice(t.from, t.to + 1).reduce((a, b) => a + b, 0);
      actions.push({ name: t.name, source: "sprite-tag", from: t.from, to: t.to,
        direction: (t.direction ?? "forward") as "forward" | "reverse" | "pingpong", duration_ms: dur });
    }
  } else {                                                                         // TexturePacker (15.2)
    const groups = new Map<string, { n: number; i: number }[]>();
    frames.forEach((f, i) => { const m = TP_RE.exec(f.filename); if (m) {
      const g = groups.get(m[1]!) ?? []; g.push({ n: Number(m[2]), i }); groups.set(m[1]!, g); } });
    if (groups.size === 0) throw new Error(UNSUPPORTED_SPRITE);
    for (const [name, g] of groups) {
      g.sort((a, b) => a.n - b.n);
      actions.push({ name, source: "sprite-tag", from: g[0]!.i, to: g[g.length - 1]!.i, direction: "forward",
        duration_ms: g.reduce((a, x) => a + durations[x.i]!, 0) });
    }
  }
  const mouthAct = actions.find(a => a.name === "mouth_open") ?? actions.find(a => a.name === "talk");
  const mouth: ManifestMouth[] = mouthAct ? [{ shape: "open", meshes: [], action: mouthAct.name }] : [];
  return { actions, mouth, image: j.meta.image, warnings: [] };
}
```

`scan-sprite.ts` (Node) becomes: read the JSON and image with `node:fs`, error if `meta.image` is missing on disk (15.5), call `scanSpriteJson`, hash with `sha256`, then `buildManifest`. `buildManifest(objectId, modelType, scan, hashes, config)` in `manifest-core.ts` adds procedural actions (17) and fills every Manifest field; Node and browser call the same function.

#### `src/browser.ts` — `@inob/scan/browser` (Requirement 96)

```ts
// No Node built-ins anywhere in this import graph (2.11, 96.8): only manifest-core, sprite-core, checks, hash-web, @inob/core.
import { parseObjectYaml, type Manifest, type ObjectConfig } from "@inob/core";
import { scanSpriteJson } from "./sprite-core.js";
import { buildManifest, serializeManifest } from "./manifest-core.js";
import { runChecks, type FileEntry } from "./checks.js";
import { sha256Hex } from "./hash-web.js";
import type { Finding } from "./findings.js";

export { serializeManifest };                                                       // 96.2

export async function scanSpriteSheet(json: string | object, imageBytes: Uint8Array,
    o: { objectId: string; config?: ObjectConfig; jsonPath?: string }): Promise<Manifest> {
  const text = typeof json === "string" ? json : JSON.stringify(json);
  const parsed = typeof json === "string" ? JSON.parse(json) : json;
  const scan = scanSpriteJson(parsed);                                              // throws UNSUPPORTED_SPRITE (96.7)
  const enc = new TextEncoder();
  const hashes: Record<string, string> = {
    [o.jsonPath ?? "model.json"]: await sha256Hex(enc.encode(text)),
    [scan.image]: await sha256Hex(imageBytes),                                       // 96.1 Web Crypto
  };
  return buildManifest(o.objectId, "sprite", scan, hashes, o.config);
}

// 96.4–96.6: same check module as the Asset_Validator, findings in the --json format (19.6).
export function validateObject(config: ObjectConfig | string, manifest: Manifest, fileList: FileEntry[]): Finding[] {
  if (typeof config === "string") {
    const r = parseObjectYaml(config);
    if (!r.ok) return r.errors.map(e => ({ severity: "error", file: "object.yaml", line: e.line ?? 0, column: e.column ?? 0, path: e.path, code: e.code, message: e.message }));
    config = r.value;
  }
  return runChecks(config, manifest, fileList);
}
```

The Node scanner must hash the sprite JSON from the same bytes as the browser for Property 40 to hold: `scan-sprite.ts` hashes the file bytes, and the property test passes the browser the same text (UTF-8) it wrote to the temp file. Both build the Manifest with `buildManifest` and serialize with `serializeManifest`, so the bytes are identical by construction; the property test checks it.

#### `src/checks.ts` — shared check module (Requirements 96.5, 96.6)

```ts
import type { ObjectConfig, Manifest } from "@inob/core";
import type { Finding } from "./findings.js";

export interface FileEntry { path: string; size: number; }

// Pure. Runs 4.6, 7.7, 9.4–9.6, 18.3–18.10, 19.1–19.3 and the gap-closure checks (11.10, 11.15, state refs).
export function runChecks(cfg: ObjectConfig, man: Manifest, files: FileEntry[]): Finding[] {
  const f: Finding[] = [];
  checkModelAndFiles(cfg, man, files, f);       // 4.6 referenced files exist, 7.7 voice ref files
  checkBarksSounds(cfg, f);                     // 9.4–9.6
  checkActionRefs(cfg, man, f);                 // 18.3, 18.4
  checkFaceAndPartRefs(cfg, man, f);            // 18.5, 18.6
  checkGuardsAndOps(cfg, f);                    // 18.7–18.9, incl. by: event.<field> on non-number (E_OP_TYPE)
  checkDefaultReply(cfg, f);                    // 18.10
  checkSecrets(cfg, f);                         // 19.1
  checkSizes(files, f);                         // 19.2 (> 95 MB error), 19.3 (> 25 MB warning)
  checkGapClosure(cfg, f);                      // W_CLAIM_EVENT (11.10), E_RESERVED_AFTER (11.15), E_STATE_REF
  return f.sort((a, b) => a.path.localeCompare(b.path) || a.code.localeCompare(b.code));
}

function checkGapClosure(cfg: ObjectConfig, f: Finding[]): void {
  const at = (path: string, code: string, severity: "error" | "warning", message: string) =>
    f.push({ severity, file: "object.yaml", line: 0, column: 0, path, code, message });
  if (cfg.on && "after" in cfg.on) at("on.after", "E_RESERVED_AFTER", "error", "`after` is reserved for Delayed_Entries"); // 11.15
  for (const [ev, h] of Object.entries(cfg.on ?? {})) {
    (Array.isArray(h) ? h : [h]).forEach((e, i) => {
      if (e.claim && ev !== "text" && ev !== "voice")
        at(`on.${ev}[${i}].claim`, "W_CLAIM_EVENT", "warning", `claim only applies to on.text and on.voice handlers`); // 11.10
      for (const em of e.emit ?? []) if (typeof em === "object")
        for (const [k, v] of Object.entries(em.payload ?? {}))
          if (typeof v === "string" && v.startsWith("state.") && !(v.slice(6) in (cfg.state ?? {})))
            at(`on.${ev}[${i}].emit.${em.name}.${k}`, "E_STATE_REF", "error", `${v} is not a declared state var`);
    });
  }
}
```

`validate.ts` (Node) now: walks folders, parses YAML (line/column), runs `--check` hashing and `ASSETS-LICENSE.md` (19.4) and symlink/`..` checks (5.9, 61.4), builds `FileEntry[]` from `fs.stat`, then calls `runChecks` and maps `line: 0` findings to their YAML line/column with `locatePath`. Because both entry points call `runChecks`, `validateObject` and the CLI return equal findings for equal inputs (96.6); `checks.test.ts` asserts this on every fixture folder. `findings.ts` adds the codes `W_CLAIM_EVENT`, `E_RESERVED_AFTER`, `E_STATE_REF`.

`scan-vrm.ts` adds the `VRMC_vrm` (VRM 1.0) and `VRM` (VRM 0.x) extensions: it lists preset + custom expressions (mapping 0.x names to 1.0), lists humanoid bone names, records which of `aa`/`ih`/`ou` exist for lip sync, and reads `.vrma` files from `animations/` as `source: vrma` actions (Requirement 14). A VRM with neither extension is scanned as GLB with a warning (14.6). It lists Parts with the same mesh/node rules as `scan-glb.ts` (it calls the same Part loop), so VRM Objects can use `ai.parts`, `play.part`, and `part_click` (14.7).

`scan-sprite.ts` handles Aseprite `meta.frameTags` (`source: sprite-tag`, with `from`/`to`/`direction`/`duration_ms`) and TexturePacker frame grouping by the regex `^(.+?)[_-]?(\d+)(\.\w+)?$`, sorting frames by number (Requirement 15). It records a `mouth_open`/`talk` action as the lip-sync source and errors on a non-matching format or a missing `meta.image` (15.4, 15.5).

### `src/procedural.ts` (Requirement 17)

```ts
import type { Manifest, ManifestAction } from "@inob/core";
const PROC: ManifestAction[] = [
  { name: "lunge", source: "procedural", duration_ms: 400 },
  { name: "shake", source: "procedural", duration_ms: 350 },
  { name: "hop", source: "procedural", duration_ms: 450 },
  { name: "spin", source: "procedural", duration_ms: 600 },
  { name: "squash", source: "procedural", duration_ms: 300 },
  { name: "idle-bob", source: "procedural", duration_ms: 2000, loop: true },
];
export function addProcedural(actions: ManifestAction[], force: boolean): ManifestAction[] {
  const hasReal = actions.some(a => a.source !== "procedural");
  if (hasReal && !force) return actions;                 // 17.1 only when no real actions
  const existing = new Set(actions.map(a => a.name));
  return [...actions, ...PROC.filter(p => !existing.has(p.name))];  // 17.3 clip wins on name clash
}
```

### `src/validate.ts` and `src/findings.ts` (Requirements 18, 19)

`findings.ts` defines stable codes and the output line format `<severity> <file>:<line>:<column> <field path> <message>` (Requirement 19.5), plus a `--json` array form (19.6).

```ts
// findings.ts
export type Severity = "error" | "warning";
export interface Finding { severity: Severity; file: string; line: number; column: number; path: string; code: string; message: string; }
export const CODES = {
  BAD_MODEL_EXT: "E_MODEL_EXT",       // Requirement 4.8
  OUTSIDE_FOLDER: "E_PATH_ESCAPE",    // 5.9 / 61.4
  MISSING_ACTION: "E_ACTION_REF",     // 18.3
  BAD_ALIAS: "E_ALIAS_REF",           // 18.4
  MISSING_FACE: "E_FACE_REF",         // 18.5
  MISSING_PART: "E_PART_REF",         // 18.6
  BAD_GUARD: "E_GUARD",               // 18.7
  BAD_OP: "E_OP_TYPE",                // 18.8
  MISSING_BARK: "E_BARK_REF",         // 9.5
  MISSING_SOUND: "E_SOUND_REF",       // 9.6
  LEAKED_KEY: "E_KEY_LEAK",           // 19.1
  TOO_BIG: "E_FILE_TOO_BIG",          // 19.2
  ENUM_LITERAL: "W_ENUM_LITERAL",     // 18.9
  NO_DEFAULT: "W_NO_DEFAULT",         // 18.10
  BIG_FILE: "W_FILE_BIG",             // 19.3
  UNLICENSED: "W_UNLICENSED",         // 19.4
  JEV_WARN: "W_JEV",                  // 8.6
} as const;
export function formatLine(f: Finding): string { return `${f.severity} ${f.file}:${f.line}:${f.column} ${f.path} ${f.message}`; }
```

`validate.ts` orchestration per object folder (Requirement 18.2):

1. Parse `object.yaml` with the Core schema (line/column errors flow through).
2. Run the scanner in `--check` mode (compare stored `source_hashes` to current files; report missing/stale manifest, Requirement 16.4). `--fix-manifests` regenerates stale manifests first (19.8).
3. Cross-reference every name in `ai.actions`, `ai.default_action`, `idle_action`, `play.action`, reply `action` against manifest actions + alias keys (18.3); every `alias` value against manifest actions (18.4); `ai.expressions`/`play.face`/reply `face` against manifest expressions (18.5); `ai.parts`/`play.part` against manifest parts (18.6).
4. For every guard string, parse with the Guard_Parser and report syntax errors; check `decide.<question>` identifiers exist; report a bare-word literal compared to a `number`/`boolean` state var as an error, and a bare word compared to an `enum` not in its `values` as a warning (18.7, 18.9).
5. Report ops that do not fit their state var type (e.g. `inc` on an enum, `set` enum to a value outside `values`) (18.8).
6. Report a warning for any object with no `{ default: true }` reply and no `barks.idle` (18.10).
7. Security: scan every string value for secret patterns (`sk-`, `sk-ant-`, `AIza`, `nvapi-`, `gsk_`, `xi-`, `hf_`, or 32+ random-looking base64/hex in a `key` field) → error (19.1). Files > 95 MB → error (19.2); > 25 MB → warning (19.3); model/sound not listed in `ASSETS-LICENSE.md` → warning (19.4).
8. All file paths resolved inside the object folder; any `..`/symlink escape → error (5.9, 61.4).

Exit code 1 on any error, 0 otherwise (Requirement 19.7). `inob-validate` (the `validate:assets` CLI) finds every object folder in the repo (template, project-1, project-2) and validates each (Requirement 18.1).

### `src/index-write.ts` (Requirement 73.1)

```ts
export interface IndexEntry { id: string; folder: string; name: string; tags: string[]; model_type: string; }
export function serializeIndex(entries: IndexEntry[]): string {
  const sorted = [...entries].sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify(sorted, null, 2) + "\n";   // deterministic
}
```

### Bins

```ts
// bin-scan.ts
#!/usr/bin/env node
import { scanTree } from "./index.js";
const root = process.argv[2] ?? ".";
const check = process.argv.includes("--check");
await scanTree(root, { check });

// bin-validate.ts
#!/usr/bin/env node
import { validateTree } from "./validate.js";
const root = process.argv[2] ?? ".";
const json = process.argv.includes("--json");
const fix = process.argv.includes("--fix-manifests");
const { errors } = await validateTree(root, { json, fix });
process.exit(errors > 0 ? 1 : 0);
```

## Components and interfaces: `@inob/vrm-inspector-mcp`

Local stdio MCP server using `@modelcontextprotocol/sdk`. Reuses `@inob/scan` and `@inob/core` with zero copied scanning/validation logic (Requirement 66.2).

### `src/safe-path.ts` (Requirement 67)

```ts
import { resolve, relative, isAbsolute } from "node:path";
import { realpathSync } from "node:fs";
export function confine(root: string, p: string): string {
  const base = realpathSync(resolve(root));
  const target = realpathSync(resolve(base, p));        // resolves symlinks (67.2 / 61.4)
  const rel = relative(base, target);
  if (rel.startsWith("..") || isAbsolute(rel)) throw new Error(`path escapes allowed root ${base}`);
  return target;
}
```

### `src/server.ts` and `src/tools.ts` (Requirement 66.3–66.6)

```ts
// server.ts
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "./tools.js";
const root = process.env.INOB_ROOT ?? process.cwd();     // Requirement 67.1
const server = new Server({ name: "vrm-inspector", version: "0.1.0" }, { capabilities: { tools: {} } });
registerTools(server, root);
await server.connect(new StdioServerTransport());
```

Tools (Requirement 66.3): `list_objects(root)`, `inspect_model(path)` (returns manifest content, writes nothing — 66.4), `scan_object(folder)` (writes `manifest.json`, returns it — 66.5), `validate_object(folder)` (returns Asset_Validator findings as JSON — 66.6), `list_actions(folder)`, `list_expressions(folder)`, `list_parts(folder)`, and a convenience `suggest_object_yaml(folder)` that fills `ai.actions`/`ai.expressions`/`ai.parts` from the manifest. Every path goes through `confine()`; a path outside the root returns a tool error naming the root (67.2). The server writes only `manifest.json` files (67.3), rejects models larger than 200 MB (67.4), and makes zero network calls (67.5).

## Kiro configuration (verbatim content)

### `.kiro/steering/boundaries.md` (Requirement 80.1, 80.2)

```markdown
---
inclusion: always
---

# inob boundaries

These rules apply to all code in this repository. Agents must follow them.

- The skeleton under `/skeleton` never imports from `/project-1` or `/project-2`.
- Projects import skeleton code only through public package names and `exports` subpaths. No relative paths into `/skeleton`, no deep imports.
- Every AI-chosen action, expression, part, and event is checked against the object's `manifest.json` before it runs. Invalid tags become the default idle action.
- The Rules_Engine (`@inob/core`) is the only code that changes object state. User text and LLM text cannot change state directly; the AI may only suggest events listed in `ai.events`.
- API keys never reach the browser bundle. `object.yaml` holds environment variable NAMES only. The Proxy reads key values server-side from `INOB_ALLOWED_KEY_NAMES`.
- `@inob/core` imports no browser globals, no DOM types, no `three`, and no `pixi.js`.
- No code is copied from ChatVRM, Amica, or similar projects. Standard npm packages are fine.
- Run `npm run check:boundaries` before committing.
```

### `.kiro/steering/object-yaml.md` (Requirement 80.3, 80.4)

```markdown
---
inclusion: fileMatch
fileMatchPattern: "**/object.yaml"
---

# Writing object.yaml

One folder is one object. `object.yaml` holds identity, persona, brain, voice, decide, replies, and rules.

## Fields
(name, id, model, persona, tags, idle_action, alias, procedural, brain, ai, voice, decider,
decide, replies, barks, sounds, state, timers, on, when, fanout — see the full field table and rules
in `.kiro/specs/inob-skeleton/requirements.md` Requirements 5–11.)

## Ops (only these)
- `{ set: var, to: value }`  `{ inc: var, by?: n | event.<field> }`  `{ dec: var, by?: n | event.<field> }`
- `{ add: var, value: v }`   `{ remove: var, value: v }`  `{ toggle: var }`
Numeric state is clamped to [min, max] after every write.

## Handler extras
- `claim: true` (on.text / on.voice only): the rules answered; no Tier 1/Tier 3 reply.
- `after_ms: 50..600000` makes a Delayed_Entry; `restart: true` restarts a pending delay; `cancel_if: "<guard>"` skips it.
- `emit: [name, { name, payload: { field: 1 | "text" | true | state.<var> | event.<field> } }]` (no `source_id`, `depth`).
- `timers.<t>.by_state: { var, every_ms: { <value>: ms | 0 } }` (0 stops the timer). Top-level `fanout: { skip: [timer.*] }`.
- Never write a handler for `after`; it is reserved.

## Guard grammar
`and or not in == != < <= > >= ( ) [ ]`, number/string/boolean literals, identifiers.
Identifiers resolve as: state var (or explicit `state.<var>`), then `decide.<question>`, then `event.<field>`, else a string literal.
No function calls, no arithmetic in guards.

## Evaluation order (per event)
1. Matching `on.<event>` handlers run top to bottom; ops applied and clamped.
2. `when` guards run top to bottom; each fired guard's ops are applied and clamped before the next guard.
3. Guards are edge-triggered (fire on false→true) unless `repeat: true`.

## Example that passes validation
```yaml
name: Grub the Goblin
model: model.glb
persona: A cowardly, sarcastic goblin. Short lines.
tags: [monster, goblin]
ai: { mode: fallback, actions: [Taunt, Hit, Roar, Death], expressions: [happy, angry] }
brain:
  - { provider: gemini, model: gemini-1.5-flash-8b, key: GEMINI_KEY_1 }
state:
  hp: { type: number, min: 0, max: 100, start: 100 }
  phase: { type: enum, values: [calm, angry, dead], start: calm }
barks: { hurt: ["Gah!", "You'll pay!"], idle: ["..."] }
sounds: { hit: sounds/hit.ogg }
on:
  slash:
    do: [ { dec: hp, by: 10 } ]
    play: { action: Hit, sound: hit, bark: hurt }
when:
  - if: "hp <= 0"
    do: [ { set: phase, to: dead } ]
    play: { action: Death }
```
Always run `npm run validate:assets` after editing.
```

### `.kiro/steering/testing.md`

```markdown
---
inclusion: fileMatch
fileMatchPattern: "**/*.test.ts"
---

# inob testing rules

- Use vitest. Run once with `vitest run` (no watch mode).
- Property tests use fast-check with at least 200 runs. Tag each property test at the top:
  `// Feature: inob-skeleton, Property <p>: <title> | Validates: Requirements <n>.<m>`
- No network in tests. Mock `fetch` for provider clients and the proxy.
- Core tests never import browser globals, `three`, or `pixi.js`.
- Prefer one property test over many example tests for universal behavior; keep example tests for
  specific scenarios, edge cases, and integration points.
```

### `.kiro/hooks/validate-object-yaml.json` (Requirement 81.1)

```json
{
  "version": "v1",
  "hooks": [
    {
      "name": "Validate object.yaml on save",
      "trigger": "PostFileSave",
      "matcher": "object\\.yaml$",
      "action": { "type": "command", "command": "npm run validate:assets" }
    }
  ]
}
```

### `.kiro/hooks/test-core.json` (Requirement 81.2)

```json
{
  "version": "v1",
  "hooks": [
    {
      "name": "Run core tests on core change",
      "trigger": "PostFileSave",
      "matcher": "skeleton/packages/inob-core/.*",
      "action": { "type": "command", "command": "npx vitest run --project inob-core" }
    }
  ]
}
```

Both hooks run non-watch commands (Requirement 81.3). The README "Kiro features used" section links each hook file (81.4).

### `.kiro/settings/mcp.json` (Requirement 82)

```json
{
  "mcpServers": {
    "vrm-inspector": {
      "command": "node",
      "args": ["skeleton/tools/vrm-inspector-mcp/dist/server.js"],
      "env": { "INOB_ROOT": "${workspaceFolder}" },
      "disabled": false,
      "autoApprove": ["list_objects", "inspect_model", "list_actions", "list_expressions", "list_parts"]
    }
  }
}
```

`INOB_ROOT` is set to the repository root (82.2) and the file contains zero key values (82.3).

## Kiro Power: `skeleton/powers/inob`

### `plugin.json` (Requirement 68.1, 68.2)

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
  "name": "inob",
  "version": "0.1.0",
  "description": "Create and wire intelligent objects (VRM/GLB/sprite AI characters) for the inob skeleton.",
  "keywords": ["inob", "vrm", "glb", "object.yaml", "persona", "intelligent object"],
  "author": "inob",
  "license": "MIT",
  "mcp": "./mcp.json",
  "skills": [
    "./skills/new-object/SKILL.md",
    "./skills/wire-brain/SKILL.md",
    "./skills/add-voice/SKILL.md",
    "./skills/draw-to-3d/SKILL.md",
    "./skills/blender-organs/SKILL.md",
    "./skills/blender-export/SKILL.md"
  ]
}
```

### `mcp.json` (Requirement 68.3)

```json
{
  "mcpServers": {
    "vrm-inspector": {
      "command": "node",
      "args": ["${repositoryRoot}/skeleton/tools/vrm-inspector-mcp/dist/server.js"],
      "env": { "INOB_ROOT": "${repositoryRoot}" }
    }
  }
}
```

The Power is optional: the skeleton and both projects build and run with it absent (Requirement 68.6). A test validates `plugin.json` against a locally stored copy of the schema (68.5).

### `skills/new-object/SKILL.md` (Requirement 69.1, 69.4)

```markdown
# Skill: new-object

Create a new inob object that passes validation.

## Steps
1. Ask the user for a name (kebab id) and the model file path (.glb, .vrm, or sprite .json).
2. Run: `npm run new:object -- <name> --dir <objects-dir>`.
3. Copy the user's model into the new folder as `model.<ext>` and update `model:` in object.yaml.
4. Call the MCP tool `inspect_model` on the model to read real actions, expressions, and parts.
5. Fill `ai.actions`, `ai.expressions`, and `ai.parts` using ONLY names from the manifest.
6. Write a short persona and at least one `replies` entry with `when: { default: true }`.
7. Call `validate_object` on the folder. Fix every error. Repeat until zero errors.
8. Verify: run `npm run validate:assets`.

## Rules
- Never invent action/expression/part names. Use the manifest.
- object.yaml holds env var names only, never key values.
```

### `skills/wire-brain/SKILL.md` (Requirement 69.2, 69.3)

```markdown
# Skill: wire-brain

Give an object an LLM brain with a safe key setup.

## Steps
1. Pick a provider from the presets (gemini, nvidia, groq, openrouter, openai, anthropic, or a local one).
2. Choose a Key_Name (UPPER_SNAKE_CASE), e.g. `GEMINI_KEY_1`.
3. Write the `brain` block in object.yaml using the Key_Name only:
   `brain: [ { provider: gemini, model: gemini-1.5-flash-8b, key: GEMINI_KEY_1 } ]`
4. Add the Key_Name to `.env.example` (empty value) and to `INOB_ALLOWED_KEY_NAMES`.
5. Tell the user to put the real key value in `.env` (never in any committed file).
6. Verify: run `npm run validate:assets`.

## Rules
- Write zero key VALUES into any file other than `.env`.
- Set `ai.mode` to `fallback` so Tier 1/Tier 2 still work when the key is missing.
```

### `skills/add-voice/SKILL.md` (Requirement 70.1, 70.2, 70.5, 70.6)

```markdown
# Skill: add-voice

Add a voice that fits the user's hardware.

## Steps
1. Check the user's GPU and VRAM first:
   - Windows: `wmic path win32_VideoController get name,AdapterRAM`
   - macOS: `system_profiler SPDisplaysDataType`
   - Linux: `lspci | grep -i vga` and `nvidia-smi` if present
2. Offer options:
   - Cloud: ElevenLabs (needs `ELEVEN_KEY`) — set `voice: { provider: elevenlabs, key: ELEVEN_KEY, voice_id: <id> }`.
   - Local: GPT-SoVITS — follow `skeleton/recipes/gpt-sovits-server.md`, then set `voice.url_env`.
   - Free in-browser: `voice: { provider: kokoro }` (user confirms ~100 MB download in Settings).
   - Free default: Web Speech preset, e.g. `voice: { provider: webspeech, fallback: { preset: old } }`.
3. For any download larger than 500 MB, ask the user first and state the size.
4. Use only official sources with pinned versions.

## Rules
- Only the user's OWN voice, or a voice with written permission or a license, may be used as GPT-SoVITS reference audio.
```

### `skills/draw-to-3d/SKILL.md` (Requirement 70.3)

```markdown
# Skill: draw-to-3d

Turn a drawing or photo into an object.

## Routes (offer all three; check each output's license terms)
1. Cloud image-to-3D: Meshy or Tripo API -> download GLB -> `inspect_model` -> fill object.yaml.
2. Local image-to-3D: TripoSR or TRELLIS (needs a capable GPU; ask before the model download and state its size).
3. 2D sprite route: make an Aseprite or TexturePacker sheet and use `model: sprite.json`.

## Rules
- Ask before any download larger than 500 MB.
- A model with no clips still works: the scanner adds procedural actions (lunge, shake, hop, spin, squash, idle-bob).
```

### `skills/blender-organs/SKILL.md` and `skills/blender-export/SKILL.md` (Requirement 70.4)

`blender-organs/SKILL.md` guides creating or renaming meshes with clear Part names (e.g. `heart`, `lungs`) for project-1's anatomy use. `blender-export/SKILL.md` exports a GLB keeping those names, with this `bpy` script:

```markdown
# Skill: blender-export

Export a GLB from Blender keeping mesh names as inob Parts.

## bpy script (run in Blender's scripting tab or `blender --background --python export.py`)
```python
import bpy, sys

# Usage: blender --background your.blend --python export.py -- out.glb
argv = sys.argv[sys.argv.index("--") + 1:]
out_path = argv[0] if argv else "model.glb"

# Rename selected mesh objects to clean Part names (edit this map for your model).
rename = { "Sphere": "heart", "Sphere.001": "lungs", "Cube": "liver" }
for obj in bpy.data.objects:
    if obj.type == 'MESH' and obj.name in rename:
        obj.name = rename[obj.name]
        if obj.data: obj.data.name = rename[obj.name]

bpy.ops.export_scene.gltf(
    filepath=out_path,
    export_format='GLB',
    use_selection=False,
    export_apply=True,           # apply modifiers
    export_yup=True,
    export_animations=True,
    export_morph=True,           # keep shape keys as morph targets (expressions)
    export_extras=True,          # keep custom props incl. targetNames
)
print("exported", out_path)
```
After export, run the MCP tool `inspect_model` to confirm the Part names made it into the manifest.
```

## Recipes (outlines, Requirement 71)

Each recipe has the sections **Purpose, Requirements (hardware and software), Steps, Verify, License notes, Troubleshooting**, links to official sources with pinned versions, and contains zero vendored third-party source code (71.2, 71.3).

- `recipes/tauri-desktop.md`: wrap a project build in Tauri; run the dev-proxy handler as a Tauri sidecar; `VITE_INOB_PUBLIC_PROXY_URL` points at the sidecar (71.5).
- `recipes/gpt-sovits-server.md`: run GPT-SoVITS as a local server, set `voice.url_env`, keep voice weights outside the repository (71.4).
- `recipes/draw-to-3d.md`: cloud vs local image-to-3D vs sprite route, with license checks.
- `recipes/blender.md`: install Blender, model organs, run the export script above, verify Part names in the manifest.

## Templates: `skeleton/templates/object-template`

### `object.yaml` (Requirement 72.1, 72.2 — uses every top-level field, passes with zero errors/warnings)

```yaml
name: Template Object
id: template-object
model: model.glb
persona: A friendly placeholder character. Replace this persona with your own.
tags: [template]
idle_action: Idle
alias: {}
procedural: false
ai:
  mode: off
  actions: [Idle, Wave]
  expressions: []
  parts: []
  events: []
decider: local
decide:
  intent: { choice: [greet, bye, other], examples: { greet: ["hello", "hi"], bye: ["goodbye", "bye"] } }
replies:
  - when: { intent: greet }
    say: ["Hello there!", "Hi!"]
    action: Wave
  - when: { default: true }
    say: ["I am a template object."]
barks:
  idle: ["...", "hmm"]
sounds:
  ping: sounds/hit.ogg
state:
  mood: { type: enum, values: [calm, happy], start: calm }
timers:
  tick: { every_ms: 5000, by_state: { var: mood, every_ms: { calm: 5000, happy: 3000 } } }
fanout: { skip: [timer.*] }
on:
  start:
    play: { action: Idle }
  timer.tick:
    play: { bark: idle }
  click:
    do: [ { set: mood, to: happy } ]
    emit: [ { name: waved, payload: { mood: state.mood } } ]
  others.waved:
    after_ms: 500
    play: { action: Wave }
when:
  - if: "mood == happy"
    play: { action: Wave }
```

The template exercises the gap-closure fields (`by_state`, `fanout`, an Emit_Entry payload, and a Delayed_Entry) so the scaffolded starting point shows them and still passes `validate:assets` with zero errors and warnings.

### Other template files

- `model.glb`: a CC0 model (e.g. a Quaternius asset) with an `Idle` and a `Wave` clip so the example's action references resolve.
- `sounds/hit.ogg`: a CC0 sound (e.g. Kenney audio).
- `manifest.json`: generated by `inob-scan` (never hand-edited, Requirement 4.7). The template ships with a committed generated manifest so `validate:assets` passes out of the box.
- All template assets are listed in `ASSETS-LICENSE.md` (Requirement 19.4, 87.3). `npm run new:object` copies this folder, sets `name`/`id`, regenerates the manifest, and validates (Requirement 72.3); it refuses an existing target folder (72.4) and an id that fails the pattern (72.5).

## Data models

The authoritative TypeScript types live in `@inob/core` (shown above). This section summarizes the data at rest and in flight.

### At rest (files)

| File | Owner/writer | Shape |
|---|---|---|
| `object.yaml` | human / skills | `ObjectConfig` (zod schema in `schema/object-schema.ts`). One file per object. |
| `manifest.json` | `@inob/scan` only | `Manifest` (`manifest/manifest-types.ts`): `manifest_version`, `scanner_version`, `object_id`, `model_type`, `source_hashes`, `actions[]`, `expressions[]`, `parts[]`, `bones[]`, `mouth[]` (`ManifestMouth`: `{shape, meshes[], action?}`), `sounds[]`, `has_voice_ref`, `warnings[]`. Deterministic bytes. |
| `runtime-assets.json` | maintainer (`@inob/adapters`) | `RuntimeAsset[]` (`{id, group, kind, source, version, size, license, loader}`). Source of the Vite plugin, CSP, and README table. |
| `inob.settings.v1` (localStorage) | Settings_Store | `Settings & { apps: Record<namespace, object> }`. |
| `objects-index.json` | `@inob/scan` | `IndexEntry[]` (`{id, folder, name, tags, model_type}`), sorted by id. |
| `.env` | human (gitignored) | key values + proxy settings. |
| `.env.example` | human (committed) | key names + settings, empty values. |

### State at runtime (in memory, per object)

```ts
ObjectState = {
  vars: Record<string, number | string | boolean | Set<string>>,  // from `state` block
  guardsTrue: boolean[],                                            // edge-trigger memory per when-guard
  pending: Record<entry_ref, { original, trigger }>,                // pending Delayed_Entries, max 16 (98.1, 98.8)
}
```

Runtime-only per Object (never in `ObjectState`): Scheduler items (timer and delay due times, remaining time while paused), the held-Event queue (max 32), open Utterances, and object URLs of In_Memory_Objects.

`step(config, state, event, seed)` is the only producer of a new `ObjectState` (Requirement 23.5). The runtime threads the returned state back as `prev` on the next event, so `guardsTrue` persists across events within one object. `addObject`/`removeObject` keep each object's state, history, and timers separate (Requirement 39.5).

### Events and reactions (in flight)

```ts
BusEvent = { name, source, target, payload, ts, depth? }   // event bus envelope
InboundEvent = { name, payload }                            // what step() consumes; payload.decide + payload.decisions carried in
Reaction = { action?, face?, part?, hold?, sounds[], bark?, askAi?, emit: EmitOut[], schedules: ScheduleReaction[], claim }  // step() output, merged
EmitOut = { name, payload? }                                // resolved Emit_Entry
ScheduleReaction = { entry_ref, after_ms, replace }         // to the Scheduler, never merged
AfterEvent = { name: "after", source: "timer", payload: { entry_ref, original } }
ReactionMsg = { object_id, source: "rules"|"ai", kind, value, utterance_id?, ts }   // `reaction` channel
SpeechMsg = { type: "speech_start"|"speech_end", object_id, utterance_id, kind, reason?, ts }
HandFrame = { ts, hands: [{ handedness, score, landmarks[21] }] }  // Normalized_Stage_Coordinates
GestureEvent.payload = { kind, phase, x, y, dx, dy, speed, hand, input, ts, x0?, y0?, path? }
Decision = { label, confidence, probs }                    // decider output per question
StreamItem = { type:'tag', key, value } | { type:'text', text }   // stream parser output
ValidatedItem = { type:'action'|'face'|'part'|'event'|'text', value }  // validator output
Sanitized = { display: DisplaySpan[], speech: string }     // sanitizer output
```

### Wire formats

- **Proxy SSE (`POST /llm`)**: `event: meta|delta|error|done` with JSON `data:`. `meta` carries `{provider, model}` and never a key value. `delta` carries `{text}`. `error` carries `{kind}` (`quota_exhausted`, `all_failed`, `provider_error`, `rate_limit_ip`, `daily_cap`).
- **Provider SSE (upstream)**: OpenAI `choices[0].delta.content`; Anthropic `content_block_delta.delta.text`; Gemini `candidates[0].content.parts[0].text`. All normalized to a plain token string by the provider client.
- **LLM output tags**: `[action:<name>][face:<name>][part:<name>][event:<name>]` where key ∈ `[a-z]{1,16}` and value ∈ `[A-Za-z0-9 _.\-]{1,48}`.

## Error handling

The design distinguishes four error surfaces, each with a fixed strategy.

### 1. Authoring errors (schema, cross-reference) — caught early, never crash

- Parse errors return a `Result` with `Issue[]` carrying field path, line, column, stable code, and a plain-language message (Requirement 12.2). No exception is thrown.
- The Asset_Validator aggregates all findings and exits non-zero on any error; a single bad reference does not stop the scan of other objects (Requirement 18, 19.7).
- The Kiro save-hook runs `validate:assets` so authors see errors immediately.

### 2. Runtime logic errors — degrade, never crash

- `step` is wrapped in a try/catch that, on any unexpected internal condition, returns the input state unchanged, an empty reaction list, and an error log entry, throwing nothing (Requirement 23.4).
- The Guard_Parser returns an error with a character offset instead of throwing (Requirement 20.6); a guard that fails to parse evaluates as `false` for that event and is logged.
- Type mismatches in guard comparison evaluate as `false` with a debug log (Requirement 20.7).
- Ops referencing a missing `event.<field>` are skipped with a warning (Requirement 21.7); invalid enum `set` and full-set `add` keep the old value with a warning (21.3, 21.4).
- The Response_Validator turns any LLM output — empty, random, malformed — into a valid reply with a manifest action and tag-free speech text, throwing nothing (Requirement 33.8). An empty-text stream triggers the fallback line (33.7).
- The Stream_Parser throws no exception for any input string including invalid surrogates and control characters (Requirement 32.7).

### 3. Network / service errors — fall back a tier, never go silent

- Tier-3 timeout (no first token within `ai.timeout_ms`), network error, proxy error, or quota error all route to the fallback line in the Requirement 30.3 order. The "never silent" invariant (30.6) holds for every combination of AI mode, network state, and proxy state.
- The Brain_Chain tries entries in order on `rate_limit`/`provider_error` before the first token; after the first token it ends the stream with an error and does not retry (Requirement 56.2, 56.3). A rate-limited entry is skipped for 60 s (56.4). All-failed → `quota_exhausted` (all rate-limited) or `all_failed` (56.5).
- A quota error pauses tier-3 for that object for 60 s; Tier 1/Tier 2 continue (Requirement 30.5). When the proxy is unreachable at load, the Source_Badge shows "AI offline, using built-in replies" and the app stays usable (65.3).
- TTS adapter failure or no audio within 3000 ms falls to the next voice-chain adapter; all-failed shows the sentence as display text only and continues (Requirement 46.3, 46.4).

### 4. Abuse / security errors — reject at the boundary

- The proxy rejects disallowed origins (403), oversized bodies (413), over-limit requests (429), and invalid bodies (400) before touching any upstream (Requirement 57.2, 58).
- Key names not in `INOB_ALLOWED_KEY_NAMES` are skipped with reason `key_not_allowed`/`key_missing` reported in the stream `meta` event; no key value ever appears in a response, log, or client bundle (Requirement 60).
- The scanner, validator, and MCP server reject paths that escape the allowed root through `..` or symlinks (Requirement 61.4, 67.2).

### 5. Gap-closure error cases

| Case | Behavior | Requirement |
|---|---|---|
| `by: event.<field>` missing or not a finite number | op skipped, warning `W_EVENT_FIELD` / `W_BY_NOT_FINITE` | 21.7, 21.8 |
| Emit payload reference unresolved | field omitted, warning `W_EMIT_REF` | 24.7 |
| 17th pending Delayed_Entry | trigger ignored, warning `W_PENDING_FULL` | 98.8 |
| `after` for unknown or not-pending `entry_ref` | state unchanged, warning `W_AFTER_UNKNOWN` | 98.9 |
| App publishes `after` | Event_Bus drops it, console warning | 98.10 |
| Reply_Hook throws or returns another value | treated as `"continue"`, `E_REPLY_HOOK` on `error` | 29.13 |
| Subscriber throws | other subscribers and the Fast_Lane keep running, `E_SUBSCRIBER` on `error` | 35.7 |
| More than 32 Events held while paused | oldest dropped, `W_HELD_DROPPED` on `error` | 97.4 |
| `addObjectFromFiles` bad key / > 25 MB / missing file / parse error / duplicate id | promise rejects with every problem listed; other Objects keep running; created object URLs revoked | 95.5–95.8 |
| Unknown Part in `highlight`/`detach`/`movePart`/`setPartOpacity`, or skinned VRM Part in `detach` | model unchanged, console warning naming the Part | 40.13, 41.7 |
| `focus` with unknown Object or Part | camera unchanged, console warning | 91.10 |
| `assignSlot` with an unattached Object id or a slot id not in the layout | every assignment unchanged, no `slotschange`, `E_SLOT_UNKNOWN` naming the id on `error` (console warning before a Runtime connects) | 92.9 |
| Injected transport fails (mock or app-supplied `llm`, `tts`, `stt`, `vad`) | handled exactly like the default's failure (fallback line, next Voice_Chain adapter, "type instead" message); the default is never tried | 39.10 |
| `setKeyboardAnchor` out of range / non-finite | previous anchor kept, console warning | 52.6 |
| Camera model or WASM fails to load | `E_CAMERA_ASSET` naming the asset id, camera stopped, Pointer_Fallback on, message shown | 94.13 |
| Camera input given to a look request | `CameraInputError`, zero bytes sent | 53.2 |
| Consent cancelled / plugin disabled / no Gemini entry | look rejected or discarded, zero bytes sent | 53.4, 53.9, 53.10 |
| `npm-copy` asset missing at build | build fails naming the asset id and path | 93.5 |
| Installed package version differs from the pin | build warning naming package and both versions | 93.6 |
| Stored App_Settings invalid | only that namespace reset, warning naming it | 76.10 |

### Logging

- Core components accumulate `Issue[]`/warnings and return them; they do not write to a global logger (keeps them pure).
- The runtime forwards warnings to the Event_Bus `error` channel and, in debug mode, to the Source_Badge overlay (Requirement 35.4, 79.2).
- The proxy logs route, status, provider, duration, and a truncated hashed IP only; never message text, key values, or image data (Requirement 58.8).

## Performance budgets (Requirement 89)

| Budget | Target | Where enforced |
|---|---|---|
| Fast lane event → reactions | ≤ 16 ms p95 on Reference_Laptop | `fast-lane.ts` measures and reports to debug overlay (89.1) |
| `step` for 20 vars / 20 handlers / 20 guards | ≤ 1 ms p95 | Node benchmark in `bench:perf` (89.2) |
| Local decider, 1 input / ≤4 questions | ≤ 50 ms p95 after load | `bench:decider` + runtime timing (89.3) |
| Tier-1 reply → Web Speech playback | ≤ 300 ms p95 | runtime timing (89.4) |
| Tier-3 first sentence audio (Flash-Lite, 20 Mbps) | ≤ 1500 ms median | slow-lane TTFA timing (89.5) |
| Stage render, 4 objects | ≥ 50 fps | stage frame timing (89.6) |
| Project initial JS bundle | ≤ 1.5 MB gzipped (excl. models + lazy decider/Kokoro/Whisper/MediaPipe) | Vite build size check (89.7) |
| `getScreenBounds()` per Object | ≤ 0.5 ms p95 | hull-vertex projection only; `bench:perf` stage section (92.7) |
| `after` delivery | `after_ms` to `after_ms + 50` ms while visible and running | Scheduler with `setTimeout` (98.4) |

`npm run bench:perf` measures budgets 1–5 and writes a markdown report (89.8). The Reference_Laptop is a 4-core 2020+ CPU, 8 GB RAM, integrated GPU, current Chrome stable (Requirement 25 glossary). Design choices that meet these budgets: the fast lane makes no network call and `step` is O(handlers + guards) with no allocation beyond the cloned state; deciders and heavy adapters are lazily imported so they stay out of the initial bundle; TTS starts on the first sentence rather than the full reply.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

These properties are implemented as fast-check property-based tests in `@inob/core`, `@inob/adapters`, `@inob/scan`, and (for the pure Runtime helpers of Properties 39, 41–45, 48) `@inob/runtime` (minimum 200 runs each, Requirement 83.2). Each is implemented by a **single** property test tagged `// Feature: inob-skeleton, Property <n>: <title> | Validates: Requirements <x>.<y>` (Requirement 90.4).

**Property reflection applied:** the per-op semantics (21.1–21.5) are covered by the clamp invariant (Property 6) plus example tests, not separate properties. "Guards see clamped values" (22.2) is implied by the clamp invariant and folded into Property 6; only the edge-trigger semantics (22.4, 22.5) remain as a distinct property (Property 7). Determinism of `step` (Property 8) and of the prompt builder (Property 14) are kept separate because they exercise different modules. Stream-parser robustness (Property 16) and whole-pipeline robustness (Property 18) are kept separate: one isolates the parser, the other validates the parse→validate→sanitize chain end to end.

### Property 1: object.yaml round trip

*For all* valid `ObjectConfig` values, parsing the serialized form yields a config equal to the original after defaults are applied: `parse(serialize(c)) == c`.

**Validates: Requirements 12.5, 12.6**

### Property 2: parser robustness

*For all* input strings (including non-YAML, oversized, and binary-ish text), `parseObjectYaml` returns either a valid config or a non-empty list of issues with field path and line/column, and never throws.

**Validates: Requirements 12.1, 12.2**

### Property 3: guard printer/parser round trip

*For all* valid guard ASTs, printing then parsing produces a structurally equal AST: `parse(print(ast)) == ast`.

**Validates: Requirements 20.8**

### Property 4: guard parser robustness

*For all* input strings, `parseGuard` returns either an AST or an error carrying a character offset, and never throws.

**Validates: Requirements 20.6**

### Property 5: guard type-mismatch is false

*For all* comparisons whose two sides evaluate to values of different runtime types, `evalGuard` returns `false`.

**Validates: Requirements 20.7**

### Property 6: numeric state clamp invariant

*For all* objects with number state vars and *for all* sequences of events, every number state var stays within `[min, max]` after every `step`, and therefore every `when` guard observes only clamped values.

**Validates: Requirements 21.1, 21.2, 21.6, 22.2, 22.3**

### Property 7: guards are edge-triggered unless repeat

*For all* event sequences, a `when` guard with `repeat: false` fires exactly on transitions of its condition from false to true, and a guard with `repeat: true` fires on every event for which its condition is true; each guard is evaluated at most once per event.

**Validates: Requirements 22.4, 22.5, 22.6**

### Property 8: step is deterministic and non-mutating

*For all* equal `(config, state, event, seed)` inputs, `step` returns deep-equal `(state, reactions, log)`, and the input state object is unchanged after the call.

**Validates: Requirements 23.2, 23.3**

### Property 9: decision sanitization

*For all* questions and *for all* decisions, the sanitized decision's label is one of the question's labels, and an originally invalid label becomes the first label with confidence 0.

**Validates: Requirements 25.3**

### Property 10: reply selector tier rules

*For all* configs, decisions, and text/voice events: in `ai.mode: off` the selector never returns `tier3`; in `ai.mode: always` it always returns `tier3`; a reply matches only when every key in its `when` map equals the corresponding decision label and every such decision has confidence ≥ `ai.min_confidence`.

**Validates: Requirements 29.2, 29.3, 29.4, 29.5**

### Property 11: an object never goes silent

*For all* combinations of AI mode, match/no-match, presence of a default reply, and presence of `barks.idle`, the fallback resolver produces a non-empty reply string. (Since the gap closure, the property is about `text`/`voice` Events with no Claim and no `"handled"` Reply_Hook result; claimed Events are covered by Property 29.)

**Validates: Requirements 30.3, 30.6**

### Property 12: prompt contains no secrets

*For all* persona, menu, state, history, and user-text inputs, and *for all* fake key values placed in the environment, no prompt message contains any environment value or key name.

**Validates: Requirements 31.7**

### Property 13: prompt stays within size limit

*For all* inputs, the system message length is ≤ 6000 characters after trimming history then persona, and the user text appears only in a `user`-role message.

**Validates: Requirements 31.5, 31.6**

### Property 14: prompt builder is deterministic

*For all* equal inputs, `buildPrompt` returns equal message lists.

**Validates: Requirements 31.8**

### Property 15: stream parser confluence

*For all* full texts (containing valid and broken tags) and *for all* ways of splitting them into chunks (including one-character and empty chunks), the concatenated sequence of emitted items is identical.

**Validates: Requirements 32.3, 32.6**

### Property 16: stream parser robustness

*For all* input strings, including invalid UTF-16 surrogates and control characters, `push` and `end` never throw.

**Validates: Requirements 32.7**

### Property 17: response validator action invariant

*For all* manifests, configs, and tag sequences, every `action` item the validator emits is an action present in the manifest.

**Validates: Requirements 33.1, 33.2, 33.5**

### Property 18: reply pipeline robustness

*For all* LLM output strings (empty, random, malformed), the parse → validate → sanitize pipeline yields a reply whose action is in the manifest and whose speech text is tag-free, and throws no exception.

**Validates: Requirements 33.6, 33.8**

### Property 19: speech text is clean

*For all* input strings (including markdown-heavy text with URLs and emoji), the speech text contains zero `*`, `#`, `[`, `]`, and backtick characters, zero URLs, zero emoji, and zero tags.

**Validates: Requirements 34.3, 34.4, 34.5**

### Property 20: sanitizer idempotence

*For all* input strings, applying the sanitizer twice gives the same speech text as applying it once.

**Validates: Requirements 34.6**

### Property 21: prose is preserved

*For all* plain-prose strings, every letter and digit of the input appears in the speech text in the same order.

**Validates: Requirements 34.7**

### Property 22: sentence chunker reconstruction

*For all* texts and *for all* chunk splits, the concatenation of emitted chunks plus the final flush equals the input with whitespace normalized.

**Validates: Requirements 38.1, 38.3**

### Property 23: line pick avoids repeats

*For all* lists of length ≥ 2 and *for all* previous indices, the seeded picker returns an index in range that differs from the previous one, and equal seeds give equal indices.

**Validates: Requirements 9.7**

### Property 24: manifest determinism

*For all* manifests, serializing twice yields identical bytes, and permuting the order of any input list yields identical output bytes (sorted keys and lists, no timestamps).

**Validates: Requirements 16.1, 16.2**

### Property 25: procedural transform is pure and self-restoring

*For all* actions and elapsed times, `proceduralTransform` returns the same transform for the same inputs, and for any one-shot action evaluated at `elapsed ≥ duration_ms` it returns the identity transform.

**Validates: Requirements 44.2, 44.5**

### Property 26: gesture detector respects cooldown and is deterministic

*For all* recorded landmark frame sequences, replaying the same sequence yields the same gestures, and two qualifying swipes from the same hand within the cooldown window yield exactly one swipe.

**Validates: Requirements 51.4, 51.5, 51.6**

### Property 27: SSE parser is chunk-split invariant

*For all* fixed SSE byte streams and *for all* ways of splitting them into byte chunks, the parser emits the same sequence of data events.

**Validates: Requirements 54.6**

### Gap-closure properties (28–48)

**Property reflection for the gap closure:** replay determinism (84.12) and deferred-effect semantics (98.1, 98.5, 98.6) are one property (28), because a model scheduler that delivers `after` at its due time checks both. Claim placement is separate (29) because it checks a different output. Restart, the 16-entry cap, and unknown `after` refs are one pending-set property (30). Emit payload shape (24.6, 24.7, 84.15) and fan-out skipping (24.8, 24.9, 11.14) are separate because one checks payload contents and the other checks which Events are sent. Pause idempotence (97.7) folds into the Scheduler property (42); the held queue (41) is a different module. Example-only criteria (rendering, consent dialog, fixture builds, wiring) are in the Testing strategy tables, not here.

### Property 28: delayed entries replay deterministically and defer their effects

*For all* Object_Configs with handler entries and Guards that carry `after_ms` (with and without `cancel_if`), and *for all* Event sequences, running `step` with a model scheduler that delivers each `schedule` Reaction's `after` Event at its due time gives deep-equal final states and Reaction logs on repeated runs with the same seed; no deferred `do`/`play`/`ask_ai`/`emit` effect appears before its `after` Event; and an entry whose `cancel_if` is true at `after` contributes no effects.

**Validates: Requirements 84.12, 98.1, 98.5, 98.6, 23.2**

### Property 29: a Claim appears exactly when a fired text/voice entry claims

*For all* configs and *for all* Events, the Reactions of `step` contain `claim: true` if and only if the Event is `text` or `voice` and at least one handler entry with `claim: true` fired for it (its `if` true or absent), including Delayed_Entries, whose Claim appears at the triggering Event and never at their `after` Event.

**Validates: Requirements 29.10, 98.11, 84.12, 11.10**

### Property 30: the pending set obeys restart, cap, and unknown-ref rules

*For all* trigger sequences, the number of pending Delayed_Entries never exceeds 16; a trigger of a pending entry with `restart: false` produces no `schedule` Reaction; a trigger of a pending entry with `restart: true` produces exactly one `schedule` Reaction with `replace: true`; and an `after` Event whose `entry_ref` is unknown or not pending returns a state deep-equal to the input.

**Validates: Requirements 98.7, 98.8, 98.9**

### Property 31: timer intervals follow the state

*For all* configs with timers (with and without `by_state`) and *for all* states, `timerIntervals(config, state)[t]` equals `by_state.every_ms[value]` when `by_state` is set and lists the current value, else `every_ms`, and is `null` exactly when that interval is `0`; equal inputs give equal results.

**Validates: Requirements 98.12, 11.12**

### Property 32: emit payloads hold only declared, resolved fields plus source_id

*For all* configs with Emit_Entries and *for all* Events, every `others.<name>` Event published for an Emit_Entry has a payload whose keys are `source_id` plus a subset of that entry's declared fields; every literal field is present with its literal value; every `state.<var>` field equals the State_Var value after that entry's Ops; every `event.<field>` field equals the input Event field; and every unresolvable field is absent with one warning.

**Validates: Requirements 24.6, 24.7, 84.15**

### Property 33: fan-out respects skip patterns and built-ins

*For all* `fanout.skip` pattern lists and *for all* handled Event names, `others.<event>` is published for the handled Event if and only if the name does not start with `others.`, is not `after`/`pause`/`resume`, and matches no pattern (exact, or prefix for `.*`); Emit_Entries are published regardless of the skip list.

**Validates: Requirements 24.3, 24.8, 24.9, 11.14**

### Property 34: event references in ops apply finite numbers only

*For all* number State_Vars and *for all* Event payloads, an `inc`/`dec` with `by: event.<f>` changes the variable by the clamped amount exactly when `payload[f]` is a finite number, and otherwise leaves it unchanged and records one warning; `set ... to: event.<f>` and `add ... value: event.<f>` are skipped with a warning when `f` is absent; every number State_Var stays within `[min, max]`.

**Validates: Requirements 21.7, 21.8, 11.7, 11.8**

### Property 35: guard references resolve consistently

*For all* states and *for all* Event payloads, `state.<v>` in a guard evaluates to the same value as the bare name `<v>`, `event.<f> == <lit>` is true exactly when the payload field `f` holds the same type and value as the literal, and evaluating with an `after` Event resolves `event.<f>` against `original`.

**Validates: Requirements 20.3, 98.5**

### Property 36: Stage coordinate round trip

*For all* Stage sizes of at least 1×1 pixel and *for all* points in Normalized_Stage_Coordinates, `toNormalized(toPixels(p))` equals `p` within 1e-9 on both axes.

**Validates: Requirements 92.5, 92.6, 84.13**

### Property 37: landmark mapping is pure and mirror-symmetric

*For all* landmarks, video sizes, and Stage sizes, `mapLandmark` returns the same result for the same inputs, the mirrored x equals `1 - ` the unmirrored x with y unchanged, and a landmark at the video center maps to the Stage center.

**Validates: Requirements 94.4, 94.16**

### Property 38: pose and swipe emission rules

*For all* HandFrame sequences with increasing timestamps, per hand: a pose `start` is emitted only after that pose was seen in consecutive frames for at least `poseStartMs`; `hold` Events of one active pose are at least `poseHoldMs` apart; every `start` is followed by exactly one `end` before the next `start` of any pose for that hand (or by the end of the sequence); at most one pose is active at a time; and every `swipe` has `phase: "once"`, a `path` of 1 to 32 points whose first point is `(x0, y0)`, and respects the cooldown.

**Validates: Requirements 94.5, 94.6, 94.7, 94.8, 94.9, 94.10, 51.5**

### Property 39: one speech_end per speech_start

*For all* interleavings of Utterance creation, sentence starts, normal ends, stops, failures, text-only display, and Object removals, the `speech` channel carries exactly one `speech_end` after each `speech_start` with the same `utterance_id`, no `speech_end` without an earlier `speech_start`, and no open Utterance for a removed Object.

**Validates: Requirements 38.8, 38.9, 38.10, 39.8**

### Property 40: browser and Node sprite scans are byte-identical

*For all* valid Aseprite and TexturePacker JSON inputs with random image bytes, `serializeManifest(await scanSpriteSheet(...))` from `@inob/scan/browser` equals the `manifest.json` bytes the Node Scanner writes for the same files; and *for all* JSON values that match neither format, both reject with the Requirement 15.4 text.

**Validates: Requirements 96.1, 96.3, 96.7, 84.14**

### Property 41: Reply_Hook results normalize to continue or handled

*For all* hook behaviors (returning any JSON value or throwing any value), the Runtime treats the result as `"handled"` exactly when the hook returned the string `"handled"`, and publishes one `error` message exactly when the hook threw or returned something other than `"continue"` or `"handled"`.

**Validates: Requirements 29.12, 29.13**

### Property 42: held Events keep the newest 32 in arrival order

*For all* sequences of Events pushed into an Object's held queue, the drained sequence equals the last `min(n, 32)` pushed Events in arrival order, and the number of dropped Events equals `max(0, n - 32)`.

**Validates: Requirements 97.4, 97.6**

### Property 43: the Scheduler preserves remaining time across pause and resume

*For all* sequences of `scheduleEntry`, `setTimer`, `pause`, `resume`, repeated `pause`/`resume`, and fake-clock advances, each delayed entry is delivered exactly once, at the moment its accumulated running (unpaused) time reaches `after_ms`; nothing is delivered while paused; and a second `pause()` or `resume()` in a row changes nothing.

**Validates: Requirements 97.2, 97.6, 97.7, 98.4**

### Property 44: Chat_Box targets follow tags, exclusions, and defaults

*For all* Object lists, tag filters, exclusion sets, default targets, and current selections, `computeTargets` lists exactly the Objects that have every filter tag and are not excluded (in input order), the "everyone" ids equal the listed ids, the current selection is kept when it is still listed, else the default target when listed, else the first listed Object, else none with send disabled.

**Validates: Requirements 74.7, 74.8, 74.9, 74.10, 74.11**

### Property 45: App_Settings namespaces are isolated

*For all* stored `inob.settings.v1` documents with random `apps` entries and *for all* registered namespace schemas, each registered namespace restores its stored values when they pass its schema and its defaults otherwise, and every other namespace's stored value is unchanged after the next save.

**Validates: Requirements 76.9, 76.10**

### Property 46: keyboard swipes start at a valid anchor

*For all* sequences of `setKeyboardAnchor(x, y)` calls (finite, non-finite, and out-of-range values) and *for all* arrow keys and space, the anchor equals the last call with both values finite and in `[0, 1]` (default center), and the keyboard swipe has `x0, y0` equal to the anchor, a straight `path` of length 0.2 Stage widths in the key's direction, and `input: "keyboard"`.

**Validates: Requirements 52.2, 52.5, 52.6, 52.7, 52.8**

### Property 47: the CSP lists exactly the needed sources

*For all* subsets of asset groups, override maps, and Proxy URLs, `buildCsp` contains `script-src 'self' 'wasm-unsafe-eval'` and `worker-src 'self' blob:`, and its `connect-src` sources equal `'self'`, the Proxy origin, and the origins of the included `remote` assets (plus the Hugging Face redirect hosts when a `huggingface.co` asset is included) with no other host; `cspHeader` returns the same policy as the injected meta tag.

**Validates: Requirements 93.9, 93.10, 61.6**

### Property 48: in-memory file keys are confined

*For all* strings, `checkFileKey` accepts the key exactly when it is non-empty, at most 256 characters, has no leading `/`, no drive or URL scheme prefix, no backslash, and no `..`, `.`, or empty path segment.

**Validates: Requirements 95.6**

### Property 49: look reply tags pass the chat allow-list

*For all* object configs with random `ai.events`, manifests, Menus, and streamed look replies containing random `[action:…]`, `[face:…]`, `[part:…]`, and `[event:…]` tags (including names outside the Menu, outside the manifest, and outside `ai.events`) split at random chunk boundaries, `collectLookReply` returns `tags` whose `action`, `face`, and `part` values are Menu names (every `action` is a manifest action), whose `event` values are in `ai.events`, and which equal the non-text items of `validateStream` over the same text; `displayText` and `speechText` equal `sanitize` of the validated text.

**Validates: Requirements 53.11, 53.12**

**Property reflection for the app-design follow-ups:** transports (39.9–39.11) and `getSettingsStore()` (76.13, 76.14) are wiring with no input space worth generating, so they are example tests in the Testing strategy tables. Slot assignment (92.8–92.11) is one property, because the move, the unknown-id rejection, and the auto-assignment order all check the same assignment map after an operation sequence.

### Property 50: every attached Object has exactly one valid slot

*For all* sequences of `attach`, `detach`, `assign` (with known and unknown Object and slot ids), and `setSlots` operations on a `SlotAssigner`, every attached Object has exactly one slot id that is in the current layout and no detached Object has one; `assign` with a known Object and slot makes `slotOf` return that slot, and with an unknown id returns that id and leaves every assignment unchanged; and each Object placed by `attach` or re-placed after its slot disappears lands in a slot that held the fewest Objects at that moment, with the lowest layout index among ties.

**Validates: Requirements 92.8, 92.9, 92.10, 92.11**

## Testing strategy

Dual approach (Requirement 83, 84, 85, 90): property tests cover universal behavior of pure functions; unit tests cover specific examples, edge cases, integration points, and adapter/proxy branches with mocked externals. Property tests run ≥200 fast-check runs with a fixed seed printed on failure. No test makes a network call; `fetch` is mocked for provider clients and the proxy (83.3).

Each row lists the Module_Test_File(s) for a Public_Module, its concrete unit cases, and its property cases. The Design_Document **is** this table (Requirement 90.2); the coverage-map test (90.5) asserts every file named here exists, and the traceability test (90.6) asserts every property test carries the tag of Requirement 90.4.

### `@inob/core`

| Public_Module | Module_Test_File(s) | Unit cases (name · input · expected) | Property cases (name · generator · property · tag) |
|---|---|---|---|
| `schema/object-schema` | `object-schema.test.ts` | `rejects missing name` · `{model,persona}` · error path `name`; `ai.mode fallback needs brain` · `{ai:{mode:fallback}}` no brain · error `ai.mode`; `local provider needs no key` · `brain:[{provider:ollama,model:x}]` · ok; `elevenlabs needs key` · voice without key · error `voice.key` | — |
| `parse/parse-object` | `parse-object.test.ts`, `parse-object.property.test.ts` | `reports line/column` · malformed field at line 4 · issue line=4; `rejects anchors` · yaml with `&a`/`*a` · E_UNSUPPORTED; `rejects >256KB` · big string · E_SIZE | P1 round trip · arb ObjectConfig · `parse(serialize(c))==c` · Req 12.6; P2 robustness · arb string · never throws · Req 12.2 |
| `guard/parser`+`tokenizer`+`printer`+`evaluator`+`ast` | `guard.test.ts`, `guard.property.test.ts` | `parses hp<=40 and phase==calm` · string · AST and/cmp; `rejects >256 chars` · long guard · error; `set membership` · `heart in detached` with set · true; `decide identifier` · `decide.intent=="greet"` · resolves decision | P3 printer round trip · arb Ast · `parse(print(a))==a` · Req 20.8; P4 parser robustness · arb string · never throws · Req 20.6; P5 type mismatch · mismatched cmp · false · Req 20.7 |
| `rules/engine`+`ops`+`reactions`+`state` | `engine.test.ts`, `engine.property.test.ts` | `slash decrements hp and clamps` · slash on hp=5,by=10 · hp=0; `death guard fires once` · two hits at hp0 · one Death reaction; `merge last action all sounds` · two handlers · last action, both sounds; `missing event field skips op` · set to event.x absent · unchanged+warn | P6 clamp invariant · arb number vars+events · in range always · Req 21.6; P7 edge trigger · arb event seq · fire on false→true · Req 22.4; P8 determinism+no mutation · arb inputs twice · equal+input untouched · Req 23.2 |
| `decider/keyword-decider` | `keyword-decider.test.ts` | `single match 0.8` · "hello" vs greet · greet 0.8; `multi match 0.6` · overlapping · top 0.6; `no match choice last` · gibberish · last label 0; `no match yesno no` · gibberish · no 0 | — |
| `decider/types` | `keyword-decider.test.ts` (shared) | `sanitizeDecision clamps` · invalid label · first label conf 0 | P9 decision sanitize · arb question+decision · label∈labels · Req 25.3 |
| `reply/selector` | `selector.test.ts` | `off returns default` · no match, default present · tier1 default; `fallback no match → tier3` · mode fallback · tier3; `always → tier3` · any · tier3; `low confidence no match` · conf<min · tier3 | P10 tier rules · arb config+decisions · mode invariants hold · Req 29.4 |
| `prompt/builder` | `builder.test.ts`, `builder.property.test.ts` | `menu is manifest intersection` · ai.actions superset · only manifest+alias; `user text in user role` · · last msg role user; `trims history then persona` · huge history · system ≤6000 | P12 no secrets · arb inputs+fake env keys · none appear · Req 31.7; P14 determinism · equal inputs · equal msgs · Req 31.8 |
| `stream/tag-parser` | `tag-parser.test.ts`, `tag-parser.property.test.ts` | `parses [action:Point]` · · tag item; `flushes broken tag as text` · `[oops` + end · text; `tag mid-stream` · `hi [face:happy] yo` · text,tag,text | P15 confluence · arb text+splits · identical output · Req 32.3; P16 robustness · arb string w/ control chars · never throws · Req 32.7 |
| `stream/validator` | `validator.test.ts`, `validator.property.test.ts` | `invalid action → default` · unknown action · default+warn; `alias resolves` · alias Hit→HitReact · HitReact; `unknown tag dropped` · `[xyz:1]` · dropped+warn | P17 action invariant · arb manifest+tags · action∈manifest · Req 33.5; P18 pipeline robustness · arb llm string · valid reply, no throw · Req 33.8 |
| `text/sanitizer` | `sanitizer.test.ts`, `sanitizer.property.test.ts` | `strips markdown` · `**hi** \`x\`` · speech "hi", display bold; `drops url` · "see http://x" · "see"; `keeps bold span` · `**b**` · display bold span | P19 clean speech · arb markdown · no forbidden chars/urls/emoji · Req 34.3; P20 idempotence · arb string · f(f)=f · Req 34.6; P21 prose preserved · arb prose · letters/digits kept · Req 34.7 |
| `text/chunker` | `chunker.property.test.ts` | `splits on sentence end` · "Hi there. Bye." · ["Hi there.","Bye."]; `keeps Dr. together` · "Dr. Bonez here now." · one chunk; `forces at 200` · long no-stop · cut ≤200 | P22 reconstruction · arb text+splits · concat==input ws-norm · Req 38.3 |
| `random/rng` | `(in engine.property.test.ts)` | `same seed same sequence` · seed 1 twice · equal | P23 no-repeat pick · arb len≥2+prev · index≠prev,in range · Req 9.7 |
| `schema/object-schema` (gap fields) | `object-schema.test.ts` | `claim accepted on text` · `on.text:{claim:true}` · ok; `after_ms range` · `after_ms: 49` · error `on.x.after_ms`; `restart without after_ms` · `{restart:true}` · error; `by_state needs enum/boolean` · var is number · error `timers.t.by_state.var`; `by_state bad key` · key `furious` not in values · error; `by_state 0 allowed, 100 rejected` · `{calm:0}` ok, `{calm:100}` error; `emit payload forbidden field` · `{source_id:1}` · error; `emit payload 17 fields` · · error; `emit string 121 chars` · · error; `fanout pattern` · `skip:[timer.*, hit]` ok, `skip:["*"]` error; `by: event.damage` · ok; `by: "hp"` · error | P1 round trip generators extended with claim, after_ms, restart, cancel_if, by_state, emit payloads, fanout · Req 12.6 |
| `rules/refs` | `refs.test.ts` | `event field present` · `{damage:5}`, `damage` · ok 5; `event field undefined` · `{d:undefined}` · not ok; `prototype key` · `toString` · not ok; `state set → sorted array` · Set{b,a} · `["a","b"]`; `literal passthrough` · `"hello"` · ok "hello" | (covered by P32, P34) |
| `rules/engine` (delayed + claim) | `delayed.test.ts`, `delayed.property.test.ts` | `delayed handler returns schedule` · slash on `after_ms:600` entry · `schedules[0]={on.slash.0,600,false}`, hp unchanged, `pending["on.slash.0"]`; `after applies deferred ops` · then `after{on.slash.0}` · hp decremented, pending empty; `event ref uses original` · trigger `{damage:7}`, after · hp −7; `cancel_if true skips` · phase dead at after · no reactions, `D_CANCELLED`; `restart false ignores` · two triggers · one schedule; `restart true replaces` · two triggers · second `replace:true`; `17th pending ignored` · 17 delayed entries · `W_PENDING_FULL`; `unknown after ref` · `after{when.9}` · state === input, `W_AFTER_UNKNOWN`; `delayed guard` · guard `hp<=0` with `after_ms` · schedule `when.0`; `claim on text` · `on.text {claim:true}` · `reactions.claim`; `claim ignored on click` · `on.click {claim:true}` · `claim false`; `entry_ref with dotted event` · `on.timer.attack.0` · lookup ok | P28 replay determinism + deferral · arb config w/ delayed entries + event seq + model scheduler · equal final state, no early effects, cancel → none · Req 84.12; P29 claim iff · arb config+events · claim ⇔ fired text/voice claim entry · Req 29.10; P30 pending set · arb triggers · ≤16, restart rules, unknown ref unchanged · Req 98.8 |
| `rules/timers` | `timers.property.test.ts` | `by_state value` · phase angry → 1200; `value 0 → null`; `no by_state → every_ms`; `changedTimers` · `{a:1000}`→`{a:null}` · `["a"]` | P31 intervals · arb timers+state · matches by_state/every_ms, null iff 0 · Req 98.12 |
| `rules/emit` + `rules/fanout` | `emit.property.test.ts` | `state ref after ops` · `dec hp 10` then `emit {hp: state.hp}` · payload hp=90; `unresolved field omitted` · `event.nope` · field absent + `W_EMIT_REF`; `matchesPattern timer.*` · `timer.tick` true, `timerx` false; `fanoutSkips after/pause/resume` · true | P32 payload shape · arb configs+events · keys ⊆ declared ∪ {source_id}, values resolved · Req 24.6, 84.15; P33 fan-out skip · arb patterns+names · published ⇔ not skipped; emits always · Req 24.8 |
| `rules/ops` + `guard/evaluator` (refs) | `ops.property.test.ts` | `by: event.damage NaN` · `{damage:NaN}` · unchanged + `W_BY_NOT_FINITE`; `by: event.damage "5"` · string · skipped; `by missing field` · `{}` · `W_EVENT_FIELD`; `guard state.hp` · `state.hp <= 0` · same as `hp <= 0`; `guard event.part` · `event.part == heart` with `{part:"heart"}` · true | P34 finite-only `by` + clamp · arb payloads · applied ⇔ finite, in range · Req 21.8; P35 guard refs · arb state+payload · `state.v` ≡ `v`, `event.f` equality · Req 20.3, 98.5 |

### `@inob/adapters`

| Public_Module | Module_Test_File(s) | Unit cases | Property cases |
|---|---|---|---|
| `render/procedural-animator` | `procedural-animator.property.test.ts` | `idle-bob loops` · elapsed 0 vs 2000 · near equal; `lunge peaks mid` · elapsed 200 · pz>0 | P25 pure + identity · arb action+elapsed · deterministic; one-shot@end=IDENTITY · Req 44.5 |
| `vision/gesture-detector` | `gesture-detector.test.ts` | `one swipe` · fast index move · 1 swipe; `non-swipe slow move` · slow · 0; `two within cooldown` · two fast <150ms · 1 | P26 cooldown+deterministic · arb frame seq · replay equal, cooldown holds · Req 51.5 |
| `llm/sse-parse` | `sse-parse.property.test.ts` | `parses data lines` · "data: a\n\n" · ["a"]; `ignores keepalive` · ":\n" · [] | P27 chunk-split invariant · fixed stream+byte splits · same events · Req 54.6 |
| `tts/voice-presets` | `voice-presets.test.ts` | `rank by lang then hint` · voices list, lang en, old preset · senior/male index; `no lang match → -1` · fr only · -1 | — |
| `llm/openai-client` | `openai-client.test.ts` | `maps 429 to rate_limit` · mocked 429 · LlmError rate_limit; `maps 500 to provider_error` · mocked 500 · provider_error; `streams deltas` · mocked SSE · yields tokens; `aborts within 100ms` · abort mid-stream · stops | — |
| `render/part-tray` | `part-tray.test.ts` | `16 distinct slots` · slots 0..15 on unit box · 16 distinct positions; `slot clamped` · slot 99 · same as 15; `easeOutCubic ends at 1` · t=1 · 1 | — |
| `render/glb-renderer` (parts) | `glb-renderer.test.ts` (headless three scene, no WebGL render: matrices + raycast only) | `detach tweens 400ms` · detach heart slot 2, update(0.2) · halfway, update(0.2) · at tray; `instant detach` · `{instant:true}` · at tray at once; `reduced motion detach` · stage.reducedMotion()=true · no tween; `attach restores` · detach then attach · position/quaternion/scale/parent equal originals, `isDetached` false; `movePart unprojects` · movePart to stage center · part on camera ray through center; `unknown part unchanged` · detach "nope" · warn, scene graph unchanged; `setPartOpacity 0.3` · · cloned materials transparent opacity 0.3; `opacity 1 restores` · 0.3 then 1 · `mesh.material` is the original object; `clamp opacity` · 7, −1, NaN · 1, 0, 1; `clearHighlights` · highlight 2 parts + AI part · all restored; `setMouth aa` · fixture with `aa` on 2 meshes · both influences set; `pick returns {hit,part}` · ray through liver · `{hit:true, part:"liver"}`; `pick miss` · empty corner · `{hit:false, part:null}`; `getScreenBounds contains vertices` · fixture, random camera poses · every projected vertex inside, margin ≤ 4 px; `hasPartMotion` · GLB true, Sprite false | — |
| `render/vrm-renderer` (parts) | `glb-renderer.test.ts` (VRM block) | `skinned detach refused` · body mesh · warn naming Part, unchanged; `rigid detach ok` · hat mesh · detached; `setPartOpacity on VRM` · · works as GLB | — |
| `render/sprite-renderer` | `sprite-renderer.test.ts` | `setOpacity` · 0.5 then 1 · alpha 0.5 then 1; `bounds from alpha box` · fixture frame · exact rect in Stage_Pixels; `pick alpha` · transparent pixel · `{hit:false}`; `highlight warns` · any name · warn | — |
| `vision/landmark-map` | `landmark-map.property.test.ts` | `16:9 video on 4:3 stage` · center point · (0.5,0.5); `mirror` · x=0.2 · 0.8 | P37 mapping pure + mirror · arb landmark/video/stage · deterministic, mirror = 1−x · Req 94.16 |
| `vision/pose-tracker` + `gesture-detector` | `pose-tracker.property.test.ts`, `camera-emission.test.ts` | recorded sequences (85.6): `point start after 100ms` · point frames 0..150 ms · one start at ≥100; `pinch hold every 200ms` · 700 ms pinch · start + 3 holds; `open_palm end after 150ms absent` · · one end; `pose change` · point→pinch · end(point) before start(pinch); `lost hand` · hand disappears · end at once; `mirrored vs unmirrored` · same frames · x mirrored, same kinds; `swipe path ≤32, starts x0,y0` · fast 300 ms swipe · path[0]=(x0,y0) | P38 emission rules · arb pose/frame sequences · start debounce, hold spacing, one end per start, one active pose, swipe shape · Req 94.7–94.10 |
| `vision/pointer-fallback` | `pointer-fallback.test.ts`, `pointer-fallback.property.test.ts` | `mouse drag swipe input mouse` · fast drag · `input:"mouse"`; `touch swipe input touch` · pointerType touch · `input:"touch"`; `slow drag no swipe` · · none; `ArrowRight from anchor` · anchor (0.3,0.5) · x0=0.3, path end x=0.5; `space = down` · · dy>0; `bad anchor kept` · `(1.2, 0.5)` · previous anchor + warn | P46 anchor + keyboard path · arb anchors/keys · anchor = last valid, path straight 0.2 widths · Req 52.6, 52.7 |
| `assets` + `assets/csp` | `csp.property.test.ts` | `every group listed` · RUNTIME_ASSETS · each of vision/segmenter/vad/decider/whisper/kokoro present, required ids of 93.2 present; `segmenter group` · · `segmenter.wasm-dir` (npm-copy `@mediapipe/tasks-vision` wasm) and `segmenter.magic-touch` (remote model) present, loader `createSegmenter` (93.12); `assetUrl unconfigured throws with assetId`; `override wins` · override `kokoro.model` · override URL; `README table in sync` · regenerate · equals committed README block | P47 CSP sources · arb groups/overrides/proxy · connect-src exactly expected set; header == meta · Req 93.9, 61.6 |
| `vite` | `vite-plugin.test.ts` (fixture Vite build, Requirement 85.7) | `copies npm-copy assets` · include [vision, vad] · every file under `dist/inob-assets/<group>/`; `segmenter group copies wasm` · include [segmenter] · tasks-vision wasm under `dist/inob-assets/segmenter/`, CSP connect-src has `https://storage.googleapis.com`; `missing asset fails` · fixture package without `vision_wasm_internal.wasm` · build error naming `vision.wasm-dir` and path; `version mismatch warns` · pinned 0.0.1 · warning names package + both versions; `meta CSP injected` · · `index.html` head has the policy; `virtual module` · · `virtual:inob-assets` default export has every included id; `dev server serves` · request `/inob-assets/vad/vad.worklet.bundle.min.js` · 200 + text/javascript | — |
| `vision/segmenter` | `segmenter.test.ts` (`vi.mock("@mediapipe/tasks-vision")`, configured assets) | `loads from segmenter assets` · `createSegmenter()` · `forVisionTasks(assetUrl("segmenter.wasm-dir"))` and `modelAssetPath === assetUrl("segmenter.magic-touch")`; `default keypoint is center` · `segment(img)` · mock called with `{ keypoint: { x: 0.5, y: 0.5 } }`; `custom keypoint passed` · `{ x: 0.2, y: 0.7 }` · same roi; `mask shape` · mock 4×2 confidences `[0.9,0.1,…]` · `{ width: 4, height: 2, mask: Uint8Array[255,0,…] }`; `bad keypoint` · `{ x: 1.5 }` · RangeError, mock not called; `no mask` · callback without masks · rejects; `close idempotent` · close twice · mock `close` once, later `segment` rejects; `load failure` · `createFromOptions` rejects · error with `assetId`; `no network` · fetch spy · zero calls | — |
| `look/user-image` | `user-image.test.ts` (Requirement 85.9) | `rejects MediaStream` · `new MediaStream()` · CameraInputError; `rejects HTMLVideoElement`; `rejects VideoFrame`; `rejects HandFrame` · `{ts, hands:[]}`; `rejects raw Blob` (not minted) · error; `canvas needs trusted submit` · synthetic event · error; `strips EXIF` · fixture JPEG with GPS EXIF · output has no `Exif`/APP1 marker, width ≤ 768; `large image scaled` · 4000 px · width 768 | — |

### `@inob/runtime`

| Public_Module | Module_Test_File(s) | Unit cases | Property cases |
|---|---|---|---|
| `event-bus` | `event-bus.test.ts` | `fanOut republishes others.<e>` · handled "hit" · others.hit to others; `skips others.* republish` · others.hit · no fan-out; `depth 3 drops` · depth=3 · dropped+warn; `unknown target dropped` · bad id · warn | — |
| `fast-lane` | `fast-lane.test.ts` | `applies action+sound+bark` · slash event · render.play+sound+bark; `tier1 plays reply action` · greet · play Taunt | — |
| `slow-lane` | `slow-lane.test.ts` | `timeout → fallback` · no token in timeout · fallback line; `quota → 60s skip` · quota error · quotaUntil set; `applies tag at sentence start` · stream · action on first sentence | — |
| `speech-arbiter` | `speech-arbiter.test.ts` | `user preempts bark` · bark then user · bark stopped; `lower prio → subtitle only` · two objects · subtitleOnly | — |
| `object-loader` | `object-loader.test.ts` | `loads all-tags match` · index + tags · correct subset, index order; `limit respected` · >limit · capped; `one failure continues` · bad folder · others load | — |
| `ui/settings-store` | `settings-store.test.ts`, `settings-store.property.test.ts` | `bad stored resets` · invalid json · defaults+warn; `round trips` · save then load · equal; `captions default on` · empty storage · `captions` true; `register namespace` · `slasher` schema · defaults readable; `bad namespace name` · `"Bad_NS"` · throws; `stored app values restored` · `apps.slasher.volume=3` · 3; `corrupt namespace reset only` · `apps.slasher.volume="x"`, `apps.other` valid · slasher defaults + warn naming slasher, other untouched; `onChange fires` · `setApp(slasher, volume, 5)` · fn(5, prev) and `settings` channel `{key:"slasher.volume"}` | P45 namespace isolation · arb stored docs + schemas · valid kept, invalid reset, others unchanged · Req 76.10 |
| `event-bus` (channels) | `event-bus.test.ts` | `on returns unsubscribe` · · no call after unsubscribe; `throwing subscriber isolated` · sub A throws, sub B · B called, `E_SUBSCRIBER` on error; `app after dropped` · publish `after` · not queued + warn; `fanOut skip handled, keep emits` · skip `[hit]`, emit `taunt` · only `others.taunt`; `fanOut built-ins` · handled `pause` · nothing; `source_id cannot be overridden` · payload `{source_id:"x"}` · real id | — |
| `fast-lane` (gap) | `fast-lane.test.ts` | `schedule reaches scheduler` · delayed entry · `scheduler.scheduleEntry` called once; `claim skips selector` · `on.text {claim:true}` · `selectReply` not called, `replied:"claimed"`, bark still played; `hook handled` · hook returns "handled" · selector not called; `hook not called when claimed`; `reaction channel kinds` · slash · `reaction` msgs with kinds action, sound, bark; `timer restart on state change` · phase calm→angry · `setTimer(id, attack, 1200)` | — |
| `reply hook` | `reply-hook.property.test.ts` | — | P41 normalize · arb return values + throws · handled ⇔ "handled", one error for others · Req 29.13 |
| `scheduler` | `scheduler.test.ts`, `scheduler.property.test.ts` (fake clock, Requirement 85.10) | `after delivered at after_ms` · 600 ms · `after{entry_ref, original}` at 600; `replace restarts` · replace at 300 · fires at 900; `timer repeats` · every 1000 · ticks at 1000, 2000; `setTimer null stops`; `pause holds remaining` · pause at 200 of 600, wait 5000, resume · fires 400 after resume; `cancelObject` · · nothing delivered | P43 remaining time · arb ops+advances · each delay once at running time = after_ms; nothing while paused; idempotent · Req 97.6, 97.7 |
| `held-queue` | `held-queue.property.test.ts` | `33rd drops oldest` · 33 pushes · first dropped | P42 last 32 in order · arb pushes · drained = suffix · Req 97.4 |
| `runtime` | `runtime.test.ts` (jsdom + mock renderer + fake clock) | `pause delivers pause then freezes` · pause · `pause` Event processed, later Events held; `resume order` · 3 Events while paused · `resume` then the 3 in order; `pause idempotent` · pause twice · one `lifecycle` msg; `hidden auto-pause` · visibilitychange hidden/visible · paused/resumed reason hidden; `app pause survives visible` · app pause, hidden, visible · still paused; `procedural animation holds` · pause mid-lunge, advance 2 s, resume · same elapsed; `TTS without pause replays sentence` · mock adapter w/o pause · sentence restarted on resume; `slow lane keeps reading while paused` · stream chunks during pause · spoken after resume; `objects channel` · add then remove · added, removed; `removeObject cancels delays + ends speech` · pending delay + speaking · no `after`, `speech_end` stopped; `addObject failure isolated` · bad yaml · rejects listing errors, others running | — |
| `utterance-tracker` | `utterance-tracker.property.test.ts` | `never-started ends silently` · create, ended · no messages; `text_only reason` · · end reason text_only | P39 one end per start · arb op interleavings · exactly one end per start · Req 38.10 |
| `in-memory` | `in-memory.test.ts`, `in-memory.property.test.ts` (Requirement 85.8) | `fixture sprite object loads` · yaml+manifest+json+png Blobs · id `mem-1`, zero fetch calls; `missing model` · no png · rejects listing `missing file: model.png`; `path escape` · key `../x.png` · rejects naming the key; `backslash key` · `a\\b.png` · rejects; `oversized` · 26 MB Blob · rejects stating size and limit; `duplicate id` · same id twice · rejects naming id; `stale hash warns` · changed png · console warning; `remove revokes URLs` · spy `URL.revokeObjectURL` · called once per created URL | P48 key confinement · arb strings · accepted ⇔ safe relative · Req 95.6 |
| `camera-pipeline` | `camera-pipeline.test.ts` (mock `getUserMedia`, mock vision adapter replaying recorded observations) | `publishes hand_frame per frame` · 10 frames · 10 msgs; `gesture on channel only` · swipe · `gesture` msg, no Object queue entry; `input camera` · · `payload.input === "camera"`; `paused → zero frames` · pause · zero hand_frame; `asset failure` · vision.start rejects with assetId · error names id, camera stopped, message shown; `stop within 500ms` · stop · every track `readyState === "ended"`; `no network` · fetch spy during run · zero calls (62.3) | — |
| `ui/stage-geometry` + `<inob-stage>` | `stage-geometry.property.test.ts`, `stage-presentation.test.ts` | `default slots equal columns` · 4 · widths 0.25; `slotschange once per frame` · 3 resizes in one frame · one event; `getObjectSlot` · · id or null; `transparent background` · attr transparent · clear alpha 0; `candle flicker off in reduced motion` · · intensity 1.2 constant; `fog dense` · · `FogExp2` density 0.09; `focus unknown part` · · camera unchanged + warn; `focus reduced motion` · · camera at target at once; `attribute change applied next frame` · set lighting moonlight · group swapped after rAF | P36 round trip · arb sizes ≥1 + points · error ≤1e-9 · Req 92.6 |
| `ui/chat-targets` + `<inob-chat>` | `chat-targets.property.test.ts` | `default-target selected` · · selected = default; `target-tags filter` · `monster` · only tagged; `excluded omitted from everyone` · · not in everyone; `selected removed → default → first → disabled` · · each step | P44 targets · arb objects/options · listed/everyone/selected rules · Req 74.8–74.11 |
| `<inob-subtitle>` | `inob-subtitle.test.ts` (jsdom) | `captions off hides visual text` · captions false · `.caption` hidden, live region updated; `toggle within 100 ms` · change setting · attribute set synchronously | — |
| `<inob-settings>` | `inob-settings.test.ts` (jsdom) | `hide removes controls` · `hide="camera mic"` · no camera/mic inputs, not in tab order, stored values unchanged; `captions control present`; `app section renders controls` · boolean/enum/range · labelled inputs; `app slot exists` · · `slot[name=app]` | — |
| `look` + `ui/consent-dialog` | `look.test.ts` (jsdom, mock fetch) | `disabled plugin rejects` · `look.enabled=false` · rejects, zero fetch; `no gemini entry` · brain openai only · rejects naming provider; `cancel sends zero bytes` · click Cancel · zero fetch calls; `confirm sends one image part` · click Send (trusted) · one POST /llm with `image.mime` image/jpeg; `consent per image` · two looks · two dialogs; `resolves validated reply` · mock SSE `"Nice drawing! [action:Taunt][event:fled][event:bogus]"`, `ai.events:[fled]` · plays the reply and resolves `{ displayText: "Nice drawing!", speechText: "Nice drawing!", tags: [{action,Taunt},{event,fled}] }` (53.11, 53.12); `cancel resolves null` · click Cancel · `null`; `fallback resolves line` · stream timeout · `{ displayText: line, speechText: line, tags: [] }` | — |
| `transports` + `runtime` (injected transports) | `runtime-transports.test.ts` (happy-dom, stub Stage, mock `fetch`) | `injected llm used` · mock `LlmTransport`, tier-3 text · mock called once with `(proxyUrl, body, signal)`, zero `fetch` calls; `default llm is streamLlm` · no `transports`, mocked SSE · one POST `${proxyUrl}/llm`; `injected tts used` · mock `TtsFactory`, two Objects · called once per Object with `(voice, { objectId, kokoroEnabled, hosted })`, `buildVoiceChain` spy not called; `injected stt/vad returned` · mocks · `runtime.stt === sttMock`, `runtime.vad === vadMock`; `default stt/vad lazy` · no read · `WebSpeechStt`/`SileroVad` constructors not called; first read · one instance each, `getUserMedia` spy not called; `connectMic uses runtime.stt/vad` · mock VAD `speechEnd` · `voice` Event sent; `removeObject drops chain` · remove then re-add same id · factory called again | — |
| `ui/settings-store` (shared instance) | `settings-store-shared.test.ts` (happy-dom, `vi.resetModules()` per case) | `same instance` · two `getSettingsStore()` calls · `===`; `created on first call` · `inob.settings.v1` written with `captions:false` before the first call · `get("captions") === false`; `elements share it` · `<inob-settings>` toggles captions · `<inob-subtitle>` gets `captions-off`, `getSettingsStore().get("captions") === false`; `app settings on shared store` · `registerAppSettings("slasher", …)` then `setApp` · `onChange` fn called, value read back by `getApp`; `every runtime channel` · two runtimes, one `setApp` · both `settings` channels receive `{ key: "slasher.volume" }`; `no localStorage` · global removed · memory storage, no throw | — |
| `ui/stage-geometry` (slot assignment) + `<inob-stage>` | `slot-assign.property.test.ts`, `inob-stage.test.ts` | `default auto order` · attach a, b, c · `slot-0`, `slot-1`, `slot-2`; `custom auto order` · 3 slots, assign a→`slot-0`… b attached · b in first empty slot; `full layout shares` · 2 slots, 3 Objects · third in `slot-0`; `setSlots drops a slot` · Object in removed slot · re-placed in first empty slot; `setSlots([])` · · RangeError; `assignSlot moves` (stage) · a→`slot-2` · `getObjectSlot("a") === "slot-2"`, one `slotschange`; `unknown slot` · a→`nope` · unchanged, `E_SLOT_UNKNOWN` on `error`, no `slotschange`; `unknown object` · `ghost`→`slot-0` · unchanged, `E_SLOT_UNKNOWN` naming `ghost` | P50 slot invariant · arb op sequences (attach/detach/assign/setSlots, known and unknown ids) · one valid slot per attached Object, unknown ids change nothing, auto = least occupied lowest index · Req 92.8–92.11 |
| `look-reply` | `look-reply.property.test.ts` | — | P49 tag allow-list · arb configs/menus/`ai.events` + tagged replies + chunk splits · tags ⊆ Menu ∪ `ai.events`, equal to `validateStream` non-text items · Req 53.11, 53.12 |

### `@inob/proxy`

| Public_Module | Module_Test_File(s) | Unit cases | Property cases |
|---|---|---|---|
| `handler` | `handler.test.ts` | `bad origin 403`; `oversized body 413`; `invalid body 400`; `health has no key values`; `local preset refused hosted` · hosted+ollama brain · skipped; `success stream` · mocked upstream · meta+deltas+done; `image > 1 MB 413` · 1.1 MB image · 413 (53.7); `image needs gemini` · openai-only brain + image · 400 (53.9); `image forwarded as inlineData` · gemini brain · upstream body has `inlineData.mimeType image/jpeg` (53.6); `image never logged` · log spy · no base64 substring in any log line (53.8) | — |
| `rate-limiter` | `rate-limiter.test.ts` | `per-ip 429` · 21 in a minute · rate_limit_ip; `daily cap 429` · over cap · daily_cap | — |
| `keys` | `keys.test.ts` | `allowed key resolves`; `disallowed → key_not_allowed`; `allowed but unset → key_missing` | — |
| `brain-chain` | `brain-chain.test.ts` | `429 then fallback` · entry1 429, entry2 ok · uses entry2; `all rate-limited → quota_exhausted`; `error after first token → no retry` · mid-stream error · stops | — |

### `@inob/scan`

| Public_Module | Module_Test_File(s) | Unit cases | Property cases |
|---|---|---|---|
| `scan-glb` | `scan-glb.test.ts` | `lists clips as actions` · fixture glb · action names; `lists named meshes as parts`; `dup clip warns` · dup names · first kept+warn | — |
| `scan-sprite` | `scan-sprite.test.ts` | `aseprite frameTags` · fixture · sprite-tag actions; `texturepacker grouping` · walk_01.. · grouped `walk`; `missing image errors` | — |
| `manifest-write` | `manifest-determinism.property.test.ts` | `sorted output` · unsorted manifest · sorted keys/lists | P24 determinism · arb manifest · serialize twice equal; permute lists equal · Req 16.2 |
| `validate` | `validate.test.ts` | one fixture folder per code: `E_ACTION_REF`, `E_BARK_REF`, `E_GUARD`, `E_OP_TYPE`, `E_KEY_LEAK`, `E_FILE_TOO_BIG`, `W_NO_DEFAULT`, `W_CLAIM_EVENT`, `E_RESERVED_AFTER`, `E_STATE_REF` — each asserts the exact finding and exit code | — |
| `scan-glb` (mouth) | `scan-glb-mouth.test.ts` | `aa/ih/ou on two meshes` · fixture GLB · `mouth=[{aa,[Head,Teeth]},{ih,[Head]},{ou,[Head]}]`; `no mouth morphs` · · `mouth=[]`; `vrm mouth meshes empty` · fixture VRM · `meshes: []` | — |
| `checks` | `checks.test.ts` | `same findings as CLI` · every `validate.test.ts` fixture · `validateObject` findings deep-equal CLI `--json` findings (paths/codes/messages; CLI adds line/column); `size checks from fileList` · `{size: 96 MB}` · `E_FILE_TOO_BIG` | — |
| `browser` | `browser.test.ts`, `browser-scan.property.test.ts` | `aseprite fixture` · · same bytes as Node scan snapshot; `bad json rejected` · `{foo:1}` · 15.4 text; `no Node built-ins` · run in vitest `environment: "jsdom"` with `node:*` imports stubbed to throw · passes; `serializeManifest deterministic` | P40 browser ≡ Node · arb Aseprite/TexturePacker JSON + bytes · identical manifest bytes · Req 96.3, 84.14 |

### `@inob/vrm-inspector-mcp`

| Public_Module | Module_Test_File(s) | Unit cases | Property cases |
|---|---|---|---|
| `tools`/`server`/`safe-path` | `tools.test.ts` (in-memory transport) | `inspect_model returns manifest, writes nothing`; `scan_object writes manifest`; `validate_object returns findings`; `path escape rejected` · `../x` · tool error naming root | — |

### Integration / snapshot / infra tests (Requirement 85, 68.5, 60.5)

- `scan` snapshot: scan the Object_Template and one sample each of GLB, VRM, Aseprite, TexturePacker; compare manifests to stored snapshots (85.1).
- Proxy handler with mocked upstreams: success stream, 429-then-fallback, all-rate-limited, 400, 413, 403, disallowed key name, local-preset-refused-hosted (85.2).
- MCP tools over in-memory transport including path escape (85.3).
- Asset_Validator fixture folders, one known error each (85.4).
- Gesture_Detector recorded landmark sequences: one swipe, one non-swipe, two within cooldown (85.5).
- Power: validate `plugin.json` against a locally stored copy of the schema (68.5).
- Bundle secret scan (60.5): a test build uses a fake `.env`, then greps each project's built client bundle for any `.env` value and asserts zero matches.
- Camera_Pipeline emission rules with recorded landmark sequences for `point`, `pinch`, `open_palm` start/hold/end, a lost hand, and mirrored vs unmirrored coordinates (85.6): `skeleton/packages/inob-adapters/test/camera-emission.test.ts`, fixtures in `test/fixtures/hands/*.json`.
- Asset_Plugin fixture Vite build: every included `npm-copy` file exists in `dist/inob-assets/`, and the emitted CSP contains each listed source (85.7): `vite-plugin.test.ts` runs `vite.build()` on `test/fixtures/vite-app/` with `logLevel: "silent"`.
- `addObjectFromFiles` with a fixture sprite Object, a missing model, a path escape, an oversized file, and URL revocation on `removeObject` (85.8): `in-memory.test.ts`.
- Gemini image plugin rejects `MediaStream`, `HTMLVideoElement`, and a HandFrame; cancelled consent sends zero bytes; EXIF is stripped from a fixture JPEG (85.9): `user-image.test.ts`, `look.test.ts`.
- `pause`/`resume` with fake timers: timers, Delayed_Entries, and procedural animation hold their remaining time; Events received while paused run in arrival order after resume (85.10): `scheduler.test.ts`, `runtime.test.ts` with `vi.useFakeTimers()` and the Scheduler's injectable clock.
- Boundary-check fixtures for the gap rules: `node:fs` in `@inob/scan/browser`, `@inob/adapters/vite` imported from `src/main.ts`, and `Date.now()` in Core each produce one violation with `path:line` (2.11, 2.12, 98.14): `skeleton/test/check-boundaries.test.ts`.
- Root config smoke test (83.6, 83.7): `skeleton/test/root-config.test.ts`.

### Coverage-map and traceability tests (Requirement 90.5, 90.6)

A workspace-level suite (`skeleton/test/coverage-map.test.ts`, included in `npm test`):

```ts
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { glob } from "node:fs/promises"; // or fast-glob

// The list of Module_Test_File paths named in design.md (kept in sync via this literal).
const REQUIRED_TEST_FILES = [
  "skeleton/packages/inob-core/test/object-schema.test.ts",
  "skeleton/packages/inob-core/test/parse-object.test.ts",
  "skeleton/packages/inob-core/test/parse-object.property.test.ts",
  "skeleton/packages/inob-core/test/guard.test.ts",
  "skeleton/packages/inob-core/test/guard.property.test.ts",
  "skeleton/packages/inob-core/test/engine.test.ts",
  "skeleton/packages/inob-core/test/engine.property.test.ts",
  "skeleton/packages/inob-core/test/keyword-decider.test.ts",
  "skeleton/packages/inob-core/test/selector.test.ts",
  "skeleton/packages/inob-core/test/builder.test.ts",
  "skeleton/packages/inob-core/test/builder.property.test.ts",
  "skeleton/packages/inob-core/test/tag-parser.test.ts",
  "skeleton/packages/inob-core/test/tag-parser.property.test.ts",
  "skeleton/packages/inob-core/test/validator.test.ts",
  "skeleton/packages/inob-core/test/validator.property.test.ts",
  "skeleton/packages/inob-core/test/sanitizer.test.ts",
  "skeleton/packages/inob-core/test/sanitizer.property.test.ts",
  "skeleton/packages/inob-core/test/chunker.property.test.ts",
  "skeleton/packages/inob-adapters/test/procedural-animator.property.test.ts",
  "skeleton/packages/inob-adapters/test/gesture-detector.test.ts",
  "skeleton/packages/inob-adapters/test/sse-parse.property.test.ts",
  "skeleton/packages/inob-adapters/test/voice-presets.test.ts",
  "skeleton/packages/inob-adapters/test/openai-client.test.ts",
  "skeleton/packages/inob-runtime/test/event-bus.test.ts",
  "skeleton/packages/inob-runtime/test/fast-lane.test.ts",
  "skeleton/packages/inob-runtime/test/slow-lane.test.ts",
  "skeleton/packages/inob-runtime/test/speech-arbiter.test.ts",
  "skeleton/packages/inob-runtime/test/object-loader.test.ts",
  "skeleton/packages/inob-runtime/test/settings-store.test.ts",
  "skeleton/packages/inob-proxy/test/handler.test.ts",
  "skeleton/packages/inob-proxy/test/rate-limiter.test.ts",
  "skeleton/packages/inob-proxy/test/keys.test.ts",
  "skeleton/packages/inob-proxy/test/brain-chain.test.ts",
  "skeleton/tools/inob-scan/test/scan-glb.test.ts",
  "skeleton/tools/inob-scan/test/scan-sprite.test.ts",
  "skeleton/tools/inob-scan/test/manifest-determinism.property.test.ts",
  "skeleton/tools/inob-scan/test/validate.test.ts",
  "skeleton/tools/vrm-inspector-mcp/test/tools.test.ts",
  // ---- gap closure ----
  "skeleton/packages/inob-core/test/refs.test.ts",
  "skeleton/packages/inob-core/test/delayed.test.ts",
  "skeleton/packages/inob-core/test/delayed.property.test.ts",
  "skeleton/packages/inob-core/test/timers.property.test.ts",
  "skeleton/packages/inob-core/test/emit.property.test.ts",
  "skeleton/packages/inob-core/test/ops.property.test.ts",
  "skeleton/packages/inob-runtime/test/scheduler.test.ts",
  "skeleton/packages/inob-runtime/test/scheduler.property.test.ts",
  "skeleton/packages/inob-runtime/test/held-queue.property.test.ts",
  "skeleton/packages/inob-runtime/test/in-memory.test.ts",
  "skeleton/packages/inob-runtime/test/in-memory.property.test.ts",
  "skeleton/packages/inob-runtime/test/runtime.test.ts",
  "skeleton/packages/inob-runtime/test/reply-hook.property.test.ts",
  "skeleton/packages/inob-runtime/test/camera-pipeline.test.ts",
  "skeleton/packages/inob-runtime/test/utterance-tracker.property.test.ts",
  "skeleton/packages/inob-runtime/test/stage-geometry.property.test.ts",
  "skeleton/packages/inob-runtime/test/stage-presentation.test.ts",
  "skeleton/packages/inob-runtime/test/chat-targets.property.test.ts",
  "skeleton/packages/inob-runtime/test/inob-subtitle.test.ts",
  "skeleton/packages/inob-runtime/test/inob-settings.test.ts",
  "skeleton/packages/inob-runtime/test/settings-store.property.test.ts",
  "skeleton/packages/inob-runtime/test/look.test.ts",
  "skeleton/packages/inob-runtime/test/look-reply.property.test.ts",
  "skeleton/packages/inob-adapters/test/part-tray.test.ts",
  "skeleton/packages/inob-adapters/test/glb-renderer.test.ts",
  "skeleton/packages/inob-adapters/test/sprite-renderer.test.ts",
  "skeleton/packages/inob-adapters/test/landmark-map.property.test.ts",
  "skeleton/packages/inob-adapters/test/pose-tracker.property.test.ts",
  "skeleton/packages/inob-adapters/test/camera-emission.test.ts",
  "skeleton/packages/inob-adapters/test/pointer-fallback.test.ts",
  "skeleton/packages/inob-adapters/test/pointer-fallback.property.test.ts",
  "skeleton/packages/inob-adapters/test/csp.property.test.ts",
  "skeleton/packages/inob-adapters/test/vite-plugin.test.ts",
  "skeleton/packages/inob-adapters/test/segmenter.test.ts",
  "skeleton/packages/inob-adapters/test/user-image.test.ts",
  "skeleton/tools/inob-scan/test/scan-glb-mouth.test.ts",
  "skeleton/tools/inob-scan/test/browser.test.ts",
  "skeleton/tools/inob-scan/test/browser-scan.property.test.ts",
  "skeleton/tools/inob-scan/test/checks.test.ts",
  "skeleton/test/check-boundaries.test.ts",
  "skeleton/test/root-config.test.ts",
];

describe("coverage map (Requirement 90.5)", () => {
  it("every Module_Test_File named in design.md exists", () => {
    const missing = REQUIRED_TEST_FILES.filter(p => !existsSync(p));
    expect(missing, `missing test files: ${missing.join(", ")}`).toEqual([]);
  });
});

describe("traceability (Requirement 90.6)", () => {
  it("every *.property.test.ts carries the required tag naming real requirements", async () => {
    const files: string[] = [];
    for await (const f of glob("skeleton/**/test/**/*.property.test.ts")) files.push(f);
    const tag = /\/\/ Feature: inob-skeleton, Property \d+: .+ \| Validates: Requirements ([\d., ]+)/;
    const maxReq = 98;                       // Requirements 1–98 (91–98 added by the gap closure)
    for (const f of files) {
      const first = readFileSync(f, "utf8").split("\n").slice(0, 3).join("\n");
      const m = first.match(tag);
      expect(m, `missing tag in ${f}`).toBeTruthy();
      for (const ref of m![1].split(",").map(s => s.trim()).filter(Boolean)) {
        const n = Number(ref.split(".")[0]);
        expect(n >= 1 && n <= maxReq, `bad requirement ${ref} in ${f}`).toBe(true);
      }
    }
  });
});
```

### Full sample test code

#### Rules engine — clamp invariant (Property 6) and death-once (unit)

```ts
// skeleton/packages/inob-core/test/engine.property.test.ts
// Feature: inob-skeleton, Property 6: numeric state clamp invariant | Validates: Requirements 21.6
import { it, expect } from "vitest";
import fc from "fast-check";
import { ObjectSchema, initState, step, type InboundEvent } from "../src/index.js";

it("P6: number state stays within [min,max] for any event sequence", () => {
  fc.assert(fc.property(
    fc.record({ min: fc.integer({ min: -50, max: 0 }), span: fc.integer({ min: 1, max: 100 }) }),
    fc.array(fc.integer({ min: -30, max: 30 }), { maxLength: 40 }),
    ({ min, span }, deltas) => {
      const max = min + span;
      const cfg = ObjectSchema.parse({
        name: "t", model: "m.glb", persona: "p",
        state: { hp: { type: "number", min, max, start: min } },
        on: { hit: { do: [{ inc: "hp", by: 7 }] }, drop: { do: [{ dec: "hp", by: 9 }] } },
        when: [{ if: "hp <= " + min, play: { action: "Idle" } }],
      });
      let state = initState(cfg);
      for (const d of deltas) {
        const ev: InboundEvent = { name: d >= 0 ? "hit" : "drop", payload: {} };
        state = step(cfg, state, ev, 1).state;
        const hp = state.vars["hp"] as number;
        expect(hp).toBeGreaterThanOrEqual(min);
        expect(hp).toBeLessThanOrEqual(max);
      }
    },
  ), { numRuns: 300 });
});
```

```ts
// skeleton/packages/inob-core/test/engine.test.ts
import { it, expect } from "vitest";
import { ObjectSchema, initState, step } from "../src/index.js";

it("death guard fires once (edge-triggered)", () => {
  const cfg = ObjectSchema.parse({
    name: "g", model: "m.glb", persona: "p",
    state: { hp: { type: "number", min: 0, max: 100, start: 10 },
             phase: { type: "enum", values: ["alive", "dead"], start: "alive" } },
    on: { slash: { do: [{ dec: "hp", by: 10 }] } },
    when: [{ if: "hp <= 0", do: [{ set: "phase", to: "dead" }], play: { action: "Death" } }],
  });
  let state = initState(cfg);
  const r1 = step(cfg, state, { name: "slash", payload: {} }, 1); state = r1.state;
  expect(r1.reactions.action).toBe("Death");              // fires on 10 -> 0
  const r2 = step(cfg, state, { name: "slash", payload: {} }, 1); state = r2.state;
  expect(r2.reactions.action).toBeUndefined();            // does not fire again (edge)
});
```

#### Guard parser — round trip (Property 3)

```ts
// skeleton/packages/inob-core/test/guard.property.test.ts
// Feature: inob-skeleton, Property 3: guard printer/parser round trip | Validates: Requirements 20.8
import { it, expect } from "vitest";
import fc from "fast-check";
import { parseGuard, printGuard } from "../src/index.js";
import type { Ast } from "../src/guard/ast.js";

const leaf: fc.Arbitrary<Ast> = fc.oneof(
  fc.integer({ min: -100, max: 100 }).map(v => ({ k: "num", v } as Ast)),
  fc.constantFrom("calm", "angry", "dead").map(v => ({ k: "str", v } as Ast)),
  fc.boolean().map(v => ({ k: "bool", v } as Ast)),
  fc.constantFrom("hp", "phase", "combo").map(v => ({ k: "ident", v } as Ast)),
);
const cmp: fc.Arbitrary<Ast> = fc.record({
  op: fc.constantFrom("==", "!=", "<", "<=", ">", ">="), l: leaf, r: leaf,
}).map(({ op, l, r }) => ({ k: "cmp", op, l, r } as Ast));
const expr: fc.Arbitrary<Ast> = fc.letrec(tie => ({
  node: fc.oneof({ depthSize: "small" }, cmp,
    fc.record({ l: tie("node"), r: tie("node") }).map(({ l, r }) => ({ k: "and", l, r } as Ast)),
    fc.record({ l: tie("node"), r: tie("node") }).map(({ l, r }) => ({ k: "or", l, r } as Ast)),
    tie("node").map(e => ({ k: "not", e } as Ast))),
})).node;

it("P3: parse(print(ast)) equals ast", () => {
  fc.assert(fc.property(expr, (ast) => {
    const res = parseGuard(printGuard(ast));
    expect(res.ok).toBe(true);
    if (res.ok) expect(normalize(res.ast)).toEqual(normalize(ast));
  }), { numRuns: 300 });
});
// normalize collapses redundant structure the printer/parser treat as equal
function normalize(a: Ast): Ast { return a; }
```

#### Stream tag parser — confluence (Property 15)

```ts
// skeleton/packages/inob-core/test/tag-parser.property.test.ts
// Feature: inob-skeleton, Property 15: stream parser confluence | Validates: Requirements 32.3
import { it, expect } from "vitest";
import fc from "fast-check";
import { StreamTagParser, type StreamItem } from "../src/index.js";

function runWithSplits(full: string, cuts: number[]): StreamItem[] {
  const p = new StreamTagParser(); const out: StreamItem[] = [];
  const points = [...new Set(cuts.filter(c => c > 0 && c < full.length))].sort((a, b) => a - b);
  let last = 0;
  for (const c of [...points, full.length]) { out.push(...p.push(full.slice(last, c))); last = c; }
  out.push(...p.end());
  return coalesce(out);
}
function coalesce(items: StreamItem[]): StreamItem[] {
  const r: StreamItem[] = [];
  for (const it of items) {
    const last = r[r.length - 1];
    if (it.type === "text" && last?.type === "text") last.text += it.text; else r.push({ ...it });
  }
  return r;
}

it("P15: output is identical for any chunk split", () => {
  const text = fc.stringOf(fc.constantFrom(..."abc []:actionfe".split("")), { maxLength: 40 });
  fc.assert(fc.property(text, fc.array(fc.nat(60), { maxLength: 10 }), fc.array(fc.nat(60), { maxLength: 10 }),
    (full, cutsA, cutsB) => {
      expect(runWithSplits(full, cutsA)).toEqual(runWithSplits(full, cutsB));
    }), { numRuns: 300 });
});
```

#### Sanitizer — clean speech (Property 19) and idempotence (Property 20)

```ts
// skeleton/packages/inob-core/test/sanitizer.property.test.ts
// Feature: inob-skeleton, Property 19: speech text is clean | Validates: Requirements 34.3
import { it, expect } from "vitest";
import fc from "fast-check";
import { sanitize } from "../src/index.js";

const markdownish = fc.stringOf(
  fc.constantFrom(..."*#[]`() httpswww.:/-abcDEF123 \n😀🎃".split("")), { maxLength: 120 });

it("P19: speech text has no markup, urls, or emoji", () => {
  fc.assert(fc.property(markdownish, (s) => {
    const { speech } = sanitize(s);
    expect(/[*#\[\]`]/.test(speech)).toBe(false);
    expect(/https?:\/\/|www\./.test(speech)).toBe(false);
    expect(/\p{Extended_Pictographic}/u.test(speech)).toBe(false);
  }), { numRuns: 300 });
});

// Feature: inob-skeleton, Property 20: sanitizer idempotence | Validates: Requirements 34.6
it("P20: sanitizing twice equals once", () => {
  fc.assert(fc.property(markdownish, (s) => {
    const once = sanitize(s).speech;
    const twice = sanitize(once).speech;
    expect(twice).toBe(once);
  }), { numRuns: 300 });
});
```

#### Proxy — key allow-list (unit)

```ts
// skeleton/packages/inob-proxy/test/keys.test.ts
import { it, expect } from "vitest";
import { makeKeyStore, keyStatus } from "../src/keys.js";

it("resolves only allow-listed keys and reports status", () => {
  const env = { INOB_ALLOWED_KEY_NAMES: "GEMINI_KEY_1,ELEVEN_KEY", GEMINI_KEY_1: "g-secret" } as any;
  const store = makeKeyStore(env);
  expect(store.get("GEMINI_KEY_1")).toBe("g-secret");
  expect(store.get("AWS_SECRET_ACCESS_KEY")).toBeUndefined();   // not allow-listed
  expect(keyStatus(store, "GEMINI_KEY_1")).toBe("ok");
  expect(keyStatus(store, "AWS_SECRET_ACCESS_KEY")).toBe("key_not_allowed");
  expect(keyStatus(store, "ELEVEN_KEY")).toBe("key_missing");    // allowed but unset
});
```

```ts
// skeleton/packages/inob-proxy/test/handler.test.ts (excerpt)
import { it, expect } from "vitest";
import { handleRequest } from "../src/handler.js";
import { MemoryRateStore } from "../src/rate-limiter.js";

const deps = () => ({ env: { INOB_CORS_ORIGINS: "http://localhost:5173", INOB_ALLOWED_KEY_NAMES: "GEMINI_KEY_1", GEMINI_KEY_1: "x", INOB_HOSTED: "true" } as any, store: new MemoryRateStore(), hosted: true });

it("health returns no key values", async () => {
  const res = await handleRequest({ method: "GET", path: "/health", headers: { origin: "http://localhost:5173" }, rawBody: Buffer.from(""), ip: "1.1.1.1" }, deps());
  expect(res.status).toBe(200);
  expect(res.body).not.toContain("x");                  // the secret value never appears
});

it("rejects a disallowed origin with 403", async () => {
  const res = await handleRequest({ method: "POST", path: "/llm", headers: { origin: "https://evil.example" }, rawBody: Buffer.from("{}"), ip: "1.1.1.1" }, deps());
  expect(res.status).toBe(403);
});
```

#### Delayed entries — replay determinism (Property 28) and claim (Property 29)

```ts
// skeleton/packages/inob-core/test/delayed.property.test.ts
// Feature: inob-skeleton, Property 28: delayed entries replay deterministically and defer their effects | Validates: Requirements 84.12, 98.1, 98.5, 98.6, 23.2
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { step, initState, type ObjectConfig, type ObjectState, type Reaction } from "../src/index.js";

const cfgArb = fc.record({
  after: fc.integer({ min: 50, max: 2000 }),
  by: fc.integer({ min: 1, max: 30 }),
  cancelAtZero: fc.boolean(),
  restart: fc.boolean(),
}).map(({ after, by, cancelAtZero, restart }) => ({
  name: "T", model: "m.glb", persona: "p", procedural: false, decider: "local",
  state: { hp: { type: "number", min: 0, max: 100, start: 100 } },
  on: {
    slash: [{ after_ms: after, restart, ...(cancelAtZero ? { cancel_if: "hp <= 0" } : {}),
              do: [{ dec: "hp", by: "event.damage" }], play: { sound: "hit" }, claim: false }],
    text: [{ claim: true, play: { bark: "hi" }, restart: false }],
  },
}) as unknown as ObjectConfig);

type Ev = { at: number; damage: number } | { at: number; text: string };
const evArb = fc.array(fc.oneof(
  fc.record({ at: fc.integer({ min: 0, max: 5000 }), damage: fc.integer({ min: 0, max: 50 }) }),
  fc.record({ at: fc.integer({ min: 0, max: 5000 }), text: fc.string() }),
), { maxLength: 30 }).map(a => [...a].sort((x, y) => x.at - y.at));

// Model scheduler: a sorted list of due `after` deliveries.
function run(cfg: ObjectConfig, evs: Ev[]) {
  let state: ObjectState = initState(cfg);
  const due: { at: number; ref: string; original: Record<string, unknown> }[] = [];
  const log: Reaction[] = [];
  const apply = (name: string, payload: Record<string, unknown>, now: number) => {
    const r = step(cfg, state, { name, payload }, 7);
    state = r.state; log.push(r.reactions);
    for (const s of r.reactions.schedules) {
      const i = due.findIndex(d => d.ref === s.entry_ref);
      if (i >= 0 && s.replace) due.splice(i, 1);
      due.push({ at: now + s.after_ms, ref: s.entry_ref, original: state.pending[s.entry_ref]!.original });
      due.sort((a, b) => a.at - b.at);
    }
  };
  for (const e of evs) {
    while (due.length && due[0]!.at <= e.at) { const d = due.shift()!; apply("after", { entry_ref: d.ref, original: d.original }, d.at); }
    if ("damage" in e) apply("slash", { damage: e.damage }, e.at); else apply("text", { text: e.text }, e.at);
  }
  while (due.length) { const d = due.shift()!; apply("after", { entry_ref: d.ref, original: d.original }, d.at); }
  return { state, log };
}

describe("Property 28", () => {
  it("replays deterministically and never applies effects before `after`", () => {
    fc.assert(fc.property(cfgArb, evArb, (cfg, evs) => {
      const a = run(cfg, evs), b = run(cfg, evs);
      expect(b).toEqual(a);                                          // determinism (23.2, 84.12)
      for (const r of a.log) if (r.schedules.length) expect(r.sounds).toEqual([]); // deferred (98.1)
    }));
  });
});
```

```ts
// skeleton/packages/inob-core/test/delayed.property.test.ts (second test in the same file)
// Feature: inob-skeleton, Property 29: a Claim appears exactly when a fired text/voice entry claims | Validates: Requirements 29.10, 98.11, 84.12, 11.10
it("claim iff a fired text/voice entry has claim: true", () => {
  fc.assert(fc.property(
    fc.constantFrom("text", "voice", "click", "slash"), fc.boolean(), fc.boolean(), fc.option(fc.integer({ min: 50, max: 500 })),
    (eventName, claim, ifTrue, after) => {
      const cfg = {
        name: "T", model: "m.glb", persona: "p", procedural: false, decider: "local",
        on: { [eventName]: [{ if: ifTrue ? "true" : "false", claim, restart: false, ...(after ? { after_ms: after } : {}) }] },
      } as unknown as ObjectConfig;
      const r = step(cfg, initState(cfg), { name: eventName, payload: {} }, 1);
      const expected = claim && ifTrue && (eventName === "text" || eventName === "voice");
      expect(r.reactions.claim).toBe(expected);
    }));
});
```

(The traceability test reads the first tag comment of each file; a file with two properties carries both tag lines at the top.)

#### Scheduler — remaining time across pause/resume (Property 43)

```ts
// skeleton/packages/inob-runtime/test/scheduler.property.test.ts
// Feature: inob-skeleton, Property 43: the Scheduler preserves remaining time across pause and resume | Validates: Requirements 97.2, 97.6, 97.7, 98.4
import { it, expect } from "vitest";
import fc from "fast-check";
import { Scheduler, type Clock } from "../src/scheduler.js";

class FakeClock implements Clock {
  t = 0; private q: { at: number; fn: () => void; h: number }[] = []; private n = 0;
  now() { return this.t; }
  setTimeout(fn: () => void, ms: number) { const h = ++this.n; this.q.push({ at: this.t + ms, fn, h }); return h; }
  clearTimeout(h: number) { this.q = this.q.filter(x => x.h !== h); }
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      this.q.sort((a, b) => a.at - b.at || a.h - b.h);
      const next = this.q[0]; if (!next || next.at > end) break;
      this.q.shift(); this.t = next.at; next.fn();
    }
    this.t = end;
  }
}

type Op = { k: "pause" } | { k: "resume" } | { k: "adv"; ms: number };
const opsArb = fc.array(fc.oneof(
  fc.constant<Op>({ k: "pause" }), fc.constant<Op>({ k: "resume" }),
  fc.integer({ min: 1, max: 400 }).map(ms => ({ k: "adv", ms }) as Op),
), { maxLength: 40 });

it("delivers each delay once, when running time reaches after_ms", () => {
  fc.assert(fc.property(fc.integer({ min: 50, max: 2000 }), opsArb, (afterMs, ops) => {
    const clock = new FakeClock(); const got: number[] = [];
    let running = 0, paused = false, firedAtRunning: number | null = null;
    const s = new Scheduler(clock, (e) => { if (e.name === "after") { got.push(clock.now()); firedAtRunning = running; } });
    s.scheduleEntry("o", { entry_ref: "on.x.0", after_ms: afterMs, replace: false }, {});
    for (const op of ops) {
      if (op.k === "pause") { s.pause(); paused = true; }
      else if (op.k === "resume") { s.resume(); paused = false; }
      else {
        // advance in 1 ms steps so `running` matches the delivery moment exactly
        for (let i = 0; i < op.ms; i++) { if (!paused) running++; clock.advance(1); }
      }
    }
    expect(got.length).toBeLessThanOrEqual(1);
    if (running >= afterMs) { expect(got.length).toBe(1); expect(firedAtRunning).toBe(afterMs); }
    else expect(got.length).toBe(0);
  }));
});
```

#### Stage coordinates — round trip (Property 36)

```ts
// skeleton/packages/inob-runtime/test/stage-geometry.property.test.ts
// Feature: inob-skeleton, Property 36: Stage coordinate round trip | Validates: Requirements 92.5, 92.6, 84.13
import { it, expect } from "vitest";
import fc from "fast-check";
import { toPixels, toNormalized } from "../src/ui/stage-geometry.js";

it("toNormalized(toPixels(p)) == p within 1e-9", () => {
  const dim = fc.double({ min: 1, max: 10000, noNaN: true });
  const unit = fc.double({ min: 0, max: 1, noNaN: true });
  fc.assert(fc.property(dim, dim, unit, unit, (w, h, nx, ny) => {
    const p = toPixels(nx, ny, { w, h }); const n = toNormalized(p.x, p.y, { w, h });
    expect(Math.abs(n.x - nx)).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(n.y - ny)).toBeLessThanOrEqual(1e-9);
  }));
});
```

## Build phase plan with test gates

The builder works one phase at a time and must pass the phase's gate before starting the next. The universal gate (Requirement 83.5) is: `npm run check:boundaries`, `npm test`, `npm run validate:assets`, and `npm run build` all exit 0. Early phases run the subset that applies (e.g. `validate:assets` is meaningful once the scanner and template exist). This order matches requirements §16.

### Phase 0 — workspace setup

Build: root `package.json` (workspaces, scripts, `engines` Node ≥22), `tsconfig.base.json` + per-package `tsconfig.json` (core excludes DOM), `vitest.config.ts`, `eslint.config.js`, `.gitignore`, `.env.example`, `scripts/check-boundaries.mjs`, empty package skeletons with `exports`.
Gate: `npm install` succeeds; `npm run check:boundaries` exits 0 (no violations, projects absent → warn-and-skip); `tsc -b` compiles empty packages. (Requirements 1, 2, 7.)

### Phase 1 — core schema, guards, rules engine + PBT

Build: `@inob/core` — `util/result`, `random/rng`, `schema/*`, `parse/*`, `manifest/*`, `guard/*`, `rules/*`. 
Gate: `npm test --project inob-core` green, including Properties 1–8 and 23 and the guard/engine unit cases. Core compiles with DOM excluded. (Requirements 5–12, 16 types, 20–23, 9.7.)
Gap closure in this phase (G3, G19, G20 Core side; G10 optionally): schema fields `claim`, `after_ms`/`restart`/`cancel_if`, `by_state`, Emit_Entry payloads, `fanout`, `by: event.<field>`; `rules/refs`, `rules/emit`, `rules/fanout`, `rules/delayed`, `rules/timers`; engine `schedule`/`after`/claim paths; `ManifestMouth` type; boundary rule 98.14 (no time APIs in Core). The root `vitest.config.ts` with the `project-*/vitest.config.ts` glob and the `vitest ^3.2.0` pin may land here (Requirement 83.6, 83.7). Extra gate: Properties 28–35 green; `refs.test.ts`, `delayed.test.ts` green; `check-boundaries.test.ts` Core-time fixture reports `path:line`. (Requirements 11.7–11.15, 21.7, 21.8, 24.6, 24.7, 29.10, 98.1–98.12, 98.14, 84.12, 84.15.)

### Phase 2 — text + stream + tiers + prompt + decider (core) + PBT

Build: `@inob/core` — `stream/tag-parser`, `stream/validator`, `text/sanitizer`, `text/chunker`, `decider/types`, `decider/keyword-decider`, `reply/selector`, `prompt/builder`, `schema/json-schema`, `index.ts` barrel.
Gate: core tests green including Properties 9, 10, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22 and the unit cases. (Requirements 25, 27, 29, 31, 32, 33, 34, 38.1–38.3.)
Gap closure in this phase: barrel exports for the new rules modules; Property 11 scope note (claimed Events excluded, 30.6); `reactionItems()` kinds for the `reaction` channel (35.8).

### Phase 3 — scanner, validator, template, MCP server

Build: `@inob/scan` (`scan-glb`, `scan-vrm`, `scan-sprite`, `procedural`, `manifest-write`, `hash`, `index-write`, `validate`, `findings`, bins); `templates/object-template` (+ CC0 assets, generated manifest); `@inob/vrm-inspector-mcp`.
Gate: `npm run scan` and `npm run validate:assets` exit 0 on the template; scan tests green including Property 24 and the snapshot tests; MCP `tools.test.ts` green including path-escape rejection; `npm run new:object` scaffolds and validates a fresh object. (Requirements 13–19, 66, 67, 72, 73.1.)
Gap closure in this phase (G4, G1 scan side, G15): GLB mouth morph scanning (`ManifestMouth` with meshes), VRM Parts listing (14.7), the `checks.ts`/`sprite-core.ts`/`manifest-core.ts`/`hash-web.ts` split, `@inob/scan/browser` (`scanSpriteSheet`, `serializeManifest`, `validateObject`), new finding codes `W_CLAIM_EVENT`, `E_RESERVED_AFTER`, `E_STATE_REF`, template updated with the new fields, boundary rule 2.11. Extra gate: Property 40 green; `scan-glb-mouth.test.ts`, `checks.test.ts` (CLI ≡ `validateObject`), `browser.test.ts` green; template still validates with zero findings. (Requirements 2.11, 13.7, 14.7, 96, 84.14.)

### Phase 4 — adapters render + runtime event bus and lanes

Build: `@inob/adapters/render` (interface, VRM/GLB/sprite renderers, procedural animator); `@inob/runtime` (`event-bus`, `object-instance`, `fast-lane`, `slow-lane` wiring, `runtime`, `timers`, `debug`).
Gate: runtime tests green (`event-bus`, `fast-lane`); adapters Property 25 (procedural) green; fast-lane budget check in `bench:perf` within 16 ms p95. (Requirements 24, 35, 36, 37 partial, 39, 40–44.)
Gap closure in this phase (G1, G2, G3 runtime side, G5, G7, G8, G13, G14, G18, G19 runtime side, G20 runtime side): Render_Adapter additions (`PickResult`, `StageContext`/`LoadOptions`, `setOpacity`, `clearHighlights`, `getScreenBounds`, optional Part methods) with `part-tray.ts`, `screen-bounds.ts`, GLB/VRM/sprite implementations, GLB `setMouth` morphs; Bus_Channels with error isolation, fan-out with payloads and `fanout.skip`; `onBeforeReply`; `scheduler.ts`, `held-queue.ts`, `runtime.ts` pause/resume and `pauseOnHidden`; `utterance-tracker.ts` and `speech_start`/`speech_end`; `in-memory.ts` and `addObjectFromFiles`; `<inob-stage>` presentation (background, Lighting_Presets, fog, slot-fit, focus/resetCamera) and geometry (`stage-geometry.ts`, `slotschange`, converters). Extra gate: Properties 36, 39, 41, 42, 43, 48 green; `glb-renderer`, `sprite-renderer`, `part-tray`, `scheduler`, `runtime`, `in-memory`, `stage-presentation` tests green; `bench:perf` reports `getScreenBounds` ≤ 0.5 ms p95. (Requirements 24.8, 24.9, 29.11–29.13, 35.7–35.9, 38.8–38.10, 39.7, 39.8, 40.7–40.15, 41.6, 41.7, 42.6, 42.7, 91, 92, 95, 97, 98.3, 98.4, 98.10, 98.13, 84.13, 85.8, 85.10.)

### Phase 5 — proxy, providers, deciders

Build: `@inob/proxy` (`presets`, `keys`, `rate-limiter`, `schema`, `cors`, `brain-chain`, `routes/*`, `handler`, `lambda`, `dev-server`, `client`, `template.yaml`); `@inob/adapters/llm` (OpenAI/Anthropic/Gemini clients, `sse-parse`, `errors`); `@inob/adapters/decider` (local + Jev).
Gate: proxy tests green (`handler`, `rate-limiter`, `keys`, `brain-chain`) covering the Requirement 85.2 branch list; adapters Property 27 (SSE) and `openai-client` tests green; `dev-server` starts with and without `.env`. (Requirements 25.1–25.6 wiring, 26, 28, 54–61, 64 template.)

### Phase 6 — STT/VAD, TTS chain, lip sync, vision, pointer fallback

Build: `@inob/adapters/stt` (`webspeech-stt`, `whisper-stt`, `vad`); `@inob/adapters/tts` (chain + webspeech/presets/kokoro/elevenlabs/openai/gpt-sovits/alltalk); `@inob/runtime/lip-sync`, `speech-arbiter`, `speech-queue`; `@inob/adapters/vision` (`mediapipe-hands`, `gesture-detector`, `pointer-fallback`).
Gate: `voice-presets` and `gesture-detector` tests green including Property 26; `speech-arbiter` unit tests green (preemption, subtitle-only). (Requirements 38.4–38.7, 45–53.)
Gap closure in this phase (G11, G12, User_Image rules): `vision-adapter.ts` HandObservation/HandFrame types, `landmark-map.ts`, `pose-tracker.ts`, the windowed `gesture-detector.ts`, `camera-pipeline.ts` (`runtime.camera`), Pointer_Fallback `input` field and `setKeyboardAnchor`; TTS `pause`/`resume`/`onAllFailed`; `./look` (`user-image.ts`), `look.ts`, `<inob-consent>`, Proxy image checks (53.6–53.9) and Gemini `inlineData`. Extra gate: Properties 37, 38, 46, 49 green; `camera-emission`, `camera-pipeline`, `pointer-fallback`, `segmenter`, `user-image`, `look`, and Proxy image cases green. Also builds `vision/segmenter.ts` (`createSegmenter`) and `look-reply.ts`. (Requirements 51.7, 52.2, 52.5–52.8, 53, 53.11, 53.12, 62.3, 62.5 text, 94, 85.6, 85.9.)

### Phase 7 — app-shell UI kit and theme

Build: `@inob/runtime/ui` (`base-element`, `inob-stage`, `inob-chat`, `inob-subtitle`, `inob-settings`, `inob-loading`, `inob-source-badge`, `settings-store`, `theme.css`).
Gate: `settings-store` tests green; components register as custom elements and pass a jsdom smoke render; contrast and keyboard checks documented. (Requirements 73–79.)
Gap closure in this phase (G6, G16, G17): `chat-targets.ts` and the `<inob-chat>` target API; `<inob-subtitle>` captions; `<inob-settings>` `hide` and the "App" section + `app` slot; `SettingsStore` `captions`, `registerAppSettings`, `onChange`, `settings` channel. Extra gate: Properties 44, 45 green; `inob-subtitle`, `inob-settings` tests green. (Requirements 74.7–74.11, 75.6, 75.7, 76.6–76.12.)
App-design follow-ups in this phase (F2, F3): `getSettingsStore()` and `addSink`; `SlotAssigner`, `pickAutoSlot`, and `<inob-stage>` `assignSlot`. Extra gate: Property 50 green; `settings-store-shared` tests green. (Requirements 76.13, 76.14, 92.8–92.11.) F1 (`RuntimeOptions.transports`, 39.9–39.11) lands with the runtime in Phase 4, with `runtime-transports` tests green.

### Phase 8 — Kiro config, Power, recipes, README, licenses, deploy

Build: `.kiro/steering/*`, `.kiro/hooks/*`, `.kiro/settings/mcp.json`; `skeleton/powers/inob` (`plugin.json`, `mcp.json`, skills); `skeleton/recipes/*`; root `README.md`, `LICENSE`, `ASSETS-LICENSE.md`; `scripts/dev.mjs`, `scripts/check-demo.mjs`, `scripts/bench-decider.mjs`, `scripts/bench-perf.mjs`; `amplify.yml`.
Gate: Power schema-validation test green; coverage-map and traceability tests green (Requirement 90.5, 90.6); the full universal gate exits 0; `npm run bench:decider` and `npm run bench:perf` write their reports; `npm run check:demo` wired. (Requirements 63, 65, 68–71, 80–82, 83.5, 86–90.)
Gap closure in this phase (G9, G10): `runtime-assets.json` with exact pins (`scripts/pin-runtime-assets.mjs`), `./assets` (`configureAssets`, `assetUrl`), `assets/csp.ts`, `@inob/adapters/vite` (`inobAssets`, `cspHeader`, `virtual:inob-assets`), the generated Adapters README asset table and per-group CSP list, the optional-method renderer table (40.15), README privacy text (62.5), Amplify CSP header, boundary rule 2.12, and the root vitest `projects` glob if it did not land in Phase 1. Extra gate: Property 47 green; `vite-plugin.test.ts` fixture build green; `root-config.test.ts` green with and without a Project `vitest.config.ts`; coverage map includes every gap-closure test file. (Requirements 2.12, 40.15, 61.6, 62.5, 83.6, 83.7, 85.7, 93.)

### Final acceptance

All four universal-gate commands exit 0; both projects (built by their sibling specs) import every skeleton package and pass `check:boundaries`; the hosted demo passes `check:demo`; the README "Kiro features used" section links every spec, steering file, hook, `mcp.json`, the Power, and the property test files.

## Open decisions deferred to build time

These are small, already-constrained choices the builder confirms from live docs during the relevant phase; none change the architecture:

1. **Jev `yesno` mapping** (Requirement 28.2): confirm from `@typesafe-ai/sdk` whether `yesno` maps to Jev `noul` or to `choice` over `["yes","no"]`. Default in this design: `choice` over two labels.
2. **Local embedding model id** (Requirement 26, Assumption 16): `Xenova/all-MiniLM-L6-v2` quantized is the default; swap only if a smaller model with equal accuracy is confirmed.
3. **CC0 template assets** (Requirement 72, 87.3): pick specific Quaternius model and Kenney sound files and record them in `ASSETS-LICENSE.md`.
4. **Exact provider model names** in shipped objects (Requirement 65.1): Gemini Flash-Lite-class and an NVIDIA free model id, confirmed against the free tiers at build time.
5. **Runtime_Asset_List pins and file names** (Requirement 93.1, 93.2): the exact package versions, Hugging Face commit hashes, and the WASM/worklet file names inside `@mediapipe/tasks-vision`, `@ricky0123/vad-web`, and `onnxruntime-web` are read from the installed packages in Phase 8 (file names change between releases). The Hugging Face redirect hosts in `csp.ts` are confirmed by loading each model once with the CSP on and checking the browser console for blocked hosts.
6. **Space bar swipe direction** (Requirement 52.2 names the key but no direction): this design maps space to a downward swipe (an overhead chop). Change `KEY_DIR[" "]` if the slasher app wants another direction.
7. **Gesture thresholds** (`pinchRatio` 0.35, pose extension factor 1.15): tuned against the recorded fixtures in `test/fixtures/hands/` in Phase 6; the defaults are documented in the Adapters README (94.12).
