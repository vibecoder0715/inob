# Master Implementation Plan — `inob` Ecosystem (Skeleton Phase 0 + Dr. Bonez + Slash It Out!)

This is the top-level architectural and execution plan for the **inob (Intelligent Objects)** repository. It sits above the two renamed application specs:

- **Spec 1 (Untouched baseline):** `.kiro/specs/inob-skeleton/` *(kept untouched as historical baseline; actual authoritative API is `.kiro/steering/skeleton-api.md`)*
- **App 1 (`project-1`):** `.kiro/specs/dr-bonez/` — **Dr. Bonez** (Creepy-Funny Skeletal, Tendon & Ligament Anatomy Teacher)
- **App 2 (`project-2`):** `.kiro/specs/slash-it-out/` — **Slash It Out!** (3-Stage Open-Ended Sword, Body-Dodge & Tame-or-Genocide Game)

---

## 1. Core Architectural Mandate: 100% Lean Skeleton Reuse

The refactored `skeleton/` follows a crisp split:

> **`object.yaml` declares what an object IS** (identity, model, persona, brain chain, voice, sounds).
> **`skeleton/` handles the heavy AI/3D/audio/vision plumbing** (manifest scanning, prompt menu & `<think>`-safe tag streaming, response validation, text sanitization, sentence chunking, speech arbitration & lip sync, Three.js GLB/VRM + PixiJS rendering, server-side key isolation, camera/mic adapters).
> **Each app (`project-1`, `project-2`) owns its domain logic in pure, tested TypeScript** (anatomy catalog & quiz state in `project-1`; 3-stage combat, coin economy, transformations, and negotiation state in `project-2`).

### Non-Negotiable Rules
1. **Zero skeleton duplication:** Neither app may re-implement SSE parsing, tag parsing, markdown sanitization, sentence chunking, TTS chaining, lip sync, Three.js scene/renderer setup, GLB/VRM loading, or proxy routing.
2. **Public exports only:** Both apps depend on all 5 packages (`@inob/core`, `@inob/runtime`, `@inob/adapters`, `@inob/proxy`, `@inob/scan`) and import only via documented package `exports` (verified by `npm run check:boundaries`).
3. **100% playable/usable without AI, mic, or webcam:** Because `ObjectHandle.askAI()` emits `ai_failed` without faking replies, both apps provide instant deterministic TypeScript fallbacks (`obj.say()`, `obj.play()`, `obj.playSound()`) plus full mouse & keyboard controls.
4. **Clean, secret-free git repository:** All committed `object.yaml` files use local Ollama defaults + cloud fallbacks with `api_key: ""` or `"$ENV_VAR"` references (never raw API keys).

---

## 2. Phase 0 — Lean `skeleton/` Refinements & Repo Cleanup

Before starting `project-1` or `project-2`, execute **Phase 0** on `skeleton/` and root repo files. Every addition below is small, reusable by *any* inob app, and keeps the skeleton lean while eliminating ugly workarounds in both apps.

### 0.1 Repo & Documentation Hygiene
| Target | Change | Why |
|---|---|---|
| `README.md` | Already cleaned up; keep updated as Phase 0 helpers and `project-1` / `project-2` land (`skeleton/objects/sample/sample.yaml`, `ObjectHandle` API, `inobServerPlugin`). | Clean repo with accurate onboarding docs. |
| `skeleton/packages/inob-runtime/package.json` | Update `description` to remove `"fast lane (rules) and slow lane"` and accurately describe `ObjectHandle`, typed events, speech arbitration, and lip sync. | Eliminates stale metadata. |
| `.gitignore` | Ensure `*.tsbuildinfo` is ignored everywhere so `skeleton/packages/*/tsconfig.tsbuildinfo` does not dirty git status. | Keeps working tree clean. |
| `package.json` (root) | Add convenience scripts: `"dev:bonez": "vite project-1"`, `"dev:slash": "vite project-2"`, `"validate:all": "npm run validate:assets && npm run validate:assets --workspace project-1 && npm run validate:assets --workspace project-2"` (once projects exist). | One-command launch & validation. |

### 0.2 Runtime Live Feature Toggles (`@inob/runtime`)
- **Files:** `skeleton/packages/inob-runtime/src/events.ts`, `skeleton/packages/inob-runtime/src/runtime.ts`
- **Addition:**
  - Add `features: Readonly<Features>` to `RuntimeEvents`.
  - Add `setFeatures(patch: Partial<Features>): void` to `Runtime`:
    - Mutates internal `features` flags (`ai`, `tts`, `mic`, `camera`).
    - When `tts` toggles, clears cached `TtsChain` entries (stopping active speech if `tts` turned `false`) so the next `say()`/`askAI()` rebuilds chains with the new setting.
    - When `ai` turns `false`, cancels any in-flight `askAI()` calls via `h.cancelAI()`.
    - Emits `"features"` with a frozen snapshot `{ ...features }`.
