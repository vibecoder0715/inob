# Implementation Plan — Dr. Bonez (`project-1`)

## Prerequisite (Blocking)
Do not start Phase 1 until **Phase 0** in `.kiro/PLAN.md` (lean `skeleton/` refinements: `rt.setFeatures`, `Stage.setCamera/setBackground/setLighting/setObjectRotationY`, `GlbRenderer.getPartScreenBounds`, `$ENV_VAR` secret expansion, `README.md` cleanup) has passed all 4 root gates (`check:boundaries`, `build`, `test`, `validate:assets`).

## Standard Gate (Run sequentially from repo root after each phase)
1. `npm run check:boundaries`
2. `npm run build`
3. `npm test`
4. `npm run validate:assets --workspace project-1`

---

## Tasks

### Phase 1 — Workspace, Pure-Trait Object Content & Placeholder Model
- [ ] 1.1 Create `project-1/package.json`, `tsconfig.json`, `vite.config.ts` (mounting `inobServerPlugin({ objectsDir: "./objects" })`), `vitest.config.ts`, `playwright.config.ts`, and `index.html`. Ensure all 5 `@inob/*` packages are declared in `dependencies`. Run `npm install` at root.
- [ ] 1.2 Create `project-1/objects/dr-bonez/object.yaml` and `project-1/objects/dr-bonez/persona.md` matching `design.md` (strict pure-trait schema, Ollama primary + `$GEMINI_API_KEY` fallback, creepy-funny skeletal anatomy professor persona).
- [ ] 1.3 Add CC0 `.ogg` sounds (`rattle`, `correct`, `wrong`, `detach`, `attach`, `xray`, `bell`) to `project-1/objects/dr-bonez/sounds/` and record licenses in root `ASSETS-LICENSE.md` (or ask user if offline/no CC0 source available).
- [ ] 1.4 Implement deterministic `project-1/scripts/make-placeholder.ts` (`@gltf-transform/core`) generating `model.glb` with dark sunglasses, ivory skeleton, blue-white ligaments, pink-red tendons, all 15 exact Part names, and `jaw` `aa` morph target. Run it + `npm run scan --workspace project-1`.
- [ ] 1.5 Write `project-1/test/placeholder-model.test.ts` verifying byte-identical determinism, ≤ 2 MB size, all 15 parts, `aa` mouth target, and 6 procedural actions via `@inob/scan`.
- [ ] 1.6 **Checkpoint — Phase 1 Gate:** Run Standard Gate; `validate:assets --workspace project-1` exits 0 with 0 errors.

### Phase 2 — Anatomy Catalog, Pure State Store, Offline Matcher & Property Tests (Node only)
- [ ] 2.1 Implement `project-1/src/bone-catalog.ts`: all 15 `BonePartInfo` entries (exact bone counts, tendon = muscle-to-bone, ligament = bone-to-bone, creepy-funny facts), 7 `FOCUS_VIEWS` (Front, Back View, Skull, Spine, Hand, Foot, Knee Joint with Ligament/Tendon callouts), and 15+ `QUIZ_BANK` questions.
- [ ] 2.2 Implement `project-1/src/anatomy-store.ts`: pure `initAnatomyState`, `reduceAnatomy`, and deterministic seeded `pickQuizOrder`.
- [ ] 2.3 Implement `project-1/src/offline-matcher.ts`: pure `classifyUserInput` recognizing view/layer/quiz commands, tendon-vs-ligament questions, and all 15 anatomical structures.
- [ ] 2.4 Write unit tests (`anatomy-store.test.ts`, `offline-matcher.test.ts`) and property tests (`anatomy-store.property.test.ts`, ≥ 200 runs covering Properties P1–P3, P5).
- [ ] 2.5 Write `project-1/test/content.test.ts`: validates `object.yaml` with `@inob/core` + `@inob/scan`, confirms every Part in `ai.parts` exists in `manifest.json` & `bone-catalog.ts`, confirms exact bone-count and tendon/ligament accuracy, and verifies Property P4 (`sanitize()` speech free of markdown/tags).
- [ ] 2.6 **Checkpoint — Phase 2 Gate:** Run Standard Gate; all unit, content, and ≥ 200-run property tests pass.

