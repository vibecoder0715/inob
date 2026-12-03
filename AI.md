# AI.md — Instructions for AI Coding Agents

Welcome! This repository (**inob — Intelligent Objects**) is a lean, modular TypeScript engine designed so **vibe coders and AI coding agents** can rapidly build, customize, and expand interactive 2D/3D AI character applications.

---

## Golden Rules for AI Agents

1. **Follow the user's prompt strictly.** Build only what was requested, keep changes clean and focused, and avoid over-engineering unrelated parts.
2. **Read ONLY what you need.** Use the map and lookup table below so you don't waste context scanning unrelated files.
3. **Always use the bundled AI skills in `skeleton-tools/skills/`.**
   - Main entry point: [skeleton-tools/skills/inob-dev/SKILL.md](skeleton-tools/skills/inob-dev/SKILL.md)
   - Topic guides live inside [skeleton-tools/skills/inob-dev/references/](skeleton-tools/skills/inob-dev/references/) — read **only** the guide matching your task.
4. **Respect the `skeleton` vs `skeleton-tools` vs app boundary:**
   - **`skeleton/` (Core Engine)** must stay self-contained and **never** import from `skeleton-tools/` or any app (`dr-bonez/`, `slash-it-out/`).
   - **`object.yaml` holds declarative character traits only** (`name`, `id`, `model`, `tags`, `idle_action`, `procedural`, `alias`, `persona`, `brain`, `ai`, `voice`, `sounds`). Never add rules-engine keys (`on`, `when`, `state`, `timers`, `decide`, `replies`, `barks`, `fanout`).
   - **App/game logic belongs in TypeScript**, not YAML (HP, quizzes, scores, UI state, offline fallbacks on `ai_failed`, multi-object `rt.broadcast()`).
   - **Apps import `@inob/*` and `@inob/tools/*` via package names only** — never use relative imports into `skeleton/` or `skeleton-tools/packages/`, never deep-import `/src/` or `/dist/`, and never import `three` or `pixi.js` directly in app `src/` (use `@inob/adapters/render`).
   - **Never commit raw API keys.** Use local Ollama defaults and `"$ENV_VAR"` references (resolved server-side by `@inob/proxy`).

---

## Repository Map