- **Used by:** Both `dr-bonez` and `slash-it-out` Settings bars (toggle AI On/Off, Voice On/Off, Camera On/Off live without reloading the page!).
- **Tests:** Add unit tests in `skeleton/packages/inob-runtime/test/runtime.test.ts` verifying live `ai: false` triggers `ai_failed` (`ai_disabled`), `tts: false` switches to subtitle-only mode, and `"features"` event fires.

### 0.3 Stage Presentation, Camera Control & Part Projection (`@inob/adapters/render`)
- **Files:** `skeleton/packages/inob-adapters/src/render/stage.ts`, `skeleton/packages/inob-adapters/src/render/render-adapter.ts`, `skeleton/packages/inob-adapters/src/render/glb-renderer.ts`
- **Additions on `Stage` (`stage.ts`):**
  - `setBackground(color: string | null): void` — sets `scene.background` to `new THREE.Color(color)` or `null` (transparent so CSS/SVG biome backdrops show through).
  - `setLighting(preset: "default" | "studio" | "forest" | "lava" | "tech"): void` — adjusts the hemisphere + directional light colors and intensities cleanly (e.g. crisp cool studio lighting for Dr. Bonez; green dappled light for Forest; warm orange underglow for Lava; cyan/violet rim light for Tech).
  - `setCamera(pos: [number, number, number], target: [number, number, number]): void` — smoothly lerps (or jumps immediately when `reducedMotion()` is true) the stage perspective camera to inspect any region (e.g. Dr. Bonez's Skull, Spine, Hand, Foot, Knee Joint, or Back View).
  - `setObjectRotationY(id: string, radians: number): void` — rotates an attached 3D object's root around Y (enables smooth 360° Front ↔ Back View rotation in Dr. Bonez without moving the camera behind backdrops).
- **Additions on `RenderAdapter` & `GlbRenderer` (`render-adapter.ts`, `glb-renderer.ts`):**
  - Optional `getPartScreenBounds?(part: string): StageRect | null` on `RenderAdapter`.
  - Implement in `GlbRenderer`: computes `Box3().setFromObject(p.obj)`, projects the 8 corners via `this.stage.camera`, passes through `boundsOf(...)`, returning the part's rectangle in `Stage_Pixels` (or `null` if off-screen / unknown part).
  - Optional `setRotationY?(radians: number): void` on `RenderAdapter` (implemented in `GlbRenderer` as `this.root.rotation.y = radians`, called by `Stage.setObjectRotationY`).
- **Used by:**
  - `dr-bonez`: Pop-out comic chat bubble anchored to `getPartScreenBounds("skull")` (falling back to `getScreenBounds()`), callout pins for Tendon vs Ligament on the Knee Joint, Back View rotation (`Math.PI`), and 6 Focus Views via `setCamera()`.
  - `slash-it-out`: Switching between Forest, Lava, and Futuristic Tech environments via `setBackground(null)` + `setLighting("forest" | "lava" | "tech")` + camera shake/framing.
- **Tests:** Add unit tests in `skeleton/packages/inob-adapters/test/render-fixes.test.ts` for `getPartScreenBounds`, `setRotationY`, and `Stage` lighting/camera/background presets.

### 0.4 Optional Pose / Body-Dodge Vision Adapter (`@inob/adapters/vision`)
- **Files:** `skeleton/packages/inob-adapters/src/vision/pose-landmarker.ts` (NEW), `skeleton/packages/inob-adapters/src/vision/body-dodge.ts` (NEW), `skeleton/packages/inob-adapters/src/vision/index.ts`
- **Why:** `createMediaPipeHands` only tracks 1 hand (`HandLandmarker`). Running `HandLandmarker` + `PoseLandmarker` simultaneously doubles GPU load. A single `PoseLandmarker` gives **nose + shoulders** (for body dodge: left / center / right / duck) **AND** **wrists + index fingers** (for sword swipes!) in one pass!
- **Additions:**
  - Pure `classifyBodyDodge(pose: BodyPoseObservation, baseline: BodyBaseline, opts?): BodyDodgeState` (`lane: "left" | "center" | "right"`, `ducking: boolean`, `leanX: number`, `dropY: number`) in `body-dodge.ts` — pure TypeScript, zero DOM, deterministic, easy to property-test.
  - `createMediaPipePose(loader, { wasmBase, modelUrl, delegate? }): PoseVisionAdapter` in `pose-landmarker.ts` — lazy-loaded via `@mediapipe/tasks-vision` `PoseLandmarker` (same pattern as `createMediaPipeHands`, adaptive 15–20 FPS, GPU→CPU fallback, frames never leave browser).
  - Export both from `@inob/adapters/vision`.
- **Used by:** `slash-it-out` webcam mode (hand swipe = sword slash + body/head lean/duck = dodge enemy attacks!).
- **Tests:** Add unit & property tests in `skeleton/packages/inob-adapters/test/stt-vision.test.ts` for `classifyBodyDodge` (mirrored coordinates, deadzone hysteresis, duck threshold, missing landmarks).

### 0.5 Server-Side `$ENV_VAR` Secret Expansion (`@inob/proxy`)
- **Files:** `skeleton/packages/inob-proxy/src/brain-chain.ts`, `skeleton/packages/inob-proxy/src/object-registry.ts`
- **Addition:**
  - Tiny helper `resolveSecret(val?: string, env = process.env): string`: if `val` matches `/^\$([A-Z_][A-Z0-9_]*)$/`, return `env[name] ?? ""`; otherwise return `val ?? ""`.
  - Apply in `runBrainChain` (`api_key`) and `getServerVoice` (`api_key`), while never leaking the resolved value in logs, errors, or public config.
- **Why:** Allows committed `project-1/objects/*/object.yaml` and `project-2/objects/*/object.yaml` to declare `api_key: "$GEMINI_API_KEY"` safely in git while still supporting pasted keys in gitignored local `/objects/`.
- **Tests:** Add unit tests in `skeleton/packages/inob-proxy/test/proxy.test.ts` verifying `$VAR` expansion, missing env var skip (`no_api_key`), and zero leakage in `getPublicObject()`.

### Phase 0 Gate (Must Exit 0 Before App Work Begins)
Run sequentially from repo root:
1. `npm run check:boundaries`
2. `npm run build`
3. `npm test`
4. `npm run validate:assets`

---

## 3. 100% Skeleton Coverage Matrix (Both Apps Combined)

Every package and major export in `skeleton/` is exercised authentically by `project-1` (`dr-bonez`) and/or `project-2` (`slash-it-out`):

| Skeleton Package / Export | `project-1` (**Dr. Bonez**) | `project-2` (**Slash It Out!**) |
|---|---|---|
| `@inob/core` (`parseObjectYaml`, `buildMenu`, `buildPrompt`, `ReplyStream`, `sanitize`, `toSpeech`, `toDisplaySpans`, `SentenceChunker`) | Used via runtime + content tests + speech bubble rendering (`toDisplaySpans`) | Used via runtime + content tests + subtitle rendering + offline line sanitization |
| `@inob/runtime` (`createRuntime`, `ObjectHandle`, `setFeatures`, `addObject`, `addObjectsByTag`, `removeObject`, `attachMic`, `pause`/`resume`, `broadcast`, `FakeClock`, `HeadlessRenderer`) | Single rich object (`dr-bonez`), live `setFeatures`, `attachMic` (voice Q&A), `askAI` with `[part:]` & `[event:]`, `say()` for instant facts, `FakeClock` + `HeadlessRenderer` in tests | Multi-object roster (5 folders across 3 stages), `removeObject` → `addObject` form transformations, `addContext` handoff across forms, `broadcast` for arena notifications, `askAI` with `[event:trust_up|give_coins|tame_success|provoke]`, `pause`/`resume` |
| `@inob/adapters/render` (`createStage`, `GlbRenderer`, `VrmRenderer`, `ProceduralPlayer`, `pick`, `highlight`, `clearHighlights`, `detach`/`attach`/`isDetached`, `setPartOpacity`, `setOpacity`, `setMouth`, `getScreenBounds`, `getPartScreenBounds`, `setCamera`, `setLighting`, `setObjectRotationY`) | `GlbRenderer` with 15 anatomical Parts, `pick`, `highlight`/`clearHighlights`, `detach`/`attach`, `setPartOpacity` (X-ray / muscle-tendon layer fade), `setMouth("aa")`, `getPartScreenBounds` (pop-out comic bubble + callout pins), `setCamera` (6 focus views), `setObjectRotationY` (Back View) | 3 biome lighting presets (`forest`/`lava`/`tech`), `GlbRenderer` (Viper, Lavars F1/F2, Aegis F1/F2 — VRM drop-in ready for Aegis!), `ProceduralPlayer` (`lunge`/`shake`/`hop`/`spin`/`squash`), `setMouth`, `setOpacity` (death fade), `getScreenBounds` (hitboxes & health bars) |
| `@inob/adapters/vision` (`createCameraPipeline`, `createMediaPipeHands`, `createMediaPipePose`, `classifyBodyDodge`, `SwipeDetector`, `MotionTracker`, `classifyPose`, `attachPointerFallback`) | Not used (mouse/keyboard/mic/text only — proves camera is strictly optional!) | Core gameplay: webcam sword slashes (`SwipeDetector`), body/head dodge (`createMediaPipePose` + `classifyBodyDodge`), peaceful hand poses (`open_palm`/`peace`/`wave` via `MotionTracker`), plus `attachPointerFallback` for mouse/keyboard |
| `@inob/adapters/stt` (`WebSpeechStt`, `createSileroVad`, `isWebSpeechSttSupported`) | Voice anatomy questions & voice quiz answers (echo-free via `rt.attachMic`) | Voice negotiation, riddles, calming Viper/Lavars/Aegis-X (echo-free via `rt.attachMic`) |
| `@inob/adapters/tts` (`buildVoiceChain`, `WebSpeechTts`, `VOICE_PRESET_DEFS`, `kokoroTts`) | Creepy-funny Dr. Bonez voice (`old` / high-contrast pitch-rate preset + optional Kokoro/server TTS) | 5 distinct character voices (hissing Viper, sleepy Lavars F1 → creepy deep Lavars F2, polite robot Aegis F1 → booming weaponized Aegis F2) |
| `@inob/adapters/llm` (via `@inob/proxy` brain chain) | Ollama local default + `$GEMINI_API_KEY` fallback (`think: false` for fast answers) | Per-character brain chains (can share Ollama/cloud models with different `temperature` / `max_tokens`) |
| `@inob/proxy` (`@inob/proxy/vite` `inobServerPlugin`, `@inob/proxy/client`) | `project-1/vite.config.ts` mounts `inobServerPlugin({ objectsDir: "./objects" })`; tests verify browser client transport | `project-2/vite.config.ts` mounts `inobServerPlugin({ objectsDir: "./objects" })`; tests verify browser client transport |
| `@inob/scan` (`inob-scan`, `inob-validate`, `@inob/scan/browser`) | Placeholder GLB scan + `validate:assets` + Content Suite via `@inob/scan` | 5 placeholder GLBs scan + `validate:assets` + Content Suite + runtime manifest sanity check via `@inob/scan/browser` |

---

## 4. Cross-App Versatility Proof

| Dimension | `project-1` — **Dr. Bonez** | `project-2` — **Slash It Out!** |
|---|---|---|
| **Genre** | Creepy-funny interactive bone/tendon/ligament anatomy tutor | Open-ended 3-stage sword, body-dodge & diplomacy/genocide action RPG |
| **Tone & UI** | Dark anatomical studio poster aesthetic, floating **comic speech bubble** popping out of Dr. Bonez, 6 inset focus views + Back View | 3 vivid biome arenas (Forest, Lava, Futuristic Tech), glowing sword trail, dodge lane HUD, coin counter (`0 → 500`), stage map |
| **Input Modalities** | Click, inspect, rotate, detach, focus views, text chat, voice mic | Webcam sword slash + webcam body dodge + peaceful hand gestures + voice/text negotiation + full mouse/keyboard fallback |
| **Character Count & Lifecycle** | 1 deeply articulated character (`dr-bonez`) with 15 anatomical Parts | 5 character objects across 3 stages, including live **Form 1 → Form 2 transformations** (`lavars-normal → lavars-rage`, `aegis-normal → aegis-weaponized`) |
| **AI Role** | Answers anatomy questions in creepy-funny voice, highlights bones/tendons/ligaments via `[part:]`, optionally grades open quiz answers via `[event:]` | Live negotiation, riddles, taunts, and dynamic morality via `[event:trust_up]`, `[event:give_coins]`, `[event:tame_success]`, `[event:provoke]` |
| **Win / Goal Loop** | Free exploration + interactive Bone/Tendon/Ligament Quiz | Reach **500 coins** via Taming (Pacifist), Slaying (Genocide, 200 coins each), or Hybrid; death resets coins to 0 with instant replay |

---

## 5. Master Execution Order

1. **Phase 0 (Skeleton Refinements & Cleanup)** — Section 2 above. Gate: `npm run check:boundaries`, `npm run build`, `npm test`, `npm run validate:assets`.
2. **Project 1 (`dr-bonez`)** — Execute `.kiro/specs/dr-bonez/tasks.md` Phases 1–6 (each with full test gate).
3. **Project 2 (`slash-it-out`)** — Execute `.kiro/specs/slash-it-out/tasks.md` Phases 1–6 (each with full test gate). *(Project 1 and Project 2 are completely independent and may be built in either order or in parallel after Phase 0.)*
4. **Final Repository Gate** — From root:
   - `npm run check:boundaries`
   - `npm run build`
   - `npm test` (runs all skeleton + `project-1` + `project-2` unit & property tests)
   - `npm run validate:assets` + workspace `validate:assets` for `project-1` and `project-2`
   - Playwright E2E suites for `project-1` and `project-2` (headless Chromium, zero external network).
