# Implementation Plan — Slash It Out! (`project-2`)

## Prerequisite (Blocking)
Do not start Phase 1 until **Phase 0** in `.kiro/PLAN.md` (lean `skeleton/` refinements: `rt.setFeatures`, `Stage.setBackground/setLighting/setCamera`, `createMediaPipePose` + `classifyBodyDodge`, `$ENV_VAR` secret expansion, `README.md` cleanup) has passed all 4 root gates (`check:boundaries`, `build`, `test`, `validate:assets`).

## Standard Gate (Run sequentially from repo root after each phase)
1. `npm run check:boundaries`
2. `npm run build`
3. `npm test`
4. `npm run validate:assets --workspace project-2`

---

## Tasks

### Phase 1 — Workspace, 5 Character Folders & Deterministic Placeholder Models
- [ ] 1.1 Create `project-2/package.json`, `tsconfig.json`, `vite.config.ts` (mounting `inobServerPlugin({ objectsDir: "./objects" })` + `mediapipeWasm()` plugin matching `playground/vite.config.ts`), `vitest.config.ts`, `playwright.config.ts`, and `index.html`. Declare all 5 `@inob/*` packages in `dependencies`. Run `npm install` at root.
- [ ] 1.2 Create all 5 pure-trait `object.yaml` files (`viper`, `lavars-normal`, `lavars-rage`, `aegis-normal`, `aegis-weaponized`) matching `design.md` (zero removed YAML keys, Ollama primary + `$GEMINI_API_KEY` fallback, distinct personas & voices).
- [ ] 1.3 Add CC0 `.ogg` sounds for all 5 folders (`hit`, `spit`, `hiss`, `roar`, `roar_deep`, `slam`, `rock`, `scan`, `alarm`, `plasma`, `laser`, `deflect`, `tame`, `die`) and record them in root `ASSETS-LICENSE.md` (or ask user if offline/no CC0 pack available).
- [ ] 1.4 Implement deterministic `project-2/scripts/make-placeholders.ts` (`@gltf-transform/core`) generating 5 recognizable GLBs: emerald coiled snake (`viper`), calm mossy turtle (`lavars-normal`), spiked glowing magma turtle (`lavars-rage`), sleek silver humanoid robot (`aegis-normal`), and heavy weaponized cannon mech (`aegis-weaponized`) — each with an `aa` mouth morph target and ≤ 2 MB. Run it + `npm run scan --workspace project-2`.
- [ ] 1.5 Write `project-2/test/placeholders.test.ts` verifying byte-identical determinism, sizes, `aa` mouth morphs, and 6 procedural actions across all 5 GLBs via `@inob/scan`.
- [ ] 1.6 **Checkpoint — Phase 1 Gate:** Run Standard Gate; `validate:assets --workspace project-2` passes all 5 folders with 0 errors.

### Phase 2 — Roster, Pure Game Engine, Coin Economy & Property Tests (Node only)
- [ ] 2.1 Implement `project-2/src/legend-roster.ts`: stage definitions (`forest`, `lava`, `tech`), Form 1 / Form 2 object IDs, HP/damage/telegraph tables, interactive tame tasks (Viper stillness, Lavars volcanic riddle, Aegis-X peace gesture), and offline negotiation prompts/replies.
- [ ] 2.2 Implement `project-2/src/game-engine.ts`: pure `initGameState`, `applySwordSlash` (orb destruction + legend damage + Form 1 → Form 2 transform trigger + slay 200-coin award), `applyNegotiationEvent` (`trust_up`, `give_coins`, `tame_success`, `provoke` with hard 200-coin/legend cap), `tickCombat` (attack spawning, lane/overhead dodge resolution, player death → `coins = 0`), `switchStage`, and `resetForReplay`.
- [ ] 2.3 Write unit tests (`game-engine.test.ts`) covering Viper combat & tame, Lavars Form 1 → Form 2 transformation & riddle tame, Aegis-X Form 1 → Form 2 plasma-orb slash + laser body-dodge & peace-pose tame, mixed-route 500-coin victory, and lethal-hit `coins = 0` + Replay.
- [ ] 2.4 Write property tests (`game-engine.property.test.ts`, ≥ 200 runs each) covering Properties **P1–P5** (coin caps, 500-coin win, death resets coins to 0, transformation monotonicity, slash-vs-dodge contract, no soft-lock).
- [ ] 2.5 Write `project-2/test/content.test.ts`: validates all 5 `object.yaml` files via `@inob/core` + `@inob/scan`, checks every offline line with `@inob/core` `sanitize()` for zero markdown/tag leaks, and verifies Form 2 voices differ cleanly from Form 1 voices.
- [ ] 2.6 **Checkpoint — Phase 2 Gate:** Run Standard Gate; all unit, content, and ≥ 200-run property tests pass.