```text
inob/
├── AI.md                                  # You are here
├── README.md                              # Project overview, demos, procedures, tech stack
├── skeleton/                              # CORE ENGINE (works standalone even without skeleton-tools)
│   ├── objects/
│   │   └── sample/sample.yaml             # Blueprint object.yaml (all other objects/ folders are gitignored)
│   ├── packages/
│   │   ├── inob-core/                     # @inob/core: pure TS schema, prompt menu, <think>-safe tag parser, sanitizer, chunker
│   │   ├── inob-adapters/                 # @inob/adapters: ./render (GLB/VRM/Sprite/Stage), ./llm, ./tts (core chain + WebSpeech + AudioTts)
│   │   ├── inob-proxy/                    # @inob/proxy: server object host, $ENV_VAR secrets, brain chain, TTS upstream, ./vite, ./dev-server, ./client
│   │   └── inob-runtime/                  # @inob/runtime: createRuntime, ObjectHandle, SpeechArbiter, lip sync, MotionPromptBuffer, input interfaces
│   ├── tools/
│   │   └── inob-scan/                     # @inob/scan (& ./browser): GLB/VRM/sprite scanner -> manifest.json + validate:assets
│   └── test/                              # Core integration tests (secrets, runtime features, render fixes)
├── skeleton-tools/                        # EXTERNAL & HELPER TOOLS (optional plugs, UI, asset tools, skills)
│   ├── packages/
│   │   └── inob-tools/                    # @inob/tools:
│   │       ├── ./vision                   # Camera pipeline, MediaPipe Hands & Pose, SwipeDetector, MotionTracker, classifyBodyDodge, pointer fallback
│   │       ├── ./stt                      # WebSpeechStt, createSileroVad, VadSegmentStt, HttpWhisperStt, encodeWav
│   │       ├── ./tts                      # Re-exports core TTS + kokoroTts (browser ONNX), ClipCache, buildToolsVoiceChain
│   │       └── ./ui                       # createChatBox (input box + optional mic button), appendDisplaySpans (XSS-safe text nodes)
│   ├── skills/
│   │   └── inob-dev/                      # Coding Agent Skill (SKILL.md + 7 focused reference docs)
│   ├── blender/                           # inob_kit.py + build_all.ps1 / run.ps1 / montage.ps1
│   ├── sfx/                               # synth.ts deterministic procedural WAV synthesizer
│   ├── scripts/                           # setup.{ps1,bat,sh}, keep-skeleton-and-tools.mjs, keep-skeleton-only.mjs, check-boundaries.mjs, new-object.mjs, optimize-models.mjs, shot.mjs
│   └── test/                              # Tool unit & property tests (body-dodge, ClipCache, createChatBox, MotionPromptBuffer)
├── dr-bonez/                              # Showcase App 1: Skeletal anatomy tutor (VRM + .vrma, quiz, comic bubble, GPT-SoVITS + WebSpeech fallback)
│   ├── objects/dr-bonez/                  # object.yaml, persona.md, model.vrm, animations/*.vrma, sounds/, voice/
│   ├── src/                               # bone-catalog, anatomy-store, offline-matcher, bonez-voice, voice-input, studio-ui, scene/bubble/quiz/part controllers
│   ├── blender/                           # build_dr_bonez.py
│   ├── scripts/                           # local-services.ts, whisper_server.py, start-voice.ps1, make-sounds.ts, make-voice-ref.ts
│   └── test/                              # Core anatomy store, PBT, offline matcher, quiz, content & voice fallback tests
├── slash-it-out/                          # Showcase App 2: 3-Act action RPG with 3 Local Legends (Viper, Lavars, Aegis-X)
│   ├── objects/                           # viper, lavars-normal, lavars-rage, aegis-normal, aegis-weaponized
│   ├── public/                            # Blender-rendered arena PNGs (/art/*) & SFX (/sfx/*)
│   ├── src/                               # legend-roster, game-engine, stage-scene-manager (Form 1 -> Form 2), sword-dodge-controller, negotiation-controller, arena-hud
│   ├── blender/                           # build_viper.py, build_lavars.py, build_aegis.py, render_arenas.py
│   ├── scripts/                           # make-sounds.ts, fetch-polyhaven.py, start-gpt-sovits.ps1, tts_infer_v2.yaml
│   └── test/                              # Core game-engine, PBT, negotiation & content tests
├── docs/assets/                           # README logo and screenshots
└── .kiro/                                 # Kiro specs, steering rules, PLAN.md, and hooks
```

---

## Package Exports Reference

### Core Skeleton (`skeleton/`)
- **`@inob/core`** — `ObjectSchema`, `parseObjectYaml`, `serializeObjectConfig`, `sanitizePublicConfig`, `ManifestSchema`, `parseManifest`, `buildMenu`, `buildPrompt`, `ReplyStream`, `ThinkFilter`, `stripThink`, `StreamTagParser`, `validateStream`, `resolveAction`, `defaultAction`, `sanitize`, `toSpeech`, `toDisplaySpans`, `displayText`, `SentenceChunker`.
- **`@inob/runtime`** — `createRuntime`, `ObjectHandle`, `Emitter`, `SpeechArbiter`, `UtteranceTracker`, `startLipSync`, `MotionPromptBuffer`, `describeMotion`, `FakeClock`, `systemClock`, `HeadlessRenderer`, `splitSentences`, plus structural input interfaces (`SttAdapter`, `VadAdapter`, `SttError`, `MotionEvent`, `Gesture`).
- **`@inob/adapters/render`** — `createStage`, `LIGHTING_PRESETS`, `createRenderer`, `GlbRenderer`, `VrmRenderer`, `SpriteRenderer`, `ProceduralPlayer`, geometry helpers.
- **`@inob/adapters/llm`** — `PRESETS`, `clientFor`, `openAiClient`, `ollamaClient`, `anthropicClient`, `geminiClient`, `readSse`, `sseEncode`, `LlmError`.
- **`@inob/adapters/tts`** — `buildVoiceChain`, `chainOf`, `WebSpeechTts`, `AudioTts`, `VOICE_PRESET_DEFS`, `resolveVoice`.
- **`@inob/proxy`** — `.` (`createInobServer`, `createObjectRegistry`, `createHandler`, `runBrainChain`, `resolveSecret`, `synthesize`), `./vite` (`inobServerPlugin`), `./dev-server`, `./client` (`fetchObjects`, `fetchObjectMeta`, `assetUrl`, `streamLlm`, `requestTts`, `serverHealth`).
- **`@inob/scan`** — `.` (`scanFolder`, `scanObjectsDir`, `validateFolder`, `inob-scan`, `inob-validate`), `./browser` (`scanSpriteSheet`, `validateObject`, `runChecks`).

