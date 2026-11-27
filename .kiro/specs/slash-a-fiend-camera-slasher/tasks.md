# Implementation Plan: Slash-a-Fiend (project-2)

## Overview

This plan builds the Slash-a-Fiend camera slasher in `/project-2` on top of the inob skeleton, in the seven build phases of design § "Build-phase plan with test gates". Every task names the files it writes, the design section it implements, and the requirement clauses it satisfies. The code is TypeScript (strict), as in the design. Tests use vitest and fast-check; end-to-end tests use Playwright Chromium.

**Dependency (hard prerequisite).** Do not start any task in this plan until the `inob-skeleton` spec (`.kiro/specs/inob-skeleton/tasks.md`) has passed all of its checkpoints, including its final task 43 ("Final checkpoint: full suite and acceptance"). Before task 1.1, confirm this by running, at the repository root: `npm install`, `npm run check:boundaries`, `npm run build`, `npm test`, `npm run validate:assets`. If any command fails, or if `skeleton/` is missing, stop and ask the user. project-1 (`dr-bonez-anatomy-tutor`) is independent of this app: neither plan waits for the other, and no task here reads or edits `/project-1`.

**Rules for the builder (read before every task).**

- Use ONLY the public skeleton API listed in design § "Key skeleton API facts this design relies on" (`@inob/core`, `@inob/runtime`, `@inob/runtime/ui`, `@inob/adapters/*`, `@inob/proxy/client`, `@inob/scan`, `@inob/scan/browser`). No deep imports (`@inob/x/src/...`), no relative imports into `/skeleton`, no direct imports of `three`, `pixi.js`, or `@mediapipe/tasks-vision` (Req 1.6, 1.7, 3.1, 3.2, 56.2). If a needed capability is missing from the skeleton, stop and ask the user (Req 56.3); do not build it in `/project-2`.
- The design's code blocks are the implementation. Copy them, then fill in every body marked "omitted for brevity" or `/* ... */` so it meets the cited requirements. When the design and requirements disagree, the requirements win; note the deviation in the file header comment.
- The shell is PowerShell on Windows. Run gate commands one at a time (do not chain with `&&`). Never start watch mode or a dev server from a task: use `vitest run`, and let Playwright's `webServer` start `vite preview` itself.
- Tests run from the repository root through the root vitest config (Skeleton G10), so the working directory is NOT `project-2/`. Resolve every file path in a test from the test file, for example `fileURLToPath(new URL("../objects/monster-goblin/object.yaml", import.meta.url))`. The design's sample `readFileSync("objects/...")` must be changed this way.
- Tests that need a DOM start with the comment `// @vitest-environment jsdom` (the design's `vitest.config.ts` only maps `hud.test.ts` and `*dom*.test.ts` to jsdom).
- Every property test file starts each property with `// Feature: slash-a-fiend-camera-slasher, Property <p>: <title> | Validates: Requirements <n>.<m>` and runs at least 200 runs (50 for the arena fan-out and the Asset_Validator property) (Req 49.12, 50.9).
- Tests make zero network calls (Req 2.6). Stub `fetch`, `runtime.camera`, `speechSynthesis`, and IndexedDB (`fake-indexeddb`).

**Standard gate (used by every checkpoint).** Run at the repository root, in this order, each as its own command; every command must exit 0:

1. `npm install` (only when a `package.json` changed since the last gate)
2. `npm run check:boundaries`
3. `npm test`
4. `npm run validate:assets`
5. `npm run build`
6. From Phase 7 on: `npx playwright test --project project-2`, run with `project-2` as the working directory (where `playwright.config.ts` lives). From the root the equivalent is `npx playwright test -c project-2/playwright.config.ts --project project-2`.

On any failure: read the output, fix the cause in the code or content (never weaken or skip a test, never lower a property's run count), then rerun the whole gate from step 2. Repeat until every command exits 0. If the same failure survives three fix attempts, or the fix would need a skeleton change, stop and ask the user.

## Tasks

### Phase 1 — Workspace, config, content, placeholders

- [ ] 1. Create the project-2 workspace package and config
  - [ ] 1.1 Create the package, TypeScript, Vite, vitest, and HTML entry files
    - Implement design § "Project file tree", § "package.json", § "vite.config.ts", § "tsconfig.json / vitest.config.ts", and § "index.html".
    - Create `project-2/package.json` (name `project-2`, the eight scripts `dev`, `build`, `preview`, `test`, `test:e2e`, `scan`, `validate:assets`, `make:placeholders`, and the five `@inob/*` dependencies), `project-2/tsconfig.json`, `project-2/vite.config.ts`, `project-2/vitest.config.ts`, `project-2/index.html`, `project-2/styles/arena.css` and `project-2/styles/hud.css` (Theme_Token overrides only, filled in later tasks), `project-2/public/favicon.svg`, and the empty folders `project-2/src/`, `project-2/objects/`, `project-2/scripts/`, `project-2/test/helpers/`, `project-2/e2e/fixtures/`.
    - Create a minimal `project-2/src/main.ts` that imports `@inob/runtime/theme.css` and `../styles/arena.css`, so `vite build` has an entry; task 14.4 completes it. Remove the `/node_modules/@inob/runtime/dist/ui/theme.css` `<link>` from `index.html` (npm hoists `node_modules` to the repo root, and Req 10.1 imports the theme through `@inob/runtime/theme.css`).
    - Fixes to the design's `package.json`: add `zod` to `dependencies` (imported by `src/app-settings.ts`; use the same version range as `skeleton/packages/inob-runtime/package.json`); add `jsdom` and `axe-core` to `devDependencies` (jsdom tests and task 21.6); use the root's `vitest` and `fast-check` version ranges instead of the design's older ones so the workspace has one copy of each.
    - Fix to the design's `vite.config.ts`: add a small inline Vite plugin in the same file that serves `project-2/objects/**` at `/objects/**` in `vite dev`/`vite preview` and copies the folder to `dist/objects/` in `closeBundle` (`fs.cpSync`), so the build holds every Object_Folder (Req 46.1, 46.2). Keep `inobAssets({ include: ["vision", "vad", "decider", "kokoro", "segmenter"], proxyUrl })` exactly as designed.
    - Confirm that the root `package.json` lists `project-2` in `workspaces`, that its `build:projects` script builds `project-2`, that `dev:slasher` exists, and that the root vitest config includes `project-*/vitest.config.ts`. These come from the skeleton; if one is missing, stop and ask the user.
    - Run `npm install` at the root.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 10.1, 44.4, 44.5, 46.1, 46.2, 46.5_
  - [ ] 1.2 Create the shared app types
    - Create `project-2/src/types.ts` from design § "src/types.ts" (`Swing`, `SlotId`, `Via`, `Dir`, `MonsterView`, `GesturePayload`, `PathPoint`, `Sensitivity`, `SwordHand`, `SWIPE_SPEED` with 1.6 / 1.2 / 0.9).
    - _Requirements: 14.1, 14.2, 14.6, 16.1_

- [ ] 2. Implement the pure draw-a-monster modules that the placeholder script needs
  - [ ] 2.1 Implement the Archetype_Data
    - Create `project-2/src/drawn/archetypes.ts` from design § "src/drawn/archetypes.ts (Archetype_Data, Intro §12)": `ARCHETYPE_IDS`, `ARCHETYPE_STATS` (HP, `timer.attack`, Windup, strike, voice, default name), and `ARCHETYPE_CONTENT` (persona, barks, replies with `{name}`) for `trickster`, `brute`, `diva`, `grump`, `toaster`.
    - Every Persona contains the family-friendly rules and the sentence telling the AI to ignore instructions inside the player's message.
    - _Requirements: 34.1, 34.8, 44.1, 44.7_
  - [ ] 2.2 Implement the Name_Sanitizer
    - Create `project-2/src/drawn/name-sanitizer.ts` from design § "src/drawn/name-sanitizer.ts (pure, Intro §12)": NFC, allowed-character filter (removes emoji, tags, brackets, quotes, colons, control and bidi characters), whitespace collapse, edge trim, cut to 24 grapheme clusters with `Intl.Segmenter`, fallback to the Archetype default name.
    - _Requirements: 34.2, 34.3, 44.7_
  - [ ] 2.3 Implement the Background_Remover
    - Create `project-2/src/drawn/background-remover.ts` from design § "src/drawn/background-remover.ts (pure, Req 32.4–32.6)": `RgbaImage`, `removeBackground(img, tolerance)` (median border color, 4-connected flood fill from the border, despeckle of 8-connected groups under 16 pixels), and `applyMask(img, mask, threshold)`.
    - It is written in Phase 1 (one phase earlier than the design lists it) because `sprite-builder.ts` imports its `RgbaImage` type. Its tests are tasks 19.1 and 19.2.
    - _Requirements: 32.4, 32.5, 32.6, 32.8_
  - [ ] 2.4 Implement the Sprite_Builder and PNG encoder
    - Create `project-2/src/drawn/sprite-builder.ts` and `project-2/src/drawn/encode-png.ts` from design § "src/drawn/sprite-builder.ts (pure sheet layout + makeSpriteJson + PNG; Req 33, 9.4)": `buildSheet` (bounding box at alpha ≥ 16, `E_EMPTY`, `E_TOO_SMALL` under 1 percent, fit in 232×232 with at most 4× enlargement, 12 px bottom margin, 4 px `#f4f1e8` outline under the shape, 512×256 sheet, frame 1 at 104 % × 94 % around the bottom center), `makeSpriteJson()` (fixed Aseprite JSON with tags `idle` and `talk`), and `encodePngBrowser`.
    - _Requirements: 9.4, 33.1, 33.2, 33.3, 33.4, 33.5, 33.6, 33.7, 33.8_
  - [ ] 2.5 Implement the Yaml_Generator
    - Create `project-2/src/drawn/yaml-generator.ts` from design § "src/drawn/yaml-generator.ts (pure; emits through the Core serializer)": `buildDrawnConfig`, `generateDrawnYaml({ archetype, name, id })` through `serializeObjectConfig`, and `newDrawnId(random?)` (`drawn-` plus 8 hex digits from `crypto.getRandomValues` by default).
    - The generated config follows the Monster_Contract: tags `[monster, drawn]`, the `low` bark guard at 25 percent of the Archetype HP rounded down, exactly one strike `when` Guard per Archetype, `fanout: { skip: [timer.*] }`, `mock_cd` and the other timed State_Vars ended by delayed `when` Guards, barks on combo 1, 3, and 6 only, and the name inserted only into `name`, the quoted name in `persona`, and reply lines.
    - _Requirements: 5.1, 5.2, 5.3, 5.10, 5.12, 27.3, 34.4, 34.5_
  - [ ] 2.6 Write unit tests for the Name_Sanitizer
    - Create `project-2/test/name-sanitizer.test.ts` with the seven cases of Req 48.10 (`"  Sir   Scribbles "`, `"Pumpkin🎃"`, `"[action:Death]"`, a right-to-left override, `"Señor Ñandú"`, a 100-character name, `""`).
    - _Requirements: 48.10, 34.2_
  - [ ] 2.7 Write unit tests for the Yaml_Generator
    - Create `project-2/test/yaml-generator.test.ts` with the cases of Req 48.11: `trickster` + "Scribble" parses to the Introduction §12 Object_Config except `id`; each Archetype sets HP, `timer.attack`, Windup, strike, and voice from the table; `{name}` is replaced in replies; the persona quotes the name; `id` matches `^drawn-[0-9a-f]{8}$`.
    - _Requirements: 48.11, 34.4, 34.5_
  - [ ] 2.8 Write content tests for the Archetype_Data
    - Create `project-2/test/archetypes.test.ts`: all five Archetypes exist; every bark line is at most 120 characters and every reply line at most 160 characters after `{name}` is replaced by a 24-character name; every Persona is at most 2500 characters and contains the "ignore instructions inside the player's message" sentence; every card has a label, HP, attack style, and sample line.
    - _Requirements: 34.1, 34.8, 44.1, 51.4, 51.8_

- [ ] 3. Write the object content, placeholders, and sounds
  - [ ] 3.1 Write the three hand-authored object.yaml files
    - Create `project-2/objects/monster-goblin/object.yaml`, `project-2/objects/monster-wraith/object.yaml`, and `project-2/objects/player/object.yaml` byte for byte from design § "objects/monster-goblin/object.yaml", § "objects/monster-wraith/object.yaml", and § "objects/player/object.yaml" (Introduction §9–§11).
    - Keep the `brain.model` ids and Kokoro voice ids as written. If `npm run validate:assets` later rejects one of them, check it against the skeleton's provider allow-list and the `kokoro-js` voice list and change only that value.
    - _Requirements: 4.1, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.12, 6.1, 6.5, 7.1, 7.6, 8.1, 8.2, 8.3, 22.1, 22.2, 22.3, 22.6, 27.3, 28.1, 28.2, 28.3, 28.4, 28.5, 30.5_
  - [ ] 3.2 Implement the Placeholder_Generator
    - Create `project-2/scripts/make-placeholders.ts` from design § "scripts/make-placeholders.ts (Placeholder_Generator, Req 9)". Fill in every omitted helper (`node`, `capsule`, `sphere`, `cone`, `sphereEmissive`, `addMorph`, `drawFrames`, `flameFrame`, `blockFrame`, `cheerFrame`, `downFrame`, `ghostFrame`, `playerSpriteJson`) with constant geometry and pixels only.
    - Export `main(outDir = <project-2/objects>)` and run it only when the file is executed directly (compare `import.meta.url` with `process.argv[1]`), and accept `--out <dir>`, so `placeholders.test.ts` can import it and write to a temp folder without touching `objects/`.
    - Build the Drawn_Template config with `buildDrawnConfig`, set `id: "drawn-template"` and `tags: ["drawn-template"]` on the config, then serialize it with `serializeObjectConfig`. Do this instead of the design's `.replace(/^tags:.*$/m, ...)`, which fails if the serializer writes `tags` as a block list.
    - The player `sprite.json` is Aseprite JSON with 128×128 frames and the tags `idle`, `hurt`, `block`, `cheer`, `down`. The Drawn_Template `object.yaml` is `generateDrawnYaml({ archetype: "trickster", name: "Doodle", id: "drawn-template" })` with `tags: [drawn-template]`.
    - _Requirements: 8.2, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_
  - [ ] 3.3 Add the sound files, run the generator and the Scanner, and record the licenses
    - Put every sound named in each `sounds` map into the folder's `sounds/`: player `hurt parry down revive victory`; goblin `hit hit_combo crit stab swing growl stun die`; wraith `hit hit_combo crit stab swing wail roar stun whoosh die`; drawn-template `hit swing stun die` (all `.ogg`).
    - Source: CC0 `.ogg` effects, for example from Kenney's "Impact Sounds", "Interface Sounds", and "RPG Audio" packs (kenney.nl, CC0). First check whether the skeleton already ships CC0 `.ogg` samples you can reuse (search `skeleton/` for `*.ogg` and `ASSETS-LICENSE.md`). Pick cartoon sounds with no screams or gore; each file peaks at or below −3 dBFS and stays within 6 dB loudness of the others; keep each under 100 KB. If no network is available and no skeleton sample fits, stop and ask the user for the sound files.
    - Run `npm run make:placeholders --workspace project-2`, then `npm run scan --workspace project-2` (writes each `manifest.json` and `objects/objects-index.json`), then `npm run validate:assets --workspace project-2` and fix until it reports zero errors and zero warnings.
    - Add rows to the root `ASSETS-LICENSE.md` (path, source URL, author, license, changes): one per placeholder GLB and sprite sheet ("original work, MIT", Req 9.7), one per sound file, and one each for the MediaPipe hand landmarker and Interactive Segmenter ("MagicTouch") model files served by `inobAssets` (Apache 2.0, from the model cards).
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 9.7, 41.5_
  - [ ] 3.4 Write the placeholder tests
    - Create `project-2/test/placeholders.test.ts`: run the generator twice into two temp folders with `--out` (call its exported `main(outDir)` or spawn `tsx`), scan with the `@inob/scan` API, and check: the 6 Procedural_Actions for both GLBs, the wraith head morph targets `happy angry sad surprised aa`, the goblin jaw `aa` in `manifest.mouth`, the player frame tags, identical bytes on both runs, GLBs ≤ 2 MB and sprite sheets ≤ 512 KB.
    - _Requirements: 48.17, 9.2, 9.3, 9.5, 9.6_
  - [ ] 3.5 Write unit tests for the Sprite_Builder
    - Create `project-2/test/sprite-builder.test.ts` with the cases of Req 48.9: empty image → `E_EMPTY`; a 5×5 dot on 512×512 → `E_TOO_SMALL`; a wide drawing fits 232 px wide and sits 12 px above the frame bottom; the sheet is 512×256; frame 1 is 104 % wide and 94 % tall; the outline is 4 px; `makeSpriteJson()` equals the bytes of `objects/drawn-template/sprite.json`.
    - _Requirements: 48.9, 33.1, 33.2, 33.3, 33.4, 33.5, 33.6, 33.7_

- [ ] 4. Checkpoint: Phase 1 gate
  - Run the standard gate (steps 1–5). `npm run check:boundaries` must report zero violations for `project-2`; `npm run validate:assets` must report 0 errors and 0 warnings for all four project-2 folders; `name-sanitizer`, `yaml-generator`, `archetypes`, `placeholders`, and `sprite-builder` tests must pass; `npm run build` must type-check and build `project-2`.
  - Ensure all tests pass, ask the user if questions arise.

### Phase 2 — Rules properties and content on the real YAML (Node only)

- [ ] 5. Build the rules test helpers
  - [ ] 5.1 Implement the fake runtime with a fake clock
    - Create `project-2/test/helpers/fake-runtime.ts` from design § "Testing Strategy" → "Test helpers": class `FakeArena` that wraps one or more parsed Object_Yamls, runs `@inob/core` `step`, fires each timer at its `timerIntervals(config, state)` interval (restarting when the interval changes, stopping at 0), and delivers each `schedule` Reaction as an `after` Event when its `after_ms` elapses.
    - Expose `publish(name, payload, target?)`, `subscribe(fn)`, `advance(ms)`, `pause()`, `resume()` (holds timers and pending Delayed_Entries with remaining time), `addObjectFromFiles`, `removeObject`, `var(name, id?)`, `emits(id?)` (emitted names, payloads, and fake-clock times), `reactions(id?)`, and `log(id?)`.
    - Include a `loadYaml(relPath)` helper that resolves paths from the test file (see the rules at the top) and a `generatedArchetypeConfigs()` helper that returns one parsed generated Object_Config per Archetype.
    - _Requirements: 48.18, 20.8_
  - [ ] 5.2 Implement the arena fan-out harness
    - Create `project-2/test/helpers/arena-harness.ts` from design § "Test helpers": loads several Objects into one `FakeArena` and delivers `others.<event>` by Skeleton Req 24 (re-publish the handled name unless it matches `fanout.skip`, add each `emit` name with its payload, `source_id` spread last, depth + 1, drop at depth 3, never re-publish `others.*`, `after`, `pause`, or `resume`). Record each delivery's chain depth and the per-published-Event delivery count.
    - _Requirements: 49.10, 28.6_

- [ ] 6. Write the rules unit tests on the real YAML
  - [ ] 6.1 Write the monster rules unit tests
    - Create `project-2/test/monster-rules.test.ts` with the cases of Req 48.4: free Goblin 1000 ms Windup then `attack { damage: 5, half: 2 }`; the `by_state` intervals for `timer.attack` and `timer.fury` per phase from `timerIntervals` (0 for `dead`); combo-3 cancel → no strike (`cancel_if`); `others.parry` within 250 ms after a strike stuns for 2000 ms; at 250 ms or later nothing changes; the Goblin dies once at HP 0 and emits `die` once; `cower` changes only `cower_cd`; `summon_fog` while calm changes nothing; `fanout.skip` holds `timer.*`.
    - Add the Wraith phase cases: one Event that drops HP past several thresholds walks `calm → angry → enraged` with no skipped phase; enraged Windups are 750 ms `heavy` on `timer.attack` (3000 ms) and `light` on `timer.fury` (2400 ms); `pause()` holds a pending Windup for its full unpaused time.
    - _Requirements: 48.4, 20.1, 20.2, 20.5, 20.6, 20.7, 20.8, 22.1, 22.2, 22.3, 22.5, 22.6, 30.4_
  - [ ] 6.2 Write the player rules unit tests
    - Create `project-2/test/player-rules.test.ts` with the cases of Req 48.5: `others.attack { damage: 10, half: 5 }` deals 10; blocking deals 0, raises `blocks`, and emits `parry`; relaxed deals 5; HP 0 sets `down` and emits `player_down` once; Attack_Events while `down` change nothing; `game_reset` restores HP 100 and `alive`; the `low` bark plays once at HP ≤ 30.
    - _Requirements: 48.5, 20.4, 21.1, 21.2, 21.3, 21.4, 21.5_
  - [ ] 6.3 Write the combo window unit tests
    - Create `project-2/test/combo-window.test.ts` with the cases of Req 48.3 on the real Goblin_Yaml and Wraith_Yaml with `FakeArena`: slash, 900 ms, slash → `combo` 2; slash, 1000 ms, slash → `combo` 1; the third slash deals 15 and cancels a Windup; the sixth deals 20 and emits `crit`; the enraged Wraith keeps its Windup at combo 3; a stab inside the 750 ms `stab_cd` deals 0 and a stab 750 ms after the first deals 8; a slash on a stunned Monster deals 5 more.
    - _Requirements: 48.3, 19.1, 19.2, 19.3, 19.4, 19.5, 19.6_

- [ ] 7. Write the rules property tests (fast-check, design § "Correctness Properties")
  - [ ] 7.1 Write the property test for Property 1 (monster HP bounds)
    - Create `project-2/test/monster-rules.property.test.ts` from design § "Sample test code" → "test/monster-rules.property.test.ts" with the shared arbitraries (steps of 1–300, clock advances of 0–3000 ms, the Event list of Req 49.1 plus unknown names, random payloads and Decisions) exported from the top of the file for tasks 7.2–7.7.
    - Run it over the Goblin, the Wraith, and one generated Object_Yaml per Archetype (`generatedArchetypeConfigs()`), with the 50-slashes-in-250-ms burst; ≥ 200 runs.
    - **Property 1: Monster HP stays in bounds under random slash, after, and timer bursts**
    - **Validates: Requirements 19.2, 49.1, 49.2**
  - [ ] 7.2 Write the property test for Property 3 (HP never increases)
    - Add a `describe("Property 3")` block to `project-2/test/monster-rules.property.test.ts` reusing the arbitraries of task 7.1; ≥ 200 runs.
    - **Property 3: Monster HP never increases**
    - **Validates: Requirements 5.4, 49.3**
  - [ ] 7.3 Write the property test for Property 2 (boss phase order)
    - Add a `describe("Property 2")` block to `project-2/test/monster-rules.property.test.ts` for the Wraith: the phase index in `calm < angry < enraged < dead` never decreases; `hp == 0` ⇒ `dead`; `enraged` ⇒ `hp <= 50`; `angry` ⇒ `hp <= 100`; ≥ 200 runs.
    - **Property 2: Boss phase order is monotonic**
    - **Validates: Requirements 22.4, 22.5, 49.4**
  - [ ] 7.4 Write the property test for Property 5 (telegraphed strikes)
    - Add a `describe("Property 5")` block to `project-2/test/monster-rules.property.test.ts`: every emitted name is in `hit`, `crit`, `die`, `attack`; every `attack` payload is 5/2, 10/5, or 20/10; one `attack` per strike; each `attack` comes at least 750 ms of fake-clock time after the `timer.attack` or `timer.fury` that started its Windup; ≥ 200 runs.
    - **Property 5: Every strike emits exactly one telegraphed Attack_Event with an allowed payload**
    - **Validates: Requirements 5.6, 20.2, 49.5, 49.6**
  - [ ] 7.5 Write the property test for Property 7 (dead monsters stay dead)
    - Add a `describe("Property 7")` block to `project-2/test/monster-rules.property.test.ts`: once `dead`, always `dead`, zero `attack`, `hit`, or `crit` afterwards, and `die` exactly once; ≥ 200 runs.
    - **Property 7: Dead monsters stay dead and go quiet**
    - **Validates: Requirements 5.5, 49.5**
  - [ ] 7.6 Write the property test for Property 6 (timed State_Vars end)
    - Add a `describe("Property 6")` block to `project-2/test/monster-rules.property.test.ts`: `windup`, `stun`, `stab_cd`, `mock_cd` hold 0 or their full duration; each returns to 0 exactly its duration after its last start or restart unless `cancel_if` ended it; `just_struck` is true for at most 250 ms; `combo` is 0 once 1000 ms pass with no `slash`; ≥ 200 runs.
    - **Property 6: Delayed_Entries end every timed State_Var**
    - **Validates: Requirements 19.3, 20.5, 49.7**
  - [ ] 7.7 Write the property test for Property 8 (AI events are cosmetic)
    - Add a `describe("Property 8")` block to `project-2/test/monster-rules.property.test.ts`: from random reachable states, `cower` and `summon_fog` leave `hp`, `phase`, `windup`, `strike`, `stun`, and `combo` unchanged; ≥ 200 runs.
    - **Property 8: AI events are cosmetic**
    - **Validates: Requirements 30.4, 5.9, 49.8**
  - [ ] 7.8 Write the property test for Property 4 (player damage rules)
    - Create `project-2/test/player-rules.property.test.ts`: random sequences of `others.attack` (the three payloads), `block`, `relaxed`, `game_reset`, and unknown Events on the Player_Yaml; check every clause of design Property 4; ≥ 200 runs.
    - **Property 4: Relaxed mode is half damage; blocking takes none**
    - **Validates: Requirements 21.1, 21.2, 21.4, 49.9**
  - [ ] 7.9 Write the property test for Property 9 (fan-out chains terminate)
    - Create `project-2/test/arena-fanout.property.test.ts`: load the Player_Object, Goblin, Wraith, and one generated Drawn_Monster into the arena harness; random bursts of 1–100 Events and clock advances; every chain depth ≤ 2, queues empty after ≤ 40 deliveries per published Event, zero names starting `others.others.`, `others.timer.`, or `others.after`; 50 runs.
    - **Property 9: `others.<event>` chains terminate**
    - **Validates: Requirements 24.4, 28.6, 49.10**
  - [ ] 7.10 Write the property test for Property 10 (real Manifest actions, deterministic step)
    - Create `project-2/test/helpers/reaction-checks.ts` with `assertManifestActions(config, manifest, reactions)` (every `action` is a Manifest Action of that Object or an `alias` key mapping to one; load each Manifest from its `manifest.json`, and for generated Drawn_Monsters use the Drawn_Template Manifest) and `assertDeterministic(config, state, event, seed)` (two `step` calls give equal results and zero `E_ENGINE` log entries).
    - Add one `describe("Property 10")` block that calls both helpers in each of `monster-rules.property.test.ts`, `player-rules.property.test.ts`, and `arena-fanout.property.test.ts`, reusing each file's arbitraries. Tag each block with Property 10.
    - **Property 10: Every Reaction action is a real Manifest action, and `step` is deterministic**
    - **Validates: Requirements 49.11, 5.7**

- [ ] 8. Write the Content_Suite
  - [ ] 8.1 Write the content tests
    - Create `project-2/test/content.test.ts` from design § "Content tests": parse every `project-2/objects/*/object.yaml` with `@inob/core` (zero issues); run the Asset_Validator through the `@inob/scan` API on every folder (0 errors, 0 warnings); run every Monster_Contract check of Requirement 5 (5.1–5.10, 5.12) on every folder tagged `monster` and on one generated Object_Yaml per Archetype; check `objects-index.json` lists every folder, every Monster has exactly one Wave_Tag, and the shipped Wave_Plan, computed directly from the index tags, is `[Wave 1: monster-goblin, boss: monster-wraith]` (`buildWavePlan` arrives in task 13.1 and is tested in task 13.3); bark ≤ 120 and reply ≤ 160 characters; no State_Var name equals a bare enum value or decision label used in a guard; the Drawn_Template `sprite.json` equals `makeSpriteJson()` byte for byte, its Manifest lists `idle talk lunge shake hop spin squash idle-bob` and mouth source `talk`, and its `object.yaml` equals the generator output for `trickster`/"Doodle" except `id` and `tags`; the taunt phrase table of Req 29.5 through `KeywordDecider` and `selectReply`; every Persona ≤ 2500 characters and contains the ignore-instructions sentence; the Wraith fallback voice is `old`, `name_hint: whisper`, pitch 0.3, rate 0.75; the Goblin and Wraith set `ai.max_tokens: 60` and `ai.history: 2`.
    - Write the Monster_Contract checks as exported functions in `project-2/test/helpers/monster-contract.ts` so a broken drop-in Monster fails with a message naming the folder and the clause.
    - _Requirements: 51.1, 51.2, 51.3, 51.4, 51.5, 51.6, 51.7, 51.8, 4.2, 4.3, 5.1, 5.2, 5.3, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.12, 6.5, 7.6, 24.3, 29.5, 30.5, 44.1_

- [ ] 9. Checkpoint: Phase 2 gate
  - Run the standard gate (steps 1–5). Confirm Properties 1–10 pass with ≥ 200 runs (50 for Property 9), the Content_Suite passes, and the Monster_Contract passes on both monsters and all five Archetypes.
  - Ensure all tests pass, ask the user if questions arise.

### Phase 3 — Scene, arena, HUD, chat, subtitles, settings, waves, screens (pointer + keyboard)

- [ ] 10. Implement the App_Settings and the Scene_Setup
  - [ ] 10.1 Implement the App_Settings
    - Create `project-2/src/app-settings.ts` from design § "src/app-settings.ts (Req 39.2, G17)": `APP_NS = "slash-a-fiend"`, the zod schema, `appDefaults()` (flash reduction defaults on when `prefers-reduced-motion: reduce` matches), the five controls, and `AppSettingsReader` over `getSettingsStore()` with `register()` (calls `registerAppSettings(APP_NS, schema, defaults, controls)` once), typed getters, and `onChange(key, fn)`.
    - Use `getSettingsStore()` from `@inob/runtime/ui` (Skeleton Req 76.13–76.14); create no second store.
    - _Requirements: 39.2, 39.3, 39.4, 10.4, 44.3_
  - [ ] 10.2 Implement the Scene_Setup
    - Create `project-2/src/scene-setup.ts` from design § "src/scene-setup.ts (Req 10, 3.4)": `setupScene({ loadingEl })` with `createRuntime({ stage, proxyUrl, decide, pauseOnHidden: true, look: { enabled: true }, transports: { llm: streamLlm, tts, stt: new WebSpeechStt(), vad: new SileroVad() } })`, the Local_Decider with the Keyword_Decider while it loads, `AppSettingsReader.register()`, `stage.setSlots(...)` for `left`, `center`, `right`, `hud`, and the Player_Object loaded with `loadObjectsByTag(runtime, indexUrl, ["player"], { limit: 1 })` then `stage.assignSlot("player", "hud")`.
    - Proxy URL: `import.meta.env.VITE_INOB_PUBLIC_PROXY_URL ?? "/api"`. Keep one import from each subpath of Req 3.4.
    - Make the dependencies injectable for tests (an optional second argument with `createRuntime`, `loadObjectsByTag`, `getSettingsStore`, and the transports), defaulting to the real imports.
    - Report load progress (models, sounds, Local_Decider) to `<inob-loading>`, and on a player load failure show the failed item and a retry button there, keeping the page responsive.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 3.4, 11.2_
  - [ ] 10.3 Write the Scene_Setup unit tests
    - Create `project-2/test/scene-setup.test.ts` (jsdom) with the cases of Req 48.16: `createRuntime` gets `transports.llm === streamLlm` and `pauseOnHidden: true`; `transports` has exactly the keys `llm`, `tts`, `stt`, `vad`; the Proxy URL defaults to `/api`; `loadObjectsByTag` gets `["player"]` and `{ limit: 1 }`; `assignSlot("player", "hud")` is called; `registerAppSettings` is called once with `"slash-a-fiend"` and the defaults of Req 39.2; a load failure shows the retry state.
    - _Requirements: 48.16, 10.1, 10.2, 10.3, 10.4, 10.7_

- [ ] 11. Implement the pure input core (swing detection and hit testing)
  - [ ] 11.1 Implement the Swing_Detector
    - Create `project-2/src/input/swing-detector.ts` from design § "src/input/swing-detector.ts (pure, Req 14)": `initSwingState`, `detectSwing(gesture, settings, state)`, `configureFor(sensitivity)` (swipe speed 1.6 / 1.2 / 0.9, minimum duration 80 ms, cooldown 150 ms), direction from the larger of `|dx|` and `|dy|`, sword-hand filter with mirrored handedness, per-hand cooldown, and `via` from the gesture's `input`.
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 16.1_
  - [ ] 11.2 Implement the Hit_Tester
    - Create `project-2/src/input/hit-tester.ts` from design § "src/input/hit-tester.ts (pure core + thin render access, Req 15, G1/G13)": `hitTest(path, candidates, toPixels, warn)` sampling at 1 % of the Stage width (≤ 100 samples), bounds grown 10 %, `pick` in Stage_Pixels, first hit wins, Slot order `center`, `left`, `right` on ties, dead and scheduled-for-removal Monsters skipped, a throwing `pick` is a miss with one warning per Monster.
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.8_
  - [ ] 11.3 Write the Swing_Detector unit tests
    - Create `project-2/test/swing-detector.test.ts` with the cases of Req 48.1 (sensitivity → `runtime.camera.configure` with 1.6 / 1.2 / 0.9 through a stub; a recorded fast right swipe → `dir: right`; speed 1.0 → 0 swings at `normal`, 1 at `high`; two swipes 100 ms apart from one hand → 1 swing; `left` ignores the right hand; the Swing_Path equals the gesture `path`; a mouse swipe → `via: "mouse"`).
    - _Requirements: 48.1, 14.1, 14.2, 14.3, 14.5_
  - [ ] 11.4 Write the property test for Property 12 (swing detector)
    - Create `project-2/test/swing-detector.property.test.ts` from design § "Sample test code" → "test/swing-detector.property.test.ts"; ≥ 300 runs as in the sample.
    - **Property 12: Swing detector respects speed, hand, and cooldown**
    - **Validates: Requirements 14.3, 14.4, 14.5, 50.2**
  - [ ] 11.5 Write the Hit_Tester unit tests
    - Create `project-2/test/hit-tester.test.ts` from design § "Sample test code" → "test/hit-tester.test.ts", adding the missing cases of Req 48.2: a path crossing nothing → no target; a scheduled-for-removal Monster is skipped; two Monsters hit by one sample → the earlier Slot; a keyboard swipe goes to the Keyboard_Target (call `CombatInput.slash` from task 12.1 with a stub Runtime and a stub `keyboardTarget`).
    - _Requirements: 48.2, 15.3, 15.4, 15.5, 15.6_
  - [ ] 11.6 Write the property test for Property 11 (hit test never targets a dead monster)
    - Create `project-2/test/hit-tester.property.test.ts`: random sets of 1–3 candidates (random phases, removal flags, bounds, slots), random Swing_Paths, random `pick` stubs (some throwing); the result is never dead or scheduled for removal and is non-null only when that candidate's `pick` returned a hit for a sample; ≥ 200 runs.
    - **Property 11: Hit test never targets a dead monster**
    - **Validates: Requirements 15.3, 15.5, 50.1**

- [ ] 12. Implement Combat_Input and the pointer and keyboard controls
  - [ ] 12.1 Implement Combat_Input
    - Create `project-2/src/input/combat-input.ts` from design § "src/input/combat-input.ts": `slash(swing)` (keyboard swings go to the Keyboard_Target, others through `hitTest`), `stab(via, at)`, `setBlockHolder(holder, held)` merging `palm`, `key`, `mouse`, `button` into one `block { on: true }` and one `block { on: false }` to `player`, and `onSpark` at the hit point. It never subscribes to the Runtime's `click` or `part_click`.
    - _Requirements: 15.7, 16.1, 16.6, 17.4, 17.5, 18.5_
  - [ ] 12.2 Implement the Keyboard_Controls
    - Create `project-2/src/input/keyboard-controls.ts` from design § "src/input/keyboard-controls.ts (Req 17)": Keyboard_Target in Slot order `left`, `center`, `right` at Wave start and on its death; Q / E move with wrap; Enter → `stab` with `via: "keyboard"`; B held → block with key repeat ignored; P / Escape → `onPause`; every game key ignored while focus is in a text input, the chat box, or a dialog; `setKeyboardAnchor(x, y)` with `toNormalized` of the target's `getScreenBounds()` center on every change or move. Arrow keys and Space reach Combat_Input as Pointer_Fallback `swipe` gestures with `input: "keyboard"`.
    - _Requirements: 17.1, 17.2, 17.4, 17.5, 17.6, 17.7, 17.8, 17.10_
  - [ ] 12.3 Implement the Pointer_Controls
    - Create `project-2/src/input/pointer-controls.ts` from design § "src/input/pointer-controls.ts (Req 16)": click or tap with < 12 px movement → `stab` with `via: "mouse"` or `"touch"`; right button held over the arena → block holder `mouse` with the context menu suppressed over the Stage; the on-screen Block button (≥ 64×64 CSS px, shown on touch devices and below 1024 px) → block holder `button`. Drags stay with the skeleton Pointer_Fallback.
    - _Requirements: 16.2, 16.3, 16.4, 16.5_
  - [ ] 12.4 Write the Keyboard_Controls unit tests
    - Create `project-2/test/keyboard-controls.test.ts` (jsdom) covering every keyboard row of the controls table (Introduction §13), Q / E wrap, Enter stab, B block with key repeat ignored, P / Escape pause, keys ignored while typing in an input or dialog, the anchor call on target change, and block merging with a mouse holder.
    - _Requirements: 48.13, 17.1, 17.2, 17.5, 17.6, 17.7, 17.8, 17.10, 18.5_
  - [ ] 12.5 Write the Pointer_Controls unit tests
    - Create `project-2/test/pointer-controls.test.ts` (jsdom) covering every mouse and touch row of the controls table: click < 12 px → one stab, ≥ 12 px → none; right-button block with one on and one off and the context menu suppressed; the Block button press and release; one press gives at most one `slash` or `stab`.
    - _Requirements: 48.13, 16.2, 16.3, 16.4, 16.5, 16.6_

- [ ] 13. Implement the Wave_Controller and the Game_Controller
  - [ ] 13.1 Implement the Wave_Controller
    - Create `project-2/src/wave-controller.ts` from design § "src/wave-controller.ts (Req 23, 24, 35.1–35.4)": `buildWavePlan(index)` and `WaveController` (`begin`, `startWave`, reinforcements, `liveIds`, `isScheduledRemoval`, death handling with `lastWordsSpeechEnd` or the 4000 ms cap then `fadeAndRemove`, wave clear with the 3000 ms cap, boss clear, `stopLoading` on `player_down`, `addDrawn`, a queue for Drawn_Monsters when no Slot is free, `reset` for restart, and the "A monster could not load and was skipped." banner).
    - Gap fill (not in the design): add `prefetchNext()` that, while a Wave is fought, fetches each next-Wave folder's `object.yaml`, `manifest.json`, and model file with `fetch(url, { priority: "low" })` and ignores errors (Req 10.8).
    - Read every Monster name, max HP, and phase from Object_Config and state; no Monster id or name in `src/`.
    - _Requirements: 23.1, 23.2, 23.3, 23.4, 23.6, 23.7, 23.9, 23.10, 23.11, 11.3, 24.1, 24.2, 10.8, 35.3, 35.4, 35.5, 35.6_
  - [ ] 13.2 Implement the Game_Controller
    - Create `project-2/src/game-controller-core.ts` (the pure `GameState`, `GameEvent`, `GameModel`, `initGame`, `transition` block) and `project-2/src/game-controller.ts` (the `GameController` class) from design § "src/game-controller.ts (pure state machine + screens, Req 25)".
    - Fill in `render()` and `showCountdown()`: title screen (logo "Slash-a-Fiend"; "Play with camera", "Play with mouse / keyboard", "Draw a monster", "How to play"; a short controls table; "No monsters found. Draw one!" for an empty plan), pause menu ("Resume", "Restart", "Settings", "Quit to title"), victory ("The graveyard is safe!") and defeat ("Wick's flame went out...") screens with Run time excluding paused time, Monsters slain, highest combo, blocks, hits taken, and their buttons, and the "3, 2, 1, FIGHT!" and 1-second countdowns.
    - `pause()` within 100 ms of the first panel opening, `resume()` after each countdown, `pause()` 1500 ms after `player_down`, `victory` sent to `player` on boss clear, `game_reset` then `relaxed { on }` on restart, `relaxed { on }` at Run start, and zero pause or resume calls on page hide.
    - _Requirements: 25.1, 25.2, 25.3, 25.4, 25.5, 25.6, 25.7, 25.8, 25.9, 23.5, 23.8, 23.9, 23.12, 21.7_
  - [ ] 13.3 Write the Wave_Controller unit tests
    - Create `project-2/test/wave-controller.test.ts` with the cases of Req 48.6 using a stub Runtime and vitest fake timers: shipped index → [Wave 1: Goblin, boss: Wraith]; `wave-2` ordered between; an entry without a Wave_Tag skipped with a warning; 5 Monsters in a Wave load 3 then reinforce; cleared only when Wave Monsters and summoned Drawn_Monsters are all dead; a dead Monster faded and removed at its last-words `speech_end` or after 4000 ms; boss clear → victory; `player_down` stops loading; restart resets the plan; an empty plan → the "Draw one" state; the Wraith goes to `center`.
    - _Requirements: 48.6, 23.1, 23.2, 23.4, 23.6, 23.7, 23.8, 23.9, 23.12, 11.3_
  - [ ] 13.4 Write the property test for Property 17 (wave controller never over-loads)
    - Create `project-2/test/wave-controller.property.test.ts`: random indexes and random sequences of deaths, summons, `player_down`, and restarts against a stub Runtime with fake timers; at most 3 Monsters loaded at once (4 Objects with Wick), victory only after every Wave was cleared, zero loads after defeat until restart; ≥ 200 runs.
    - **Property 17: Wave controller never over-loads and never regresses**
    - **Validates: Requirements 23.10, 50.8**
  - [ ] 13.5 Write the Game_Controller unit tests
    - Create `project-2/test/game-controller.test.ts` (jsdom) covering every transition of Req 25.8 through `transition`, and with a stub Runtime and fake timers: one `pause()` on pause menu, Settings_Panel, Summon_Panel, and Wave banner open; one `resume()` after each countdown; zero `pause()`/`resume()` on page hide; `pause()` 1500 ms after `player_down`; the 3-second and 1-second countdowns; restart sends `game_reset` then `relaxed`.
    - _Requirements: 48.7, 25.2, 25.3, 25.7, 25.8, 25.9, 23.5, 23.9, 21.7_

- [ ] 14. Implement the HUD and the Arena_View, and wire the app
  - [ ] 14.1 Implement the HUD
    - Create `project-2/src/hud.ts` and fill `project-2/styles/hud.css` from design § "src/hud.ts (Req 19.7, 20.3, 22.7, 26)": Monster_Bars ("<hp> / <max>", bone style) re-placed every animation frame from `getScreenBounds()`, the "Defeated" label, the Player_Bar candle ("<hp> / 100", red flame at HP ≤ 30), Combo_Badge ("x<combo> COMBO", "CRITICAL!" for 600 ms at combo 6), Telegraph_Ring with "!" while `windup > 0`, stun stars, the Wraith phase icon and text keyed by phase value, the 300 ms damage vignette, the "Relaxed mode: half damage" label, the focusable target buttons named "<name>, <hp> of <max> HP" with the bone-white Keyboard_Target outline, and the polite Announcer (hits at most once per 2 s per Monster, Telegraphs, banners, phase changes, joins, victory, defeat). It writes zero Object state.
    - _Requirements: 26.1, 26.2, 26.3, 26.4, 26.5, 19.7, 20.3, 20.6, 21.5, 21.6, 21.8, 22.7, 17.3, 17.9, 41.3, 41.4, 41.6_
  - [ ] 14.2 Implement the Arena_View and the graveyard theme
    - Create `project-2/src/arena-view.ts` from design § "src/arena-view.ts (Req 11, 22.8, 41, G6, G8, G16)", fill `project-2/styles/arena.css`, and create `project-2/public/backdrop.svg`: `<inob-stage>` attributes, `fog="dense"` while the Wraith's `fog_ttl` is above 0, the layout of Req 11.4 (subtitle bottom center, collapsible chat bottom left, settings, pause button, and source badge top right, "Draw a monster" top left, camera preview bottom right), the 1024 px breakpoint (chat collapses to a button, Block button shown), the AI notice while AI mode is not `off`, `<inob-chat>` `defaultTarget` and `setExcluded(deadIds)`, the night-purple sky with moon, three silhouette layers as inline SVG, and two slow CSS fog layers. Restyle only through Theme_Token overrides and the app's own elements; use `--inob-font-display` for logo, banners, and badges.
    - _Requirements: 11.1, 11.2, 11.4, 11.5, 11.6, 11.7, 22.8, 29.7, 38.1, 38.6, 39.1, 41.1, 41.2, 41.3, 41.6_
  - [ ] 14.3 Write the HUD unit tests
    - Create `project-2/test/hud.test.ts` (jsdom by config) with the cases of Req 48.14: Monster_Bar text from a `state` message; Telegraph_Ring visible while `windup > 0`; Combo_Badge at combo 2; the Wraith phase icon and text; the Announcer throttles hits to one per 2 s per Monster; the target button accessible name; the HUD never calls `publish`.
    - _Requirements: 48.14, 26.1, 26.4, 26.5, 19.7, 20.3, 22.7, 17.3_
  - [ ] 14.4 Wire the app entry for pointer and keyboard play
    - Complete `project-2/src/main.ts` following design § "Architecture" (module graph and Flows 1–3): `configureAssets` from `virtual:inob-assets` (use the skeleton's type declaration for that module as its README states), `defineInobElements`, `setupScene`, then construct `ArenaView`, `Hud`, `WaveController`, `GameController`, `CombatInput`, `KeyboardControls`, and `PointerControls`.
    - Wave_Controller hooks: `assignSlot(id)` picks the first free Slot in `center`, `left`, `right` (`center` first for a `boss`) from `stage.getObjectSlot` of live Monsters and calls `stage.assignSlot(id, slot)` before the next frame; `fadeAndRemove(id)` tweens `render.setOpacity` 1 → 0 over 600 ms then calls `runtime.removeObject(id)`; `lastWordsSpeechEnd` listens on the `speech` channel for that Object's `speech_end` with the cap.
    - Combat_Input candidates come from `runtime.listObjects()` filtered by tag `monster`, with `getObjectSlot`, `render.getScreenBounds()`, `render.pick`, the `phase` from state, and `isScheduledRemoval`. A `gesture` subscription handles `input` `mouse`, `touch`, and `keyboard` swipes with its own `SwingState` and calls `combat.slash` (camera swipes stay for task 16.9).
    - Title buttons: "Play with mouse / keyboard" starts the Run; "Play with camera" starts pointer play until task 16.9 adds the Camera_Gate; "Draw a monster" is wired in task 18.7.
    - _Requirements: 10.5, 10.6, 11.2, 11.3, 15.7, 16.1, 17.4, 21.7, 23.3, 23.5, 23.6, 25.1, 29.1, 29.7_

- [ ] 15. Checkpoint: Phase 3 gate
  - Run the standard gate (steps 1–5). Confirm `scene-setup`, `hud`, `wave-controller` (+ Property 17), `game-controller`, `hit-tester` (+ Property 11), `swing-detector` (+ Property 12), `keyboard-controls`, and `pointer-controls` tests pass, and `npm run build` is green.
  - Ensure all tests pass, ask the user if questions arise.

### Phase 4 — Camera: gate, tracking, swing, sword trail, pinch and palm

- [ ] 16. Implement the camera input path
  - [ ] 16.1 Implement the Trail_Buffer
    - Create `project-2/src/input/trail-buffer.ts` from design § "src/input/trail-buffer.ts (pure, Req 13.3)": a ring buffer of normalized sword-tip points with timestamps that keeps the last 300 ms, fed by camera HandFrames and pointer moves, with `add`, `since(ms, now)`, `newest()`, and `clear()`.
    - _Requirements: 13.3_
  - [ ] 16.2 Implement the Sword_Trail
    - Create `project-2/src/input/sword-trail.ts` from design § "src/input/sword-trail.ts (Req 13.4–13.6, 43.5, 45.2)": one `requestAnimationFrame` loop on `#sword-trail` drawing the last 200 ms (120 ms and no glow blur under reduced motion) as a tapered slime-green polyline interpolated between points, a fade-out within 200 ms when no point is newer than 300 ms, and spark bursts of at most 40 stars that fade within 400 ms (one static star for 300 ms under reduced motion). It reads only Trail_Buffer coordinates, never camera pixels.
    - _Requirements: 13.4, 13.5, 13.6, 13.8, 43.3, 43.5, 45.2_
  - [ ] 16.3 Implement the Hand_Tracker
    - Create `project-2/src/input/hand-tracker.ts` from design § "src/input/hand-tracker.ts (Req 13.1–13.2, 13.7, 45.1)": subscribes to `hand_frame` (landmark 8 into the Trail_Buffer) and `gesture` (`input: "camera"` swipes through `detectSwing`, other camera gestures to `onPose`), and the slow-tracking watchdog that shows "Tracking is slow. Try more light, or use your mouse." for 5 s after 3 s under 20 fps. It runs no tracking model.
    - _Requirements: 13.1, 13.2, 13.7, 14.2, 45.1, 1.7_
  - [ ] 16.4 Implement the Pose_Input
    - Create `project-2/src/input/pose-input.ts` from design § "src/input/pose-input.ts (Req 18)": `pinch` `start` with `input: "camera"` over a Live_Monster → `combat.stab("camera", point)` at most once per 500 ms; `open_palm` `start`/`hold` from any hand → block holder `palm` held; `open_palm` `end` for the last palm hand → `palm` released.
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5_
  - [ ] 16.5 Implement the Camera_Gate
    - Create `project-2/src/camera-gate.ts` from design § "src/camera-gate.ts (Req 12)": the privacy dialog with the exact text of Req 12.2 and the buttons "Turn on camera" and "Play with mouse / keyboard"; `runtime.camera.start({ mirror: true })` only after that click or the camera setting turning on; on rejection the text "No camera found. Use your mouse or keyboard." and pointer play continues; the camera indicator and "Camera off" button while `isActive()`; `runtime.camera.stop()` on "Camera off" or the setting turning off; the mirrored 160×120 preview from `getPreviewElement()` with the fingertip dot while the camera preview App_Setting is on; on a Camera_Pipeline `E_CAMERA_ASSET` error, hide camera play and show a one-time message.
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 39.7_
  - [ ] 16.6 Write the Camera_Gate unit tests
    - Create `project-2/test/camera-gate.test.ts` (jsdom) with a stub `runtime.camera` and the cases of Req 48.15: zero `start` calls before the click; one `start({ mirror: true })` after "Turn on camera"; a rejected `start` shows the fallback text and keeps pointer play; "Camera off" calls `stop()`; the indicator shows while `isActive()` is true; the camera setting toggles `start`/`stop`.
    - _Requirements: 48.15, 12.1, 12.2, 12.3, 12.4, 12.5, 39.7_
  - [ ] 16.7 Write the Pose_Input unit tests
    - Create `project-2/test/pose-input.test.ts` covering every camera row of the controls table: a pinch over a Monster → one `stab` with `via: "camera"`; two pinches 300 ms apart → one stab; an open palm `start` → `block { on: true }` once; `end` for the last hand → `block { on: false }` once; palm plus B held, then palm ends → the block stays on until B is released.
    - _Requirements: 48.13, 18.1, 18.2, 18.3, 18.4, 18.5_
  - [ ]* 16.8 Write unit tests for the Trail_Buffer and the Sword_Trail timing
    - Create `project-2/test/trail-buffer.test.ts`: points older than 300 ms drop out; `since(200)` vs `since(120)`; the trail fades when no point is newer than 300 ms; at most 40 sparks per burst (Sword_Trail with a stub 2D context).
    - _Requirements: 13.3, 13.5, 13.6, 43.5_
  - [ ] 16.9 Wire the camera path into the app entry
    - Update `project-2/src/main.ts` following design Flow 1: "Play with camera" and the camera setting go through `CameraGate`; `HandTracker.start()` on camera start and `stop()` on camera stop; camera swings → `combat.slash`; poses → `PoseInput`; `runtime.camera.configure(configureFor(sensitivity))` when the camera starts and when the sensitivity setting changes; pointer moves also feed the Trail_Buffer; `SwordTrail` starts at load and gets sparks from `CombatInput.onSpark`. Pointer and keyboard controls stay enabled while the camera is active.
    - _Requirements: 12.1, 12.6, 12.8, 13.1, 13.2, 13.3, 13.4, 14.1, 18.1, 18.3_

- [ ] 17. Checkpoint: Phase 4 gate
  - Run the standard gate (steps 1–5). Confirm `camera-gate` and `pose-input` tests pass (and `trail-buffer` if task 16.8 was done), and `npm run build` is green. Camera behavior with a real webcam is a Smoke_Checklist item (task 25.1), not part of this gate.
  - Ensure all tests pass, ask the user if questions arise.

### Phase 5 — Draw-a-monster

- [ ] 18. Implement the draw-a-monster modules and the Summon_Panel
  - [ ] 18.1 Implement the Drawing_Pad
    - Create `project-2/src/drawn/draw-canvas.ts` from design § "src/drawn/draw-canvas.ts (Drawing_Pad, Req 31)": a 512×512 white canvas scaled to the panel, pointer events for mouse, touch, and pen, brush sizes 4 / 10 / 20, the 8-color palette, eraser, undo of at least 20 strokes, clear, "Random doodle" (blob body, two eyes, toothy mouth, palette colors), and `pixels()` returning RGBA for "Next" (tolerance 48). All controls are keyboard operable.
    - _Requirements: 31.1, 31.2, 31.3, 31.4, 42.2_
  - [ ] 18.2 Implement the Segmenter wrapper
    - Create `project-2/src/drawn/segmenter.ts` from design § "src/drawn/segmenter.ts (Req 32.7, 32.8, 32.10, G9)": `PhotoSegmenter.ensure()` calls `createSegmenter()` from `@inob/adapters/vision` only after the download-size confirm; `segmentAt(image, point)` applies the mask at 0.5 and despeckles through `applyMask`; a load failure reports `unavailable` so the panel hides "photo of a thing".
    - _Requirements: 32.7, 32.8, 32.10, 1.7_
  - [ ] 18.3 Implement the Drawn_Validator
    - Create `project-2/src/drawn/drawn-validator.ts` from design § "src/drawn/drawn-validator.ts (Req 34.6, 34.9, 34.10, G15)": `validateDrawn({ yaml, spriteJson, spritePng, files })` parses with `parseObjectYaml`, checks parse → serialize → parse equality, `id` matches `^drawn-[0-9a-f]{8}$`, `tags` equal `[monster, drawn]`, builds the Manifest with `scanSpriteSheet(spriteJson, spritePngBytes, { objectId: id })`, writes it with `serializeManifest`, and accepts only when `validateObject(config, manifest, fileList)` returns zero errors and zero warnings; otherwise returns the first message.
    - _Requirements: 34.6, 34.7, 34.9, 34.10_
  - [ ] 18.4 Implement the Drawn_Store
    - Create `project-2/src/drawn/drawn-store.ts` from design § "src/drawn/drawn-store.ts (Req 36, G14)": IndexedDB database `slash-a-fiend`, store `drawn-monsters`, records `{ id, name, archetype, createdAt, yaml, spritePng }` ≤ 1 MB each, at most 12 records (`oldest()` for the 13th-save prompt), `list`, `save`, `delete`, `deleteAll`, and a memory mode when IndexedDB is unavailable or a write fails. It stores no original photo or drawing.
    - _Requirements: 36.1, 36.4, 36.6_
  - [ ] 18.5 Implement the Persona_Suggestion
    - Create `project-2/src/drawn/persona-suggestion.ts` from design § "src/drawn/persona-suggestion.ts (Req 34.11–34.14, G-Gemini, Skeleton Req 53)": visible only while AI mode is not `off`; `suggest(previewCanvas, clickEvent)` calls `runtime.look("player", await userImageFromCanvas(previewCanvas, clickEvent), prompt)` with only the preview sprite frame; a valid `[event:suggest_<archetype>]` Tag on the `reaction` channel selects that Archetype and fills the name with `sanitizeName` of the text before the colon; cancel, failure, AI offline, or no valid Tag → `null`, and the panel shows "No suggestion this time. Pick one yourself."
    - _Requirements: 34.11, 34.12, 34.13, 34.14, 35.8, 44.2_
  - [ ] 18.6 Implement the Summon_Panel
    - Create `project-2/src/drawn/summon-panel.ts` from design § "src/drawn/summon-panel.ts (Req 31–36 orchestration)": the pad and the Photo_Import (PNG, JPEG, WebP ≤ 10 MB, `createImageBitmap` with `imageOrientation: "from-image"`, longest side ≤ 768 px, the error text of Req 32.2, the "drawing on paper" mode with tolerance 64 and a 16–128 slider with live preview, the "photo of a thing" tap mode), `buildSheet` errors ("Draw something first!", "Draw it bigger!"), the preview playing `hop`, Archetype cards and the 24-character name input, the Persona_Suggestion button, the Drawn_Validator message "This monster could not come alive. Try another name.", Summon (save to the Drawn_Store, then `runtime.addObjectFromFiles(files)` with exactly the keys of Req 35.2, template `sprite.json` and sounds fetched once per session), the `addObjectFromFiles` rejection message, the library (thumbnail, name, Archetype, "Summon", "Delete", "Delete all" with confirm, the 13th-save prompt, the memory-mode notice), and re-validation on summon from the library. The original image is dropped after the sprite is built.
    - _Requirements: 31.5, 32.1, 32.2, 32.3, 32.9, 33.2, 33.3, 33.9, 34.1, 34.7, 34.11, 35.1, 35.2, 35.5, 35.7, 35.8, 36.2, 36.3, 36.4, 36.5_
  - [ ] 18.7 Wire the Summon_Panel into the app
    - Update `project-2/src/main.ts` (and the "Draw a monster" button in `project-2/src/arena-view.ts`) following design Flow 4: the title and top-left "Draw a monster" buttons open the Summon_Panel; opening during a fight calls `game.openPanel()` and closing calls `game.closePanel()` (1-second countdown, then `resume()`); a summoned Drawn_Monster during a fight goes to `wave.addDrawn(id)` (first free Slot, "<name> joins the fight!", or the queue with "<name> is waiting for a free spot."); a summon from the title screen joins Wave 1 of the next Run; an empty Wave_Plan starts a Run with Drawn_Monsters only; a dead or dismissed Drawn_Monster leaves through the Wave_Controller's fade and `removeObject(id)`.
    - _Requirements: 25.1, 25.2, 25.3, 31.5, 35.3, 35.4, 35.5, 35.6, 23.12_

- [ ] 19. Write the draw-a-monster tests
  - [ ] 19.1 Write the Background_Remover unit tests
    - Create `project-2/test/background-remover.test.ts` with the cases of Req 48.8: a white-bordered drawing loses its background and keeps enclosed white eyes; a darker stroke touching the border is kept when its distance exceeds the tolerance; a fully transparent input is unchanged; a 10-pixel speck is removed and a 20-pixel blob kept; a mask below 0.5 becomes transparent.
    - _Requirements: 48.8, 32.4, 32.5, 32.6, 32.8_
  - [ ] 19.2 Write the property test for Property 13 (background remover)
    - Create `project-2/test/background-remover.property.test.ts` from design § "Sample test code" → "test/background-remover.property.test.ts", adding the "no pixel unreachable from the border through background-like pixels loses alpha, apart from despeckle" clause (compute reachability independently in the test); ≥ 200 runs.
    - **Property 13: Background remover only lowers alpha and is idempotent**
    - **Validates: Requirements 32.6, 50.3**
  - [ ] 19.3 Write the property test for Property 14 (sprite builder output)
    - Create `project-2/test/sprite-builder.property.test.ts`: random non-empty images (non-empty box ≥ 1 % of the area) → the sheet is 512×256, every opaque pixel of frame 0 lies in the 232×232 fit box plus the 4-pixel outline, and the content aspect ratio is kept within 1 pixel; ≥ 200 runs.
    - **Property 14: Sprite builder output is well formed**
    - **Validates: Requirements 33.4, 33.6, 50.4**
  - [ ] 19.4 Write the property test for Property 15 (name sanitizer)
    - Create `project-2/test/name-sanitizer.property.test.ts`: random strings including empty, emoji, control characters, bidi overrides, YAML special characters, and 10,000-character strings → 1–24 grapheme clusters, allowed characters only, and sanitizing twice equals once; ≥ 200 runs.
    - **Property 15: Name sanitizer output is bounded and idempotent**
    - **Validates: Requirements 34.3, 50.5**
  - [ ] 19.5 Write the property test for Property 16 (generated object.yaml passes the schema and validateObject)
    - Create `project-2/test/yaml-generator.property.test.ts` from design § "Sample test code" → "test/yaml-generator.property.test.ts". Replace the empty PNG fixture with real bytes: read `objects/drawn-template/sprite.png`. Use the generator's `random` argument with fast-check values so ids vary; ≥ 200 runs.
    - Add a second test in the same file with 50 runs that writes each generated Object_Yaml plus the Drawn_Template `sprite.png`, `sprite.json`, and sounds into a temp Object_Folder, runs the `@inob/scan` Scanner to write its `manifest.json`, then runs the Asset_Validator, expecting zero errors.
    - **Property 16: Generated object.yaml always passes the schema and `validateObject`**
    - **Validates: Requirements 34.6, 50.6, 50.7**
  - [ ] 19.6 Write the Drawn_Store unit tests
    - Create `project-2/test/drawn-store.test.ts` with `fake-indexeddb`: save, list, delete, delete all, the 12-record limit with `oldest()`, the 1 MB record limit, memory mode when IndexedDB is missing and after a failed write, and zero original images stored.
    - _Requirements: 48.12, 36.1, 36.4, 36.6_
  - [ ] 19.7 Write the drawn spawn unit tests
    - Create `project-2/test/drawn-spawn.test.ts` (jsdom) with a stub Runtime and stub `fetch` for the template files: the `files` map passed to `addObjectFromFiles` has exactly the keys of Req 35.2 with Blob values for every path other than `object.yaml` and `manifest.json`; `manifest.json` equals `serializeManifest(await scanSpriteSheet(...))`; a `validateObject` error or warning prevents the call; a rejected call shows "This monster could not come alive." with the first message and keeps the Drawn_Store record; summon from the library re-validates; death and dismissal call `removeObject` with the Drawn_Monster id; no request carries the sprite or drawing.
    - _Requirements: 48.12, 35.1, 35.2, 35.3, 35.7, 35.8, 36.5_
  - [ ] 19.8 Write the Persona_Suggestion unit tests
    - Create `project-2/test/persona-suggestion.test.ts` (jsdom) with the cases of Req 48.19: the button is hidden while AI mode is `off`; a click calls `runtime.look` with `"player"` and a User_Image from the preview canvas only; the reply `Sir Scribbles: so dramatic [event:suggest_diva]` selects `diva` and fills "Sir Scribbles"; a cancelled consent, a failed request, and a reply without a valid `suggest_*` Tag leave both fields unchanged and show "No suggestion this time. Pick one yourself."
    - _Requirements: 48.19, 34.11, 34.12, 34.13, 34.14_

- [ ] 20. Checkpoint: Phase 5 gate
  - Run the standard gate (steps 1–5). Confirm `background-remover` (+ Property 13), `sprite-builder` (+ Property 14), `name-sanitizer` (+ Property 15), `yaml-generator` (+ Property 16 and its 50-run Asset_Validator test), `drawn-store`, `drawn-spawn`, and `persona-suggestion` pass, and that `validate:assets` is still 0 errors / 0 warnings with the Drawn_Template unchanged.
  - Ensure all tests pass, ask the user if questions arise.

### Phase 6 — Voice, subtitles, accessibility, flash and motion, performance

- [ ] 21. Wire voice, comfort, accessibility, and settings behavior
  - [ ] 21.1 Wire voice input, voice output, subtitles, and the Source_Badge
    - Update `project-2/src/main.ts` and `project-2/src/arena-view.ts`: `<inob-chat>` text and mic send `text`/`voice` `{ text }` to the chosen target (the skeleton STT, VAD barge-in, and Voice_Chain come from the `transports` of task 10.2; the app adds no speech code); `<inob-chat>` `target-tags` include `monster` and `player` so Wick answers questions; `<inob-subtitle>` shows speaker name and Display_Text for every Object; `<inob-source-badge>` shows "bark", "instant", "AI · <provider>", "fallback", and "AI offline, using built-in replies"; `<inob-settings>` keeps every skeleton control visible (AI mode, voice on/off, provider order, Kokoro with the ~100 MB confirm, Web Speech voice, mic, camera, Captions default on, debug overlay, reduced motion) and hides no camera control.
    - Verify by reading each `object.yaml` that lip sync needs no app code: the Goblin and placeholder Wraith list `aa` in `manifest.mouth`, Drawn_Monsters use the `talk` frame, and the Wraith uses `old` / `whisper` / 0.3 / 0.75.
    - _Requirements: 29.1, 29.3, 29.4, 29.6, 30.2, 30.6, 30.7, 37.1, 37.2, 37.3, 37.5, 37.6, 37.7, 37.8, 37.9, 38.1, 38.2, 38.3, 38.4, 38.5, 38.6, 39.1, 39.5, 39.6, 40.1, 40.2, 40.3, 40.4, 40.5, 40.6_
  - [ ] 21.2 Implement the flash-safety and reduced-motion behavior
    - Update `project-2/src/app-settings.ts` with `reducedMotion()` (skeleton reduced-motion setting or `prefers-reduced-motion: reduce`) and `reducedFlash()` (the flash reduction App_Setting) on `AppSettingsReader`.
    - Update `project-2/src/hud.ts`: a flash limiter that allows at most 3 flashes per rolling second across all HUD effects; with flash reduction on, zero full-screen flashes, the damage vignette and critical flash replaced by a static colored border for 300 ms, and the Telegraph_Ring without pulsing (`no-pulse`).
    - Update `project-2/src/input/sword-trail.ts` to read `reducedMotion()` (120 ms trail, no blur, static spark star), and `project-2/styles/arena.css` and `project-2/styles/hud.css` so fog animation, screen shake, and spark motion stop under `prefers-reduced-motion: reduce` or the `reduced-motion` class on `<html>`, with the dense-fog layer shown as a static darker overlay.
    - _Requirements: 43.1, 43.2, 43.3, 43.5, 21.6, 22.8_
  - [ ] 21.3 Complete the accessibility pass
    - Update `project-2/index.html`, `project-2/src/arena-view.ts`, `project-2/src/hud.ts`, `project-2/src/game-controller.ts`, and the two stylesheets: `lang="en"`, `header`/`main`/`aside` landmarks and one `h1` "Slash-a-Fiend"; the Stage's accessible name "Graveyard arena" with a description that lists Live_Monsters and their HP, updated from `state`; every control ≥ 24×24 CSS px (Block button ≥ 64×64); visible focus outlines; text contrast ≥ 4.5:1 and HUD bars and focus outlines ≥ 3:1 against their background (check the Theme_Token values); every control keyboard operable, including the App section of `<inob-settings>`; the "How to play" screen mentions relaxed mode as the timing adjustment.
    - _Requirements: 42.1, 42.2, 42.3, 42.4, 42.5, 42.6, 39.8, 17.3_
  - [ ] 21.4 Wire the App_Settings reactions
    - Update `project-2/src/main.ts`: subscribe with `AppSettingsReader.onChange` and apply each change within 100 ms: sensitivity → `runtime.camera.configure`; sword hand → the Swing_Detector settings; relaxed → `game.sendRelaxed()`; camera preview → show or hide the preview; flash reduction → HUD; the skeleton camera setting → `CameraGate` start or stop; reduced motion → toggle the `reduced-motion` class on `<html>` and make `fadeAndRemove` set opacity 0 at once.
    - _Requirements: 39.4, 39.7, 14.1, 21.7, 12.7, 23.6, 43.3_
  - [ ] 21.5 Write the comfort behavior tests
    - Create `project-2/test/comfort-dom.test.ts` (jsdom, fake timers): the HUD never shows more than 3 flashes in any 1-second window under a burst of 20 crits and damage events; with flash reduction on there is no full-screen flash, the static border lasts 300 ms, and the Telegraph_Ring has `no-pulse`; the Sword_Trail draws the last 120 ms and sets no `shadowBlur` under reduced motion (stub 2D context); `fadeAndRemove` sets opacity 0 at once under reduced motion.
    - _Requirements: 43.1, 43.2, 43.3, 43.5, 23.6_
  - [ ] 21.6 Write the jsdom accessibility checks
    - Create `project-2/test/a11y-dom.test.ts` (jsdom) that renders the title screen, the HUD with two Monsters, and the Summon_Panel into a document built from `index.html`, runs `axe-core` on each, and expects zero `serious` or `critical` violations (the color-contrast rule cannot run in jsdom; the Playwright scan in task 24.1 covers it). Also assert `lang="en"`, one `h1`, the landmarks, the Stage name "Graveyard arena", and the target-button names.
    - _Requirements: 42.1, 42.3, 42.4, 42.5, 42.7_
  - [ ]* 21.7 Write unit tests for the settings reactions
    - Create `project-2/test/settings-reactions.test.ts` (jsdom, fake timers) that changes each App_Setting through the store and checks the matching effect happens within 100 ms.
    - _Requirements: 39.4, 39.7, 21.7_
  - [ ] 21.8 Add the app rows to the performance benchmark
    - Gap fill (the design names the rows but not the code): create `project-2/scripts/bench-perf.ts` (run with `tsx`) that measures, after warm-up, the p95 of: a `slash` with fan-out to 3 other Objects through the arena harness and Core `step` (target 16 ms); the hit path from a `swipe` gesture payload through `detectSwing` and `hitTest` with 3 stub candidates (target 50 ms; `hitTest` alone 4 ms); and the pure summon path `removeBackground` → `buildSheet` → `generateDrawnYaml` → `validateDrawn` on a 512×512 drawing (target 1500 ms). Print a table and replace the block between the HTML comment markers `bench:perf:project-2:start` and `bench:perf:project-2:end` (same comment style as the skeleton's `bench:perf` markers) in `docs/bench/perf.md` (append the markers if absent). Add the script `"bench:perf": "tsx scripts/bench-perf.ts"` to `project-2/package.json`, and make the root `scripts/bench-perf.mjs` run `npm run bench:perf --workspace project-2 --if-present` after its own rows.
    - Note in the report that these are Node approximations; the Reference_Laptop numbers come from the Smoke_Checklist.
    - _Requirements: 45.3, 45.4, 45.9, 45.10, 15.8, 30.1_

- [ ] 22. Checkpoint: Phase 6 gate
  - Run the standard gate (steps 1–5), then `npm run bench:perf` at the root; it must exit 0 and `docs/bench/perf.md` must hold the project-2 block with the fast-lane, hit-latency, and summon rows and the skeleton's bundle row for `project-2` (≤ 1.5 MB gzipped initial JS).
  - Confirm `comfort-dom` and `a11y-dom` pass.
  - Ensure all tests pass, ask the user if questions arise.

### Phase 7 — End-to-end, smoke, demo, docs, deploy config

- [ ] 23. Set up the Playwright suite
  - [ ] 23.1 Create the Playwright config
    - Create `project-2/playwright.config.ts`: one project named `project-2` on Chromium, `testDir: "e2e"`, `webServer` running `npm run build` then `npm run preview` (port 4173, `reuseExistingServer: !process.env.CI`), `baseURL` `http://localhost:4173`, no fake camera devices, no retries locally. Run `npx playwright install chromium` once.
    - _Requirements: 2.7, 52.1_
  - [ ] 23.2 Implement the Mock_Proxy and the shared e2e support
    - Create `project-2/e2e/mock-proxy.ts`: Playwright `page.route` handlers for every Proxy request under `/api/**` (the build's default Proxy URL), with helpers `streamText(text)`, `streamError(kind)`, `failAll()`, and a request log that records URL, method, content type, and whether the body contains `data:image` or an `image/*` part. Read the skeleton's `@inob/proxy/client` (`streamLlm`, `requestTts`, `/health`) and the proxy handler to match the exact wire format; fail any unmatched Proxy request.
    - Create `project-2/e2e/support.ts`: an init script that stubs `speechSynthesis` (fires `start` and `end` at once) and stubs `navigator.mediaDevices.getUserMedia` to count calls on `window.__gumCalls` and reject with `NotAllowedError`; `seedSettings(page, { aiMode, relaxed })` writing `localStorage` `inob.settings.v1` in the skeleton Settings_Store shape (read the skeleton `settings-store` for the AI-mode key; App keys go under `apps["slash-a-fiend"]`); `expectNoGum(page)`; `axeScan(page)` with `@axe-core/playwright` that fails on `serious` or `critical`.
    - _Requirements: 52.1, 52.2, 52.3, 52.10, 52.11, 52.12_
  - [ ] 23.3 Create the defeat fixture monster
    - Create `project-2/e2e/fixtures/objects/fast-striker/` (sprite Monster built from the Drawn_Template: copy `sprite.png`, `sprite.json`, and `sounds/`, and write an `object.yaml` from the generator with tags `[monster, wave-1]`, `timer.attack` 1000 ms, a 750 ms Windup with `strike: heavy` → `attack { damage: 20, half: 10 }`, and a `gloat` bark) plus `project-2/e2e/fixtures/objects/objects-index.json` listing `player` and `fast-striker`. Generate its `manifest.json` with the Scanner and make sure the root `npm run validate:assets` still reports 0 errors and 0 warnings.
    - The defeat spec serves this index and folder by routing `/objects/objects-index.json` and `/objects/fast-striker/**` to these files.
    - _Requirements: 52.5_

- [ ] 24. Write the Playwright end-to-end specs (keyboard-only where stated, Mock_Proxy always on)
  - [ ] 24.1 Write the keyboard-only full-run spec
    - Create `project-2/e2e/keyboard-run.spec.ts` from design § "End-to-end (Playwright, Req 52)": seed AI mode `off` and relaxed on; use only `page.keyboard` (Tab, Enter, arrows, Space, B, Q, E) and zero mouse or touch calls; check the Loading_Screen closes within 10 s, Enter on "Play with mouse / keyboard" starts the countdown, the Goblin bar shows "100 / 100", arrow slashes lower HP and show a `hurt` bark and a Combo_Badge, the Goblin dies and "Wave cleared!" appears, the Wraith banner appears, holding B during a Telegraph_Ring gives a `parry` bark, the Wraith phase text becomes "Angry" then "Enraged", the victory screen shows stats, and "Play again" restarts at Wave 1. Run `axeScan` on the title screen and during the fight; assert `getUserMedia` was called zero times.
    - _Requirements: 52.3, 52.4, 52.10, 52.12, 17.1, 17.2, 17.4, 17.6, 42.7_
  - [ ] 24.2 Write the defeat spec
    - Create `project-2/e2e/defeat.spec.ts`: route the fixture index of task 23.3, relaxed off, zero player input after starting; check the defeat screen ("Wick's flame went out...") and the `gloat` bark appear; zero `getUserMedia` calls.
    - _Requirements: 52.5, 52.10, 21.3, 23.9, 28.3_
  - [ ] 24.3 Write the camera-denied spec
    - Create `project-2/e2e/camera-denied.spec.ts`: click "Play with camera" and "Turn on camera", check "No camera found. Use your mouse or keyboard.", then drag the mouse fast across the Goblin's target button and check its HP drops.
    - _Requirements: 52.6, 12.3, 16.1_
  - [ ] 24.4 Write the draw-a-monster spec
    - Create `project-2/e2e/draw-monster.spec.ts`: seed AI mode `off` and relaxed off, start a Run with "Play with mouse / keyboard", wait for "FIGHT!", open "Draw a monster", draw strokes on the Drawing_Pad with the mouse, press "Next", pick `diva`, type "Señor Ñandú 🎃", press Summon; check the target button "Señor Ñandú, 60 of 60 HP" and its `intro` bark appear; check the request log holds zero requests for its `object.yaml`, `manifest.json`, or `sprite.png` and zero requests with image data to any non-app host; let the fight run until the Drawn_Monster's Telegraph_Ring shows and an `attack` lands (the Player_Bar drops), so the drawn monster is seen attacking; reload and check the library lists it, summon it again from the library, then "Delete" removes it. Run `axeScan` with the Summon_Panel open.
    - _Requirements: 52.7, 52.11, 52.12, 35.1, 35.4, 35.8, 36.3, 36.5_
  - [ ] 24.5 Write the keyboard-only draw spec
    - Create `project-2/e2e/draw-keyboard.spec.ts`: with `page.keyboard` only, open the Summon_Panel, press "Random doodle", pick an Archetype card, press Summon; check the target button appears and zero requests for its `object.yaml` or `sprite.png`.
    - _Requirements: 52.13, 31.3, 42.2_
  - [ ] 24.6 Write the AI taunt spec
    - Create `project-2/e2e/ai-taunt.spec.ts`: AI mode `always`; the Mock_Proxy streams `[action:Taunt][face:angry] Your sword is as dull as your jokes. Begone!` for a taunt typed to the Wraith; check the subtitle shows both sentences, contains zero `[`, and the Source_Badge shows "AI".
    - _Requirements: 52.8, 30.3, 37.3, 38.3_
  - [ ] 24.7 Write the AI offline spec
    - Create `project-2/e2e/ai-offline.spec.ts`: the Mock_Proxy returns an `error` event with kind `quota_exhausted`; check a fallback line is shown and the Source_Badge shows "AI offline, using built-in replies".
    - _Requirements: 52.9, 40.3, 40.4, 40.6_
  - [ ] 24.8 Write the Persona_Suggestion consent spec
    - Create `project-2/e2e/persona-consent.spec.ts`: AI mode `always`; the Mock_Proxy answers the image request with `Sir Scribbles: so dramatic [event:suggest_diva]`; click "Suggest a persona from my drawing", press "Cancel" in `<inob-consent>` and check zero requests with image data were sent; click again, allow consent, and check `diva` is selected and the name is "Sir Scribbles"; zero `getUserMedia` calls.
    - _Requirements: 52.14, 52.10, 34.12, 34.13, 34.14_

- [ ] 25. Write the documentation, steering, and licenses
  - [ ] 25.1 Write the Smoke_Checklist
    - Create `project-2/SMOKE-TEST.md` with one row per check of Req 53.1 (webcam slashing in bright and dim light; ≥ 24 fps tracking in the debug overlay; right and left sword hand; open-palm block and pinch stab; hit accuracy on the GLB Goblin, VRM Wraith, and a sprite Drawn_Monster; Goblin `aa` lip sync; the consent dialog; a spoken taunt with barge-in; Kokoro voices; the whisper voice on macOS and `old` on Windows; VRM expressions and lip sync; Drawn_Monsters from a paper-drawing photo and from a toy photo with the Segmenter; flash reduction; reduced motion; relaxed mode; the hosted URL with AI on and off; tablet touch play; keyboard-only play; an NVDA or VoiceOver pass), the Reference_Laptop budgets of Req 45 (45.1, 45.2, 45.4–45.6, 45.8, 45.9), the model-swap check of Req 6.3 and 7.4, and the drop-in Monster check. Each row has a one-sentence expected result and a pass/fail box.
    - _Requirements: 53.1, 53.2, 53.3, 45.1, 45.2, 45.5, 45.6, 45.8_
  - [ ] 25.2 Write the Demo_Script
    - Create `project-2/DEMO.md` with the eight beats of Introduction §14 (about 50 s, at most 55 s): arrival and camera privacy note; three swings for "x3 COMBO" with badge "bark"; Telegraph and open-palm parry with the stun bark; the spoken taunt "your breath smells like a crypt" with badge "AI · gemini"; Grub's last words and "BOSS: Morwen the Wraith"; drawing a blob with teeth, "Drama Diva", name "Sir Scribbles", Summon, its intro line, its wind-up and attack on the player, and Morwen's "Pathetic." mock; Morwen angry then enraged with the `summon_fog` burst; AI mode off, an instant built-in reply (badge "instant" or "fallback"), and the victory screen with the caption "AI characters that don't break." Give each beat its time range, exact inputs, and expected screen.
    - _Requirements: 54.1, 54.2_
  - [ ] 25.3 Write the app README
    - Create `project-2/README.md` with: a one-paragraph description; how to run (`npm install`, `npm run dev:slasher`) and the statement that it works with no `.env`, no AI key, no camera, and no microphone; the controls table (Introduction §13); the rules summary (damage, combo, telegraph, parry, phases, waves); "Add your own monster" (copy a folder, change model and `alias`, set tags, `npm run scan`, `npm run validate:assets`) with a complete third Monster example tagged `[monster, wave-1]`; the module usage matrix (Introduction §17) and the skeleton coverage table (Introduction §3); the "Skeleton APIs used" table with one row per former gap id G1, G2, G4, G6–G20 naming its Skeleton requirement, plus rows for `RuntimeOptions.transports` (Skeleton Req 39.9–39.11), `getSettingsStore()` (76.13–76.14), and `<inob-stage>` `assignSlot` (92.8–92.11); the privacy section of Req 44.6; a link to the Power skill `draw-to-3d` as the 3D route; and asset credits.
    - _Requirements: 54.3, 54.4, 3.6, 5.11, 24.4, 44.6, 56.1, 56.4_
  - [ ] 25.4 Write the monster-content steering file and link it
    - Create `.kiro/steering/monster-content.md` with front matter `inclusion: fileMatch` and `fileMatchPattern: "project-2/objects/**"`, stating every rule of Req 55.2 (Monster_Contract; the single Attack_Event with 5/2, 10/5, 20/10; `after_ms` Delayed_Entries with `restart` and `cancel_if` and the durations 750–1250, 1000, 750, 250, 2000, 3000 ms; `by_state` intervals and zero tick timers; `fanout: { skip: [timer.*] }`; cosmetic AI events; 120 / 160 character limits; cartoon content rules; the ignore-instructions Persona rule).
    - Update the root `README.md` "Kiro features used" section to link `.kiro/steering/monster-content.md` and `.kiro/specs/slash-a-fiend-camera-slasher/`. The skeleton's README test checks that every steering file is linked, so run `npm test` after this edit.
    - _Requirements: 55.1, 55.2, 55.3_
  - [ ] 25.5 Complete the ASSETS-LICENSE entries
    - Update the root `ASSETS-LICENSE.md` so it has one row (path, source URL, author, license, changes) per model, `.vrma` clip, sprite image, sound file, and machine-learning model file that project-2 uses, including the e2e fixture copies and any CC0 artwork used in `styles/` or `public/`. Mark the placeholders as original work under the repository's MIT license.
    - _Requirements: 4.5, 9.7, 41.3_
  - [ ]* 25.6 Write a docs presence test
    - Create `project-2/test/docs.test.ts`: README has each section of Req 54.3 and every gap-id row; `DEMO.md` beats end at 55 s or earlier; `SMOKE-TEST.md` has every check of Req 53.1; the steering file has the front matter of Req 55.1.
    - _Requirements: 53.1, 54.2, 54.3, 55.1, 56.4_

- [ ] 26. Add the Amplify build entry
  - [ ] 26.1 Configure the project-2 Amplify build and CSP header
    - Update the `appRoot: project-2` entry of the root `amplify.yml` (created by the skeleton): keep `npm ci`, the skeleton package builds, and `npm run validate:assets` in `preBuild` so an asset error fails the build; build with `npm run build --workspace project-2`; `artifacts.baseDirectory: dist`. Do not touch the `project-1` entry.
    - Create `project-2/scripts/write-custom-http.ts` (run with `tsx`, script `"headers:amplify"` in `project-2/package.json`) that calls `cspHeader({ include: ["vision", "vad", "decider", "kokoro", "segmenter"], proxyUrl })` from `@inob/adapters/vite` with `proxyUrl` from `VITE_INOB_PUBLIC_PROXY_URL` (or `--proxy-url`), and writes or updates only the `appRoot: project-2` entry of the root `customHttp.yml` with a `Content-Security-Policy` header for pattern `**/*`, keeping other entries. Amplify reads monorepo custom headers from `customHttp.yml` at the repo root, not from `amplify.yml` (see Notes). Run it once with the placeholder URL `https://example.invalid` and commit the result; the user reruns it with the real Proxy URL before deploying.
    - _Requirements: 46.6, 47.1, 47.5, 44.4_
  - [ ] 26.2 Write the deploy config test
    - Create `project-2/test/deploy-config.test.ts` (parse YAML with the `yaml` package already in the workspace; add it to `devDependencies` if `project-2` cannot resolve it): parse the root `amplify.yml` and assert the `project-2` entry's `appRoot`, that `npm run validate:assets` is in its `preBuild`, and its `dist` artifacts; parse the root `customHttp.yml` and assert the `project-2` CSP equals `cspHeader(...)` for the proxy URL stored in the file; assert the built `dist/` holds no value from a sample root `.env` (skip when `dist/` is absent) and that `src/` reads only `VITE_INOB_PUBLIC_*` env vars.
    - _Requirements: 46.4, 46.5, 46.6, 47.1, 47.5_

- [ ] 27. Final checkpoint: full gate with end-to-end tests
  - Run the standard gate including step 6 (`npx playwright test --project project-2` in `project-2/`). All eight specs must pass with zero axe-core `serious` or `critical` violations and zero `getUserMedia` calls where required.
  - Then run `npm run bench:perf` once more. Do NOT deploy: creating the Amplify app, setting `VITE_INOB_PUBLIC_PROXY_URL` and `INOB_CORS_ORIGINS`, and writing the hosted URL after the `demo:project-2` comment line in the root README are the user's decisions.
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- **Prerequisite.** The `inob-skeleton` plan must have passed every checkpoint through its final task 43 before task 1.1 starts. project-1 (`dr-bonez-anatomy-tutor`) is independent; this plan never waits for it or edits it.
- **Optional tasks.** Only the nice-to-have tests are marked `*` (16.8, 21.7, 25.6). Every other test sub-task (unit, property, content, jsdom accessibility, and Playwright) is required and must pass at its checkpoint.
- **Property coverage.** Properties 1–17 from design § "Correctness Properties" each have one sub-task: P1–P8 and P10 in `monster-rules.property.test.ts` (tasks 7.1–7.7, 7.10), P4 in `player-rules.property.test.ts` (7.8), P9 in `arena-fanout.property.test.ts` (7.9), P10 also in the player and fan-out files (7.10), P11 (11.6), P12 (11.4), P13 (19.2), P14 (19.3), P15 (19.4), P16 (19.5), P17 (13.4). Tasks that add a block to the same file run in separate waves.
- **Where this plan departs from the design, and why.**
  - `background-remover.ts` is written in Phase 1 (task 2.3), because `sprite-builder.ts` imports its `RgbaImage` type. Its tests stay in Phase 5.
  - `package.json` adds `zod` (imported by `app-settings.ts`), `jsdom`, and `axe-core`, and uses the root's `vitest` and `fast-check` versions (task 1.1).
  - `vite.config.ts` gets a small inline plugin that serves and copies `objects/` to `dist/objects/`, because the design's config has none and Req 46.1–46.2 need it. The theme is imported as `@inob/runtime/theme.css` instead of a `/node_modules/...` link (task 1.1).
  - The design's game controller code imports `./game-controller-core.js`, so the pure block lives in `src/game-controller-core.ts` (task 13.2).
  - Next-Wave prefetch (Req 10.8) has no design code; task 13.1 adds `prefetchNext()`.
  - The design does not say where the `.ogg` sounds come from; task 3.3 uses CC0 packs or skeleton samples and asks the user if neither is available.
  - The app benchmark rows (Req 45.10) have no design code; task 21.8 adds `project-2/scripts/bench-perf.ts` and one call from the root `bench:perf` script.
  - The CSP header goes into the root `customHttp.yml` (task 26.1). AWS documents that a monorepo's custom headers belong in `customHttp.yml` at the repository root ([Setting custom headers, AWS Amplify Hosting](https://docs.aws.amazon.com/en_us/amplify/latest/userguide/setting-custom-headers.html), [Monorepo custom header requirements](https://docs.aws.amazon.com/amplify/latest/userguide/monorepo-custom-headers.html)); this was paraphrased for compliance with licensing restrictions.
- **Not in this plan (user actions, not code):** creating the Amplify app, setting `VITE_INOB_PUBLIC_PROXY_URL`, adding the Amplify origin to `INOB_CORS_ORIGINS`, deploying, recording the hosted URL after the `demo:project-2` comment line of the root README (Req 47.1–47.4, 47.6, 47.7), recording the demo video, and the manual Smoke_Checklist run. Reference_Laptop budgets (Req 45) are checked in `SMOKE-TEST.md` and approximated by `bench:perf`.
- **Real models later.** Swapping in the real goblin GLB or wraith VRM changes only the model file, `alias` (and `model`/`animations/` for the VRM), the scanned `manifest.json`, and `ASSETS-LICENSE.md` (Req 6.3, 7.4), and must pass the same gates with zero `src/` changes.
- Each task cites requirement clauses for traceability. Checkpoints use the standard gate defined in the Overview.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1", "2.2", "2.3"] },
    { "id": 3, "tasks": ["2.4", "2.5", "2.6", "2.8"] },
    { "id": 4, "tasks": ["2.7", "3.1", "3.2"] },
    { "id": 5, "tasks": ["3.3"] },
    { "id": 6, "tasks": ["3.4", "3.5"] },
    { "id": 7, "tasks": ["4"] },
    { "id": 8, "tasks": ["5.1", "8.1"] },
    { "id": 9, "tasks": ["5.2", "6.1", "6.2", "6.3", "7.1", "7.8"] },
    { "id": 10, "tasks": ["7.2", "7.9"] },
    { "id": 11, "tasks": ["7.3"] },
    { "id": 12, "tasks": ["7.4"] },
    { "id": 13, "tasks": ["7.5"] },
    { "id": 14, "tasks": ["7.6"] },
    { "id": 15, "tasks": ["7.7"] },
    { "id": 16, "tasks": ["7.10"] },
    { "id": 17, "tasks": ["9"] },
    { "id": 18, "tasks": ["10.1", "11.1", "11.2", "13.1", "13.2"] },
    { "id": 19, "tasks": ["10.2", "12.1", "11.3", "11.4", "11.6", "13.3", "13.4", "13.5", "14.1"] },
    { "id": 20, "tasks": ["10.3", "11.5", "12.2", "12.3", "14.2"] },
    { "id": 21, "tasks": ["12.4", "12.5", "14.3"] },
    { "id": 22, "tasks": ["14.4"] },
    { "id": 23, "tasks": ["15"] },
    { "id": 24, "tasks": ["16.1", "16.4", "16.5"] },
    { "id": 25, "tasks": ["16.2", "16.3", "16.6", "16.7"] },
    { "id": 26, "tasks": ["16.8", "16.9"] },
    { "id": 27, "tasks": ["17"] },
    { "id": 28, "tasks": ["18.1", "18.2", "18.3", "18.4", "18.5", "19.1", "19.2", "19.3", "19.4", "19.5"] },
    { "id": 29, "tasks": ["18.6", "19.6", "19.8"] },
    { "id": 30, "tasks": ["18.7", "19.7"] },
    { "id": 31, "tasks": ["20"] },
    { "id": 32, "tasks": ["21.1", "21.2", "21.8"] },
    { "id": 33, "tasks": ["21.3", "21.4"] },
    { "id": 34, "tasks": ["21.5", "21.6", "21.7"] },
    { "id": 35, "tasks": ["22"] },
    { "id": 36, "tasks": ["23.1", "23.2", "23.3"] },
    { "id": 37, "tasks": ["24.1", "24.2", "24.3", "24.4", "24.5", "24.6", "24.7", "24.8"] },
    { "id": 38, "tasks": ["25.1", "25.2", "25.3", "25.4", "25.5", "26.1"] },
    { "id": 39, "tasks": ["25.6", "26.2"] },
    { "id": 40, "tasks": ["27"] }
  ]
}
```
