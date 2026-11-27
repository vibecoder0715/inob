# Implementation Plan: Dr. Bonez Anatomy Tutor (project-1)

## Overview

This plan builds the Dr. Bonez app in `/project-1` on top of the finished `inob-skeleton` packages. It follows the seven build phases of `design.md` › "Build-phase plan with test gates". Each phase ends with a checkpoint that runs the gate commands and must exit 0 before the next phase starts. All code is TypeScript (strict), plain DOM and custom elements, with vitest + fast-check for unit, property, and content tests and Playwright for end-to-end tests.

**Dependency (blocking).** Do not start any task in this plan until the `inob-skeleton` spec (`.kiro/specs/inob-skeleton/tasks.md`) has passed every checkpoint, including its final task 43 ("Final checkpoint: full suite and acceptance"). Before task 1.1, confirm that `npm test`, `npm run build`, and `npm run check:boundaries` exit 0 at the repository root with the skeleton alone. If any skeleton capability listed in `requirements.md` section 12 is missing or behaves differently, stop and report it as a gap against the `inob-skeleton` spec (Requirement 44.3). Never patch, fork, or deep-import skeleton code from `/project-1`.

**How to read a task.** Each task names the exact files to create or change, the `design.md` section to implement (paths like `design.md › Components and interfaces › src/organ-of.ts`), and the requirement clauses it satisfies. The design contains the full code of most modules; implement it as written unless a task says otherwise, then fix type errors against the real skeleton types. Read `.kiro/specs/inob-skeleton/design.md` for the exact signatures of every `@inob/*` export you call.

**Gate commands.** Run every command from the repository root (`c:\Users\User\Downloads\inob`) unless noted. A gate passes only when every command exits 0. On any failure: read the output, fix the cause in `/project-1` (or report a skeleton gap), and rerun the whole gate from the first command. Repeat until all pass.

```
npm run check:boundaries
npm test
npm run validate:assets
npm run build
```

Phases 6 and 7 add the end-to-end gate, run from `project-1/` (run `npx playwright install chromium` once first):

```
npx playwright test --project project-1
```

## Tasks

- [ ] 1. Phase 1: Workspace package and assets
  - [ ] 1.1 Create the project-1 workspace package, TypeScript config, and vitest config
    - Create `project-1/package.json` exactly as in `design.md` › "File tree of project-1/" › "package.json", and add `jsdom` (for element tests) to `devDependencies`. Keep the name `project-1` and the scripts `dev`, `build`, `preview`, `test`, `test:e2e`, `scan`, `validate:assets`, `make:placeholder`.
    - Create `project-1/tsconfig.json` from `design.md` › "tsconfig.json". If `tsc -b` reports TS6059 (files outside `rootDir`) or a composite/emit error, drop `rootDir` or set it to `"."` and keep `noEmit`; `strict` must stay on through `../tsconfig.base.json`.
    - Create `project-1/vitest.config.ts` from `design.md` › "vitest.config.ts". Create `project-1/test/helpers/fc-setup.ts` that calls `fc.configureGlobal({ numRuns: 200 })`. Element tests may select jsdom with a `// @vitest-environment jsdom` docblock instead of `environmentMatchGlobs` if vitest 3 warns about the deprecated option.
    - Confirm the root `package.json` lists `project-1` in `workspaces`, that the root `vitest.config.ts` picks up `project-*/vitest.config.ts`, and that root `dev:anatomy` starts the Dev_Proxy with this app. Change only what is missing.
    - Run `npm install` at the root.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.5, 2.6, 2.10_

  - [ ] 1.2 Create the Vite config, index.html, folder layout, and a temporary entry
    - Create `project-1/vite.config.ts` from `design.md` › "vite.config.ts (the only file importing @inob/adapters/vite)", including `inobAssets({ include: ["vad", "decider", "kokoro"], proxyUrl })`, the `copyObjects()` build plugin, and the dev `/api` proxy.
    - Create `project-1/index.html` from `design.md` › "index.html" (`lang="en"`, title "Dr. Bonez's Anatomy Class", `#app`, module script `/src/main.ts`).
    - Create the folders `project-1/src/`, `project-1/objects/dr-bonez/sounds/`, `project-1/scripts/`, `project-1/test/helpers/`, `project-1/e2e/`, `project-1/public/` (empty folders get a `.gitkeep`).
    - Create a temporary `project-1/src/main.ts` that imports `@inob/runtime/theme.css` and writes the `h1` "Dr. Bonez's Anatomy Class" into `#app`, so `npm run build` succeeds. Task 5.5 replaces this file.
    - _Requirements: 1.5, 1.6, 2.1, 3.4, 9.2, 34.1, 34.2_

  - [ ] 1.3 Implement `organOf` and the Display_Labels
    - Create `project-1/src/organ-of.ts` from `design.md` › "Components and interfaces" › "src/organ-of.ts — the only hardcoded organ data": `OrganGroup`, `GROUP_LABEL`, `PART_LABEL`, `organOf(part, organParts)`, `partLabel(part)` (underscores to spaces when no label exists).
    - This is the only file with hardcoded organ data.
    - _Requirements: 7.10, 9.7, 9.8, 39.10_

  - [ ] 1.4 Write unit tests for `organOf`
    - Create `project-1/test/organ-of.test.ts` with the cases `lungs_left` → `lungs`, `kidneys_right` → `kidneys`, `heart` → `heart`, `skeleton_body` → `bones`, an unknown name → `bones`, and `partLabel("kidneys_left")` → "Left kidney".
    - _Requirements: 36.2_

  - [ ] 1.5 Implement the Placeholder_Generator
    - Create `project-1/scripts/make-placeholder.ts` from `design.md` › "Target content files" › "scripts/make-placeholder.ts — Placeholder_Generator". Use `@gltf-transform/core` in Node only. Export a `makePlaceholder(outPath: string): Promise<void>` function and run it on `objects/dr-bonez/model.glb` when the file is executed directly, so the test in task 1.6 can call it with a temp path.
    - Output: 9 Organ_Part meshes with the exact names of Requirement 5.1 in distinct cartoon colors, one `skeleton_body` mesh, one `jaw` mesh with one morph target `aa`, zero animation clips, no timestamps or random values.
    - The Part names and the `aa` morph target follow the Real_Model naming, so the later model swap needs no code change.
    - _Requirements: 2.8, 5.1, 5.2, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

  - [ ] 1.6 Write unit tests for the Placeholder_Generator
    - Create `project-1/test/placeholder-model.test.ts`: run `makePlaceholder` twice into a temp folder (`node:os` `tmpdir`) and assert identical bytes; scan the result with the `@inob/scan` API and assert the 9 Organ_Parts plus `skeleton_body` and `jaw`, the 6 Procedural_Actions (`lunge`, `shake`, `hop`, `spin`, `squash`, `idle-bob`), `mouth` containing shape `aa` on mesh `jaw`, and a file size of at most 2 MB.
    - _Requirements: 36.8, 6.4, 6.5, 6.6_

  - [ ] 1.7 Write object.yaml and persona.md
    - Create `project-1/objects/dr-bonez/object.yaml` with the exact content of `design.md` › "Target content files" › "objects/dr-bonez/object.yaml" (identical to `requirements.md` section 9).
    - Create `project-1/objects/dr-bonez/persona.md` with the exact content of `design.md` › "objects/dr-bonez/persona.md" (identical to `requirements.md` section 10).
    - Confirm the two `brain` model ids against the current Gemini and NVIDIA free tiers (skeleton design, open decision 4). Change only the `model` values if a name is outdated; keep `key: GEMINI_KEY_1` and `key: NVIDIA_KEY_1`.
    - Do not add `claim`, `after_ms`, `fanout`, `by_state`, or `emit` fields.
    - The YAML handlers and guards implement the rules clauses below; the property tests of Phase 2 and the controller tests check them through `step`.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 11.5, 11.6, 11.8, 14.6, 14.7, 14.8, 15.5, 15.6, 15.7, 16.3, 16.4, 21.3, 21.5, 21.8, 22.1, 22.2, 22.3, 22.7, 23.2, 23.3, 23.4, 28.2, 32.1, 32.6_

  - [ ] 1.8 Add the CC0 sound files and their license rows
    - Add `correct.ogg`, `wrong.ogg`, `detach.ogg`, `attach.ogg`, `bell.ogg`, `xray.ogg`, `rattle.ogg` to `project-1/objects/dr-bonez/sounds/` from CC0 sources (for example Kenney audio packs). Convert to OGG if needed, keep each file short, peak at or below −3 dBFS, and keep loudness within 6 dB of each other.
    - If the agent cannot download CC0 audio in this environment, stop and ask the user to supply the 7 files; do not generate or invent license data.
    - Add rows to the root `ASSETS-LICENSE.md`: one row per sound (path, source URL, author, license, changes made) and one row for `project-1/objects/dr-bonez/model.glb` as original work under the repository MIT license (`design.md` › "ASSETS-LICENSE.md rows (repository root)").
    - _Requirements: 4.1, 4.5, 6.7, 29.3, 29.5_

  - [ ] 1.9 Generate the placeholder model, the manifest, and the objects index
    - Run `npm run make:placeholder --workspace project-1`, then `npm run scan --workspace project-1`. Commit the generated `project-1/objects/dr-bonez/model.glb`, `project-1/objects/dr-bonez/manifest.json`, and `project-1/objects/objects-index.json`.
    - Check that `objects-index.json` lists `dr-bonez` with tags `teacher` and `anatomy` (`design.md` › "Data models" › "objects-index.json (generated)"), and that `manifest.json` lists the 11 Parts, the 6 Procedural_Actions, and `mouth` `aa`.
    - Run `npm run validate:assets --workspace project-1` and fix every error and warning in `object.yaml` or the assets (never in the skeleton).
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.6, 6.6, 33.5_

  - [ ] 1.10 Implement config access and App_Event helpers
    - Create `project-1/src/config-access.ts` from `design.md` › "src/config-access.ts — read everything else from the ObjectConfig": `loadConfig(yamlText, manifest)` returning `LoadedConfig` (`organParts`, `questionBank`, `questionText`, `expectOf`, `minConfidence`).
    - Create `project-1/src/app-events.ts` from `design.md` › "src/app-events.ts — App_Event names and publish helpers": `OBJECT_ID`, `AppEventName`, `Via`, `publishApp`, `emit`, `AppState`, `onState`.
    - Fix types against the real `@inob/core` (`ObjectConfig`, `Manifest`, handler entry shapes) and `@inob/runtime` (`Runtime.publish`, `Runtime.on`) exports.
    - _Requirements: 14.10, 20.8, 21.11, 24.1, 24.8_

  - [ ]* 1.11 Write unit tests for config access
    - Create `project-1/test/config-access.test.ts`: with the real `object.yaml` and the generated `manifest.json`, assert `questionBank` is `q01`…`q14` sorted, `expectOf.get("q10")` is `kidneys`, `questionText.get("q01")` is the q01 bark line, `organParts` has 9 entries, and `minConfidence` is 0.7.
    - _Requirements: 21.11, 20.8_