### Phase 3 — Stage Scene Manager, Live Transformations & Biome Backdrops
- [ ] 3.1 Implement `project-2/src/stage-scene-manager.ts`: boots `createStage(el, { background: null })`, `createRuntime({ stage, serverUrl: "/api", features, pauseOnHidden: true })`, switches Forest / Lava / Tech backdrops & lighting (`stage.setLighting("forest" | "lava" | "tech")`), swaps Form 1 → Form 2 objects via `rt.removeObject` → `rt.addObject` with `obj.addContext(...)`, and fades defeated legends via `obj.render.setOpacity`.
- [ ] 3.2 Write `project-2/test/stage-scene-manager.test.ts` (using `HeadlessRenderer` + mock transports) verifying stage travel preserves coins/HP and Form 1 → Form 2 swaps object IDs while forwarding context.
- [ ] 3.3 **Checkpoint — Phase 3 Gate:** Run Standard Gate.

### Phase 4 — Sword Slash, Body Dodge (Webcam + Fallback) & Combat Overlay
- [ ] 4.1 Implement `project-2/src/sword-dodge-controller.ts`:
  - Integrates `createCameraPipeline` + Phase 0 `createMediaPipePose` + `classifyBodyDodge` (hand swipe → sword slash; body/head lean/duck → dodge lane; `open_palm` / `peace` / stillness → taming tasks) with clear camera privacy gate before `startCamera()`.
  - Integrates `attachPointerFallback` (mouse/touch drag → slash) + keyboard controls (`A`/`D`/`S` or Arrow keys → dodge/duck, `Space` → slash, `P`/`Escape` → pause, ignored while typing in chat).
  - Draws 60 FPS `<canvas>` overlay: glowing sword trail, hit/deflect sparks, destructible orbs (`SLASH!`), lane danger zones & overhead laser beams (`DODGE!` / `DUCK!`).
- [ ] 4.2 **Checkpoint — Phase 4 Gate:** Run Standard Gate.

### Phase 5 — Negotiation Controller, Arena HUD & Main Entry
- [ ] 5.1 Implement `project-2/src/negotiation-controller.ts`: wires `WebSpeechStt` via `rt.attachMic`, invokes `obj.askAI` with `events: ["trust_up", "give_coins", "tame_success", "provoke"]`, translates validated `ai_tag` events into `GameEngine` updates, and handles `ai_failed` + quick-negotiate buttons deterministically offline via `obj.say()`.
- [ ] 5.2 Implement `project-2/src/arena-hud.ts` & `src/styles.css`:
  - Top HUD: Coin progress bar (`0 / 500`), Player HP bar, Stage Map switcher (`Forest: Viper`, `Lava: Lavars`, `Tech: Aegis-X` with status badges), Pause & Settings buttons.
  - Bottom HUD: Dodge lane indicator (`LEFT | CENTER | RIGHT | DUCK`), XSS-safe subtitle box (`toDisplaySpans`), Chat + Mic + Quick-Negotiate action chips, Legend HP & Trust bar.
  - Screens: Title screen ("Play with Camera" / "Play with Mouse & Keyboard"), Pause menu, Victory screen (with Pacifist / Genocide / Mercenary ending rank & stats), Defeat screen (`Coins: 0` + instant **Replay**).
  - Live Settings panel calling `rt.setFeatures(...)` + Relaxed Mode toggle.
- [ ] 5.3 Wire everything in `project-2/src/main.ts` (fixed-step `requestAnimationFrame` loop calling `tickCombat` while unpaused, stage switching, transformations, sound triggers).
- [ ] 5.4 Write `project-2/test/negotiation.test.ts` (using `FakeClock` + `HeadlessRenderer`) verifying AI `[event:]` tag gating, coin cap clamping, and full offline pacifist negotiation when `features.ai === false`.
- [ ] 5.5 **Checkpoint — Phase 5 Gate:** Run Standard Gate.

### Phase 6 — End-to-End Verification & Polish
- [ ] 6.1 Write Playwright E2E tests (`e2e/genocide-run.spec.ts`, `e2e/pacifist-run.spec.ts`, `e2e/death-reset.spec.ts`, `e2e/a11y.spec.ts`) running against Vite preview with mocked `/api/llm` and stubbed `speechSynthesis`:
  - **Genocide Run:** Slash & slay Viper (`+200`), trigger Lavars Form 1 → Form 2 transformation & slay (`+200`), trigger Aegis-X Form 1 → Form 2 transformation, slash plasma orb & dodge laser & slay (`+200`) → Victory screen (`>= 500` coins).
  - **Pacifist Run (AI Off):** Toggle AI off live, travel all 3 stages, negotiate & complete all 3 interactive tame tasks → Victory screen (`500+` coins, Pacifist Legend).
  - **Death Reset:** Take lethal damage in combat → `coins` drops to `0`, Defeat screen appears, click **Replay** → HP `100`, coins `0`, all legends reset to Form 1.
  - **Accessibility:** `axe-core` audit reports 0 serious/critical violations.
- [ ] 6.2 **Final Checkpoint:** Run Standard Gate + `npx playwright test -c project-2/playwright.config.ts`. Confirm zero network calls and zero unintended file changes.
