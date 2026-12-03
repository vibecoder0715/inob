---
inclusion: always
---

# Actual `skeleton/` Public API Reference

Use this cheat sheet whenever writing code for `project-1` (`dr-bonez`) or `project-2` (`slash-it-out`). Every symbol below exists in `skeleton/` today, except the clearly marked **[Phase 0]** additions defined in `.kiro/PLAN.md`.

## `@inob/core`
- Schema & parsing: `ObjectSchema`, `parseObjectYaml(text)`, `serializeObjectConfig(cfg)`, `sanitizePublicConfig(cfg)`, `effectiveAi(cfg)`, `objectId(cfg, folder)`, `isPersonaPath(s)`, `ManifestSchema`, `parseManifest(json)`, `REMOVED_KEYS`, `LOCAL_PROVIDERS`, `VOICE_PROVIDERS`, `VOICE_PRESETS`
- Prompt & streaming: `buildMenu(cfg, manifest, { events? })`, `buildPrompt(input)`, `ReplyStream`, `ThinkFilter`, `stripThink`, `StreamTagParser`, `validateStream`, `resolveAction`, `defaultAction`
- Text: `sanitize(s)`, `toSpeech(s)`, `toDisplaySpans(s)`, `displayText(s)`, `SentenceChunker`

## `@inob/runtime`
- `createRuntime(opts?: RuntimeOptions): Runtime`
  - `opts`: `{ serverUrl?, stage?, features?: Partial<Features>, motion?, clock?, transports?, pauseOnHidden?, textOnlyMs?, frames? }`
  - `Runtime`:
    - `features`, `serverUrl`, `motions`
    - **[Phase 0]** `setFeatures(patch: Partial<Features>): void` (updates `ai`/`tts`/`mic`/`camera` live, rebuilds TTS chains if needed, emits `features`)
    - `on(name, fn) => unsubscribe` — events: `click`, `motion`, `user_text`, `user_voice`, `user_voice_partial`, `user_speaking`, `ai_start`, `ai_thinking`, `ai_token`, `ai_tag`, `ai_reply`, `ai_failed`, `speech_start`, `speech_end`, `subtitle`, `objects`, `message`, `lifecycle`, `error` (+ **[Phase 0]** `features`)
    - `listAvailable()`, `loadAllObjects()`, `addObject(id)`, `addObjectsByTag(tags)`, `removeObject(id)`
    - `object(id): ObjectHandle | undefined`, `objects(): ObjectHandle[]`
    - `broadcast(name, payload?, { except?, to?, from? }?)`
    - `userText(text, objectId?)`, `reportMotion(m)`, `attachMic(stt, opts?)`
    - `stopAllSpeech()`, `pause()`, `resume()`, `isPaused()`, `idle()`, `dispose()`
- `ObjectHandle`:
  - Properties: `id`, `name`, `tags`, `config`, `manifest`, `persona`, `render`, `actions`, `expressions`, `parts`, `sounds`, `history`, `context`, `hasAI`, `isSpeaking`, `isThinking`
  - Methods: `play(action, { loop?, hold? }?)`, `setFace(expr, weight?)`, `highlight(part, on?)`, `detach(part)`, `attach(part)`, `playSound(name, { volume? }?)`, `say(text, opts?)`, `stopSpeaking()`, `addContext(note)`, `clearContext()`, `clearHistory()`, `onMessage(fn)`, `cancelAI()`, `askAI(userText, opts?: AskOptions): Promise<AiResult>`
    - `AskOptions`: `{ motionContext?, extraContext?, instruction?, events?, saveToHistory?, speak?, priority?, voiceOverride?, maxTokens?, temperature? }`
- Testing helpers: `FakeClock`, `HeadlessRenderer`, `splitSentences`, `SpeechArbiter`, `UtteranceTracker`

## `@inob/adapters`
- `./render`:
  - `createStage(host, opts?: StageOptions): Promise<Stage>`
    - `Stage`: `element`, `context()`, `attachObject`, `detachObject`, `setSlots(Record<string, StageRect> | null)`, `setFrozen`, `onClick`, `toPixels`, `toNormalized`, `dispose`
    - **[Phase 0]** `setBackground(color: string | null)`, `setCamera(pos: [number,number,number], target: [number,number,number])`, `setLighting(preset: "default" | "studio" | "forest" | "lava" | "tech")`, `setObjectRotationY(id: string, radians: number)`
  - `RenderAdapter` (`GlbRenderer`, `VrmRenderer`, `SpriteRenderer`, `createRenderer`):
    - `play`, `setExpression`, `setMouth`, `highlight`, `clearHighlights`, `getParts`, `pick(x, y)`, `setOpacity`, `getScreenBounds()`, `place`, `update`, `dispose`
    - Optional Part methods (implemented on `GlbRenderer` & unskinned `VrmRenderer`): `detach(part, { slot?, instant? })`, `attach(part)`, `isDetached(part)`, `setPartOpacity(part, value)`
    - **[Phase 0]** `getPartScreenBounds?(part: string): StageRect | null` (implemented on `GlbRenderer`)
  - Pure geometry: `layoutSlots`, `toPixels`, `toNormalized`, `boundsOf`, `trayPosition`, `pickFront`, `hasPartMotion`
- `./vision`:
  - `createCameraPipeline({ stageEl, vision, swipe, motion, mirror, showPreview, previewOpacity, fps, pointerFallback, gate, onGesture, onMotion, onHandFrame })`
  - `createMediaPipeHands(loader, { wasmBase, modelUrl, numHands?, delegate? })`
  - **[Phase 0]** `createMediaPipePose(loader, { wasmBase, modelUrl, delegate? })` (returns pose observations with nose/shoulders for body dodge + wrists/hands for sword slash; pure `classifyBodyDodge(pose, baselineX, baselineY)` helper)
  - `SwipeDetector`, `MotionTracker`, `MotionPromptBuffer`, `classifyPose`, `swipeDirection`, `swipeToMotion`, `describeMotion`, `attachPointerFallback`
- `./stt`: `WebSpeechStt`, `isWebSpeechSttSupported`, `createSileroVad`, `VadSegmentStt`, `HttpWhisperStt`, `httpWhisperTranscriber`
- `./tts`: `buildVoiceChain`, `chainOf`, `WebSpeechTts`, `AudioTts`, `kokoroTts`, `VOICE_PRESET_DEFS`, `resolveVoice`
- `./llm`: `PRESETS`, `clientFor`, `readSse`, `sseEncode`, `LlmError`

## `@inob/proxy`
- `./vite`: `inobServerPlugin({ objectsDir, base?, watch?, warmup? })` — mounts `/api/objects`, `/api/objects/:id/meta`, `/api/objects/:id/files/*`, `/api/llm`, `/api/tts` inside Vite dev & preview.
- `./client`: `fetchObjects`, `fetchObjectMeta`, `assetUrl`, `streamLlm`, `requestTts`, `serverHealth`, `TtsRequestError`
- `.` / `./dev-server`: `createInobServer`, `createObjectRegistry`, `createHandler`, `runBrainChain` (**[Phase 0]** resolves `"$ENV_VAR"` in `api_key` server-side from `process.env`)

## `@inob/scan`
- `.` (Node): `scanFolder`, `scanObjectsDir`, `validateFolder`, `inob-scan` CLI, `inob-validate` CLI
- `./browser` (browser-safe): `scanSpriteSheet`, `validateObject`, `runChecks`, `serializeManifest`, `buildManifest`, `escapesFolder`