- [ ] 2. Checkpoint: Phase 1 gate
  - Run `npm run make:placeholder --workspace project-1`, then `npm run scan`, then `git status --porcelain project-1/objects` and confirm the regenerated `model.glb` and `manifest.json` are byte-identical to the committed ones.
  - Check sizes with `node -e "const fs=require('fs'),p=require('path');const w=d=>fs.readdirSync(d).flatMap(f=>{const q=p.join(d,f);return fs.statSync(q).isDirectory()?w(q):[q]});const fl=w('project-1/objects/dr-bonez');const big=fl.filter(f=>fs.statSync(f).size>25e6);const tot=fl.reduce((s,f)=>s+fs.statSync(f).size,0);const glb=fs.statSync('project-1/objects/dr-bonez/model.glb').size;console.log({tot,glb,big});if(tot>15e6||glb>2e6||big.length)process.exit(1)"` (folder ≤15 MB, `model.glb` ≤2 MB, no file >25 MB).
  - Run the gate: `npm run check:boundaries`, `npm test`, `npm run validate:assets`, `npm run build`. `validate:assets` must report zero errors and zero warnings.
  - Allowed exception in checkpoints 2 and 4 only: `check:boundaries` may report that project-1 source does not yet import from `@inob/adapters/*` or `@inob/proxy/client` (module coverage, Requirement 3.4), because `scene-setup.ts` and `decider.ts` arrive in Phase 3. Every other finding must be zero. Do not add placeholder imports to silence it.
  - On any failure, fix and rerun the whole gate. Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 2.3, 2.4, 3.3, 4.3, 4.4, 6.5, 6.6, 33.5_