### Phase 3 — Scene Controller, Focus Views, Part Interaction & Floating Comic Bubble
- [ ] 3.1 Implement `project-1/src/scene-controller.ts`: boots `createStage(el, { background: null })`, `stage.setLighting("studio")`, `createRuntime({ stage, serverUrl: "/api", features })`, `rt.addObject("dr-bonez")`, focus-view camera/rotation transitions (`setCamera`, `setObjectRotationY`), and `WebSpeechStt` mic wiring via `rt.attachMic`.
- [ ] 3.2 Implement `project-1/src/part-interaction.ts`: handles `rt.on("click")` part selection, horizontal drag-to-rotate on empty stage, drag-to-detach (`>= 80 px` with 2D ghost label → `obj.render.detach(part, { slot, instant })`), `attach(part)`, and 3-way layer opacity (`setPartOpacity` for `all` / `soft_focus` / `bones_only`).
- [ ] 3.3 Implement `project-1/src/bubble-overlay.ts`: floating comic speech bubble anchored to `obj.render.getPartScreenBounds("skull") ?? obj.render.getScreenBounds()` with directional tail, viewport clamping, streaming updates (`ai_token` / `subtitle`), XSS-safe `toDisplaySpans` rendering, and dynamic Knee Joint callout pins (`Ligament: Bone to Bone`, `Tendon: Muscle to Bone`).
- [ ] 3.4 Write jsdom unit tests (`bubble-overlay.test.ts` verifying anchoring, clamping, text-node-only rendering, and Knee callout pins).
- [ ] 3.5 **Checkpoint — Phase 3 Gate:** Run Standard Gate.

### Phase 4 — Quiz Controller, AI/Offline Q&A & Studio UI
- [ ] 4.1 Implement `project-1/src/quiz-controller.ts`: seeded 5-question rounds, `speech_end` pacing (with fixed delay when TTS is off and 15 s safety cap), direct grading via `AnatomyStore`, and `[event:answer_correct|answer_wrong]` AI grading for unclear answers.
- [ ] 4.2 Implement `project-1/src/studio-ui.ts` & `src/styles.css`: dark anatomical poster aesthetic (inspired by reference image), left-side inset Focus View cards (`Skull`, `Spine (33 Segments / 26 Bones)`, `Hand (27 Bones)`, `Foot (26 Bones)`), top-right `Back View` pill, bottom-right `Knee Joint` callout toggle, Layer Mode bar, keyboard-accessible roving-focus Anatomy Directory, Detached Parts Tray, Chat + Mic bar, Transcript Drawer, and live Settings toggles calling `rt.setFeatures(...)`.
- [ ] 4.3 Wire everything in `project-1/src/main.ts` (including `?seed=N` parsing, `ai_failed` seamless offline fallback via `offline-matcher.ts`, and `prefers-reduced-motion`).
- [ ] 4.4 Write `project-1/test/quiz-controller.test.ts` using `FakeClock` + `HeadlessRenderer` from `@inob/runtime` verifying full 5-question quiz flow, AI grading gate, and pause/resume.
- [ ] 4.5 **Checkpoint — Phase 4 Gate:** Run Standard Gate.

### Phase 5 — End-to-End Verification & Polish
- [ ] 5.1 Write Playwright E2E tests (`e2e/anatomy-explore.spec.ts`, `e2e/quiz-offline.spec.ts`, `e2e/a11y.spec.ts`) running against Vite preview with mocked `/api/llm` and stubbed `speechSynthesis`:
  - Click `knee_ligament` & `patellar_tendon` → pop-out comic speech bubble appears near Dr. Bonez with exact tendon/ligament facts.
  - Click `Back View` & `Knee Joint` focus buttons → rotation/camera updates and Knee callout pins render.
  - Detach a part & click "Put All Back"; switch Layer Mode to `Highlight Tendons & Ligaments`.
  - Toggle AI Off live (`setFeatures`) and complete a seeded 5-question quiz (`?seed=1`).
  - `axe-core` audit reports 0 serious/critical issues.
- [ ] 5.2 **Final Checkpoint:** Run Standard Gate + `npx playwright test -c project-1/playwright.config.ts`. Confirm zero network calls and zero skeleton modifications.