### Helper Tools (`skeleton-tools/`)
- **`@inob/tools/vision`** — `createCameraPipeline`, `createMediaPipeHands`, `createMediaPipePose`, `SwipeDetector`, `MotionTracker`, `classifyPose`, `classifyBodyDodge`, `bodyBaseline`, `mapBodyPose`, `attachPointerFallback`, plus re-exported `MotionPromptBuffer` / `describeMotion`.
- **`@inob/tools/stt`** — `WebSpeechStt`, `isWebSpeechSttSupported`, `createSileroVad`, `VadSegmentStt`, `HttpWhisperStt`, `httpWhisperTranscriber`, `encodeWav`, `Listeners`, `sttError`.
- **`@inob/tools/tts`** — Re-exports `@inob/adapters/tts` plus `kokoroTts`, `ClipCache`, `buildToolsVoiceChain`.
- **`@inob/tools/ui`** — `createChatBox` (accessible input box + optional mic toggle), `appendDisplaySpans` (DOM text-node span renderer).

---

## What to Read Based on Your Task

| Task | Read ONLY these files |
|---|---|
| **Create or edit a character (`object.yaml`)** | `skeleton/objects/sample/sample.yaml` + `skeleton/packages/inob-core/src/schema/object-schema.ts` |
| **Use `createRuntime`, `ObjectHandle`, events, `askAI`, `say`** | `skeleton-tools/skills/inob-dev/references/runtime-api.md` |
| **Customize 3D GLB/VRM models, animations, or 2D sprites** | `skeleton-tools/skills/inob-dev/references/blender-vrm.md` + `skeleton/packages/inob-adapters/src/render/stage.ts` |
| **Add or swap LLM providers (Ollama, Gemini, OpenAI, etc.)** | `skeleton-tools/skills/inob-dev/references/llm-brains.md` |
| **Configure or customize voices (GPT-SoVITS, Kokoro, Web Speech, cloud TTS)** | `skeleton-tools/skills/inob-dev/references/voice-tts.md` + `skeleton-tools/packages/inob-tools/src/tts/index.ts` |
| **Add microphone STT, Silero VAD barge-in, or local Whisper** | `skeleton-tools/skills/inob-dev/references/stt-mic.md` + `skeleton-tools/packages/inob-tools/src/stt/index.ts` |
| **Add webcam hand/body tracking or pointer fallback** | `skeleton-tools/skills/inob-dev/references/camera-vision.md` + `skeleton-tools/packages/inob-tools/src/vision/index.ts` |
| **Add a reusable input box or formatted text display** | `skeleton-tools/packages/inob-tools/src/ui/chat-box.ts` |
| **Deploy with Vite, Node standalone server, or Tauri v2** | `skeleton-tools/skills/inob-dev/references/tauri-desktop.md` + `skeleton/packages/inob-proxy/src/vite-plugin.ts` |
| **Customize Dr. Bonez** | `dr-bonez/src/bone-catalog.ts`, `anatomy-store.ts`, `main.ts` (+ `.kiro/specs/dr-bonez/`) |
| **Customize Slash It Out!** | `slash-it-out/src/legend-roster.ts`, `game-engine.ts`, `stage-scene-manager.ts`, `main.ts` (+ `.kiro/specs/slash-it-out/`) |
| **Rebuild 3D models or synthesize SFX** | `skeleton-tools/blender/inob_kit.py`, app `blender/build_*.py`, `skeleton-tools/scripts/optimize-models.mjs`, `skeleton-tools/sfx/synth.ts` |

---

## Adding a New Character Quickly

```bash
npm run new:object -- wizard "Merlin"
```

Drop `model.glb` / `model.vrm` (or `sprite.json` + `sprite.png`) into `skeleton/objects/wizard/`, edit `skeleton/objects/wizard/object.yaml`, and load it from any app via `rt.addObject("wizard")`. (Note: `skeleton/objects/*` except `sample/sample.yaml` is gitignored so your custom assets and keys stay private.)

---

## Verification Commands

Always run checks once (never watch mode) after making changes:

```bash
npm run check:boundaries    # Enforce skeleton / skeleton-tools / app package boundaries
npm run build               # Compile all TypeScript packages & type-check both apps
npm test                    # Run core skeleton, skeleton-tools, and core app tests
npm run validate:all        # Validate object.yaml files and model manifests
```