- [ ] 3. Phase 2: Rules property tests and content tests (Node only)
  - [ ] 3.1 Create the shared test helpers
    - Create `project-1/test/helpers/load-config.ts`, `project-1/test/helpers/fake-runtime.ts`, and `project-1/test/helpers/fc-arbitraries.ts` from `design.md` › "Testing strategy" › "Test helpers".
    - `fake-runtime.ts` runs the real `object.yaml` through `@inob/core` `initState`/`step`, emits the `state` channel after every Event (Set State_Vars as sorted arrays), and exposes `publish`, `on`, `onBeforeReply`, `getObject`, `isPaused`, `_state`, `_reactions`, `_callHook`, `_emitReaction`, `_emitSpeech`. Also record the `logs` that `step` returns so P8 can check for `E_ENGINE`.
    - `fc-arbitraries.ts` exports `ORGAN_PARTS`, `GROUPS`, `QIDS`, `anyEvent()` (every App_Event name plus `answer_correct`, `answer_wrong`, `start`, `timer.idle`, with valid, Bone_Part, junk, and missing payload fields), and `eventSeq()` (1 to 200 Events). Add a variant that sometimes drops payload fields entirely.
    - Read `PLACEHOLDER_MANIFEST` in `load-config.ts` from the generated `objects/dr-bonez/manifest.json` instead of a hardcoded copy if the types allow, so tests follow the real Manifest.
    - _Requirements: 36.9, 37.1_

  - [ ] 3.2 Write property test for the detach invariant
    - In `project-1/test/dr-bonez-rules.property.test.ts`, add the test for **Property 1: detach set stays valid** (`design.md` › "Correctness Properties"): over `eventSeq()` through `step`, after every Event `detached` ⊆ the 9 Organ_Parts and `detached_count === detached.size`.
    - Start the test with `// Feature: dr-bonez-anatomy-tutor, Property 1: detach set stays valid | Validates: Requirements 14.6, 14.7, 15.8, 37.2, 37.3`. At least 200 runs.
    - **Property 1: detach set stays valid**
    - **Validates: Requirements 14.6, 14.7, 15.8, 37.2, 37.3**

  - [ ] 3.3 Write property test for quiz score bounds
    - In `project-1/test/dr-bonez-rules.property.test.ts`, add **Property 2: quiz score within asked within round length**: after every Event `0 <= score <= asked <= 5`. Tag comment as in task 3.2 with this property's number, title, and clauses.
    - **Property 2: quiz score within asked within round length**
    - **Validates: Requirements 22.4, 22.5, 37.4**

  - [ ] 3.4 Write property test for best streak
    - In `project-1/test/dr-bonez-rules.property.test.ts`, add **Property 3: best streak never below current streak**: after every Event `best_streak >= streak`, and both stay within 0 to 99. Tag comment as in task 3.2.
    - **Property 3: best streak never below current streak**
    - **Validates: Requirements 22.6, 37.5**

  - [ ] 3.5 Write property test for score monotonicity within a round
    - In `project-1/test/dr-bonez-rules.property.test.ts`, add **Property 4: score does not fall during a round**: between two `quiz_start` Events that begin a round (`quiz_active` false → true), `score` is non-decreasing, and `score` rises by at most 1 between two consecutive `quiz_ask` Events that open a question (`awaiting` false → true). Tag comment as in task 3.2.
    - **Property 4: score does not fall during a round**
    - **Validates: Requirements 22.8, 37.6, 37.8**

  - [ ] 3.6 Write property test for the detach guard
    - In `project-1/test/dr-bonez-rules.property.test.ts`, add **Property 5: detach guard rejects invalid and duplicate parts**: from a random reachable state (built by a random prefix sequence), an `organ_detach` with a Bone_Part, a junk name, a missing `part`, or an already-detached organ leaves state deep-equal and produces zero Reactions; with an attached Organ_Part it adds the Part and plays `Oops` + `detach`. Tag comment as in task 3.2.
    - **Property 5: detach guard rejects invalid and duplicate parts**
    - **Validates: Requirements 14.6, 14.7, 37.2**

  - [ ] 3.7 Write property test for AI grading guards
    - In `project-1/test/dr-bonez-rules.property.test.ts`, add **Property 6: AI grading only for open unclear questions**: from a random reachable state, `answer_correct`/`answer_wrong` change state or produce Reactions only when `awaiting && ai_may_grade` held before the Event. Tag comment as in task 3.2.
    - **Property 6: AI grading only for open unclear questions**
    - **Validates: Requirements 23.5, 23.6, 37.7**

  - [ ] 3.8 Write property test for playable actions
    - In `project-1/test/dr-bonez-rules.property.test.ts`, add **Property 7: every reaction action is playable**: every Action in every Reaction is a Manifest Action of the generated `manifest.json` or an `alias` key whose value is a Manifest Action. Tag comment as in task 3.2.
    - **Property 7: every reaction action is playable**
    - **Validates: Requirements 37.9, 19.2**

  - [ ] 3.9 Write property test for determinism and engine errors
    - In `project-1/test/dr-bonez-rules.property.test.ts`, add **Property 8: step is deterministic and never errors**: the same sequence run twice gives deep-equal states and reactions, and no `E_ENGINE` log entry appears (see the sample in `design.md` › "Sample test code"). Tag comment as in task 3.2.
    - **Property 8: step is deterministic and never errors**
    - **Validates: Requirements 37.1, 37.10**

  - [ ] 3.10 Write property test for `organOf`
    - Create `project-1/test/organ-of.property.test.ts` with **Property 10: organOf is total and in-range**: for any string, `organOf` returns a `decide.organ` label of the real `object.yaml` other than `none`; for every Organ_Part it returns a value of the `quiz_expect` enum other than `none`. Read both label sets from the parsed YAML, not from constants. Tag comment format of Requirement 37.11, at least 200 runs.
    - **Property 10: organOf is total and in-range**
    - **Validates: Requirements 7.10, 38.2, 38.5**

  - [ ] 3.11 Draft the content review
    - Create `project-1/CONTENT-REVIEW.md` (`design.md` › "Supporting documents" › CONTENT-REVIEW.md): one table row per distinct line in every `fact_*` bark, every `replies` line, every `qNN` bark, `tickle`, and the joke and help lines. Columns: id (for example `fact_heart#1`, `reply.ask_organ.heart#2`, `q10`), exact line text, source link (NHS, KidsHealth, a university, or a children's hospital site), expected Organ_Group for questions, pass mark, notes.
    - Check each fact against its source and confirm each question has exactly one correct Organ_Group and words a 10-year-old can read, with at most 20 words per sentence. Fix a wrong line in `object.yaml` and in this file in the same change.
    - Fill the pass mark with `pass` only for lines you checked against a source. Add a "Human sign-off" block at the top with empty `Reviewer:` and `Date:` fields for the user to complete before the deadline.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6_

  - [ ] 3.12 Write content tests for structure and organ coverage
    - Create `project-1/test/content.test.ts` (`design.md` › "Testing strategy" › "Content tests (content.test.ts)") with: parse with `@inob/core` with zero issues; run the `@inob/scan` validator on `objects/dr-bonez` with zero errors and zero warnings; every Organ_Group except `bones` has a `fact_<group>` bark with ≥2 lines and an `ask_organ` reply with ≥2 lines; every `qNN` has one bark line, exactly one `quiz_ask` entry, and a `quiz_expect` that maps to ≥1 Manifest Part through `organOf`; every Organ_Group except `bones` answers ≥1 question; `ai.parts`, the `organ_detach` list literal, and the `body_reset` removed values are the same set and all are Manifest Parts; no State_Var name equals an Organ_Part, Organ_Group, or Question_Id; every Organ_Part has a Display_Label; `persona.md` ≤2500 characters.
    - Use `@inob/scan` (Node), not `@inob/scan/browser`.
    - _Requirements: 3.5, 39.1, 39.2, 39.3, 39.4, 39.5, 39.9, 39.10, 7.6, 7.7, 7.11_

  - [ ] 3.13 Write content tests for line limits and the phrase table
    - In `project-1/test/content.test.ts`, add: every bark line ≤120 characters, every reply line ≤160 characters, every sentence ≤20 words.
    - Add a phrase table of at least 20 inputs run through `KeywordDecider` and the Reply_Selector of `@inob/core`, including "what does the heart do?", "tell me about the lungs", "how do kidneys work", "start the quiz", "turn on the x-ray", "tell me a joke", and "hello", each asserting the expected Tier 1 reply (`when` match). Include at least one input per Organ_Group and one that falls to `{ default: true }`.
    - _Requirements: 39.6, 39.8, 7.8, 8.3, 17.3, 17.6_

  - [ ] 3.14 Write content tests for content-review coverage
    - In `project-1/test/content.test.ts`, add: every fact line, reply line, and question line of `object.yaml` appears verbatim in `CONTENT-REVIEW.md` in a row with an `http(s)://` source link and the pass mark `pass`.
    - _Requirements: 39.7, 8.1, 8.6_

  - [ ] 3.15 Write property test for markup-free speech text
    - In `project-1/test/content.test.ts`, add **Property 12: speech text carries no markup**: with `fc.constantFrom(...allReplyAndBarkLines)`, the skeleton Sanitizer from `@inob/core` turns each line into Speech_Text with zero `*`, `#`, `[`, `]`, or backtick characters and no `[tag:...]` sequence. Tag comment format of Requirement 37.11, at least 200 runs.
    - **Property 12: speech text carries no markup**
    - **Validates: Requirements 25.3, 26.3**

- [ ] 4. Checkpoint: Phase 2 gate
  - Run the gate: `npm run check:boundaries`, `npm test`, `npm run validate:assets`, `npm run build`.
  - Confirm in the vitest output that every property test ran at least 200 runs and that `content.test.ts` is green. The module-coverage exception of checkpoint 2 still applies; nothing else may fail.
  - On any failure, fix and rerun the whole gate. A property failure is a real bug: fix `object.yaml` (keeping `requirements.md` section 9 in sync and asking the user first if the target content must change) or the test helper, never weaken the property. Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 2.10, 37.11, 38.5_

- [ ] 5. Phase 3: Scene setup and classroom shell
  - [ ] 5.1 Implement the decide function
    - Create `project-1/src/decider.ts` from `design.md` › "src/decider.ts — build the createRuntime `decide` function": `buildDecide()` returns `decide(inst, text)`, `ready()`, and `onProgress(fn)`. Use `LocalDecider` from `@inob/adapters/decider` when ready and `KeywordDecider` from `@inob/core` while it loads, if it fails, or if it throws. `decide` never throws.
    - Match the real `RuntimeOptions.decide` signature and `LocalDecider` API in `.kiro/specs/inob-skeleton/design.md`; adjust only types and method names.
    - _Requirements: 3.4, 17.2, 28.5, 28.6_

  - [ ] 5.2 Implement Scene_Setup
    - Create `project-1/src/scene-setup.ts` from `design.md` › "src/scene-setup.ts": `setupScene(deps)` calls `createRuntime({ proxyUrl, stage, decide, transports: { llm: streamLlm } })` (D7, Skeleton Req 39.9), shows `<inob-loading>` items `model`, `sounds`, `decider`, calls `loadObjectsByTag(rt, indexUrl, ["teacher", "anatomy"], { limit: 1 })`, checks the five Part methods (`detach`, `attach`, `isDetached`, `movePart`, `setPartOpacity`) and fails the load naming any missing one, builds `organPartsOrdered` (`ai.parts` ∩ Manifest Parts in `ai.parts` order), warns for a missing Display_Label, closes the loading screen, and offers retry on failure.
    - Also export `parseSeed(search: string): number | null` from this file (the logic of `parseSeed` in `design.md` › "src/main.ts — entry point") so `scene-setup.test.ts` can test it; `main.ts` imports it. Non-integer values return `null`.
    - The Proxy URL is `import.meta.env.VITE_INOB_PUBLIC_PROXY_URL ?? "/api"`.
    - The design imports `PartAdapter` from `./organ-controller.js`, which does not exist until task 7.1. Create `project-1/src/part-adapter.ts` with the `PartAdapter` type from `design.md` › "src/organ-controller.ts" and import it from there; task 7.1 re-exports it from `organ-controller.ts`.
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 3.4_

  - [ ] 5.3 Write unit tests for Scene_Setup
    - Create `project-1/test/scene-setup.test.ts` (jsdom). Mock `@inob/runtime` (`createRuntime`, `loadObjectsByTag`) and `fetch` with `vi.mock`; use stub `stageEl` and `loadingEl` objects.
    - Cases: `createRuntime` receives `transports.llm === streamLlm` from `@inob/proxy/client`; the Proxy URL defaults to `/api`; `loadObjectsByTag` receives the index URL, `["teacher", "anatomy"]`, and `{ limit: 1 }`; `organPartsOrdered` equals `ai.parts` ∩ Manifest Parts; a Part without a Display_Label logs one `console.warn`; `parseSeed("?seed=42")` is 42 and `parseSeed("?seed=abc")` is `null`; a failed load calls `loadingEl.fail` with a retry callback, and calling retry resolves the scene; an adapter missing `setPartOpacity` fails the load with a message naming `setPartOpacity`; a successful load calls `loadingEl.close()` (jsdom smoke boot).
    - _Requirements: 36.7, 9.4, 9.5, 9.6, 9.9, 9.10_

  - [ ] 5.4 Implement the Classroom_View, styles, and backdrop
    - Create `project-1/src/classroom-view.ts` from `design.md` › "src/classroom-view.ts": `buildClassroom(root)` (header with `h1`, X-ray button, `<inob-source-badge>`, `<inob-settings hide="camera">`; `main` with `<inob-stage background="transparent" lighting="candle" fog="none" slot-fit="contain" aria-label="Dr. Bonez, the skeleton teacher">`, inline SVG candles, `<inob-subtitle>`, `<inob-chat>` with placeholder "Ask Dr. Bonez about any organ…", the AI notice; `aside` with `<dr-quiz-panel>`, `<dr-organ-list>`, `<dr-organ-tray>`; `<inob-loading>`) and `wireClassroom(refs, rt, store)`, where `store` is the page-wide store from `getSettingsStore()`.
    - Check the real `<inob-subtitle>` API and set the speaker name "Dr. Bonez" if it is not taken from the Object name automatically.
    - Create `project-1/src/styles.css` from `design.md` › "src/styles.css (shape)" (Theme_Token overrides only, chalkboard, candle flicker under 3 flashes per second, reduced-motion stop, 24×24 minimum buttons, one-column stacking below 1024 px in the order stage, subtitle, chat, quiz, organs, tray).
    - Create `project-1/public/classroom-bg.svg`: original night-purple wall and chalkboard artwork drawn in SVG, no external assets.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 16.1, 16.2, 17.1, 26.1, 26.5, 27.1, 29.1, 29.2, 29.3, 29.4, 30.3, 30.4, 31.1_

  - [ ] 5.5 Write the Phase 3 entry point
    - Replace `project-1/src/main.ts` with the first part of `design.md` › "src/main.ts — entry point": import `@inob/runtime/ui`, `@inob/runtime/theme.css`, `./styles.css`; build the classroom; `const store = getSettingsStore()` (never `new SettingsStore()`); build the decider and forward its progress to `<inob-loading>`; call `setupScene`; `void decider.ready()`; call `wireClassroom`; forward the chat `text` CustomEvent to `rt.publish({ name: "text", source: "text", target, payload: { text } })`; read the seed with `parseSeed(location.search) ?? time-based seed`.
    - Leave out the organ, quiz, and command controllers for now; tasks 7.12 and 9.9 add them. The app panels are not registered yet, so their tags render as empty unknown elements.
    - _Requirements: 9.1, 9.5, 17.2, 18.8, 27.3, 27.6, 32.3_

  - [ ]* 5.6 Write unit tests for the Classroom_View
    - Create `project-1/test/classroom-view.test.ts` (jsdom, stub store with `get`/`onChange`): one `h1` "Dr. Bonez's Anatomy Class", `header`/`main`/`aside` landmarks, the AI notice text when `aiMode` is `auto` or `fallback` and empty when `off`, the X-ray button `aria-pressed` follows a published `xray` state, `<inob-settings>` has `hide="camera"`.
    - _Requirements: 10.2, 10.6, 16.1, 30.4_

- [ ] 6. Checkpoint: Phase 3 gate
  - Run the gate: `npm run check:boundaries`, `npm test`, `npm run validate:assets`, `npm run build`. From this checkpoint on, `check:boundaries` must report zero findings, including module coverage for `@inob/core`, `@inob/runtime`, `@inob/runtime/ui`, `@inob/adapters/render`, `@inob/adapters/decider`, and `@inob/proxy/client`. `@inob/adapters/stt` and `@inob/adapters/tts` coverage is added in task 11.2; if the checker reports only those two, note it and continue.
  - Confirm `scene-setup.test.ts` shows `createRuntime` received `transports: { llm: streamLlm }`.
  - On any failure, fix and rerun the whole gate. Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 3.1, 3.2, 3.3, 9.1, 36.7_

- [ ] 7. Phase 4: Organ interaction
  - [ ] 7.1 Implement the Organ_Controller
    - Create `project-1/src/organ-controller.ts` from `design.md` › "src/organ-controller.ts": re-export `PartAdapter` from `./part-adapter.js` (task 5.2), `OrganController` with pointer handling (click <12 px → `pick` → `organ_select` or `quiz_answer`; drag ≥12 px on an Organ_Part with `movePart` and a ghost label; drop ≥80 px → `organ_detach`/`organ_attach`; drop <80 px or Escape → cancel and snap back), `handleKey(e, focusedPart)` for Enter/Space/D/Escape, and the `detached` mirror (`detach(part, { slot, instant })` for added Parts, `attach(part)` for removed).
    - Key listeners attach only to the Stage element and are called by the Organ_List, never on `window` or `document`, so typing in the chat box triggers nothing.
    - Under reduced motion, the ghost has no transition and `detach`/`attach` use `instant: true`.
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 12.4, 12.5, 12.6, 12.7, 12.9, 14.1, 14.2, 14.3, 14.4, 14.5, 14.9, 14.10, 30.2, 30.6, 31.2_

  - [ ] 7.2 Write unit tests for the Organ_Controller
    - Create `project-1/test/organ-controller.test.ts` (`// @vitest-environment jsdom`) from `design.md` › "Sample test code" › `test/organ-controller.test.ts`, using the fake runtime from task 3.1. If jsdom lacks `PointerEvent`, add `project-1/test/helpers/pointer-event.ts` that defines it as a `MouseEvent` subclass and import it first.
    - Cases: click <12 px on an Organ_Part → `organ_select`; same while `awaiting` → `quiz_answer`; Bone_Part while `awaiting` → nothing; `pick` null → nothing; drag ≥80 px on an attached Organ_Part → `organ_detach`; same on a detached Organ_Part → `organ_attach`; drag <80 px → nothing; Escape during a drag → nothing; Enter, Space, D, and Escape through `handleKey` → the right Events; a D keydown dispatched on a chat `<input>` outside the Stage → nothing; a `detached` change → `detach` with tray slots and `attach` for removed Parts; and Scene_Setup refuses an adapter without `detach`, so the controller makes zero calls to it.
    - _Requirements: 36.1, 12.9, 14.9_

  - [ ] 7.3 Write property test for one Event per pointer gesture
    - Create `project-1/test/organ-controller.property.test.ts` (`// @vitest-environment jsdom`, pointer helper from task 7.2) for the Organ_Controller half of **Property 11: controllers publish at most one event per input**: for random pointer paths (press, 0–10 moves, then release or Escape cancel), random `pick` results (Organ_Part, Bone_Part, null), and random `awaiting`, each gesture publishes at most one App_Event and only one of `organ_select`, `organ_detach`, `organ_attach`, `quiz_answer`. Tag comment format of Requirement 37.11, at least 200 runs.
    - **Property 11: controllers publish at most one event per input**
    - **Validates: Requirements 11.2, 11.3, 11.4, 14.2, 14.3, 14.4, 38.4, 38.5**

  - [ ] 7.4 Implement the Highlight_Manager
    - Create `project-1/src/highlight-manager.ts` from `design.md` › "src/highlight-manager.ts": on a `selected` change call `clearHighlights()` then `highlight(part, true)` for every Organ_Part of that Organ_Group (none for `none` or `bones`); on a wrong answer (`awaiting` true → false with no `score` rise while `quiz_active`) highlight the `quiz_expect` group for 3000 ms, call the Stage `focus("dr-bonez", { part })`, then `resetCamera()` and restore `selected`; on an AI `part` Reaction (`source: "ai"`) also light the paired Part of the same Organ_Group; `previewPart(part | null)` for Organ_List focus.
    - Change highlights only through `highlight` and `clearHighlights`. X-ray never changes highlights (requirements.md assumption 17).
    - _Requirements: 12.3, 13.1, 13.2, 13.3, 13.4, 13.5_

  - [ ] 7.5 Write unit tests for the Highlight_Manager
    - Create `project-1/test/highlight-manager.test.ts` with vitest fake timers and the fake runtime: `selected` `lungs` highlights `lungs_left` and `lungs_right`; `none` and `bones` clear every highlight; a wrong answer highlights the `quiz_expect` group for 3000 ms, calls `focus` then `resetCamera`, and restores `selected`; an AI `part` Reaction for `kidneys_left` lights both kidneys and the next `selected` change clears it; `previewPart` highlights one Part and publishes no Event; toggling `xray` makes zero `highlight` calls.
    - _Requirements: 36.3, 12.3, 13.1, 13.2, 13.3, 13.4_

  - [ ] 7.6 Implement the Xray_View
    - Create `project-1/src/xray-view.ts` from `design.md` › "src/xray-view.ts": `new XrayView(rt, adapter, allParts, organParts)`; when `xray` is true call `setPartOpacity(part, 0.3)` for every Bone_Part (every Manifest Part not in `organParts`) and keep Organ_Parts at 1; when false restore Bone_Parts to 1. Apply within the same `state` callback (no timers, no transitions).
    - _Requirements: 16.5, 16.6, 31.4_

  - [ ] 7.7 Write unit tests for the Xray_View
    - Create `project-1/test/xray-view.test.ts`: `xray` true → `setPartOpacity("skeleton_body", 0.3)` and `setPartOpacity("jaw", 0.3)`, and no Organ_Part set below 1; `xray` false → Bone_Parts back to 1; repeated identical states make no extra calls.
    - _Requirements: 16.5, 31.4_

  - [ ] 7.8 Implement the Organ_Tray element
    - Create `project-1/src/organ-tray.ts` from `design.md` › "src/organ-tray.ts — organ-table custom element": `<dr-organ-tray>` lists detached Parts in detach order with Display_Labels and "Put back" buttons (`organ_attach`, `via: "button"`), shows "All organs are inside Dr. Bonez." and a disabled "Put all back" when `detached_count` is 0, an enabled "Put all back" (`body_reset`) otherwise, and `slotOf(part)` for stable tray slots.
    - Render all text with `textContent`, never `innerHTML` with state values.
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 14.9, 30.2, 30.3_

  - [ ] 7.9 Write unit tests for the Organ_Tray
    - Create `project-1/test/organ-tray.test.ts` (jsdom, fake runtime): detach `liver` then `heart` lists Liver then Heart; "Put back" publishes `organ_attach` with `via: "button"`; empty tray shows the text and a disabled "Put all back"; "Put all back" publishes `body_reset`; `slotOf` returns the same slot for the same Part.
    - _Requirements: 36.6, 15.1, 15.2, 15.3, 15.4_

  - [ ] 7.10 Implement the Organ_List element
    - Create `project-1/src/organ-list.ts` from `design.md` › "src/organ-list.ts — roving-focus list custom element": `<dr-organ-list>` with one button per Organ_Part in `ai.parts` order, Display_Label as accessible name, one tab stop with roving focus (Arrow Up/Down, Home/End), focus → `highlight.previewPart(part)`, Enter/Space/D/Escape forwarded to `controller.handleKey(e, part)`, `aria-pressed="true"` when the Part's Organ_Group equals `selected`, and "(on the table)" in the accessible name while the Part is in `detached`.
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 30.1, 30.2_

  - [ ] 7.11 Write unit tests for the Organ_List
    - Create `project-1/test/organ-list.test.ts` (jsdom, fake runtime, real `OrganController` with a fake adapter): 9 buttons in `ai.parts` order with the right labels; only one button has `tabindex="0"`; Arrow Down, Arrow Up, Home, End move focus; focus calls `previewPart`; Enter publishes `organ_select` with `via: "keyboard"`; `selected` `lungs` sets `aria-pressed="true"` on both lung buttons; detaching `liver` adds "(on the table)" to its accessible name.
    - _Requirements: 36.6, 12.1, 12.2, 12.3, 12.8_

  - [ ] 7.12 Wire the organ modules into the entry point
    - In `project-1/src/main.ts`, add the imports `./organ-list.js` and `./organ-tray.js`, then after `setupScene` build `OrganTray.bind(rt)`, `OrganController` (with `traySlotOf: tray.slotOf`, `reducedMotion` from the store setting or `prefers-reduced-motion`), `HighlightManager` (with the `<inob-stage>` element for `focus`/`resetCamera`), `XrayView`, and `OrganList.bind(...)`, and start each controller (`design.md` › "src/main.ts — entry point").
    - _Requirements: 9.5, 9.10, 14.9, 16.2, 31.2_

- [ ] 8. Checkpoint: Phase 4 gate
  - Run the gate: `npm run check:boundaries`, `npm test`, `npm run validate:assets`, `npm run build` (the stt/tts coverage note of checkpoint 6 still applies).
  - Confirm the organ controller unit tests and Property 11 (Organ_Controller half) are green.
  - On any failure, fix and rerun the whole gate. Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 3.3, 36.1, 38.4_

- [ ] 9. Phase 5: Commands and quiz
  - [ ] 9.1 Implement the Command_Router with the Reply_Hook
    - Create `project-1/src/command-router.ts` from `design.md` › "src/command-router.ts — with the Reply_Hook": `new CommandRouter(rt, minConfidence)`; `start()` registers one hook with `rt.onBeforeReply` and keeps the latest `AppState` from `onState`.
    - The hook acts only on `text` and `voice` Events for `dr-bonez`, applies `minConfidence` to every Decision it uses, publishes at most one command Event (`quiz_start`/`quiz_stop` with `via: "chat"`, `xray_set`, `organ_focus`) and at most one quiz Event (`quiz_answer` with `via: "chat"`, `quiz_unclear`), returns `"handled"` only when it published `quiz_answer`, and returns `"continue"` otherwise. Wrap the body in `try/catch` so it never throws.
    - Hold no hardcoded threshold; `minConfidence` comes from `LoadedConfig.minConfidence`.
    - _Requirements: 17.4, 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.7, 20.8, 23.1, 23.7, 23.8_

  - [ ] 9.2 Write unit tests for the Command_Router
    - Create `project-1/test/command-router.test.ts` from `design.md` › "Sample test code" › `test/command-router.test.ts`, using `_callHook` on the fake runtime.
    - Cases: `start_quiz` at 0.8 → `quiz_start`; at 0.6 → nothing; while `quiz_active` → nothing; `stop_quiz` while active → `quiz_stop`; `organ: heart` at 0.8 while `awaiting` → `quiz_answer` and the hook returns `"handled"`; `organ: none` while `awaiting` → `quiz_unclear` and `"continue"`; `xray_on` → `xray_set { on: true }`; `ask_organ` + `liver` while not awaiting → `organ_focus { organ: "liver" }` and `"continue"`; a Decision for a non-text Event → ignored; one input → at most one command Event and one quiz Event.
    - _Requirements: 36.4, 23.8_

  - [ ] 9.3 Write property test for Command_Router output limits
    - Create `project-1/test/command-router.property.test.ts` for the Command_Router half of **Property 11: controllers publish at most one event per input**: for random `intent` and `organ` Decisions (labels from the real `decide` block plus junk, confidence 0–1), random Event names (`text`, `voice`, other), and random states (`awaiting`, `quiz_active`), the hook publishes at most one command Event and at most one quiz Event, publishes `quiz_answer`/`quiz_unclear` only while `awaiting`, and returns `"handled"` only when it published `quiz_answer`. Tag comment format of Requirement 37.11, at least 200 runs.
    - **Property 11: controllers publish at most one event per input**
    - **Validates: Requirements 20.5, 20.6, 20.7, 23.8, 38.3, 38.5**

  - [ ] 9.4 Implement the Quiz_Controller with Pace_Wait
    - Create `project-1/src/quiz-controller.ts` from `design.md` › "src/quiz-controller.ts — with Pace_Wait": `DEFAULT_PACING`, `QuizController` with `pickOrder()`, `start()`, `stop()`, `next()`, injectable `clock`, and pacing by the table in that section (voice off: 2500/3500/6000 ms; voice on: 600 ms silence after `speech_end`, floors 1000 ms and 3000 ms after a wrong answer, 15 s cap).
    - Fix two defects in the design listing: (1) delete the unused `pickIndex` call and the `j`/`prev` variables in `pickOrder`, because `pickIndex(rng, n, -1)` never returns index 0; draw with `Math.floor(rng.next() * pool.length)` from `makeRng(seed)` and remove the drawn id; (2) when `ask()` is skipped because `isPaused()` is true, remember the pending ask and run it when the `lifecycle` Bus_Channel reports the Runtime resumed.
    - Hold no hardcoded Question_Ids; the bank comes from `LoadedConfig.questionBank`.
    - _Requirements: 21.4, 21.6, 21.7, 21.10, 21.11, 21.12_

  - [ ] 9.5 Write unit tests for the Quiz_Controller
    - Create `project-1/test/quiz-controller.test.ts` from `design.md` › "Sample test code" › `test/quiz-controller.test.ts` with a fake clock.
    - Voice-off cases: `quiz_active` rising → first `quiz_ask` after 2500 ms; correct answer → next after 3500 ms; wrong → after 6000 ms; "Next" → at once; `quiz_active` falling → pending ask cancelled; bank read from the real config; same seed → same order.
    - Voice-on cases: `speech_end` after the 1000 ms floor → ask 600 ms later; after a wrong answer nothing before 3000 ms; no `speech_end` → ask at the 15 s cap; paused → no ask until resumed.
    - _Requirements: 36.5, 21.4, 21.6, 21.7, 21.10, 21.12_

  - [ ] 9.6 Write property test for seeded quiz order
    - Create `project-1/test/quiz-controller.property.test.ts` with **Property 9: seeded quiz order is five distinct bank ids and deterministic**: for any 32-bit integer seed and any bank of 5 to 32 unique ids, `pickOrder()` returns exactly 5 distinct ids, all in the bank, and the same order for the same seed and bank. Tag comment format of Requirement 37.11, at least 200 runs.
    - **Property 9: seeded quiz order is five distinct bank ids and deterministic**
    - **Validates: Requirements 21.4, 21.12, 38.1, 38.5**

  - [ ] 9.7 Implement the Quiz_Panel element
    - Create `project-1/src/quiz-panel.ts` from `design.md` › "src/quiz-panel.ts — chalkboard custom element": `<dr-quiz-panel>` with `bind(rt, quiz, questionText)` and `setOrder(order)`; "Start quiz" (`quiz_start`, `via: "button"`) while inactive; "Stop quiz" (`quiz_stop`, `via: "button"`) and "Next" (`quiz.next()`) while active; question text while `awaiting`; "Question N of 5", score, streak, best streak; the hint "Click the organ, press Enter on it in the organ list, or say its name."; feedback "Correct!" with a check icon or "Not quite. It was the <Display_Label of quiz_expect>." with a cross icon; "Round over: <score> out of 5" plus best streak until the next start; one `aria-live="polite"` region for feedback and the round result.
    - Derive every value from the `state` channel; hold no counters. Render text with `textContent`.
    - _Requirements: 21.1, 21.2, 21.7, 21.9, 24.1, 24.2, 24.3, 24.4, 24.5, 24.6, 24.7, 24.8_

  - [ ] 9.8 Write unit tests for the Quiz_Panel
    - Create `project-1/test/quiz-panel.test.ts` (jsdom, fake runtime, real `QuizController` with a fake clock): buttons per `quiz_active`; "Question 1 of 5" and the q-text after the first ask; "Correct!" with an icon element after a right answer; "Not quite. It was the Heart." after a wrong answer to q01; the live region has `aria-live="polite"` and receives the feedback text; "Round over: 4 out of 5" after a 4-right, 1-wrong round.
    - _Requirements: 36.6, 24.2, 24.4, 24.5, 24.6, 24.7_

  - [ ] 9.9 Wire commands and the quiz into the entry point
    - In `project-1/src/main.ts`, import `./quiz-panel.js`, build `CommandRouter(rt, loaded.minConfidence)` and `QuizController({ rt, questionBank, seed, voiceOn: () => store.get("voiceOn"), isPaused: () => rt.isPaused() })`, bind the Quiz_Panel, share the order with `panel.setOrder` as in `design.md` › "src/main.ts — entry point", start both, and expose `window.__dr` only when `import.meta.env.DEV`.
    - Use the real settings key names from the skeleton Settings_Store schema.
    - _Requirements: 9.9, 20.1, 21.4, 23.8, 27.2_

  - [ ]* 9.10 Write an integration test for a full quiz round on the real rules
    - Create `project-1/test/quiz-flow.test.ts`: fake runtime + real `CommandRouter`, `QuizController` (fake clock, voice off), and `OrganController` with a fake adapter; run a seeded round answering by hook Decisions and by clicks; assert final `score`, `asked` 5, `quiz_active` false, and that every answered text input returned `"handled"`.
    - _Requirements: 21.8, 22.1, 22.2, 23.8_

- [ ] 10. Checkpoint: Phase 5 gate
  - Run the gate: `npm run check:boundaries`, `npm test`, `npm run validate:assets`, `npm run build` (the stt/tts coverage note of checkpoint 6 still applies).
  - Confirm the Reply_Hook tests show recognized answers return `"handled"` and the pacing timer tests pass.
  - On any failure, fix and rerun the whole gate. Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 3.3, 23.8, 36.4, 36.5_

- [ ] 11. Phase 6: Voice, accessibility, and performance
  - [ ] 11.1 Accessibility pass on the shell
    - In `project-1/src/classroom-view.ts`, add a visually hidden Stage description (`aria-describedby`) that names the organs currently on the table, updated from the `state` channel (for example "Organs on the table: Liver, Heart." or "All organs are inside.").
    - In `project-1/src/styles.css`, add visible `:focus-visible` outlines for every control, check all text colors on their backgrounds reach 4.5:1 (including the chalkboard and the x-ray state), and confirm every button is at least 24×24 CSS pixels.
    - Confirm single-key shortcuts (D, Escape) act only inside the Organ_List or on the Stage.
    - _Requirements: 30.1, 30.3, 30.4, 30.5, 30.6, 16.6_

  - [ ] 11.2 Voice, subtitle, and settings wiring
    - Voice input, voice output, the mic permission messages, barge-in, Kokoro opt-in, and lip sync come from the skeleton (`<inob-chat>`, Voice_Chain, Lip_Sync). Add no speech code. Check the real element APIs and set only the attributes the app needs (Dr. Bonez as the only chat target, Captions honored by `<inob-subtitle>`, `<inob-settings hide="camera">`).
    - Requirement 3.4 needs one real import each from `@inob/adapters/stt` and `@inob/adapters/tts`, which the design does not have. Create `project-1/src/voice-capabilities.ts` that imports `isWebSpeechSttSupported` from `@inob/adapters/stt` and `VOICE_PRESETS` from `@inob/adapters/tts` (or the closest real exports), and use it in `classroom-view.ts` to show a one-line controls hint "Tip: click the mic to ask out loud." only when speech recognition is supported, and to warn in the console if the YAML `voice.fallback.preset` is not a known preset. Do not re-implement any skeleton behavior.
    - Create `project-1/test/voice-capabilities.test.ts` (jsdom): the hint is present when support is mocked true and absent when false.
    - The remaining clauses below are Runtime behavior configured by `object.yaml` (`ai.timeout_ms: 2500`, `ai.history: 4`, `ai.mode: fallback`, `voice` block) and the skeleton Settings_Store. Confirm the config values and that the app adds no code on these paths; the e2e tests of Phase 7 and `SMOKE-TEST.md` check the behavior.
    - _Requirements: 3.4, 3.7, 17.1, 17.5, 18.1, 18.2, 18.3, 18.4, 18.5, 18.6, 18.7, 19.1, 19.3, 19.5, 19.7, 19.8, 25.1, 25.2, 25.5, 25.6, 25.7, 25.8, 26.2, 26.4, 26.5, 27.1, 27.4, 27.5, 31.3_

  - [ ] 11.3 Create the Playwright config and the end-to-end fixtures
    - Create `project-1/playwright.config.ts` from `design.md` › "playwright.config.ts" (project `project-1`, Chromium, `webServer` builds and serves `vite preview` on port 4321).
    - Create `project-1/e2e/helpers/stub-speech.ts`: a `page.addInitScript` that replaces `speechSynthesis.speak` so each utterance fires `start` and `end` at once, counts `navigator.mediaDevices.getUserMedia` calls on `window.__gumCalls`, and seeds `localStorage["inob.settings.v1"]` with a given AI mode (use the real Settings_Store JSON shape).
    - Create `project-1/e2e/fixtures/mock-proxy.ts`: `installMockProxy(page, mode)` routes every Proxy request (`/api/*` and the configured Proxy URL) with modes `stream` (SSE `meta` with provider `gemini`, deltas of a given text, `done`), `quota` (SSE `error` with kind `quota_exhausted`), and `down` (abort every request); `/api/health` returns 200 except in `down`. Use the exact SSE event format of `@inob/proxy/client` in the skeleton design. Zero requests may reach real AI or TTS hosts; fail the test on any request to an unknown external host.
    - _Requirements: 2.7, 40.1, 40.2, 40.3, 40.9_

  - [ ] 11.4 Write the accessibility end-to-end test
    - Create `project-1/e2e/a11y.spec.ts` with `@axe-core/playwright`, AI mode `off`, Mock_Proxy `stream`: wait for the loading screen to close, run axe, start a quiz, wait for the first question, run axe again; assert zero `serious` or `critical` violations both times and `__gumCalls === 0`.
    - _Requirements: 30.7, 40.9, 40.10_

  - [ ] 11.5 Add the app row to the performance benchmark
    - Extend the root `scripts/bench-perf.mjs` (or its documented project hook) with a "project-1 (Dr. Bonez)" row: Fast_Lane p95 measured by running the real `object.yaml` through `@inob/core` `step` for 1,000 random App_Events; initial JavaScript gzipped size of `project-1/dist` (excluding model files and the lazy decider, Kokoro, and VAD chunks) checked against 1.5 MB; first-audio median read from `project-1/perf/first-audio.json` if present, otherwise reported as "manual: see SMOKE-TEST.md".
    - _Requirements: 33.1, 33.4, 33.7_

- [ ] 12. Checkpoint: Phase 6 gate
  - Run the gate: `npm run check:boundaries`, `npm test`, `npm run validate:assets`, `npm run build`. `check:boundaries` must now report zero findings with no exceptions.
  - From `project-1/`, run `npx playwright test --project project-1` (only `a11y.spec.ts` exists so far).
  - Run `npm run bench:perf` and confirm the report has the project-1 row with Fast_Lane p95 ≤16 ms and initial JS ≤1.5 MB gzipped.
  - On any failure, fix and rerun the whole gate. Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 3.3, 3.4, 30.7, 33.1, 33.4, 33.7_

- [ ] 13. Phase 7: End-to-end suite, documents, and Amplify entry
  - [ ] 13.1 Write the AI-off end-to-end test
    - Create `project-1/e2e/ai-off.spec.ts` (`design.md` › "End-to-end (e2e/, Playwright + Mock_Proxy)"), AI mode `off`, speech stub, Mock_Proxy `stream`: the loading screen closes within 10 s; the subtitle shows the `hello` bark; Enter on "Heart" in the Organ_List shows a `fact_heart` line and sets `aria-pressed="true"`; D on "Liver" lists Liver in the Organ_Tray; "Put back" empties the tray and shows the `all_back` line; the X-ray button toggles `aria-pressed`; typing "what does the liver do?" shows a line of the liver reply; `__gumCalls === 0`.
    - Read expected lines from `objects/dr-bonez/object.yaml` with `@inob/core` `parseObjectYaml` in the test, never hardcode them.
    - _Requirements: 40.4, 40.9, 11.5, 12.4, 12.6, 15.2, 15.7, 16.1, 17.3, 28.1_

  - [ ] 13.2 Write the AI-off quiz end-to-end test
    - Create `project-1/e2e/quiz.spec.ts`, AI mode `off`, URL `/?seed=1`: build a question-text → Organ_Group map from `object.yaml` with `loadConfig` from `src/config-access.ts` and the generated `manifest.json`; start the quiz; for each of 5 questions read the chalkboard text, answer the first 4 correctly and the 5th wrongly by pressing Enter on an Organ_List item (use "Next" to skip waits); assert "Round over: 4 out of 5".
    - _Requirements: 40.5, 21.1, 21.8, 22.1, 22.2, 24.5, 9.9_

  - [ ] 13.3 Write the AI answer end-to-end test
    - Create `project-1/e2e/ai-answer.spec.ts`, AI mode `fallback`, Mock_Proxy `stream` with `[action:Point][part:kidneys_left] Your kidneys clean your blood. They make urine.`: type a question with no Tier 1 match (check against the phrase table of task 3.13); assert the subtitle shows both sentences (wait for each), contains zero `[` characters, and the Source_Badge text contains "AI".
    - _Requirements: 40.6, 19.2, 19.4, 19.6, 25.3, 26.3_

  - [ ] 13.4 Write the quota-exhausted end-to-end test
    - Create `project-1/e2e/ai-quota.spec.ts`, AI mode `fallback`, Mock_Proxy `quota`: type an unmatched question; assert a fallback line from the skeleton fallback chain appears in the subtitle and the Source_Badge shows "AI offline, using built-in replies".
    - _Requirements: 40.7, 28.3, 28.4, 28.6_

  - [ ] 13.5 Write the proxy-down end-to-end test
    - Create `project-1/e2e/proxy-down.spec.ts`, AI mode `fallback`, Mock_Proxy `down`: the page loads; Enter on "Heart" in the Organ_List shows a `fact_heart` line; typing "tell me a joke" shows a joke line; typing an unmatched question shows a reply (the default reply or a fallback line).
    - _Requirements: 40.8, 17.7, 28.3, 28.6_

  - [ ] 13.6 Final content review pass
    - In `project-1/CONTENT-REVIEW.md`, re-check that every row matches the current `object.yaml` line text, that every source link resolves (if network is available), and that the "Human sign-off" block lists exactly what the human reviewer must confirm. Do not fill in the human reviewer's name or date.
    - _Requirements: 8.1, 8.2, 8.6_

  - [ ] 13.7 Write the smoke test checklist
    - Create `project-1/SMOKE-TEST.md` (`design.md` › "Supporting documents" › SMOKE-TEST.md): one row per check with a one-sentence expected result and a `[ ] pass / [ ] fail` box: real mic with barge-in; Kokoro opt-in download and voice; Web Speech `old` voice on Windows, macOS, and Android Chrome; jaw lip sync; click and drag on each of the 9 Organ_Parts; x-ray look; a full quiz by voice; a Tier 3 answer with `[part:]` highlighting from the real Proxy; the hosted URL with AI on and with AI off; tablet touch input; keyboard-only use; NVDA or VoiceOver pass; reduced motion; first-audio median and click-to-subtitle timing measured from the debug overlay; content review signed by a human; and swapping the Placeholder_Model for the Real_Model changes only `model.glb`, the `alias` values, and `manifest.json`.
    - _Requirements: 41.1, 41.2, 41.3, 5.8, 8.2, 11.7, 25.4, 33.2, 33.3, 33.6_

  - [ ] 13.8 Write the demo script
    - Create `project-1/DEMO.md` with the beats of `requirements.md` section 11 as a table (time, beat, exact input, expected screen, Source_Badge state), totalling about 40 s and at most 45 s: arrival (Wave + `hello`, badge "bark"); click the heart (glow, Point, fact, lip sync, badge "bark"); drag the liver out and press "Put back"; press X-ray; click the mic and say "Why do we need kidneys?" (badge "AI · gemini", kidneys glow); start the quiz with a seed whose first question is q01 and say "the heart" (only "Correct!", chalkboard 1/5, streak 1); open Settings, set AI mode off, type a question (badge "instant"), end caption "AI characters that don't break."
    - Find the seed by running `pickOrder` from `src/quiz-controller.ts` with the real Question_Bank for seeds 1…1000 in a short `tsx` command, and write the chosen seed and URL in the file.
    - _Requirements: 42.1, 42.2_

  - [ ] 13.9 Write the app README
    - Create `project-1/README.md` (`design.md` › "Supporting documents" › README.md): a one-paragraph description; how to run (`npm install`, `npm run dev:anatomy`); the statement that the app works with no `.env` file and no AI key; controls (mouse, keyboard including D and Escape, voice, text); the module usage matrix of `requirements.md` section 14 with one sentence per Skeleton module, including the unused modules and the note that project-2 covers them; a "Skeleton APIs used" table with one row per former gap G1–G10 (`requirements.md` section 12) naming the covering Skeleton requirements, plus rows for `transports: { llm: streamLlm }` (Skeleton Req 39.9–39.11) and `getSettingsStore()` (Skeleton Req 76.13–76.14); a privacy section (typed or spoken text leaves the device only in Tier 3 requests through the Proxy, zero audio leaves the device, the mic turns on only after a click, no analytics or cookies); asset credits linking `ASSETS-LICENSE.md`; how to run each test suite and gate; a "Deploy" section listing the user steps (Amplify app from `amplify.yml` with `appRoot: project-1`, set `VITE_INOB_PUBLIC_PROXY_URL` to the Proxy Function URL, add the Amplify origin to `INOB_CORS_ORIGINS`, put the hosted URL after `<!-- demo:project-1 -->` in the root README).
    - _Requirements: 3.6, 32.2, 32.3, 32.5, 42.3, 42.4, 44.4, 28.5_

  - [ ] 13.10 Add the anatomy steering file and root README links
    - Create `.kiro/steering/anatomy-content.md` with front matter `inclusion: fileMatch` and `fileMatchPattern: "project-1/objects/**"`, stating: facts must be accurate and listed in `project-1/CONTENT-REVIEW.md` with a source; words for age 10+; at most 20 words per sentence; bark lines at most 120 characters and reply lines at most 160; zero medical advice and zero gore; each quiz question has exactly one correct Organ_Group; Organ_Part names are fixed by Requirement 5.1; update the Content_Review row in the same change.
    - In the root `README.md`, add links to `.kiro/steering/anatomy-content.md` and `.kiro/specs/dr-bonez-anatomy-tutor/` in the "Kiro features used" section, and make sure the line `<!-- demo:project-1 -->` exists with the hosted URL on the next line (leave the existing placeholder if the app is not deployed yet).
    - _Requirements: 43.1, 43.2, 43.3, 35.4_

  - [ ] 13.11 Verify the Amplify build entry and add its test
    - Check the root `amplify.yml` `appRoot: project-1` application against `design.md` › "Amplify build entry": `preBuild` builds the five skeleton packages and runs `npm run validate:assets`; `build` runs `npm run build --workspace project-1`; `artifacts.baseDirectory` is `dist`; the CSP custom header for project-1 is produced with `cspHeader({ include: ["vad", "decider", "kokoro"], proxyUrl })` from `@inob/adapters/vite` by the skeleton's documented mechanism. Change only the project-1 entry, and only what is missing.
    - Create `project-1/test/amplify-entry.test.ts` that parses `amplify.yml` and asserts those fields for the project-1 application.
    - Do not deploy. Setting `VITE_INOB_PUBLIC_PROXY_URL` in the Amplify console and adding the Amplify origin to `INOB_CORS_ORIGINS` are user steps, documented in the README by task 13.9.
    - _Requirements: 34.6, 35.1, 35.2, 35.3, 35.5, 35.6, 32.4_

- [ ] 14. Final checkpoint: full suite and acceptance
  - Run the gate: `npm run check:boundaries`, `npm test`, `npm run validate:assets`, `npm run build`, then from `project-1/` `npx playwright test --project project-1` (all six specs).
  - Check the build output: `project-1/dist/` contains `index.html`, hashed JS and CSS, `objects/objects-index.json`, and `objects/dr-bonez/` with `object.yaml`, `persona.md`, `model.glb`, `manifest.json`, and all 7 sounds; the decider, Kokoro, and VAD code are separate chunks; the skeleton bundle-secrets test (part of root `npm test`) finds no `.env` value in `project-1/dist`; only `VITE_INOB_PUBLIC_*` variables appear in client code.
  - Rename the root `.env` temporarily (if one exists), run `npm run dev:anatomy`, confirm it starts and logs that no keys are configured, stop it, and restore `.env`. Do not leave the dev server running.
  - Run `npm run bench:perf` and confirm the project-1 row.
  - On any failure, fix and rerun the whole gate. Report any requirement that only a human can confirm (Real_Model, content sign-off, smoke checks, hosting). Ensure all tests pass, ask the user if questions arise.
  - Confirm with `check:boundaries` and a search of `project-1/src` that there are zero forks, patches, or private imports of skeleton code, and that every former gap G1–G10 uses the skeleton API named in `requirements.md` section 12.
  - _Requirements: 2.7, 2.9, 3.3, 28.5, 34.1, 34.3, 34.4, 34.5, 40.1, 44.1, 44.2, 44.3_

## Notes

- **Blocking dependency.** No task here starts before `inob-skeleton` task 43 has passed. If a skeleton API differs from `.kiro/specs/inob-skeleton/design.md`, report it as a skeleton gap (Requirement 44.3) instead of working around it in `/project-1`.
- **Optional tasks.** Only 1.11, 5.6, and 9.10 are marked `*`; they are extra tests beyond the design. Every other test task is required.
- **Deviations from the design's phase table, on purpose.** `command-router.property.test.ts` (P11) and `quiz-controller.property.test.ts` (P9) move from Phase 2 to Phase 5, and the Organ_Controller half of P11 goes to Phase 4, because the modules they test are built in those phases. `CONTENT-REVIEW.md` is drafted in Phase 2 because `content.test.ts` checks it (Requirement 39.7). `index.html` and a temporary `main.ts` arrive in Phase 1 so `npm run build` passes from the first gate. `playwright.config.ts` and the e2e fixtures arrive in Phase 6 because `a11y.spec.ts` runs there.
- **Design fixes folded into tasks.** `PartAdapter` lives in `src/part-adapter.ts` (task 5.2) so Scene_Setup compiles before the Organ_Controller exists. `parseSeed` moves to `scene-setup.ts` so it is testable (task 5.2). `pickOrder` drops the `pickIndex(rng, n, -1)` call, which never returns 0, and the paused-ask hold resumes on the `lifecycle` channel (task 9.4). `src/voice-capabilities.ts` adds the `@inob/adapters/stt` and `@inob/adapters/tts` imports that Requirement 3.4 requires and the design lacks (task 11.2).
- **Known conflict.** Requirement 36.3 lists the case "`xray` true highlights every attached Organ_Part", but `requirements.md` assumption 17 and the design say x-ray does not change highlights. Task 7.5 follows assumption 17 and asserts zero highlight calls on an x-ray toggle. Ask the user if the other behavior is wanted.
- **Naming.** The Placeholder_Generator is `scripts/make-placeholder.ts` (design), not the `make-placeholder-model.mjs` named in the requirements glossary.
- **Not coding tasks, left to the user.** The Blender Real_Model (Requirement 5), the human content sign-off (Requirement 8.2), the manual smoke checks (Requirement 41), Amplify and Proxy deployment and the hosted URL (Requirements 35.2–35.4, 35.6), and `npm run check:demo` against the hosted URL.
- **Recursive testing.** Each checkpoint reruns the whole gate after every fix. Property failures are real bugs; fix the code or the YAML, never weaken a property or lower `numRuns` below 200.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.5", "1.7", "1.8"] },
    { "id": 2, "tasks": ["1.4", "1.6", "1.9", "1.10"] },
    { "id": 3, "tasks": ["1.11"] },
    { "id": 4, "tasks": ["2"] },
    { "id": 5, "tasks": ["3.1", "3.10", "3.11"] },
    { "id": 6, "tasks": ["3.2", "3.12"] },
    { "id": 7, "tasks": ["3.3", "3.13"] },
    { "id": 8, "tasks": ["3.4", "3.14"] },
    { "id": 9, "tasks": ["3.5", "3.15"] },
    { "id": 10, "tasks": ["3.6"] },
    { "id": 11, "tasks": ["3.7"] },
    { "id": 12, "tasks": ["3.8"] },
    { "id": 13, "tasks": ["3.9"] },
    { "id": 14, "tasks": ["4"] },
    { "id": 15, "tasks": ["5.1", "5.2", "5.4"] },
    { "id": 16, "tasks": ["5.3", "5.5", "5.6"] },
    { "id": 17, "tasks": ["6"] },
    { "id": 18, "tasks": ["7.1", "7.4", "7.6", "7.8"] },
    { "id": 19, "tasks": ["7.2", "7.5", "7.7", "7.9", "7.10"] },
    { "id": 20, "tasks": ["7.3", "7.11", "7.12"] },
    { "id": 21, "tasks": ["8"] },
    { "id": 22, "tasks": ["9.1", "9.4"] },
    { "id": 23, "tasks": ["9.2", "9.3", "9.5", "9.6", "9.7"] },
    { "id": 24, "tasks": ["9.8", "9.9"] },
    { "id": 25, "tasks": ["9.10"] },
    { "id": 26, "tasks": ["10"] },
    { "id": 27, "tasks": ["11.1", "11.3", "11.5"] },
    { "id": 28, "tasks": ["11.2", "11.4"] },
    { "id": 29, "tasks": ["12"] },
    { "id": 30, "tasks": ["13.1", "13.2", "13.3", "13.4", "13.5", "13.6", "13.7", "13.8", "13.9", "13.10", "13.11"] },
    { "id": 31, "tasks": ["14"] }
  ]
}
```
