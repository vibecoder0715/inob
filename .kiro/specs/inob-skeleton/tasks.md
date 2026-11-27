# Implementation Plan: inob-skeleton

## Overview

This plan builds everything under `/skeleton`, the repository-root files, and the `.kiro/` configuration described in `requirements.md` and `design.md` (both in this folder). Language: **TypeScript** (strict), Node.js 22+, npm workspaces, vitest + fast-check.

**Dependent specs.** `project-1/` (spec `dr-bonez-anatomy-tutor`) and `project-2/` (spec `slash-a-fiend-camera-slasher`) are built on this skeleton. Do not start either project until this plan has passed its final checkpoint (task 43). Each project must import skeleton code only through package `exports` and must use every skeleton module (Requirements 2 and 3).

**Gap closure (G1–G20).** Both app specs listed "Skeleton gaps". Requirements 91–98 and the amended criteria (requirements Introduction, "Gap closure" table) close all of them, and this plan builds each one in the phase listed below. The apps use these public APIs directly and keep no interim workarounds.

| Phase in this plan | Gap-closure work |
|---|---|
| Phase 0 | Root vitest `projects` with `project-*/vitest.config.ts` (G10, 83.6–83.7); boundary rules 2.11, 2.12, 98.14, and the `./look` camera rule (62.3) |
| Phase 1 | Schema fields `claim`, `after_ms`/`restart`/`cancel_if`, `by_state`, Emit_Entry payloads, `fanout`, `by: event.<field>`; `rules/refs`, `emit`, `fanout`, `delayed`, `timers`; engine `schedule`/`after`/Claim paths; `ManifestMouth[]`; `reactionItems()` (G3, G19, G20; Properties 28–35) |
| Phase 2 | GLB mouth morphs, VRM Parts, `checks.ts`/`sprite-core.ts`/`manifest-core.ts`/`hash-web.ts` split, `@inob/scan/browser`, codes `W_CLAIM_EVENT`/`E_RESERVED_AFTER`/`E_STATE_REF` (G1, G4, G15; Property 40) |
| Phase 3 | Render_Adapter additions (`PickResult`, `StageContext`, opacity, `clearHighlights`, `getScreenBounds`, optional Part methods), part tray, screen bounds, `./assets` + CSP builder, Bus_Channels, fan-out with payloads, Reply_Hook, Scheduler, held queue, pause/resume, Utterance tracker, `addObjectFromFiles`, pure Stage geometry and presentation helpers (G1, G2, G3, G5, G7, G8, G13, G14, G18, G19, G20; Properties 36, 39, 41–43, 47, 48); app-design follow-up F1 `RuntimeOptions.transports` (tasks 20.25, 20.26) |
| Phase 4 | Windowed gesture detector, landmark map, pose tracker, Camera_Pipeline (`runtime.camera`), Pointer_Fallback `input` and `setKeyboardAnchor`, TTS pause/resume, User_Image `./look` and `runtime.look` (G11, G12; Properties 26, 37, 38, 46) |
| Phase 5 | Proxy image checks (53.6–53.9) and Gemini `inlineData` |
| Phase 6 | `<inob-stage>` presentation and geometry API, Chat_Box targets, captions, `hide`, App_Settings, `<inob-consent>` (G6, G8, G13, G16, G17; Properties 44, 45); app-design follow-ups F2 `getSettingsStore()` (tasks 34.5, 34.6) and F3 `assignSlot` with the auto-assignment order (tasks 35.14, 35.15; Property 50) |
| Phase 8 | Pinned Runtime_Asset_List, `@inob/adapters/vite`, Adapters README tables, README privacy text, `getScreenBounds` budget (G9; 40.15, 62.5, 92.7, 93) |

**How to run this plan (for an agent with no prior context).**

- Read `requirements.md` and `design.md` in full before task 1. When a task says "design § X", implement the code shown in that design section, plus the fixes listed under that task.
- Work in phase order. Each phase ends with a checkpoint task. Run the exact commands listed there. If any command fails, fix the cause and rerun all of the phase's commands until they all exit 0. Then start the next phase.
- Every test runs once (`vitest run`). Never use watch mode. Tests make zero network calls; mock `fetch` (Requirement 83.3).
- Every property-based test file starts with the tag line `// Feature: inob-skeleton, Property <p>: <title> | Validates: Requirements <n>.<m>` (one line per property in the file) and uses at least 200 runs (Requirements 83.2, 90.4).
- Unless a task says otherwise, tests import from the module file under test (for example `../src/rules/engine.js`), not from the package barrel. The barrels are created at the end of each package's phase.
- Asset downloads (CC0 models and sounds, fonts, the plugin JSON Schema) need network access. If the network is unavailable, ask the user for the files. Do not invent license data.

**Fixes to the design that this plan applies.** Each one is restated in the task it affects:

1. **No workspace cycle.** The design lists `@inob/proxy` as a dependency of `@inob/adapters`, and `@inob/proxy` depends on `@inob/adapters/llm`. That is a package cycle, and `tsc -b` cannot build it. Adapters therefore do **not** depend on `@inob/proxy`. Adapters that need the Proxy (cloud TTS, Jev) take an injected transport interface. `@inob/runtime` passes in the real `@inob/proxy/client` functions. This stays inside the allowed edges of Requirement 2.7.
2. **Phase order follows the user's request:** runtime before voice, and voice before proxy. So the runtime slow lane is built against an injected `LlmTransport` interface and tested with a fake. The real proxy client is connected in task 30.
3. **The pure fallback resolver moves to core** (`reply/fallback.ts`), so Property 11 can be tested in Node.
4. **`defaultAction` must always return a Manifest action.** Check each candidate against the Manifest. If none matches, use `idle-bob` when present, otherwise the first Manifest action. The Manifest schema requires at least one action (Property 17).
5. **Core has no `Buffer`.** Compute the UTF-8 byte length with a code-point loop (Requirement 2.3).
6. **vitest `^3.2.0`** is required, because the root config uses `test.projects` (Requirement 83.6).
7. **Gap-closure phase placement differs from design § "Build phase plan with test gates".** The design builds `<inob-stage>` presentation in its Phase 4 and `./assets` in its Phase 8. This plan builds `<inob-stage>` in Phase 6 with the other elements, so Phase 3 builds only the pure `stage-geometry.ts` and `stage-presentation.ts` helpers. `./assets` (`configureAssets`, `assetUrl`, `buildCsp`) is built in Phase 3, because the VAD, MediaPipe, Kokoro, and Local_Decider adapters of Phases 4 and 5 load files only through `assetUrl` (Requirement 93.7). Phase 8 pins the versions and adds the Vite plugin. The `<inob-consent>` element is built in Phase 6 (it extends the UI base element); until then `runtime.look` takes an injected consent function.
8. **No camera frames leave the browser.** The old design's `camera-frame.ts` (`captureFrame`) is not built. Look requests accept only User_Images (Requirements 53, 62.3).

## Tasks

- [ ] 1. [Phase 0: Setup and Kiro config] Workspace root, package skeletons, boundary check, Kiro files
  - [ ] 1.1 Create the root workspace files
    - Create `package.json` as in design § "Root and build configuration files". Keep the workspaces, `engines: { node: ">=22" }`, and every root script. Change `new:object` to `node scripts/new-object.mjs`. Add root devDependencies: `typescript`, `vitest@^3.2.0`, `fast-check`, `@types/node`, `eslint`, `typescript-eslint`, `vite`, `esbuild`, `happy-dom`, `ajv`, `ajv-formats`, `zod-to-json-schema`, `yaml`.
    - Create `tsconfig.base.json` (strict, exactly as in the design) and a root `tsconfig.json` with `references` to all six packages and `"files": []`.
    - Create `vitest.config.ts` as in design § "vitest.config.ts (root)", with `test.projects` listing `skeleton/packages/*/vitest.config.ts`, `skeleton/tools/*/vitest.config.ts`, `skeleton/test/vitest.config.ts`, and `project-*/vitest.config.ts`. The globs match only existing files, so a Project folder without a `vitest.config.ts` is skipped and the other projects still run. Create `skeleton/test/setup.ts` that calls `fc.configureGlobal({ numRuns: 200 })`.
    - Create `eslint.config.js` (flat config with typescript-eslint; ban `eval`, `new Function`, and `with`), plus `.gitignore` and `.env.example` exactly as in the design. `.kiro/` must not appear in `.gitignore`.
    - _Requirements: 1.2, 1.4, 1.5, 1.6, 1.7, 20.2, 60.2, 83.1, 83.2, 83.6, 83.7_
  - [ ] 1.2 Create the six package skeletons
    - For `skeleton/packages/inob-core`, `inob-runtime`, `inob-adapters`, `inob-proxy`, `skeleton/tools/inob-scan`, and `vrm-inspector-mcp`, create `package.json` (name, `type: module`, `exports`/`bin` as in design § "Other package.json exports", `build: tsc -b`, `test: vitest run`), `tsconfig.json`, `vitest.config.ts` (`name` = folder name, `include: ["test/**/*.test.ts"]`, `setupFiles: ["../../test/setup.ts"]`), `src/.gitkeep`, and a stub `README.md`.
    - Core `tsconfig.json` uses `"lib": ["ES2022"]` (no DOM). Runtime and adapters use `["ES2022","DOM","DOM.Iterable","WebWorker"]`. Proxy, scan, and mcp use `["ES2022"]` with `"types": ["node"]`.
    - Declare all runtime dependencies now, from the design's dependency list. **Exception (fix 1):** `@inob/adapters` must NOT depend on `@inob/proxy`. Use `tsconfig` `references` that mirror the allowed edges: runtime → core, adapters, proxy; adapters → core; proxy → core, adapters; scan → core; mcp → scan, core.
    - Add core export `"./object.schema.json": "./schema/object.schema.json"` for Requirement 12.7.
    - Declare the gap-closure subpath exports now: `@inob/scan` `./browser`; `@inob/adapters` `./assets`, `./look`, `./vite`, and `./runtime-assets.json`. Add `onnxruntime-web` to the adapters dependencies and `vite` as an adapters peer dependency (used only by `./vite`).
    - _Requirements: 1.1, 1.3, 1.7, 2.4, 2.7, 2.11, 2.12_
  - [ ] 1.3 Implement `scripts/check-boundaries.mjs`
    - Implement design § "scripts/check-boundaries.mjs (behavior, Requirements 2 and 3)" in plain Node (no build step). Scan `*.ts`, `*.tsx`, `*.js`, and `*.mjs` under `skeleton/` and `project-*/`, skipping `dist`, `node_modules`, and `test/fixtures`. Extract static, `export from`, and dynamic import specifiers with line numbers.
    - Check: imports from skeleton into projects; project relative or deep imports into `/skeleton`; core imports of `three`, `pixi.js`, `@inob/runtime`, `@inob/adapters`, or DOM globals (`window`, `document`, `navigator`, `HTMLElement`); the edge table of Requirement 2.7; transitive imports of `inob-proxy/src/client.ts` (no `node:*`, no server files, no `process.env`); transitive imports of `inob-adapters/src/llm/**` (no DOM globals).
    - Gap-closure rules:
      - Transitive imports of `skeleton/tools/inob-scan/src/browser.ts` contain no Node built-ins (`node:*`, `fs`, `path`, `crypto`, ...), no `@gltf-transform/core` `NodeIO`, and no `process.env` (Requirement 2.11).
      - `@inob/adapters/vite` is imported only from files named `vite.config.*` or `vitest.config.*`, or from files under `scripts/` (Requirement 2.12).
      - Core source contains no `setTimeout`, `setInterval`, `requestAnimationFrame`, `Date.now`, or `performance.now` reference, reported with `path:line` (Requirement 98.14).
      - `inob-adapters/src/look/**` imports nothing from `src/vision/` and contains no `getUserMedia` reference, so camera code cannot reach the image path (Requirement 62.3).
    - For each project that has a `package.json`, check the deps, the imports, and the `validate:assets` script (Requirement 3). If a project folder is missing, print a warning and skip it.
    - Print `path:line specifier -> reason`. Exit 1 on any violation.
    - Export the pure check function so tests can call it on fixture trees.
    - _Requirements: 2.1, 2.2, 2.3, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 3.1, 3.2, 3.3, 3.4, 3.5, 62.3, 98.14_
  - [ ] 1.4 Write unit tests for the boundary check
    - Create `skeleton/test/vitest.config.ts` (name `workspace`, include `skeleton/test/**/*.test.ts`) and `skeleton/test/check-boundaries.test.ts`, with fixture trees under `skeleton/test/fixtures/boundaries/`.
    - Cases: a clean tree passes; skeleton importing from project-1 is reported with its line number; a project deep import `@inob/core/src/x` is reported; core importing `three` is reported; adapters importing `@inob/runtime` is reported as an illegal edge; a proxy client importing `node:fs` is reported; a project missing `@inob/scan` prints the project name and the missing module; a missing project folder gives a warning and exit 0.
    - Gap-closure fixture cases, each producing exactly one violation with `path:line`: `node:fs` imported (directly and through a helper) by `inob-scan/src/browser.ts`; `@inob/adapters/vite` imported from a project `src/main.ts` (while the same import from `vite.config.ts` passes); `Date.now()` and `setTimeout(` in a core source file; `src/look/user-image.ts` importing `../vision/index.js`.
    - _Requirements: 2.5, 2.6, 2.10, 2.11, 2.12, 3.4, 3.5, 62.3, 98.14_
  - [ ] 1.5 Create the Kiro steering files
    - Create `.kiro/steering/boundaries.md`, `.kiro/steering/object-yaml.md`, and `.kiro/steering/testing.md` with the exact content and front matter from design § "Kiro configuration (verbatim content)". `object-yaml.md` must document every Object_Yaml field (list each field with one line from the requirements field table), the Op forms, the guard grammar, the evaluation order, and the full example. Include the gap-closure fields: handler `claim` (only for `on.text`/`on.voice`), `after_ms`/`restart`/`cancel_if` Delayed_Entries and the reserved Event `after`, timer `by_state`, Emit_Entry payloads with `state.<var>`/`event.<field>` references, `by: event.<field>`, and the top-level `fanout.skip` list.
    - _Requirements: 80.1, 80.2, 80.3, 80.4, 11.10, 11.11, 11.12, 11.13, 11.14, 11.15_
  - [ ] 1.6 Create the Kiro hooks
    - Create `.kiro/hooks/validate-object-yaml.json` (PostFileSave, matcher `object\.yaml$`, command `npm run validate:assets`) and `.kiro/hooks/test-core.json` (PostFileSave, matcher `skeleton/packages/inob-core/.*`, command `npx vitest run --project inob-core`) as in the design. Neither hook may use watch mode.
    - _Requirements: 81.1, 81.2, 81.3_
  - [ ] 1.7 Create `.kiro/settings/mcp.json`
    - Use the design content with `"disabled": true` for now. The server is built in phase 2, and task 17.3 sets it to `false`. Set `INOB_ROOT` to the repository root. The file holds zero key values.
    - _Requirements: 82.1, 82.2, 82.3_
  - [ ] 1.8 Write the root vitest config smoke test
    - Create `skeleton/test/root-config.test.ts`. Read the root `vitest.config.ts` and assert the `projects` list contains `skeleton/packages/*/vitest.config.ts`, `skeleton/tools/*/vitest.config.ts`, and `project-*/vitest.config.ts`. Assert the root `package.json` pins `vitest` at `^3.2.0`.
    - Copy the root config, the `skeleton/test` folder, and a minimal `project-2/` with a `vitest.config.ts` and one passing test into a temp dir. Run `npx vitest list` there and expect the project-2 test to be listed. Delete `project-2/vitest.config.ts`, run again, and expect exit code 0 with the remaining projects listed. Use a 120 s timeout.
    - _Requirements: 83.6, 83.7_

- [ ] 2. Checkpoint: Phase 0 gate
  - Run `npm install`, `npm run check:boundaries`, `npx tsc -b`, and `npm test`. All must exit 0. If any fails, fix it and rerun all four.
  - `npm test` uses the root `test.projects` list, including the `project-*/vitest.config.ts` glob; `root-config.test.ts` must pass with no project folder present. `check-boundaries.test.ts` must pass its fixtures for 2.11, 2.12, 98.14, and the `./look` rule.
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 3. [Phase 1: Core] Core foundations: results, RNG, reserved words, manifest, schema
  - [ ] 3.1 Implement `util/result.ts`, `random/rng.ts`, and `schema/reserved.ts`
    - Create `skeleton/packages/inob-core/src/util/result.ts`, `src/random/rng.ts`, and `src/schema/reserved.ts` exactly as in design § "@inob/core". `issue()` must omit `line`/`column` when they are undefined, because `exactOptionalPropertyTypes` is on.
    - Add the gap-closure constants to `reserved.ts`: `BUILTIN_NO_FANOUT` (`after`, `pause`, `resume`) and the reserved Event name `after`.
    - _Requirements: 9.7, 10.6, 23.1, 24.9, 11.15_
  - [ ] 3.2 Implement the manifest types and manifest schema
    - Create `src/manifest/manifest-types.ts` (as in the design) and `src/manifest/manifest-schema.ts`. The schema is a zod schema for `Manifest` plus `parseManifest(json): Result<Manifest>`. It rejects any `manifest_version` other than 1 and requires `actions` to have at least one entry (fix 4).
    - `mouth` is `ManifestMouth[]`, where each entry is `{ shape, meshes: string[], action? }`: `shape` is `aa`, `ih`, `ou` (GLB morph targets or VRM expressions) or `open` (sprite, with `action` `mouth_open` or `talk`), and `meshes` lists the GLB meshes holding that morph (empty for VRM and sprite).
    - _Requirements: 16.1, 16.3, 13.7, 14.4, 15.3_
  - [ ] 3.3 Implement the object.yaml schema and defaults
    - Create `src/schema/object-schema.ts` exactly as in the design.
    - Add `on` key validation with `EVENT_NAME_RE` (Requirement 11.9, built-in names now include `pause` and `resume`). `persona` accepts any non-empty string.
    - Add the gap-closure fields from design § "src/schema/object-schema.ts":
      - handler `claim` (boolean, default `false`) (11.10);
      - `after_ms` (integer 50 to 600000) on handler entries and Guards, with `restart` (default `false`) and `cancel_if` (guard string) allowed only when `after_ms` is set (11.11);
      - timer `by_state { var, every_ms: { <value>: 0 | 250..600000 } }`, where `var` must be an `enum` or `boolean` State_Var and each key one of its values (superRefine) (11.12);
      - Emit_Entry: an Event name or `{ name, payload }` with 1 to 16 fields; field names match `^[a-z][a-z0-9_]{0,31}$`; values are numbers, strings of at most 120 characters, booleans, `state.<var>`, or `event.<field>`; `source_id` and `depth` are rejected (11.13);
      - top-level `fanout { skip: [pattern] }`, each an Event name or a prefix pattern ending in `.*` (11.14);
      - `inc`/`dec` `by` as a number or `event.<field>` (11.7, 21.8).
    - The serializer must emit the new defaults (`claim: false`, `restart: false`, `fanout.skip: []`) so Property 1 still holds.
    - Create `src/schema/defaults.ts` with `effectiveAi(cfg)`. It returns the full `ai` block with defaults. When `ai` is absent, the mode is `off` without a brain and `fallback` with a brain.
    - Create `src/schema/persona.ts` with `isPersonaPath(s)`: true when `s` ends in `.md` or `.txt` and has no line break.
    - _Requirements: 4.2, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 7.1, 7.4, 7.5, 7.6, 8.1, 8.2, 8.3, 8.4, 9.1, 9.2, 9.3, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.9, 11.10, 11.11, 11.12, 11.13, 11.14, 21.8_
  - [ ] 3.4 Write unit tests for the schema and the manifest schema
    - Create `test/object-schema.test.ts` with the design cases: rejects missing name; `ai.mode fallback` needs a brain; a local provider needs no key; elevenlabs needs a key.
    - Add cases: name longer than 80 characters rejected; bad id pattern; a reserved state name (`in`); number `start` outside `[min,max]`; enum `start` not in `values`; choice with 1 label rejected; choice with 17 labels rejected; bark line longer than 120 characters; key `sk-abc` rejected by the Key_Name pattern; `timers.every_ms: 100` rejected; event name `Bad` rejected; `effectiveAi` defaults (2500, 0.7, 150, 6); `isPersonaPath`.
    - Add the gap-field cases from the design `schema/object-schema` (gap fields) row: `claim` accepted on `on.text`; `after_ms: 49` rejected at `on.x.after_ms`; `restart` without `after_ms` rejected; `by_state` on a number var rejected at `timers.t.by_state.var`; a `by_state` key not in `values` rejected; `{calm: 0}` accepted and `{calm: 100}` rejected; an emit payload field `source_id` rejected; 17 payload fields rejected; a 121-character payload string rejected; `fanout.skip: [timer.*, hit]` accepted and `["*"]` rejected; `by: event.damage` accepted and `by: "hp"` rejected; `on.pause` and `on.resume` accepted.
    - Create `test/manifest-schema.test.ts`: version 2 rejected; empty `actions` rejected; a valid manifest accepted; `mouth: [{ shape: "aa", meshes: ["Head"] }]` accepted; the old string-array `mouth` form rejected.
    - _Requirements: 5.1, 5.2, 6.4, 6.5, 6.6, 6.7, 7.6, 8.3, 9.2, 10.2, 10.3, 10.6, 10.7, 11.1, 11.9, 11.10, 11.11, 11.12, 11.13, 11.14, 13.7, 16.1, 16.3, 21.8_
  - [ ] 3.5 Write unit and property tests for the RNG
    - Create `test/rng.test.ts`: the same seed gives the same sequence; `pickIndex` with length 1 returns 0.
    - Create `test/rng.property.test.ts` for **Property 23: line pick avoids repeats**. For any length ≥ 2 and any previous index in range, the result is in range and differs from the previous index. Equal seeds give equal indices.
    - **Property 23: line pick avoids repeats**
    - **Validates: Requirements 9.7**

- [ ] 4. [Phase 1: Core] object.yaml parse, serialize, and JSON Schema
  - [ ] 4.1 Implement `parse/parse-object.ts` and `parse/serialize-object.ts`
    - Implement design § "src/parse/parse-object.ts" and § "serialize-object.ts".
    - **Fix 5:** replace `Buffer.byteLength` with a pure `utf8ByteLength(text)` loop.
    - Fix `locIssue` so it calls `lineCol(text, node.range[0])` directly.
    - Detect anchors, aliases, and non-core tags on every node, including map keys. Parse with `{ schema: "core", customTags: [] }`.
    - Return every schema error with path, line, and column.
    - The serializer emits no anchors (`aliasDuplicateObjects: false`).
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 61.5_
  - [ ] 4.2 Implement the JSON Schema generator
    - Create `src/schema/json-schema.ts` exporting `objectJsonSchema()`, which uses `zod-to-json-schema`.
    - Add a core script `gen:schema` (`scripts/gen-schema.mjs`) that writes `skeleton/packages/inob-core/schema/object.schema.json` with sorted keys. Run it as part of the core `build` script after `tsc -b`.
    - _Requirements: 12.7_
  - [ ] 4.3 Write unit tests for parse and serialize
    - Create `test/parse-object.test.ts` with the design cases: a malformed field at line 4 reports `line=4`; `&a`/`*a` give `E_UNSUPPORTED`; text over 256 KB gives `E_SIZE`.
    - Add cases: a custom tag `!foo` is rejected and the message names it; invalid YAML returns errors and no config; the design § 8 goblin draft parses with defaults applied (`decider: local`, `procedural: false`); `serializeObjectConfig` output contains no `&` or `*` anchors; the generated JSON Schema contains the `name` property.
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.7_
  - [ ] 4.4 Write property tests for parse and serialize
    - Create `test/parse-object.property.test.ts`. Write an `arbObjectConfig` generator that builds schema-valid configs (name, model, persona, optional tags, state vars with valid ranges, barks, replies, on/when entries with simple guards). Put it in `test/arbitraries.ts` so later tests can reuse it. Include the gap-closure fields: `claim` on text/voice handlers, `after_ms` with optional `restart` and `cancel_if`, timer `by_state`, Emit_Entries with payloads, `fanout.skip`, and `by: event.<field>`.
    - **Property 1: object.yaml round trip.** `parse(serialize(c))` deep-equals `c` after defaults. Compare sets via sorted arrays.
    - **Property 2: parser robustness.** For any string (`fc.string`, `fc.fullUnicodeString`, and YAML-ish fragments), the parser returns ok or a non-empty error list where each error has a path and never throws.
    - **Validates: Requirements 12.1, 12.2, 12.5, 12.6, 84.10**

- [ ] 5. [Phase 1: Core] Guard expression engine
  - [ ] 5.1 Implement `guard/ast.ts`, `tokenizer.ts`, `parser.ts`, `printer.ts`, and `evaluator.ts`
    - Implement design § "Guard expression engine" exactly, with no `eval`, `new Function`, or `with`.
    - **Fix:** the printer must also wrap compound children (`and`/`or`/`cmp`/`in`/`not`) of `cmp` and `in` nodes in parentheses, so `parse(print(ast))` holds for every AST.
    - The tokenizer rejects a number token with two dots ("bad number").
    - Parse errors carry `pos` and an `expected` string. Depth over 16 and length over 256 are errors.
    - Export `collectIdentifiers(ast)` for use by the Asset_Validator.
    - _Requirements: 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.7, 20.8_
  - [ ] 5.2 Write unit tests for guards
    - Create `test/guard.test.ts` with the design cases: `hp<=40 and phase==calm` gives an and/cmp AST; input over 256 characters is rejected; `heart in detached` with a set var gives true; `decide.intent=="greet"` resolves the decision.
    - Add cases: precedence `not a == b or c` gives `or(not(cmp), c)`; a list literal `x in [1, 2]`; nesting depth 17 is rejected; `hp <` returns an error with an offset and an expected token; identifier order (a state var shadows a bare word, `event.part` resolves, an unknown bare word becomes a string literal); a type mismatch `hp == "5"` gives false and calls `onDebug`.
    - _Requirements: 20.1, 20.3, 20.4, 20.5, 20.6, 20.7_
  - [ ] 5.3 Write property tests for guards
    - Create `test/guard.property.test.ts` with an arbitrary that generates ASTs (leaves, cmp, in-with-list, and/or/not), modeled on the design sample.
    - **Property 3: guard printer/parser round trip.** `parse(print(a))` structurally equals `a`. Validates 20.8.
    - **Property 4: guard parser robustness.** For any string, `parseGuard` returns an AST or an error with numeric `pos`, and never throws. Validates 20.6.
    - **Property 5: guard type-mismatch is false.** For cmp nodes whose sides evaluate to different runtime types, `evalGuard` is false. Validates 20.7.
    - **Validates: Requirements 20.6, 20.7, 20.8, 84.11**
  - [ ] 5.4 Implement `rules/refs.ts` and switch the guard evaluator to it
    - Create `skeleton/packages/inob-core/src/rules/refs.ts` from design § "src/rules/refs.ts": one `resolveRef` for `event.<field>` and `state.<var>` references. An absent field, an `undefined` value, or a prototype key (`toString`) does not resolve. A `set` value resolves to a sorted array. A literal passes through.
    - Modify `guard/evaluator.ts` to resolve `state.<var>` and `event.<field>` through `resolveRef`, so `state.hp` and the bare name `hp` give the same value. When the Event is `after`, resolve `event.<field>` against `payload.original`.
    - _Requirements: 20.3, 11.8, 21.7, 24.6, 24.7, 98.5_
  - [ ] 5.5 Write unit tests for the reference resolver
    - Create `test/refs.test.ts` with the design cases: event field present (`{damage:5}`, `damage`) resolves to 5; an `undefined` field does not resolve; `toString` does not resolve; a set `{b,a}` resolves to `["a","b"]`; the literal `"hello"` passes through. Add: a guard `state.hp <= 0` equals `hp <= 0`; an `after` Event resolves `event.part` from `original`.
    - _Requirements: 20.3, 21.7, 24.7, 98.5_

- [ ] 6. [Phase 1: Core] Rules engine
  - [ ] 6.1 Implement `rules/state.ts`, `ops.ts`, `reactions.ts`, and `engine.ts`
    - Implement design § "Rules engine (Requirements 21–24)".
    - **Fix:** delete the unused `type Op` line in `ops.ts`. `step` takes `_seed` and must not use `Math.random` or `Date`.
    - `set` on a number clamps the value. `set` on an enum outside `values` keeps the old value and logs a warning. `add` to a full set logs a warning. `toggle` flips a boolean. A missing `event.<field>` skips the op with a warning.
    - Guards are edge-triggered by default and fire on every true event with `repeat: true`. Each guard is evaluated at most once per event. Every guard starts as false before the first event.
    - On any thrown internal error, return the input state, an empty reaction, and an `E_ENGINE` log entry.
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.6, 21.7, 22.1, 22.2, 22.3, 22.4, 22.5, 22.6, 22.7, 22.8, 23.1, 23.2, 23.3, 23.4, 23.5, 61.1_
  - [ ] 6.2 Write unit tests for the rules engine
    - Create `test/engine.test.ts` with the design cases: a slash at hp=5 with by=10 gives hp=0; the death guard fires once; the merge rule keeps the last action and all sounds; a missing event field skips the op and logs a warning.
    - Add cases: design walk-through Example A (hp 100→90, combo 0→1, Hit/hit/hurt reactions) and Example B (after six slashes hp=40, phase becomes angry, Roar plays, and `askAi` is "You are now enraged."); `repeat: true` fires on every event; handler list entries with `if: "event.part == heart"`; an invalid enum set keeps the old value; a full set ignores `add`; `toggle`; the `emit` list is collected; the input state is unchanged after `step`; a forced internal error returns `E_ENGINE` and does not throw.
    - _Requirements: 21.1, 21.3, 21.4, 21.5, 21.7, 22.1, 22.3, 22.4, 22.5, 22.8, 23.3, 23.4_
  - [ ] 6.3 Write property tests for the rules engine
    - Create `test/engine.property.test.ts`.
    - **Property 6: numeric state clamp invariant.** Use the design sample, extended with guards that read `hp` and write other vars, plus rapid repeated hits that would overshoot. Assert every number var is in range after every step, and that guard-fired reactions only fire on clamped values. Validates 21.1, 21.2, 21.6, 22.2, 22.3, 84.2, 84.3.
    - **Property 7: guards are edge-triggered unless repeat.** Use a reference model that tracks the condition over a random event sequence. A `repeat: false` guard fires exactly on false→true edges. A `repeat: true` guard fires on every true event. Validates 22.4, 22.5, 22.6.
    - **Property 8: step is deterministic and non-mutating.** Use `arbObjectConfig`, a random state from `initState` plus random events, and random seeds. Two calls give deep-equal results, and a deep clone taken before the call equals the input after it. Validates 23.2, 23.3, 84.4.
    - **Validates: Requirements 21.6, 22.2, 22.4, 23.2, 84.2, 84.3, 84.4**
  - [ ] 6.4 Implement Emit_Entries, fan-out rules, event references in ops, and reaction items
    - Create `src/rules/emit.ts` (`resolveEmits`) and `src/rules/fanout.ts` (`matchesPattern`, `fanoutSkips`) from the design.
    - `resolveEmits` runs right after the entry's ops, so `state.<var>` sees the new values; `event.<field>` reads the input Event. An unresolvable field is omitted with one `W_EMIT_REF` warning. Plain-name entries give `{ name, payload: {} }`.
    - `fanoutSkips(cfg, name)` is true for names starting with `others.`, for `after`/`pause`/`resume`, and for names matching a `fanout.skip` pattern (exact, or prefix for `.*`).
    - Modify `ops.ts`: `inc`/`dec` with `by: event.<field>` apply only when the value is a finite number, otherwise skip with `W_BY_NOT_FINITE`; a missing field skips with `W_EVENT_FIELD` (`set ... to:` and `add ... value:` too). Clamping stays after every write.
    - Modify `reactions.ts`: `emit` becomes a list of `{ name, payload }`; add `claim?: true` and `schedules: { entry_ref, after_ms, replace }[]`; add `reactionItems(r)` returning `{ kind, value }[]` with `kind` in `action`, `face`, `part`, `sound`, `bark`, `ask_ai`, `emit`, `schedule`, `claim`.
    - Modify `engine.ts` to call `resolveEmits` per fired entry. `step` keeps its signature and stays pure.
    - _Requirements: 11.7, 11.8, 11.13, 11.14, 21.7, 21.8, 24.2, 24.3, 24.6, 24.7, 24.8, 24.9, 35.8_
  - [ ] 6.5 Implement Delayed_Entries, Claim, and per-state timer intervals in the engine
    - Create `src/rules/delayed.ts` (`entryRef`, `lookupEntry`, `MAX_PENDING = 16`) and `src/rules/timers.ts` (`timerIntervals`, `changedTimers`) from the design. `lookupEntry` splits `on.<event>.<i>` at the last dot, because event names may contain dots.
    - Modify `state.ts` to add `pending` (entry ref → trigger payload) to `ObjectState`; `initState` starts it empty.
    - Modify `engine.ts` as in design § "src/rules/engine.ts":
      - A fired Delayed_Entry (handler with `if` true or absent, or a Guard firing under 22.4/22.5) returns a `schedule` Reaction `{ entry_ref, after_ms }`, records the entry in `pending`, and defers its `do`, `play`, `ask_ai`, and `emit` effects.
      - Event `after { entry_ref, original }` for a pending entry clears the mark; when `cancel_if` is absent or false it applies the deferred effects with `event.<field>` resolved against `original`, then evaluates `when` Guards. A true `cancel_if` skips the effects with debug code `D_CANCELLED`.
      - `restart: false` ignores triggers while pending; `restart: true` returns `schedule` with `replace: true`. A 17th pending entry is ignored with `W_PENDING_FULL`. An unknown or non-pending `entry_ref` returns the input state unchanged with `W_AFTER_UNKNOWN`.
      - A fired `on.text`/`on.voice` entry with `claim: true` adds `claim: true` to the Reactions, including a Delayed_Entry, whose Claim appears at the trigger and never at its `after` Event. `claim` on other Events adds nothing.
    - Core must still reference no clock or timer API (98.14).
    - _Requirements: 11.11, 11.12, 22.1, 23.1, 29.10, 98.1, 98.2, 98.5, 98.6, 98.7, 98.8, 98.9, 98.11, 98.12, 98.14_
  - [ ] 6.6 Write unit tests for Delayed_Entries and Claim
    - Create `test/delayed.test.ts` with the design `rules/engine` (delayed + claim) cases: a delayed handler returns `schedules[0] = { on.slash.0, 600, false }` with hp unchanged and `pending["on.slash.0"]` set; `after` applies the deferred ops and empties `pending`; the event reference uses `original` (trigger `{damage:7}` → hp −7); a true `cancel_if` gives no reactions and `D_CANCELLED`; `restart: false` gives one schedule for two triggers; `restart: true` gives a second schedule with `replace: true`; the 17th pending entry gives `W_PENDING_FULL`; `after { when.9 }` returns a state equal to the input with `W_AFTER_UNKNOWN`; a delayed guard `hp <= 0` schedules `when.0`; `on.text { claim: true }` sets `reactions.claim`; `on.click { claim: true }` does not; `on.timer.attack.0` is looked up correctly.
    - _Requirements: 29.10, 98.1, 98.2, 98.5, 98.6, 98.7, 98.8, 98.9, 98.11_
  - [ ] 6.7 Write property tests for Delayed_Entries, Claim, and the pending set
    - Create `test/delayed.property.test.ts` with a model scheduler that delivers each `schedule` Reaction's `after` Event at its due time.
    - **Property 28: delayed entries replay deterministically and defer their effects.** Repeated runs with the same seed give deep-equal final states and Reaction logs; no deferred effect appears before its `after`; a true `cancel_if` contributes nothing. Validates 84.12, 98.1, 98.5, 98.6, 23.2.
    - **Property 29: a Claim appears exactly when a fired text/voice entry claims.** Validates 29.10, 98.11, 84.12, 11.10.
    - **Property 30: the pending set obeys restart, cap, and unknown-ref rules.** Validates 98.7, 98.8, 98.9.
    - **Validates: Requirements 11.10, 23.2, 29.10, 84.12, 98.1, 98.5, 98.6, 98.7, 98.8, 98.9, 98.11**
  - [ ] 6.8 Write property tests for timer intervals
    - Create `test/timers.property.test.ts`. Unit cases: `by_state` phase angry gives 1200; value 0 gives `null`; no `by_state` gives `every_ms`; `changedTimers({a:1000}, {a:null})` gives `["a"]`.
    - **Property 31: timer intervals follow the state**
    - **Validates: Requirements 98.12, 11.12**
  - [ ] 6.9 Write property tests for emit payloads and fan-out skipping
    - Create `test/emit.property.test.ts`. Unit cases: `dec hp 10` then `emit {hp: state.hp}` gives payload hp 90; `event.nope` is omitted with `W_EMIT_REF`; `matchesPattern("timer.*", "timer.tick")` is true and `"timerx"` is false; `fanoutSkips` is true for `after`, `pause`, and `resume`.
    - **Property 32: emit payloads hold only declared, resolved fields plus source_id.** Model the runtime publish as `{ source_id, ...payload }`. Validates 24.6, 24.7, 84.15.
    - **Property 33: fan-out respects skip patterns and built-ins.** Validates 24.3, 24.8, 24.9, 11.14.
    - **Validates: Requirements 11.14, 24.3, 24.6, 24.7, 24.8, 24.9, 84.15**
  - [ ] 6.10 Write property tests for event references in ops and guards
    - Create `test/ops.property.test.ts`. Unit cases: `by: event.damage` with `NaN` leaves hp unchanged with `W_BY_NOT_FINITE`; a string `"5"` is skipped; a missing field gives `W_EVENT_FIELD`; guard `state.hp <= 0` equals `hp <= 0`; `event.part == heart` with `{part:"heart"}` is true.
    - **Property 34: event references in ops apply finite numbers only.** Validates 21.7, 21.8, 11.7, 11.8.
    - **Property 35: guard references resolve consistently.** Validates 20.3, 98.5.
    - **Validates: Requirements 11.7, 11.8, 20.3, 21.7, 21.8, 98.5**

- [ ] 7. Checkpoint: Core rules gate
  - Run `npx vitest run --project inob-core`, `npx tsc -b skeleton/packages/inob-core`, and `npm run check:boundaries`. All must exit 0. Core must compile with `lib: ["ES2022"]` and no DOM.
  - Confirm that Properties 1–8 and 28–35 pass, and that `check:boundaries` reports no time API (98.14) in Core.
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 8. [Phase 1: Core] Decider types, keyword decider, reply selector, fallback resolver
  - [ ] 8.1 Implement `decider/types.ts` and `decider/keyword-decider.ts`
    - Implement design § "Decider interface and keyword decider". `KeywordDecider` matches whole words and multi-word phrases: a phrase scores when all of its words appear in order.
    - _Requirements: 25.1, 25.2, 25.3, 27.1, 27.2, 27.3, 27.4, 27.5_
  - [ ] 8.2 Implement `reply/selector.ts` and the new `reply/fallback.ts`
    - Implement `selectReply` as in design § "Reply selector" (use `effectiveAi`).
    - **Fix 3:** create `reply/fallback.ts` exporting the pure `resolveFallback({ cfg, decisions, askAi, rng, prevIndex, lang }) -> { text, source }`. It uses the Requirement 30.3 order: `ask_ai.fallback` → best tier-1 match ignoring `min_confidence` (most `when` keys equal to their decision labels) → `{ default: true }` reply → `barks.idle` → the built-in line "Hmm.". It always returns non-empty text.
    - _Requirements: 29.1, 29.2, 29.3, 29.4, 29.5, 30.3, 30.4_
  - [ ] 8.3 Write unit and property tests for the deciders
    - Create `test/keyword-decider.test.ts` with the design cases: "hello" vs greet gives greet at 0.8; overlapping matches give the top label at 0.6; no choice match gives the last label at 0; no yesno match gives `no` at 0; `sanitizeDecision` turns an invalid label into the first label at confidence 0. Add a case where punctuation and case are ignored.
    - Create `test/keyword-decider.property.test.ts` for **Property 9: decision sanitization**. For any question and decision, the sanitized label is one of the question's labels. An invalid label becomes the first label at confidence 0. The keyword decider's own label is always valid and its confidence is in `[0,1]`.
    - **Property 9: decision sanitization**
    - **Validates: Requirements 25.2, 25.3, 27.4**
  - [ ] 8.4 Write unit and property tests for the reply selector
    - Create `test/selector.test.ts` with the design cases: mode off returns the default reply; fallback with no match gives tier3; always gives tier3; low confidence gives tier3. Add: mode off with no match and no default gives none; design Example C (greet at 0.91 gives the Taunt reply).
    - Create `test/selector.property.test.ts` for **Property 10: reply selector tier rules**. Mode off never returns tier3. Mode always always returns tier3. A tier1 result's reply has every `when` key equal to its label with confidence ≥ `min_confidence`.
    - **Property 10: reply selector tier rules**
    - **Validates: Requirements 29.2, 29.3, 29.4, 29.5**
  - [ ] 8.5 Write unit and property tests for the fallback resolver
    - Create `test/fallback.test.ts`: each level of the Requirement 30.3 order is chosen when the levels above it are absent.
    - Create `test/fallback.property.test.ts` for **Property 11: an object never goes silent**. For any combination of mode, match/no-match, default reply present or absent, `barks.idle` present or absent, and `ask_ai.fallback` present or absent, the text is non-empty. Scope (amended 30.6): the property covers `text`/`voice` Events with no Claim and no `"handled"` Reply_Hook result; generate only unclaimed configs here (claimed Events are covered by Property 29 and the fast-lane tests in task 20.9).
    - **Property 11: an object never goes silent**
    - **Validates: Requirements 30.3, 30.6**

- [ ] 9. [Phase 1: Core] Sanitizer and sentence chunker
  - [ ] 9.1 Implement `text/sanitizer.ts`
    - Implement design § "Sanitizer".
    - **Fix:** `toSpeech` runs its removal passes in a loop until the output stops changing (maximum 8 passes). Removing a stray `*` can create a new URL, for example `http*://x` becoming `http://x`, and the loop removes it on the next pass. This guarantees Properties 19 and 20.
    - The URL regexes are `https?:\/\/\S+` and `\bwww\.[a-z0-9-]+\.\S+`.
    - Display spans also strip HTML tags.
    - _Requirements: 34.1, 34.2, 34.3, 34.4, 34.5, 34.6, 34.7_
  - [ ] 9.2 Implement `text/chunker.ts`
    - Implement design § "Sentence chunker".
    - **Fix:** do not cut at a `.` that is the last character in the buffer until the next character arrives or `end()` is called. This stops a split such as `3.` / `5` from cutting inside a number.
    - Keep the `Dr.`, `Mr.`, `Mrs.`, `e.g.`, `i.e.`, and `vs.` abbreviations together. Force a cut before 200 characters.
    - _Requirements: 38.1, 38.2, 38.3_
  - [ ] 9.3 Write unit and property tests for the sanitizer
    - Create `test/sanitizer.test.ts` with the design cases: `**hi** \`x\`` gives speech "hi" and a bold display span; "see http://x" gives "see"; `**b**` gives a bold span.
    - Add cases: `[action:Point] Hello` removes the tag from both outputs; `[label](http://x)` keeps "label"; bullets become sentence breaks; a fenced code block is removed; emoji are removed; `<b>x</b>` is stripped from display.
    - Create `test/sanitizer.property.test.ts` with the design samples:
    - **Property 19: speech text is clean.** Validates 34.3, 34.4, 34.5, 84.5.
    - **Property 20: sanitizer idempotence.** Validates 34.6.
    - **Property 21: prose is preserved.** The generator joins words of `[A-Za-z0-9]` with single spaces and the punctuation `.,!?`. Every letter and digit appears in the same order. Validates 34.7.
    - **Validates: Requirements 34.3, 34.6, 34.7, 84.5, 84.11**
  - [ ] 9.4 Write unit and property tests for the sentence chunker
    - Create `test/chunker.test.ts` with the design cases: "Hi there. Bye." splits on the sentence end; "Dr. Bonez here now." stays one chunk; long text with no stop is cut at 200 characters or less. Add: `3.5` is not split, even when the push boundary falls after `3.`.
    - Create `test/chunker.property.test.ts` for **Property 22: sentence chunker reconstruction**. For any text and any split, the emitted chunks plus `end()`, joined with spaces and whitespace-normalized, equal the whitespace-normalized input.
    - **Property 22: sentence chunker reconstruction**
    - **Validates: Requirements 38.1, 38.3, 84.11**

- [ ] 10. [Phase 1: Core] Prompt builder
  - [ ] 10.1 Implement `prompt/builder.ts`
    - Implement `buildMenu` and `buildPrompt` as in design § "Prompt builder".
    - Change the return value to `{ messages, warnings }`, with a warning `W_PROMPT_TRIM` when trimming happens. Also add the instruction "at most 3 sentences unless the persona says otherwise".
    - `buildPrompt` accepts no brain or key data, only the fields in the design signature.
    - _Requirements: 31.1, 31.2, 31.3, 31.4, 31.5, 31.6, 31.7, 31.8, 17.5_
  - [ ] 10.2 Write unit and property tests for the prompt builder
    - Create `test/builder.test.ts` with the design cases: the menu is the intersection with manifest actions plus alias keys; user text is in a user-role message; history is trimmed before the persona and the system message stays at or below 6000 characters. Add: procedural actions appear in the menu exactly like clips; `askAi` appears only in the system message.
    - Create `test/builder.property.test.ts`:
    - **Property 12: prompt contains no secrets.** Generate random fake key values and Key_Names, set them on `process.env`, and build prompts from random inputs that do not contain those strings. No message contains any of them. Validates 31.7, 84.8.
    - **Property 13: prompt stays within size limit.** The system message has at most 6000 characters, and user text appears only in user-role messages. Validates 31.5, 31.6.
    - **Property 14: prompt builder is deterministic.** Validates 31.8.
    - **Validates: Requirements 31.5, 31.6, 31.7, 31.8, 84.8**

- [ ] 11. [Phase 1: Core] Streaming tag parser and response validator
  - [ ] 11.1 Implement `stream/tag-parser.ts`
    - Implement design § "Streaming tag parser".
    - **Fix:** when a `[` arrives while a candidate is buffered, flush the old buffer as text and start a new candidate. Keep the 64-character overflow flush and the `end()` flush.
    - Iterate per code point as in the design. Text output is coalesced.
    - _Requirements: 32.1, 32.2, 32.3, 32.4, 32.5, 32.6, 32.7_
  - [ ] 11.2 Implement `stream/validator.ts`
    - Implement design § "Response validator".
    - **Fix 4:** `defaultAction` checks `ai.default_action`, then `idle_action` (resolved through `alias`), then `Idle`, against the Manifest. If none is present, it returns `idle-bob` when present, otherwise the first Manifest action.
    - Also export `finalizeReply(llmText, cfg, manifest, menu) -> { action, face?, part?, events[], speech, display, warnings }`. It runs parse → validate → sanitize and always returns a Manifest action. This is used by Property 18.
    - _Requirements: 33.1, 33.2, 33.3, 33.4, 33.5, 33.6, 33.8_
  - [ ] 11.3 Write unit and property tests for the tag parser
    - Create `test/tag-parser.test.ts` with the design cases: `[action:Point]` gives a tag item; `[oops` plus `end()` gives text; `hi [face:happy] yo` gives text, tag, text.
    - Add cases: design Example D chunks `[action:Taunt][face:hap` / `py] Mushrooms. Raw. ` / `Now go away.`; spaces around `:`; a 70-character bracket run is flushed as text; `[ab [action:Point]` keeps the second tag.
    - Create `test/tag-parser.property.test.ts`:
    - **Property 15: stream parser confluence.** Use the design sample, with text from an alphabet that includes valid tags. Validates 32.3, 32.6, 84.6.
    - **Property 16: stream parser robustness.** For any string, including lone surrogates and control characters, split randomly, `push` and `end` never throw. Validates 32.7.
    - **Validates: Requirements 32.3, 32.6, 32.7, 84.6**
  - [ ] 11.4 Write unit and property tests for the response validator
    - Create `test/validator.test.ts` with the design cases: an invalid action becomes the default and logs a warning; alias `Hit→HitReact` resolves; `[xyz:1]` is dropped with a warning. Add: case-insensitive action match; an invalid face is dropped; an event not in `ai.events` is dropped; text passes through unchanged after an invalid tag; the `defaultAction` chain, including a manifest without Idle or idle-bob.
    - Create `test/validator.property.test.ts`:
    - **Property 17: response validator action invariant.** Use a random manifest (at least one action), a random config (including `default_action`/`idle_action` names that may not exist), and random tag sequences. Every action item is a Manifest action. Validates 33.1, 33.2, 33.5, 84.1.
    - **Property 18: reply pipeline robustness.** For any LLM string, `finalizeReply` never throws, its action is in the Manifest, and its speech contains no tags. Validates 33.6, 33.8, 84.7.
    - **Validates: Requirements 33.5, 33.8, 84.1, 84.7**

- [ ] 12. [Phase 1: Core] Core public barrel
  - [ ] 12.1 Create `src/index.ts`, the core README, and the barrel test
    - Create `skeleton/packages/inob-core/src/index.ts` as in design § "src/index.ts". Also export `effectiveAi`, `isPersonaPath`, `resolveFallback`, `finalizeReply`, `collectIdentifiers`, `parseManifest`, and `objectJsonSchema`, plus the gap-closure names: `resolveRef`, `resolveEmits`, `matchesPattern`, `fanoutSkips`, `entryRef`, `lookupEntry`, `MAX_PENDING`, `timerIntervals`, `changedTimers`, `reactionItems`, `BUILTIN_NO_FANOUT`, and the types `ReactionKind`, `ManifestMouth`, and `EmitEntryConfig`.
    - Write `skeleton/packages/inob-core/README.md` listing the public API with one usage example.
    - Create `test/index.test.ts` that imports from `../src/index.js` and asserts each public name is defined.
    - _Requirements: 2.3, 86.5, 35.8, 98.12_

- [ ] 13. Checkpoint: Core complete gate
  - Run `npm run check:boundaries`, `npx vitest run --project inob-core`, and `npx tsc -b skeleton/packages/inob-core`. All must exit 0. Confirm that Properties 1–23 and 28–35 each have a passing tagged test in `skeleton/packages/inob-core/test/`, and that `check:boundaries` reports zero 98.14 findings in Core.
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 14. [Phase 2: Scan, validate, MCP] Scanner
  - [ ] 14.1 Implement the scanner helpers
    - Create the following under `skeleton/tools/inob-scan/src/`, as in design § "@inob/scan": `hash.ts`, `manifest-write.ts` (`serializeManifest`), `index-write.ts` (`serializeIndex`), and `procedural.ts` (`addProcedural`, with the fixed durations and `idle-bob` `loop: true`).
    - Gap-closure split (design § "Gap-closure file additions"): put `buildManifest(objectId, modelType, scan, hashes, config)` and `serializeManifest` in a pure `manifest-core.ts` (no Node built-ins; it calls `addProcedural`), and make `manifest-write.ts` re-export them. Add `hash-web.ts` with `sha256Hex(bytes)` over Web Crypto, returning the same hex as `hash.ts`.
    - Create `safe-path.ts` with `confine(root, p)` (realpath, rejects `..` and symlink escapes). Use the design MCP `safe-path.ts` code, but place it here so the MCP server reuses it (Requirement 66.2). Also export `confineInFolder` for object-folder fields.
    - _Requirements: 16.1, 16.2, 17.1, 17.2, 17.3, 17.4, 5.9, 61.4, 73.1_
  - [ ] 14.2 Implement `scan-glb.ts`
    - Implement design § "src/scan-glb.ts" with `@gltf-transform/core` `NodeIO` (no `three`, no browser).
    - Compute the clip duration from the sampler input accessor max.
    - Read morph target names from mesh `extras.targetNames`.
    - For a duplicate clip or part name, keep the first and add a warning that names the duplicate.
    - When the file cannot be read, throw a typed `ScanError` with the path and the reader message.
    - When morph targets named `aa`, `ih`, or `ou` exist, write `mouth` as one `{ shape, meshes }` entry per shape, listing every mesh name that holds that morph (sorted), for Lip_Sync and `GlbRenderer.setMouth`. No such morphs give `mouth: []`.
    - Export the Part loop so `scan-vrm.ts` reuses it.
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7_
  - [ ] 14.3 Implement `scan-vrm.ts`
    - Read `VRMC_vrm` (1.0) and `VRM` (0.x) from the glTF JSON extensions. Map 0.x preset names to 1.0 (`joy→happy`, `sorrow→sad`, `fun→relaxed`, `a→aa`, `i→ih`, `u→ou`, `e→ee`, `o→oh`, `blink`, `angry`, `surprised`) and include custom expressions.
    - List the humanoid bones. Record each of `aa`, `ih`, and `ou` that is present as a `mouth` entry `{ shape, meshes: [] }`.
    - List Parts with the same mesh/node rules as `scan-glb.ts` (call its Part loop), so VRM Objects can use `ai.parts`, `play.part`, and `part_click`.
    - Read `animations/*.vrma` as `source: vrma` actions. The name is the file name, and the duration comes from the vrma animation.
    - A model with neither extension falls back to `scanGlb` and adds the warning "VRM features are missing".
    - _Requirements: 4.4, 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7_
  - [ ] 14.4 Implement `scan-sprite.ts`
    - Aseprite: read `meta.frameTags` into `source: sprite-tag` actions with `from`, `to`, `direction`, and `duration_ms` (the sum of the frame durations).
    - TexturePacker: group frame names with `^(.+?)[_-]?(\d+)(\.\w+)?$` and sort by number.
    - Record `mouth_open` or `talk` as the mouth source.
    - Report an error stating that only Aseprite JSON and TexturePacker JSON are supported when the format matches neither. Report an error naming the image when `meta.image` is missing.
    - Put the JSON parsing in a pure `sprite-core.ts` (`scanSpriteJson`, design § "src/sprite-core.ts") with no Node built-ins, shared with `@inob/scan/browser`. `scan-sprite.ts` reads the JSON and image bytes with `node:fs`, checks that the image exists, calls `scanSpriteJson`, hashes the file bytes, and builds the Manifest with `buildManifest`. The sprite mouth entry is `{ shape: "open", meshes: [], action: "mouth_open" | "talk" }`.
    - _Requirements: 4.3, 15.1, 15.2, 15.3, 15.4, 15.5, 96.1, 96.3_
  - [ ] 14.5 Create the scanner test fixtures
    - Create `skeleton/tools/inob-scan/test/fixtures/make-fixtures.ts`. It builds the fixtures with `@gltf-transform/core` and writes them under `test/fixtures/`:
      - `glb/sample.glb`: clips `Idle` and `Wave` plus a duplicate `Wave`, meshes `heart` and `lungs`, morph targets `happy` and `angry`.
      - `vrm/sample.vrm`: a GLB with a `VRMC_vrm` extension listing expressions `happy` and `aa` and bone `hips`, plus `animations/dance.vrma`.
      - `vrm0/sample.vrm`: a GLB with the 0.x `VRM` extension.
      - `aseprite/sprite.json` and `sprite.png`, with tags `idle`, `talk`, and `hit`.
      - `texturepacker/sheet.json` and `sheet.png`, with frames `walk_01`, `walk_02`, and `jump-1`.
      - `bad-sprite/sprite.json`, which matches neither format.
      - `missing-image/sprite.json`.
      - `noclips/model.glb`, a mesh only.
      - `glb-mouth/model.glb`: meshes `Head` (morphs `aa`, `ih`, `ou`) and `Teeth` (morph `aa`).
      - Add to `vrm/sample.vrm` a rigid `hat` mesh and a skinned `body` mesh, so VRM Part listing and the skinned-detach rule can be tested.
    - Write the PNGs as minimal valid images. Commit the generated files. All fixtures are self-made (MIT).
    - _Requirements: 85.1, 13.7, 14.7_
  - [ ] 14.6 Implement the scan API `src/index.ts`
    - Export `scanObject(folder, { root, write })`. It reads `object.yaml` with `@inob/core` `parseObjectYaml`, picks the scanner by `model` extension, applies `addProcedural(actions, cfg.procedural)`, lists the `sounds` paths found, sets `has_voice_ref`, computes `source_hashes` (model, sprite image, vrma files), and writes `manifest.json` with `serializeManifest`. On a read error, it leaves the existing `manifest.json` unchanged.
    - Export `scanTree(root, { check })`. It finds every folder containing an `object.yaml`, skipping `node_modules`, `dist`, and `test/fixtures` unless the fixture folder itself is the root. It writes `objects-index.json` into each objects folder, meaning the parent folder of a group of object folders.
    - With `check`, it writes nothing and reports each missing or stale manifest.
    - Export `confine` and `ScanError`.
    - _Requirements: 4.1, 4.7, 13.6, 16.4, 16.6, 17.1, 17.2, 73.1, 61.4_
  - [ ] 14.7 Write unit tests for the scanners
    - Create `test/scan-glb.test.ts` with the design cases: clips listed as actions with durations; named meshes listed as parts; the duplicate clip keeps the first and warns. Add: a node holding a mesh is listed as `kind: node`; morph targets become expressions; a corrupt file throws `ScanError` with the path.
    - Create `test/scan-vrm.test.ts`: VRM 1.0 expressions, bones, `mouth: [{ shape: "aa", meshes: [] }]`, and the vrma action; 0.x name mapping; the no-extension fallback warning.
    - Create `test/scan-sprite.test.ts` with the design cases: Aseprite frameTags; TexturePacker grouping (`walk` from frames 1–2); missing image error. Add: an unknown format gives the "only Aseprite JSON and TexturePacker JSON" error; `talk` is recorded as the mouth source.
    - _Requirements: 13.2, 13.3, 13.4, 13.5, 13.6, 14.2, 14.4, 14.5, 14.6, 15.1, 15.2, 15.3, 15.4, 15.5_
  - [ ] 14.8 Write procedural, safe-path, and manifest determinism tests
    - Create `test/procedural.test.ts`: zero real actions adds all six procedural actions; clips plus `force` adds them; a name clash keeps the clip; the durations are exact.
    - Create `test/safe-path.test.ts`: `../x` is rejected; a symlink that points outside the root is rejected (skip this case on Windows when symlink creation fails); an inside path is accepted.
    - Create `test/manifest-determinism.property.test.ts` for **Property 24: manifest determinism**. Serializing twice gives identical bytes. Permuting any list gives identical bytes. The output has a trailing newline and 2-space indent.
    - **Property 24: manifest determinism**
    - **Validates: Requirements 16.1, 16.2, 17.3, 61.4**
  - [ ] 14.9 Write unit tests for GLB mouth morphs and VRM Parts
    - Create `test/scan-glb-mouth.test.ts` with the design cases: the `glb-mouth` fixture gives `mouth = [{aa,[Head,Teeth]},{ih,[Head]},{ou,[Head]}]`; `glb/sample.glb` without mouth morphs gives `mouth = []`; the VRM fixture gives mouth entries with `meshes: []`. Add: the VRM fixture lists Parts `body` and `hat` with their `kind`.
    - _Requirements: 13.7, 14.4, 14.7, 16.1_

- [ ] 15. [Phase 2: Scan, validate, MCP] Asset validator, bins, and scaffold command
  - [ ] 15.1 Implement `findings.ts` and `validate.ts`
    - Implement design § "src/validate.ts and src/findings.ts", following all 8 orchestration steps. Add codes for:
      - model extension (`E_MODEL_EXT`, which lists `.glb`, `.vrm`, and `.json`)
      - voice folder pairing (`E_VOICE_REF`)
      - gpt-sovits missing reference files
      - decide example labels (`E_DECIDE_EXAMPLE`)
      - reply `when` keys and labels (`E_REPLY_WHEN`)
      - the Jev warning
      - persona file missing or escaping the folder
      - missing or stale manifest (`E_MANIFEST_STALE`)
    - Map each finding to its line and column using the YAML document node ranges (export a `locate(doc, path)` helper from core `parse-object.ts`, or re-parse with `yaml` here).
    - The secret scan covers every string value: the prefixes `sk-`, `sk-ant-`, `AIza`, `nvapi-`, `gsk_`, `xi-`, and `hf_`, plus 32 or more base64 or hex characters inside `key` fields.
    - File sizes: over 95 MB is an error and over 25 MB is a warning.
    - Model and sound paths not listed in `ASSETS-LICENSE.md` give a warning. Match on the path relative to the repository root.
    - Export `validateFolder` and `validateTree(root, { json, fix })`.
    - **Gap-closure split** (design § "src/checks.ts"): put every check that needs only `config`, `manifest`, and a `{ path, size }[]` file list in a pure `checks.ts` with no Node built-ins: the cross-reference checks (4.6, 7.7, 9.4–9.6, 18.3–18.10), the secret scan (19.1), the size checks (19.2, 19.3), and `checkGapClosure`. `validate.ts` builds the file list from disk, calls `checks.ts`, adds the file-system checks (path escape, symlinks, manifest staleness, `ASSETS-LICENSE.md`), and maps each finding to line and column. Both must return equal findings for equal inputs.
    - New codes in `findings.ts`: `W_CLAIM_EVENT` (warning, `claim` on a handler for an Event other than `text`/`voice`), `E_RESERVED_AFTER` (an `on.after` handler), `E_STATE_REF` (a `state.<var>` reference to an undeclared State_Var in an Emit_Entry payload or a guard). `E_OP_TYPE` also covers `by: event.<field>` on a non-number State_Var.
    - _Requirements: 4.5, 4.6, 4.8, 5.9, 7.7, 8.5, 8.6, 9.4, 9.5, 9.6, 11.10, 11.15, 18.1, 18.2, 18.3, 18.4, 18.5, 18.6, 18.7, 18.8, 18.9, 18.10, 19.1, 19.2, 19.3, 19.4, 19.5, 19.6, 19.7, 19.8, 96.5, 96.6_
  - [ ] 15.2 Implement the bins and the scaffold command
    - Create `src/bin-scan.ts` and `src/bin-validate.ts` as in design § "Bins". Each starts with a `#!/usr/bin/env node` shebang. Print text lines or `--json`. Exit 1 on any error.
    - Create `scripts/new-object.mjs`. It parses `<name> [--dir <objects-dir>]` (default `objects`) and validates `name` against `^[a-z0-9][a-z0-9-]{0,63}$`, printing the pattern on failure. It refuses an existing target and changes no files in that case. It copies `skeleton/templates/object-template`, sets `name` and `id` with core `parseObjectYaml` + `serializeObjectConfig` (or a targeted YAML edit that keeps comments), runs `bin-scan` on the folder, and then runs `bin-validate` on it.
    - _Requirements: 19.5, 19.6, 19.7, 19.8, 72.3, 72.4, 72.5_
  - [ ] 15.3 Write unit tests for the validator
    - Create `test/validate.test.ts` and fixture folders under `test/fixtures/validate/<code>/`. Each fixture folder has exactly one known problem, and the test asserts the exact finding (severity, code, field path, line) and the exit code.
    - Codes to cover: `E_ACTION_REF`, `E_ALIAS_REF`, `E_FACE_REF`, `E_PART_REF`, `E_BARK_REF` (the design § 8 `others.hit` → `mock` case), `E_SOUND_REF`, `E_GUARD`, `E_OP_TYPE` (`inc` on an enum), `E_KEY_LEAK` (`key: sk-...`), `E_FILE_TOO_BIG` (create a sparse 96 MB file at test time, then delete it), `E_MODEL_EXT`, `E_PATH_ESCAPE`, `E_VOICE_REF`, `E_MANIFEST_STALE`, `W_NO_DEFAULT`, `W_ENUM_LITERAL`, `W_JEV`, `W_UNLICENSED`, `W_CLAIM_EVENT` (`on.click { claim: true }`), `E_RESERVED_AFTER` (`on.after`), and `E_STATE_REF` (emit payload `{ hp: state.nope }`).
    - Add cases: the output line format matches `<severity> <file>:<line>:<column> <path> <message>`; `--json` prints a single array; `--fix-manifests` regenerates a stale manifest.
    - _Requirements: 11.10, 11.15, 18.3, 18.4, 18.5, 18.6, 18.7, 18.8, 18.9, 18.10, 19.1, 19.2, 19.4, 19.5, 19.6, 19.7, 19.8, 85.4_
  - [ ] 15.4 Write unit tests for the scaffold command
    - Create `skeleton/test/new-object.test.ts`. It runs `scripts/new-object.mjs` into a temp dir and checks: a valid name creates the folder with `name`/`id` set, a manifest, and validator exit 0; an existing target leaves files unchanged and exits 1; `Bad_Name` prints the pattern and exits 1.
    - _Requirements: 72.3, 72.4, 72.5_
  - [ ] 15.5 Implement `@inob/scan/browser`
    - Create `skeleton/tools/inob-scan/src/browser.ts` from design § "src/browser.ts". Export `scanSpriteSheet(json, imageBytes, { objectId, config? })` (uses `scanSpriteJson`, `sha256Hex` from `hash-web.ts`, and `buildManifest`), `serializeManifest`, and `validateObject(config, manifest, fileList)`, which calls `checks.ts` and returns findings in the `--json` format of Requirement 19.6.
    - Unknown sprite JSON rejects with the Requirement 15.4 text. The module and everything it imports use no Node built-ins, no `@gltf-transform/core` `NodeIO`, and no env readers (the 2.11 boundary rule from task 1.3 must pass).
    - Point the `./browser` export at `dist/browser.js`.
    - _Requirements: 2.11, 96.1, 96.2, 96.4, 96.5, 96.7, 96.8_
  - [ ] 15.6 Write the shared check-module tests
    - Create `test/checks.test.ts`. For every fixture folder of task 15.3, compare `validateObject(config, manifest, fileList)` with the CLI `--json` findings: paths, codes, and messages must be deep-equal (the CLI adds line and column). Add: a file list entry `{ size: 96 MB }` gives `E_FILE_TOO_BIG` without touching disk.
    - _Requirements: 96.4, 96.5, 96.6_
  - [ ] 15.7 Write unit and property tests for browser scanning
    - Create `test/browser.test.ts`: the Aseprite fixture gives the same bytes as the Node scanner writes for that fixture (`scanObject` with `write: false`); `{foo:1}` rejects with the 15.4 text; `serializeManifest` is deterministic; the module runs under `environment: "happy-dom"` with every `node:*` import stubbed to throw (`vi.mock`).
    - Create `test/browser-scan.property.test.ts` for **Property 40: browser and Node sprite scans are byte-identical**. Generate valid Aseprite and TexturePacker JSON and random image bytes, write them to a temp folder, run the Node scanner, and compare with `serializeManifest(await scanSpriteSheet(...))` given the same UTF-8 text and bytes. JSON matching neither format makes both reject with the 15.4 text.
    - **Property 40: browser and Node sprite scans are byte-identical**
    - **Validates: Requirements 96.1, 96.3, 96.7, 84.14**

- [ ] 16. [Phase 2: Scan, validate, MCP] Object template
  - [ ] 16.1 Create `skeleton/templates/object-template`
    - Create `object.yaml` from design § "Templates", adding the `brain` block (`[{ provider: gemini, model: <flash-lite model>, key: GEMINI_KEY_1 }]`) and the `voice` block (`{ provider: webspeech, fallback: { preset: man, lang: en-US } }`), so that every top-level field is used. Keep `ai.mode: off`. Add a comment above every field. Include the gap-closure fields: a top-level `fanout: { skip: [timer.*] }`, an `on.text` entry with `claim: false`, one Delayed_Entry (`after_ms` with `restart`), and an Emit_Entry with a payload, all valid against the template's own Manifest so validation still reports zero findings.
    - Add `model.glb`, a CC0 model with `Idle` and `Wave` clips, for example a Quaternius character from the official site. Add `sounds/hit.ogg`, a CC0 Kenney sound.
    - Generate `manifest.json` with `npm run scan`.
    - Create the root `ASSETS-LICENSE.md` table (path, source URL, author, license, changes) with both assets.
    - If no CC0 download is possible, ask the user.
    - _Requirements: 72.1, 72.2, 87.2, 87.3, 4.7_
  - [ ] 16.2 Write the scan snapshot tests
    - Create `skeleton/tools/inob-scan/test/scan-snapshot.test.ts`. Scan the template and the GLB, VRM, Aseprite, and TexturePacker fixtures with `write: false`, then compare each manifest to a stored file snapshot (`toMatchFileSnapshot` under `test/__snapshots__/`).
    - _Requirements: 85.1, 16.2_

- [ ] 17. [Phase 2: Scan, validate, MCP] vrm-inspector MCP server
  - [ ] 17.1 Implement `tools.ts` and `server.ts`
    - Create `skeleton/tools/vrm-inspector-mcp/src/tools.ts` and `src/server.ts` (with a shebang) using `@modelcontextprotocol/sdk`, following design § "@inob/vrm-inspector-mcp".
    - Register the tools `list_objects`, `inspect_model` (writes nothing), `scan_object` (writes only `manifest.json`), `validate_object` (returns findings as JSON), `list_actions`, `list_expressions`, `list_parts`, and `suggest_object_yaml`.
    - Every path goes through `@inob/scan` `confine`. A path outside the root returns a tool error that names the root.
    - Reject models larger than 200 MB. Make zero network calls.
    - The root is `INOB_ROOT`, or `process.cwd()` when it is unset.
    - Export `createServer(root)` so tests can use an in-memory transport.
    - _Requirements: 66.1, 66.2, 66.3, 66.4, 66.5, 66.6, 67.1, 67.2, 67.3, 67.4, 67.5_
  - [ ] 17.2 Write unit tests for the MCP tools
    - Create `test/tools.test.ts` using `InMemoryTransport.createLinkedPair()` and a copy of the template in a temp root.
    - Cases from the design: `inspect_model` returns the manifest and leaves file mtimes unchanged; `scan_object` writes the manifest; `validate_object` returns findings; `../x` returns an error naming the root.
    - Add: `list_actions` returns `Idle` and `Wave`; a 201 MB sparse model is rejected; `globalThis.fetch` is stubbed to throw and is never called.
    - _Requirements: 66.3, 66.4, 66.5, 66.6, 67.2, 67.4, 67.5, 85.3_
  - [ ] 17.3 Enable the MCP registration
    - Set `"disabled": false` in `.kiro/settings/mcp.json`. Confirm `args` points to `skeleton/tools/vrm-inspector-mcp/dist/server.js`.
    - _Requirements: 82.1_

- [ ] 18. Checkpoint: Phase 2 gate
  - Run `npm run build`, `npm test`, `npm run scan`, `npm run validate:assets` (it must report zero errors and zero warnings for the template), and `npm run check:boundaries` (including the 2.11 rule for `@inob/scan/browser`).
  - Confirm that Properties 24 and 40 pass, and that `scan-glb-mouth.test.ts`, `checks.test.ts`, and `browser.test.ts` pass.
  - Then run `npm run new:object -- tmp-check --dir .tmp-objects`, confirm it exits 0, and delete `.tmp-objects`.
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 19. [Phase 3: Runtime, adapters, rendering] Render adapters and procedural animator
  - [ ] 19.1 Implement the render interface and the procedural animator
    - Create `skeleton/packages/inob-adapters/src/render/render-adapter.ts` (the interface from design § "./render", without the factory) and `src/render/procedural-animator.ts` (as in the design, exporting `PROCEDURAL_DURATIONS`). One-shot actions return `IDENTITY` when `elapsed >= duration`.
    - The interface includes the gap-closure types: `StageRect`, `StageContext`, `LoadOptions { stage?, resolve? }`, `DetachOptions { slot?: 0..15, instant? }`, and `PickResult { hit, part }`. `load(folderUrl, manifest, opts?)`; `pick(x, y)` takes Stage_Pixels for every renderer and returns `PickResult` (document this in the TSDoc); required `setOpacity`, `clearHighlights`, and `getScreenBounds`; optional `detach`, `attach`, `isDetached`, `movePart`, and `setPartOpacity`. Export `hasPartMotion`, `hasPartOpacity`, and `clamp01`.
    - Add `ProceduralPlayer`, a small class that applies `proceduralTransform` to a base transform and restores the base transform at the end. It advances only in `update(dt)`, so a frozen Stage holds its elapsed time (97.2).
    - _Requirements: 40.1, 40.7, 40.8, 40.11, 40.14, 44.1, 44.2, 44.3, 44.4, 44.5, 92.1, 95.3_
  - [ ] 19.2 Write unit and property tests for the procedural animator
    - Create `test/procedural-animator.test.ts` with the design cases: `idle-bob` at 0 and at 2000 is nearly equal; `lunge` at 200 has `pz > 0`. Add: reduced motion scales the motion amounts to 30%; `ProceduralPlayer` restores the base transform.
    - Create `test/procedural-animator.property.test.ts` for **Property 25: procedural transform is pure and self-restoring**. For any action and elapsed time, the same inputs give the same transform. For any one-shot action, any `elapsed >= duration` gives `IDENTITY`.
    - **Property 25: procedural transform is pure and self-restoring**
    - **Validates: Requirements 44.2, 44.4, 44.5**
  - [ ] 19.3 Implement `glb-renderer.ts`
    - Use `three` `GLTFLoader` and `AnimationMixer`. Clip actions cross-fade over 200 ms. Morph-target expressions are set by name with weights 0–1.
    - `highlight` clones each material, adds an emissive tint, and restores the original material on `off`. `pick(x, y)` converts Stage_Pixels to NDC with `StageContext.size()`, raycasts, and returns `{ hit, part }` (nearest hit Manifest Part or `null`).
    - Procedural actions go to `ProceduralPlayer`. An unknown action plays the idle action and logs a warning. One-shot clips return to idle unless `hold` is set.
    - Load through `opts.resolve(rel)` when given (folder URL otherwise), and add the root to `opts.stage.scene`.
    - Implement the Part methods from design § "GlbRenderer Part methods" using `part-tray.ts` (task 19.8):
      - `detach(part, { slot, instant })` tweens the Part to `trayPosition(slot)` over 400 ms with `easeOutCubic`; `instant: true` or `stage.reducedMotion()` moves it at once. `attach(part)` restores the stored position, quaternion, scale, and parent; `isDetached` reflects it. `movePart(part, x, y)` places the Part on the camera ray through the Stage_Pixel point.
      - `setPartOpacity(part, v)` and `setOpacity(v)` clone materials on first change and set `transparent`/`opacity`; value 1 restores the original material objects. Values are clamped with `clamp01`.
      - `setPartOpacity`, `highlight`, `detach`, and `movePart` with a name that is not a Manifest Part log a warning and change nothing.
      - `clearHighlights()` turns off every highlight, including those applied for AI `part` Tags.
      - `getScreenBounds()` projects each mesh's convex-hull vertices with `screen-bounds.ts` (task 19.8); skinned meshes use per-bone hulls plus a 2 px margin (total ≤ 4 px); returns `null` when invisible, at opacity 0, or fully off screen.
      - `setMouth(shape, w)` sets the morph influence named `shape` on every mesh listed for that shape in `manifest.mouth`.
    - _Requirements: 40.2, 40.3, 40.4, 40.5, 40.7, 40.8, 40.9, 40.10, 40.11, 40.12, 40.13, 40.14, 42.1, 42.2, 42.3, 42.4, 42.5, 42.6, 42.7, 92.1, 92.2, 95.3, 36.3_
  - [ ] 19.4 Implement `vrm-renderer.ts`
    - Use `three`, `@pixiv/three-vrm` (`VRMLoaderPlugin`), and `@pixiv/three-vrm-animation` for `.vrma` files.
    - Set expressions through `expressionManager`. `setMouth` drives `aa`, `ih`, and `ou`.
    - Auto-blink at a random interval of 2–6 s while idle. When the model has a look-at setup, look at the camera.
    - Cross-fade over 200 ms. Use the same idle fallback and procedural routing as the GLB renderer.
    - `VrmRenderer extends GlbRenderer` for `pick`, `highlight`, `getParts`, `setPartOpacity`, `setOpacity`, `clearHighlights`, and `getScreenBounds`, and overrides `load`, `setExpression`, and `setMouth`. `detach` (and so `movePart`) on a Part skinned to humanoid bones logs a warning naming the Part and changes nothing; non-skinned Parts detach as in GLB.
    - _Requirements: 41.1, 41.2, 41.3, 41.4, 41.5, 41.6, 41.7, 40.3, 40.4, 40.5, 92.2_
  - [ ] 19.5 Implement `sprite-renderer.ts`
    - Use `pixi.js` with Aseprite or TexturePacker JSON. Play sprite-tag frame ranges at their JSON durations, supporting `forward`, `reverse`, and `pingpong`.
    - `setMouth` with a weight above 0.3 shows the mouth frame. `pick` hit-tests on per-pixel alpha above 0.1. `setExpression` switches to the action with the same name when it exists.
    - Procedural actions use `ProceduralPlayer` on the sprite container.
    - Gap closure (design § "SpriteRenderer additions"): `pick` converts Stage_Pixels with `sprite.toLocal` and returns `{ hit, part: null }`; `setOpacity` sets `alpha` (1 restores); `clearHighlights` is a no-op and `highlight` warns for every name; `getScreenBounds` maps the current frame's stored alpha box (alpha > 0.1) through the world transform. Load the image through `opts.resolve` and add the container to `opts.stage.layer2d`.
    - _Requirements: 43.1, 43.2, 43.3, 43.4, 43.5, 40.5, 40.7, 40.11, 40.12, 40.13, 40.14, 50.6, 92.1, 92.2_
  - [ ] 19.6 Create the renderer factory and `render/index.ts`
    - Add `createRenderer(modelType, deps)` in `src/render/factory.ts`. Create `src/render/index.ts`, which exports the interface and its types, `hasPartMotion`, `hasPartOpacity`, `clamp01`, the factory, the three renderers, `part-tray.ts`, `screen-bounds.ts`, and the procedural animator. This is the `./render` export.
    - Create `test/render-adapter.test.ts`: the factory returns the right class for each model type. Using a stub `RenderAdapter` and the shared `playOrIdle(manifest, name)` helper, an unknown name maps to the idle action and logs a warning.
    - _Requirements: 40.1, 40.2, 40.3_
  - [ ] 19.7 Write GLB and VRM renderer tests in Node
    - Create `test/glb-renderer.test.ts` with a headless three scene (matrices and raycasts only, no WebGL render) and a stub `StageContext`. Load `skeleton/tools/inob-scan/test/fixtures/glb/sample.glb` and `glb-mouth/model.glb` with `GLTFLoader.parse` under happy-dom. If `GLTFLoader.parse` cannot run under happy-dom, build the same meshes in code and record that in a comment.
    - Cases: `getParts()` lists `heart` and `lungs`; `highlight` on then off restores the material.
    - Design `render/glb-renderer` (parts) cases: detach `heart` slot 2 is halfway after `update(0.2)` and at the tray after another `update(0.2)`; `{ instant: true }` and reduced motion move at once; `attach` restores position, quaternion, scale, and parent and `isDetached` is false; `movePart` to the Stage center puts the Part on the camera ray through the center; detach `"nope"` warns and leaves the scene graph unchanged; `setPartOpacity(0.3)` gives transparent cloned materials, and 1 restores the original material objects; opacity 7, −1, and NaN clamp to 1, 0, and 1; `clearHighlights` restores two highlighted Parts plus an AI-highlighted Part; `setMouth("aa", 1)` sets the influence on `Head` and `Teeth`; `pick` through a Part gives `{ hit: true, part }` and an empty corner gives `{ hit: false, part: null }`; `getScreenBounds` contains every projected vertex with margin ≤ 4 px for random camera poses; `hasPartMotion` is true for GLB and false for Sprite.
    - VRM block: detaching the skinned `body` warns naming the Part and changes nothing; the rigid `hat` detaches; `setPartOpacity` works as in GLB.
    - _Requirements: 40.7, 40.8, 40.9, 40.10, 40.11, 40.12, 40.13, 40.14, 41.6, 41.7, 42.3, 42.4, 42.6, 42.7, 92.2_
  - [ ] 19.8 Implement the part tray and screen-bounds helpers
    - Create `src/render/part-tray.ts` (`trayPosition(slot, box)` giving 16 distinct positions for slots 0–15, slot values clamped to that range, and `easeOutCubic`) and `src/render/screen-bounds.ts` (`projectBounds(points, camera, size, margin)` returning a `StageRect` in Stage_Pixels or `null` when every point is off screen), as pure functions from the design.
    - _Requirements: 40.9, 92.1, 92.2_
  - [ ] 19.9 Write unit tests for the part tray
    - Create `test/part-tray.test.ts` with the design cases: slots 0..15 on a unit box give 16 distinct positions; slot 99 equals slot 15; `easeOutCubic(1)` is 1. Add: `projectBounds` of a unit cube seen head-on gives the expected rectangle, and points behind the camera give `null`.
    - _Requirements: 40.9, 92.1_
  - [ ] 19.10 Write unit tests for the sprite renderer
    - Create `test/sprite-renderer.test.ts` with a stub Pixi container and the Aseprite fixture: `setOpacity(0.5)` then `setOpacity(1)` gives alpha 0.5 then 1; `getScreenBounds` equals the fixture frame's alpha box in Stage_Pixels; `pick` on a transparent pixel gives `{ hit: false, part: null }`; `highlight` warns for any name.
    - _Requirements: 40.11, 40.12, 40.13, 43.4, 92.2_
  - [ ] 19.11 Implement the Runtime_Asset_List and `./assets`
    - Create `skeleton/packages/inob-adapters/runtime-assets.json` with every entry of design § "./assets" (vision WASM, hand landmarker, image segmenter, Silero VAD models, VAD worklet, `onnxruntime-web` WASM, Local_Decider model and worker, Whisper, Kokoro model and voices). Keep the `<exact>`/`<commit>` placeholders for now; task 41.6 pins them.
    - Create `src/assets/index.ts` (`RUNTIME_ASSETS`, `configureAssets`, `assetUrl`, `defaultAssetConfig`) and `src/assets/csp.ts` (`remoteOrigins`, `buildCsp`) from the design. `assetUrl` throws an error carrying `assetId` for an unconfigured id. No adapter may build an asset URL any other way.
    - _Requirements: 93.1, 93.2, 93.7, 93.8, 93.9, 61.6_
  - [ ] 19.12 Write unit and property tests for the asset list and the CSP builder
    - Create `test/csp.property.test.ts`. Unit cases: each of `vision`, `vad`, `decider`, `whisper`, and `kokoro` has entries, and every id required by 93.2 is present; `assetUrl` without configuration throws with `assetId`; an override for `kokoro.model` wins in `defaultAssetConfig`.
    - **Property 47: the CSP lists exactly the needed sources.** For random group subsets, override maps, and Proxy URLs, `buildCsp` contains `script-src 'self' 'wasm-unsafe-eval'` and `worker-src 'self' blob:`, and `connect-src` equals `'self'`, the Proxy origin, and the included remote origins (plus the Hugging Face redirect hosts when a `huggingface.co` asset is included), with no other host. The `cspHeader` equality part of this property is added in task 41.8.
    - **Validates: Requirements 93.9, 61.6**
  - [ ] 19.13 Add the `segmenter` asset group to `./assets`
    - Add `"segmenter"` to `AssetGroup` in `src/assets/index.ts`, so `defaultAssetConfig`, `buildCsp`, and (in task 41.7) `inobAssets({ include })` accept it.
    - Add the `segmenter.wasm-dir` entry (`npm-copy` of the `@mediapipe/tasks-vision` WASM files) and the `segmenter.magic-touch` entry (`remote` MediaPipe Interactive Segmenter MagicTouch model) from design § "./assets" to `runtime-assets.json`, both with loader `createSegmenter`. Keep the version placeholder; task 41.9 pins it.
    - _Requirements: 93.1, 93.7, 93.8, 93.12_
  - [ ] 19.14 Write unit tests for the `segmenter` asset group
    - Extend `test/csp.property.test.ts`: the `segmenter` group has entries; `segmenter.wasm-dir` is `npm-copy` from `@mediapipe/tasks-vision` and `segmenter.magic-touch` is a `remote` model, both with loader `createSegmenter`; `defaultAssetConfig("/", ["segmenter"])` maps `segmenter.wasm-dir` to `/inob-assets/segmenter/` and the model to its pinned URL; `buildCsp({ include: ["segmenter"] })` has `https://storage.googleapis.com` in `connect-src`. Add `segmenter` to the Property 47 group generator.
    - _Requirements: 93.1, 93.9, 93.12_

- [ ] 20. [Phase 3: Runtime, adapters, rendering] Runtime event bus, lanes, and lifecycle
  - [ ] 20.1 Implement `event-bus.ts` and `debug.ts`
    - Implement design § "src/event-bus.ts". Add a typed `on(channel, fn)` that returns an unsubscribe function, for the Bus_Channels `reaction`, `state`, `decision`, `tier`, `error`, `speech`, `gesture`, `hand_frame`, `objects`, `settings`, and `lifecycle`, plus `emitChannel`. Each subscriber call is wrapped in try/catch: a throwing handler publishes `E_SUBSCRIBER` on `error` and the other subscribers and the Fast_Lane keep running.
    - Add `register`, `unregister`, `take`, `requeueFront(id, events)`, and the `onEnqueue` hook used by the runtime pump. `publish` drops an app-published Event named `after` with a warning; only the Scheduler may enqueue `after` (`{ internal: true }`).
    - `debug.ts` holds a ring buffer of 200 events with timing. It is on when the URL has `?debug=1`.
    - Fan-out: re-publish `others.<event>` with `source_id` unless core `fanoutSkips(cfg, name)` is true (`others.*`, `after`/`pause`/`resume`, `fanout.skip` matches); always publish each Emit_Entry as `others.<name>` with `{ source_id, ...payload }`, where a payload `source_id` cannot override the real id; drop events at depth 3 with a warning; drop events for an unknown target with a warning.
    - Add `publishReactions(objectId, reaction, source, utteranceId?)`, which publishes one `reaction` message per `reactionItems()` entry with `{ object_id, source, kind, value, ts }` (plus `utterance_id` for `source: "ai"`).
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.6, 24.8, 24.9, 35.1, 35.2, 35.3, 35.4, 35.5, 35.6, 35.7, 35.8, 35.9, 98.10_
  - [ ] 20.2 Implement `object-instance.ts`, `timers.ts`, and `transports.ts`
    - Implement `object-instance.ts` as in the design. Add `lang`, `lastFallbackIndex`, `metrics` (fast-lane ms, TTFT, TTFA, provider), and `voiceMode`, plus the gap-closure fields `held` (a `HeldQueue` from task 20.13), `intervals` (the last `timerIntervals` result), `resolve` (path resolver), `objectUrls`, and `busy`.
    - `timers.ts` is a thin wrapper over the Scheduler (task 20.13): when an object loads it calls `scheduler.setTimer(id, name, ms)` for every entry of core `timerIntervals(config, state)`, which emits `timer.<name>` events. Each object's timers are cleared on remove.
    - **Fix 2:** `transports.ts` defines the injected interfaces: `LlmTransport` (`(proxyUrl, body, signal) => AsyncIterable<LlmChunk>`, the same signature as `streamLlm`, with the `LlmChunk` shape from design `client.ts`), `AudioSink` (`load(url)`, `play(name)`), `SpeechOutput` (`speak(inst, text, cbs)`, `stop()`), and `DeciderProvider`. Task 20.25 adds the public `RuntimeTransports`, `TtsFactory`, and `TtsContext`.
    - _Requirements: 11.1, 11.12, 39.5, 37.7, 98.13_
  - [ ] 20.3 Implement `fast-lane.ts`
    - Implement design § "src/fast-lane.ts" with the injected `AudioSink` and a debug-metrics sink (`performance.now`).
    - Use `effectiveAi`. Apply the reactions: the merged action with `hold`, the face, the part highlight, all sounds, and the bark line picked with `pickIndex`.
    - For text and voice events, run `selectReply` in the same pass. Return `askAi`, the tier, and `emit`. Call `bus.fanOut`. Make no network calls.
    - Gap closure (design § "src/fast-lane.ts"), with deps `{ bus, scheduler, replyHook, now }`:
      - Pass every `schedule` Reaction to `scheduler.scheduleEntry` (with `replace`), outside the merge rule.
      - Publish the applied Reactions on the `reaction` channel with `source: "rules"`.
      - For a `text`/`voice` Event: when the Reactions include a Claim, skip `selectReply` and return `replied: "claimed"` (barks and `ask_ai` still apply). Otherwise call the Reply_Hook through `callReplyHook` (synchronous, after the rules and before `selectReply`); `"handled"` acts like a Claim; a throw or any value other than `"continue"`/`"handled"` counts as `"continue"` and publishes the error on `error`. Export `callReplyHook` and the `ReplyHook` type.
      - After `step`, compare `timerIntervals` with `inst.intervals` using `changedTimers` and call `scheduler.setTimer` (restart) or stop the timer for `null`.
    - _Requirements: 9.7, 29.6, 29.8, 29.11, 29.12, 29.13, 35.8, 36.1, 36.2, 36.3, 36.4, 36.6, 24.1, 24.2, 24.6, 98.3, 98.13_
  - [ ] 20.4 Implement `speech-arbiter.ts` and `speech-queue.ts`
    - Implement design § "src/speech-arbiter.ts" over the injected `SpeechOutput` and a `SubtitleSink`.
    - `speech-queue.ts` keeps one object's sentences in order. The next sentence starts as soon as the previous one ends (target gap ≤ 300 ms).
    - Only one object speaks at a time. The priority is user > ask_ai > bark. A lower-priority line is shown as a subtitle only. A user reply preempts the current speech.
    - `bargeIn()` stops the current speech within 150 ms.
    - Use the Utterance tracker from task 20.16: publish `speech_start` `{ object_id, utterance_id, kind, ts }` on the `speech` channel when the first sentence of an Utterance starts to play or display, and exactly one `speech_end` with `reason` `done`, `stopped` (barge-in, cancellation, `stopObject`), `text_only` (subtitle only), or `failed`. Add `stopObject(id)`, `pause()`, and `resume()` (the TTS calls are connected in task 24.1).
    - _Requirements: 37.5, 38.4, 38.5, 38.6, 38.7, 38.8, 38.9, 38.10, 39.8, 46.6_
  - [ ] 20.5 Implement `slow-lane.ts`
    - Implement design § "src/slow-lane.ts" against the injected `LlmTransport` (**fix 2**).
    - Apply the fixes:
      - The timeout runs until the first valid text or tag (`ai.timeout_ms`), not only until text.
      - Collect the full display text for history, and keep the last `ai.history` turns.
      - Apply a pending action tag when the next sentence starts.
      - Valid `[event:x]` tags go back to the object's rules with `source: ai`.
      - Each new text or voice event aborts the running request with `AbortSignal` and stops queued speech.
      - A quota error (`quota_exhausted` or `daily_cap`) skips tier 3 for 60 s and sets the bus "AI offline" status.
      - Every failure path calls core `resolveFallback`.
      - Record the provider, TTFT, TTFA, and total time.
      - When a validated `action`, `face`, `part`, or `event` Tag is applied, publish it on the `reaction` channel with `source: "ai"` and the `utterance_id`, at the moment it is applied.
      - The Slow_Lane is never frozen by `pause()`: it keeps reading chunks and the arbiter queues the sentences until `resume()`.
    - _Requirements: 24.5, 30.1, 30.2, 30.4, 30.5, 33.7, 35.9, 37.1, 37.2, 37.3, 37.4, 37.6, 37.7, 65.2, 97.5_
  - [ ] 20.6 Implement `runtime.ts` and `object-loader.ts`
    - `createRuntime({ stage, transports, proxyUrl, clock? })` provides `bus`, `on`, `publish`, `addObject(folderUrl)`, `removeObject(id)`, `getObject(id)`, and `listObjects()`. `stage` is the `StageHost` interface of design § "src/runtime.ts" (`context()`, `attachObject`, `detachObject`, `setFrozen`, `toPixels`, `toNormalized`); `<inob-stage>` implements it in task 35.1, and tests use a stub. Task 20.20 adds the remaining gap-closure API.
    - `addObject` does the following:
      - Fetches and parses `object.yaml` and `manifest.json` with core. On failure it rejects with an error listing the URL and each core issue, and other objects keep running.
      - Resolves a persona file path with `isPersonaPath`.
      - Creates the renderer.
      - Preloads the sounds.
      - Computes the model SHA-256 with `crypto.subtle` and logs a console warning naming the object when it differs from `source_hashes`.
      - Starts the timers and sends `start`.
    - Runs events per object one at a time, in arrival order. Text and voice events go first to the decider (the keyword decider for now, with a 1000 ms timeout falling back to keyword) and then to the fast lane. Tier 3 or `ask_ai` starts the slow lane when the mode allows it. `ask_ai` with mode off uses the fallback. Every text and voice event produces a reply.
    - Pointer clicks pass Stage_Pixels to each Object's `pick`: `hit` sends `click`, and `hit && part` also sends `part_click { part }`. Supports 1 to 8 objects; a ninth is rejected with an error.
    - Renderers load with `{ stage: stage.context(), resolve }`, where `resolve` maps a relative path against the folder URL. Publish `{ change: "added" | "removed", object_id, name, tags }` on the `objects` channel.
    - `object-loader.ts`: implement `loadObjectsByTag` as in the design.
    - _Requirements: 5.3, 5.4, 16.5, 22.7, 22.9, 25.5, 25.6, 29.7, 29.9, 30.4, 30.6, 36.5, 39.1, 39.2, 39.3, 39.4, 39.5, 39.6, 39.7, 40.6, 40.7, 73.2, 73.5_
  - [ ] 20.7 Create the runtime barrel
    - Create `skeleton/packages/inob-runtime/src/index.ts`, which exports the runtime, the event bus, the lanes, the arbiter, the loader, and the transport types (the `.` export), plus the gap-closure modules: `Scheduler`, `browserClock`, `Clock`, `HeldQueue`, the Utterance tracker, `checkFileKey` and the in-memory types, `callReplyHook`, `ReplyHook`, `StageHost`, and the channel types. Export the pure Stage helpers (`stage-geometry.ts`, `stage-presentation.ts`) from `src/ui/index.ts` in task 35.7.
    - _Requirements: 39.1, 35.7_
  - [ ] 20.8 Write unit tests for the event bus
    - Create `skeleton/packages/inob-runtime/test/event-bus.test.ts` with the design cases: fan-out of `hit` re-publishes `others.hit` to the other objects; `others.hit` itself is not re-published; depth 3 is dropped with a warning; an unknown target is dropped with a warning. Add: arrival order is kept per queue; `emit` names are fanned out; the debug ring buffer is capped at 200.
    - Add the design `event-bus` (channels) cases: `on` returns an unsubscribe function; a throwing subscriber A does not stop subscriber B and publishes `E_SUBSCRIBER`; an app-published `after` is not queued and warns; with `fanout.skip: [hit]` and an emit `taunt` only `others.taunt` is published; a handled `pause` is not fanned out; a payload `{ source_id: "x" }` cannot override the real id; an Emit_Entry payload arrives as `{ source_id, ...payload }`; `publishReactions` publishes one message per reaction kind.
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.6, 24.8, 24.9, 35.2, 35.5, 35.6, 35.7, 35.8, 98.10_
  - [ ] 20.9 Write unit tests for the fast lane
    - Create `test/fast-lane.test.ts` with a stub renderer and a stub `AudioSink`. Design cases: a slash event calls `play`, the sound, and the bark; a greet event plays the Taunt reply. Add: a bark line never repeats twice in a row; no `fetch` call happens (stub fetch to throw); the timing metric is recorded.
    - Add the design `fast-lane` (gap) cases: a delayed entry calls `scheduler.scheduleEntry` once; `on.text { claim: true }` does not call `selectReply`, returns `replied: "claimed"`, and still plays the bark; a hook returning `"handled"` skips `selectReply`; the hook is not called when the Event is claimed; a slash publishes `reaction` messages with kinds `action`, `sound`, and `bark`; a phase change calm→angry calls `setTimer(id, "attack", 1200)`.
    - _Requirements: 9.7, 29.11, 29.12, 35.8, 36.1, 36.2, 36.4, 36.6, 98.3, 98.13_
  - [ ] 20.10 Write unit tests for the slow lane
    - Create `test/slow-lane.test.ts` with a fake `LlmTransport`. Design cases: no token before the timeout gives the fallback line; a quota error sets `quotaUntil` to +60 s; a tag is applied when its sentence starts.
    - Add cases: Example D chunks speak "Mushrooms." first; an empty-text stream gives the fallback; a new event aborts the previous signal; history keeps the last N turns with the assistant text; an `[event:answer_correct]` tag is re-sent to the rules; an applied `[part:heart]` tag publishes a `reaction` message with `source: "ai"`, `kind: "part"`, and the `utterance_id`.
    - _Requirements: 24.5, 30.1, 30.2, 30.5, 33.7, 35.9, 37.3, 37.4, 37.6_
  - [ ] 20.11 Write unit tests for the speech arbiter
    - Create `test/speech-arbiter.test.ts` with the design cases: a user line preempts a bark; with two objects, the lower-priority line is subtitle only. Add: barge-in stops the speech; queued sentences play in order; a reply publishes `speech_start` then `speech_end` reason `done`; barge-in gives reason `stopped`; a subtitle-only bark gives `speech_start` then `speech_end` reason `text_only`; `stopObject` ends the open Utterance with `stopped`.
    - _Requirements: 38.4, 38.5, 38.6, 38.7, 38.8, 38.9, 37.5, 39.8_
  - [ ] 20.12 Write unit tests for the object loader and runtime lifecycle
    - Create `test/object-loader.test.ts` with the design cases: objects matching all tags load in index order; the limit is respected; one failure does not stop the others.
    - Create `test/runtime.test.ts` with mocked `fetch` and a stub renderer: `addObject` sends `start`; a parse error rejects and lists the issues while other objects still run; `removeObject` stops timers, aborts tier 3, and disposes the renderer; a stale hash logs a warning; a persona `.md` file is loaded; a decider timeout over 1000 ms falls back to keyword; text with mode off and no reply still produces "Hmm."; a click whose `pick` returns `{ hit: true, part: "heart" }` sends `click` and `part_click { part: "heart" }`, and `{ hit: false }` sends nothing; add then remove publishes `added` then `removed` on `objects`.
    - _Requirements: 5.3, 16.5, 25.6, 30.6, 39.2, 39.3, 39.4, 39.7, 40.6, 40.7, 73.2, 73.5_
  - [ ] 20.13 Implement the Scheduler and the held queue
    - Create `skeleton/packages/inob-runtime/src/scheduler.ts` from design § "src/scheduler.ts" with an injectable `Clock` (`now`, `setTimeout`, `clearTimeout`) and `browserClock`. It provides `scheduleEntry(objectId, { entry_ref, after_ms, replace }, original)`, `setTimer(objectId, name, ms | null)`, `cancelObject(objectId)`, `pause()`, and `resume()`.
    - A delay delivers Event `after { entry_ref, original }` with source `timer` (internal publish) no earlier than `after_ms`; `replace` restarts the delay from that moment. A timer repeats `timer.<name>`; `null` stops it. `pause()` records each delay's and timer's remaining time and clears the clock timeouts; `resume()` continues from the remaining time. A second `pause()` or `resume()` in a row changes nothing.
    - Create `src/held-queue.ts` from design § "src/held-queue.ts": a pure bounded FIFO of 32 Events per Object whose `push` returns the dropped oldest Event and whose `drainAll` returns the held Events in arrival order.
    - _Requirements: 11.1, 97.2, 97.4, 97.6, 97.7, 98.3, 98.4, 98.13_
  - [ ] 20.14 Write unit and property tests for the Scheduler
    - Create `test/scheduler.test.ts` with a fake clock and the design cases: `after` delivered at 600 ms with `{ entry_ref, original }`; `replace` at 300 ms fires at 900 ms; a 1000 ms timer ticks at 1000 and 2000; `setTimer(null)` stops it; pause at 200 of 600, wait 5000, resume fires 400 ms after resume; `cancelObject` delivers nothing.
    - Create `test/scheduler.property.test.ts` for **Property 43: the Scheduler preserves remaining time across pause and resume**.
    - **Property 43: the Scheduler preserves remaining time across pause and resume**
    - **Validates: Requirements 97.2, 97.6, 97.7, 98.4, 85.10**
  - [ ] 20.15 Write property tests for the held queue
    - Create `test/held-queue.property.test.ts`. Unit case: 33 pushes drop the first Event. Property: for any push sequence, the drained sequence equals the last `min(n, 32)` Events in arrival order and the drop count equals `max(0, n − 32)`.
    - **Property 42: held Events keep the newest 32 in arrival order**
    - **Validates: Requirements 97.4, 97.6**
  - [ ] 20.16 Implement the Utterance tracker
    - Create `src/utterance-tracker.ts` from design § "src/utterance-tracker.ts": a pure state machine over `create`, `started`, `ended(reason)`, and `removeObject`, with a publish callback. `started` publishes `speech_start` only on its first call; `ended` publishes `speech_end` only after a start and only once; an Utterance that never started publishes nothing; removing an Object ends its open Utterance with `stopped`.
    - _Requirements: 38.8, 38.9, 38.10, 39.8_
  - [ ] 20.17 Write property tests for the Utterance tracker
    - Create `test/utterance-tracker.property.test.ts`. Unit cases: an Utterance that never started ends with no message; a text-only Utterance ends with reason `text_only`.
    - **Property 39: one speech_end per speech_start.** For random interleavings of creation, sentence starts, normal ends, stops, failures, text-only display, and Object removals, each `speech_start` is followed by exactly one `speech_end` with the same `utterance_id`, no `speech_end` lacks an earlier start, and no Utterance stays open for a removed Object.
    - **Validates: Requirements 38.8, 38.9, 38.10, 39.8**
  - [ ] 20.18 Implement In_Memory_Object helpers
    - Create `src/in-memory.ts` from design § "src/in-memory.ts": `checkFileKey(key)` (non-empty, at most 256 characters, no leading `/`, no drive or URL scheme prefix, no backslash, no `..`, `.`, or empty segment) and `prepareInMemory(files, { id, nextId })`.
    - `prepareInMemory` parses `object.yaml` and `manifest.json` with core, checks that every referenced file (model, sprite image, sounds, persona file, voice reference) is a key of `files`, rejects a total Blob size over 25 MB stating the size and the limit, computes Blob SHA-256 hashes for the stale check, creates object URLs, and returns `{ id, config, manifest, resolve, objectUrls, staleWarnings }`. It rejects once, listing every bad key, missing file, and core error. The id is the `id` option, else the yaml `id`, else `mem-<n>`. `revokeAll(urls)` revokes every created URL.
    - _Requirements: 95.1, 95.2, 95.3, 95.4, 95.6, 95.7, 95.8, 95.9, 95.10_
  - [ ] 20.19 Write unit and property tests for In_Memory_Objects
    - Create `test/in-memory.test.ts` (happy-dom, stub renderer, `fetch` spy) with the design cases: a fixture sprite Object (yaml, manifest, JSON, and PNG Blobs) loads as `mem-1` with zero `fetch` calls; a missing PNG rejects listing `missing file: model.png`; key `../x.png` rejects naming the key; key `a\b.png` rejects; a 26 MB Blob rejects stating the size and the limit; a changed PNG logs the stale-hash warning; `revokeAll` calls `URL.revokeObjectURL` once per created URL.
    - Create `test/in-memory.property.test.ts` for **Property 48: in-memory file keys are confined**.
    - **Property 48: in-memory file keys are confined**
    - **Validates: Requirements 95.6, 85.8**
  - [ ] 20.20 Add Reply_Hook, pause/resume, and in-memory Objects to the runtime
    - Modify `src/runtime.ts` as in design § "src/runtime.ts":
      - `onBeforeReply(fn | null)` stores the hook passed to the fast lane. `processEvent` still runs the Decider for claimed Events, and starts no reply, no fallback line, and no Tier 3 request when `replied !== "selected"`; `ask_ai` still starts.
      - `pause()`, `resume()`, and `isPaused()`: pause delivers `pause` to every Object, then freezes the Object (later Events go into its held queue, oldest dropped with `W_HELD_DROPPED` after 32), and calls `scheduler.pause()`, `arb.pause()`, and `stage.setFrozen(true)`. Resume calls `stage.setFrozen(false)`, `arb.resume()`, and `scheduler.resume()`, then requeues `resume` followed by the held Events in arrival order. Both are idempotent and publish `{ state, reason }` on `lifecycle`.
      - `pauseOnHidden` (default `true`): on `visibilitychange` hidden, pause with reason `hidden`; on visible, resume only when the pause reason was `hidden`.
      - `addObjectFromFiles(files, { id })` uses `prepareInMemory` and the same `finishAdd` path as `addObject`; a loaded id rejects naming the id.
      - `removeObject` also calls `scheduler.cancelObject`, `arb.stopObject` (ending the Utterance with `stopped`), and `revokeAll`.
    - _Requirements: 29.11, 29.12, 29.13, 30.6, 39.8, 95.1, 95.2, 95.5, 95.10, 95.11, 97.1, 97.2, 97.4, 97.6, 97.7, 97.8, 97.9, 97.10_
  - [ ] 20.21 Write runtime tests for claim, pause/resume, and removal
    - Extend `test/runtime.test.ts` (happy-dom, mock renderer, fake clock) with the design `runtime` cases: pause delivers `pause` then holds later Events; three Events sent while paused run after `resume` in order; pausing twice publishes one `lifecycle` message; `visibilitychange` hidden then visible pauses and resumes with reason `hidden`; an app pause survives hidden then visible; a procedural `lunge` paused mid-way keeps its elapsed time across 2 s (the stub Stage stops calling `update(dt)` while frozen); slow-lane chunks received while paused are spoken after resume; `removeObject` with a pending delay and open speech delivers no `after` and publishes `speech_end` `stopped`; a failing `addObject` rejects listing the errors while other Objects run.
    - Add: `on.text { claim: true }` produces no reply, no fallback line, and no Tier 3 request, but the bark plays; a Reply_Hook returning `"handled"` gives the same result; `addObjectFromFiles` for an In_Memory_Object receives fan-out Events and appears in `listObjects()`.
    - _Requirements: 29.11, 29.12, 30.6, 39.3, 39.8, 85.10, 95.11, 97.2, 97.4, 97.5, 97.6, 97.7, 97.8, 97.9_
  - [ ] 20.22 Write property tests for the Reply_Hook
    - Create `test/reply-hook.property.test.ts`. For any hook behavior (returning any JSON value or throwing any value), `callReplyHook` returns `"handled"` exactly when the hook returned `"handled"`, and publishes one `error` message exactly when the hook threw or returned something other than `"continue"` or `"handled"`.
    - **Property 41: Reply_Hook results normalize to continue or handled**
    - **Validates: Requirements 29.12, 29.13**
  - [ ] 20.23 Implement the pure Stage geometry and presentation helpers
    - Create `src/ui/stage-geometry.ts` (`defaultSlots`, `slotRect`, `toPixels`, `toNormalized`, `containScale`) and `src/ui/stage-presentation.ts` (`candleIntensity`, `buildLights`, `applyFog`, `applyBackground`, `frameSphere`, `easeInOutCubic`) from the design. `<inob-stage>` uses them in task 35.1.
    - _Requirements: 91.1, 91.2, 91.3, 91.4, 91.5, 91.6, 91.7, 92.3, 92.5, 92.6_
  - [ ] 20.24 Write unit and property tests for the Stage helpers
    - Create `test/stage-geometry.property.test.ts`. Unit cases: `defaultSlots(4)` gives widths of 0.25; `containScale` fits a box into a slot with a 5% margin.
    - **Property 36: Stage coordinate round trip.** For Stage sizes of at least 1×1 and any point in Normalized_Stage_Coordinates, `toNormalized(toPixels(p))` equals `p` within 1e-9.
    - Create `test/stage-presentation.test.ts`: `candleIntensity` with reduced motion is a constant 1.2; without it the value varies and stays at or above 0.9; `applyFog("dense")` sets a `FogExp2` with density 0.09 and `"none"` sets `null`; `buildLights` returns groups named `inob-lights-studio`, `inob-lights-candle` (with a flicker light), and `inob-lights-moonlight`; `applyBackground("transparent")` sets clear alpha 0.
    - **Validates: Requirements 92.5, 92.6, 84.13, 91.2, 91.3, 91.4, 91.5**
  - [ ] 20.25 Add `RuntimeOptions.transports` (app-design follow-up F1)
    - In `src/transports.ts`, add design § "src/transports.ts": `TtsContext`, `TtsFactory` (`(voice, { objectId, kokoroEnabled, hosted }) => TtsChain`), and `RuntimeTransports { llm?: LlmTransport; tts?: TtsFactory; stt?: SttAdapter; vad?: VadAdapter }`. `SttAdapter`, `VadAdapter`, and `TtsChain` are type-only imports from `@inob/adapters/stt` and `@inob/adapters/tts`; declare them in those modules now (interfaces only) if tasks 22.1 and 23.3 have not run yet.
    - In `src/runtime.ts`, add `transports?: RuntimeTransports` to `RuntimeOptions` and resolve it as in design § "src/runtime.ts": `const llm = opts.transports?.llm ?? streamLlm`, `const tts = opts.transports?.tts ?? <buildVoiceChain wrapper>`, and lazy `stt`/`vad` getters on the Runtime (`opts.transports?.stt ?? new WebSpeechStt()`, `opts.transports?.vad ?? new SileroVad()`, created on first read). Pass `llm` to every `runSlowLane` call (new last parameter, default `streamLlm`), build one Voice_Chain per Object through `ttsFor`, and delete it in `removeObject`. The factory context's `kokoroEnabled` is `false` until task 34.5 reads it from `getSettingsStore()`.
    - Until tasks 22.1, 23.3, and 30.1 build the real defaults, use placeholders: the `llm` placeholder yields one `{ kind: "error", error: "E_NO_TRANSPORT" }` chunk (so the fallback line plays), the `tts` placeholder returns an empty chain (text only), and the `stt`/`vad` placeholders reject `start()` with `E_NO_TRANSPORT`. Existing runtime tests keep working.
    - `RuntimeTransports` has exactly the four public fields. The task 20.2 test seams (`AudioSink`, `DeciderProvider`) live on a non-exported `InternalTransports extends RuntimeTransports` that tests pass with a cast; `SpeechOutput` is replaced by the `tts` factory. Task 20.7 re-exports `transports.ts`, so `RuntimeTransports`, `LlmTransport`, `TtsFactory`, and `TtsContext` become public; do not edit `src/index.ts` here.
    - _Requirements: 39.9, 39.10, 39.11_
  - [ ] 20.26 Write unit tests for injected transports
    - Create `test/runtime-transports.test.ts` (happy-dom, stub Stage, mocked `fetch`) with the design `transports` + `runtime` cases that need no defaults: an injected `llm` is called once with `(proxyUrl, body, signal)` for a tier-3 text and `fetch` is never called; an injected `tts` factory is called once per Object with `(voice, { objectId, kokoroEnabled, hosted })`; `runtime.stt` and `runtime.vad` return the injected mocks; removing and re-adding an id calls the factory again. Task 30.2 adds the default-transport cases.
    - _Requirements: 39.9, 39.10_

- [ ] 21. Checkpoint: Phase 3 gate
  - Run `npm run build`, `npm test`, `npm run check:boundaries`, and `npm run validate:assets`. All must exit 0.
  - Confirm that Properties 25, 36, 39, 41, 42, 43, 47, and 48 pass, and that `glb-renderer.test.ts`, `sprite-renderer.test.ts`, `part-tray.test.ts`, `scheduler.test.ts`, `runtime.test.ts`, `runtime-transports.test.ts`, `in-memory.test.ts`, and `stage-presentation.test.ts` pass.
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 22. [Phase 4: Voice, STT, vision] Speech-to-text and VAD
  - [ ] 22.1 Implement the STT adapters and VAD
    - Create `skeleton/packages/inob-adapters/src/stt/stt-adapter.ts` (the interface from design § "./stt") and `webspeech-stt.ts`, which wraps `SpeechRecognition`/`webkitSpeechRecognition` with partial and final transcripts and exports `isWebSpeechSttSupported()`.
    - Create `whisper-stt.ts`, an opt-in `@huggingface/transformers` ASR pipeline in a worker (`whisper-worker.ts`) that takes only the VAD audio segment. Load it lazily with dynamic `import()`.
    - Create `vad.ts`, which wraps `@ricky0123/vad-web` `MicVAD` with `speechStart` and `speechEnd` (with audio). Create it only when the app calls `start()`.
    - Load runtime files only through `assetUrl` from task 19.11: VAD `baseAssetPath: assetUrl("vad.worklet")` and `onnxWASMBasePath: assetUrl("ort.wasm")`; Whisper model files from `assetUrl("whisper.tiny-en")`, fetched only after the user enables Whisper.
    - Create `src/stt/index.ts`.
    - _Requirements: 45.1, 45.2, 45.3, 45.5, 45.7, 93.7, 93.8_
  - [ ] 22.2 Write unit tests for the STT adapters
    - Create `test/webspeech-stt.test.ts` with a fake `SpeechRecognition` global: partial and final callbacks fire; `isWebSpeechSttSupported()` is false without the global; `start()` before any user call never touches `getUserMedia` (spy on it).
    - _Requirements: 45.1, 45.6, 45.7_

- [ ] 23. [Phase 4: Voice, STT, vision] Text-to-speech chain
  - [ ] 23.1 Implement the TTS interface, voice presets, and Web Speech TTS
    - Create `src/tts/tts-adapter.ts` and `voice-presets.ts` exactly as in the design. `TtsAdapter` has the optional `pause()`/`resume()` methods and `SpeakOptions` has `onAllFailed` (gap closure). Web Speech implements `pause`/`resume` with `speechSynthesis.pause()`/`resume()`.
    - Create `webspeech-tts.ts`. It picks a voice with `rankVoice` (by language, then by `name_hint` plus the preset hints), falls back to the browser default voice, applies the `fallback` pitch and rate or the preset defaults, emits boundary events, and gives `onAudioNode(null)`.
    - _Requirements: 46.1, 47.1, 47.2, 47.3, 47.4_
  - [ ] 23.2 Implement the Kokoro, cloud, and local TTS plugins
    - Create `kokoro-tts.ts`: `kokoro-js` in a worker, loaded lazily and only after `enable()` is called. Use the browser cache. Take the voice from `kokoro_voice`, or map it from the preset. Model, voice, and ONNX WASM URLs come only from `assetUrl("kokoro.model")`, `assetUrl("kokoro.voices")`, and `assetUrl("ort.wasm")` (93.7, 93.8).
    - Create `elevenlabs-tts.ts` and `openai-tts.ts` over an injected `ProxyTtsTransport` (`(body) => Promise<ArrayBuffer>`, **fix 1**). Play the audio through Web Audio and expose the audio node.
    - Create `gpt-sovits-tts.ts` (includes the `voice/ref.wav` path and the `ref.txt` text) and `alltalk-tts.ts`. Both call the Dev_Proxy local-TTS route through the injected transport, and both report `isAvailable() === false` when the runtime is hosted.
    - _Requirements: 48.1, 48.2, 48.4, 48.5, 49.1, 49.2, 49.3, 49.4_
  - [ ] 23.3 Implement `voice-chain.ts` and `tts/index.ts`
    - `buildVoiceChain(voiceCfg, { kokoroEnabled, hosted, transports })` orders the chain as: the configured provider, then Kokoro (when enabled), then Web Speech. When `voice` is omitted, it uses Web Speech with preset `man` and `en-US`. With `voice: none`, the chain is empty.
    - `speakSentence` tries the next adapter on failure or when no audio starts within 3000 ms. If every adapter fails, it calls `onAllFailed` and resolves `{ displayOnly: true }`.
    - The chain provides `pause()` and `resume()`: it pauses the active adapter when that adapter has `pause`, and otherwise stops the current sentence on `pause()` and replays it from its start on `resume()`.
    - Only Speech_Text reaches the adapters.
    - Create `src/tts/index.ts`.
    - _Requirements: 7.2, 7.3, 46.2, 46.3, 46.4, 46.5, 97.2, 97.3_
  - [ ] 23.4 Write unit tests for the voice presets and Web Speech TTS
    - Create `test/voice-presets.test.ts` with the design cases: rank by language, then hints (en with the `old` preset gives the senior/male voice index); no language match gives -1. Add: all six presets are defined with pitch, rate, and hints.
    - Create `test/webspeech-tts.test.ts` with a fake `speechSynthesis`: pitch and rate overrides are applied; the default voice is used when no voice matches.
    - _Requirements: 47.1, 47.2, 47.3, 47.4_
  - [ ] 23.5 Write unit tests for the voice chain and TTS plugins
    - Create `test/voice-chain.test.ts` with fake timers: the order of the chain; a 3000 ms stall moves to the next adapter; all failing gives `displayOnly` and calls `onAllFailed`; `voice: none` gives an empty chain; an omitted voice gives Web Speech `man` `en-US`; hosted mode skips gpt-sovits and alltalk; `pause()` calls the adapter's `pause`; an adapter without `pause` is stopped and the sentence is spoken again from its start on `resume()`.
    - Create `test/tts-plugins.test.ts`: the ElevenLabs body sent to the transport has `provider`, `key` (the Key_Name), and `text`; Kokoro does not import or download before `enable()`; the gpt-sovits request includes the reference path and text.
    - Add: Kokoro reads its URLs only from `assetUrl` (configure a fake asset config and assert the worker receives those URLs).
    - _Requirements: 46.2, 46.3, 46.4, 46.5, 48.2, 49.1, 49.3, 49.4, 93.7, 97.3_

- [ ] 24. [Phase 4: Voice, STT, vision] Lip sync and arbiter wiring
  - [ ] 24.1 Implement `lip-sync.ts` and connect the arbiter to the voice chain
    - Create `skeleton/packages/inob-runtime/src/lip-sync.ts` with:
      - `mouthFrame(rms, bands, mouth, prevWeight, dtMs)`, a pure function over the Manifest `mouth: ManifestMouth[]` entries. It smooths over about 60 ms. It spreads the weight over `aa`, `ih`, and `ou` using a low/mid/high band split when all three are present, and drives `aa` alone otherwise. The renderer's `setMouth(shape, w)` maps each shape to VRM expressions or to the GLB morphs on the listed meshes (42.7).
      - `boundaryPattern(tMs)` for Web Speech boundary events.
      - `startLipSync`/`stop`, which use an analyser node and `requestAnimationFrame`, and return the mouth to 0 within 150 ms.
      - For sprites, call `setMouth`.
    - Modify `speech-arbiter.ts` and `runtime.ts` to use `buildVoiceChain` per object as the `SpeechOutput`. A `displayOnly` result shows the subtitle for the full duration and ends the Utterance with `text_only` (or `failed` when an adapter error caused it).
    - Connect `arb.pause()`/`arb.resume()` to the active chain's `pause()`/`resume()`, and hold queued sentences while paused.
    - _Requirements: 38.9, 42.7, 46.4, 50.1, 50.2, 50.3, 50.4, 50.5, 50.6, 75.3, 97.2, 97.3_
  - [ ] 24.2 Write unit tests for lip sync and arbiter pausing
    - Create `test/lip-sync.test.ts`: the weight is in `[0,1]`; the three-shape split sums to the weight; with only `aa`, only `aa` is driven; a GLB mouth entry with two meshes calls `setMouth("aa", w)` once per frame; the weight decays to 0 within 150 ms after the end; the boundary pattern opens and then closes.
    - Extend `test/speech-arbiter.test.ts`: `pause()` pauses the chain and holds the next sentence until `resume()`; with a mock adapter that has no `pause`, the sentence restarts from its start on `resume()`; all adapters failing gives `speech_end` with `text_only` or `failed`.
    - _Requirements: 38.9, 42.7, 50.1, 50.2, 50.3, 50.4, 50.5, 97.2, 97.3_

- [ ] 25. [Phase 4: Voice, STT, vision] Vision, gestures, pointer fallback, input wiring
  - [ ] 25.1 Implement the vision adapters
    - Create the following under `src/vision/`:
      - `vision-adapter.ts` with the gap-closure types `Landmark`, `HandObservation`, `HandFrame`, and `VisionStartOptions { fps, gate }`, as in design § "./vision".
      - `landmark-map.ts` (pure `mapLandmark`, `mapHandFrame`): maps video-normalized landmarks to Normalized_Stage_Coordinates for a cover-fit preview, and mirrors x as `1 - x` when `mirror` is true.
      - `pose-tracker.ts` (pure `classifyPose`, `stepPose`, `emptyHandPose`): `point`, `pinch`, and `open_palm` with the start (100 ms), hold (every 200 ms), and end (absent 150 ms or hand lost) phases; a pose change ends the old pose before the new one starts; at most one active pose per hand.
      - `gesture-detector.ts`: the windowed detector from the design (`detectGestures`, `initDetector`, `DEFAULT_DETECTOR`), which replaces the old two-frame speed check. A `swipe` has `phase: "once"`, speed in Stage widths per second over at least 80 ms, a 150 ms cooldown per hand, and `x0, y0` plus a `path` of at most 32 points starting at `(x0, y0)`.
      - `mediapipe-hands.ts`, using `@mediapipe/tasks-vision` `HandLandmarker` in `VIDEO` mode locally (loaded lazily), with WASM and model URLs only from `assetUrl("vision.wasm-dir")` and `assetUrl("vision.hand-landmarker")`. It runs at most `fps` times per second and only while `gate()` is true. A load failure throws an error carrying `assetId`.
      - `pointer-fallback.ts` from design § "src/vision/pointer-fallback.ts": mouse drags and touch swipes become gestures with `hand: "pointer"` and `input` `mouse` or `touch`; arrow keys and the space bar (downward swipe) become swipes with `input: "keyboard"` that start at the Keyboard_Anchor with `x0, y0` and a straight `path` of 0.2 Stage widths in the key's direction. `setKeyboardAnchor(x, y)` takes Normalized_Stage_Coordinates (default center) and keeps the previous anchor with a warning for values outside `[0, 1]` or not finite. Every position, `dx`, `dy`, and `path` point is in Normalized_Stage_Coordinates. It stays enabled while the camera runs.
      - `src/vision/index.ts`.
    - Do not create `camera-frame.ts` or any function that captures camera frames for sending (fix 8).
    - _Requirements: 51.1, 51.2, 51.3, 51.4, 51.5, 51.6, 52.1, 52.2, 52.4, 52.5, 52.6, 52.7, 52.8, 62.3, 93.7, 94.4, 94.5, 94.6, 94.7, 94.8, 94.9, 94.10, 94.12, 94.16_
  - [ ] 25.2 Write unit and property tests for the gesture detector
    - Create `test/fixtures/hands/{one-swipe,non-swipe,two-in-cooldown}.json` (recorded or synthetic HandFrame sequences in Normalized_Stage_Coordinates) and `test/gesture-detector.test.ts`: one swipe gives 1 swipe with `phase: "once"`; a slow move gives 0; two fast moves less than 150 ms apart give 1.
    - Create `test/gesture-detector.property.test.ts` for **Property 26: gesture detector respects cooldown and is deterministic**. Replaying a HandFrame sequence through `detectGestures` gives the same gestures. No two swipes from the same hand are less than `cooldownMs` apart.
    - **Property 26: gesture detector respects cooldown and is deterministic**
    - **Validates: Requirements 51.4, 51.5, 51.6, 85.5**
  - [ ] 25.3 Write unit tests for the pointer fallback
    - Create `test/pointer-fallback.test.ts` (happy-dom): a fast mouse drag gives a swipe with `hand: "pointer"` and `input: "mouse"`; a touch swipe (`pointerType: "touch"`) gives `input: "touch"`; a slow drag gives no swipe; `ArrowLeft` gives a left swipe at the stage center; with the anchor at (0.3, 0.5), `ArrowRight` gives `x0 = 0.3` and a path ending at x = 0.5; the space bar gives a swipe with `dy > 0`; `setKeyboardAnchor(1.2, 0.5)` keeps the previous anchor and warns; positions are in `[0, 1]`.
    - _Requirements: 52.1, 52.2, 52.5, 52.6, 52.7, 52.8_
  - [ ] 25.4 Implement the runtime input wiring
    - Create `skeleton/packages/inob-runtime/src/inputs.ts` with these functions:
      - `connectMic(runtime, stt = runtime.stt, vad = runtime.vad)`, so an injected `transports.stt`/`transports.vad` is used (39.10). Call it only from a user click. On VAD `speechEnd`, finalize and send `voice {text}` within 300 ms. On VAD `speechStart` while an object speaks, call `arbiter.bargeIn()`.
      - `connectCamera(runtime, opts)`. Call it only from a user click. It calls `runtime.camera.start(opts)` (task 25.9). If permission is denied or there is no camera, enable the pointer fallback and report "No camera found. Use your mouse or keyboard."
      - `connectPointer(runtime, stageEl)`. It creates the Pointer_Fallback and publishes its gestures on the `gesture` channel, like the Camera_Pipeline.
    - Export the device-active state for the UI indicator. Export these from `src/index.ts`. Look requests go through `runtime.look` (task 25.13); `inputs.ts` has no image or frame code.
    - _Requirements: 37.5, 45.4, 45.7, 52.3, 52.4, 62.1, 62.2, 62.3, 62.4, 39.10_
  - [ ] 25.5 Write unit tests for the input wiring
    - Create `test/inputs.test.ts` with fake STT, VAD, and a fake `runtime.camera`: `speechEnd` sends `voice` within 300 ms (fake timers); `speechStart` during speech calls `bargeIn`; a camera denial enables the pointer fallback and sets the message; pointer gestures appear on the `gesture` channel with their `input` field; no `getUserMedia` call happens before a connect call.
    - _Requirements: 45.4, 52.3, 52.4, 52.5, 62.1_
  - [ ] 25.6 Write property tests for the landmark mapping
    - Create `test/landmark-map.property.test.ts`. Unit cases: a 16:9 video on a 4:3 Stage maps the video center to (0.5, 0.5); mirroring maps x = 0.2 to 0.8.
    - **Property 37: landmark mapping is pure and mirror-symmetric**
    - **Validates: Requirements 94.4, 94.16**
  - [ ] 25.7 Write property and recorded-sequence tests for poses and camera emission
    - Create `test/pose-tracker.property.test.ts` for **Property 38: pose and swipe emission rules**: for HandFrame sequences with increasing timestamps, `start` only after `poseStartMs` of consecutive frames, `hold` at least `poseHoldMs` apart, exactly one `end` per `start`, at most one active pose per hand, and every swipe with `phase: "once"`, a 1–32 point `path` starting at `(x0, y0)`, and the cooldown.
    - Create `test/fixtures/hands/{point,pinch-hold,open-palm-end,pose-change,lost-hand,mirror}.json` and `test/camera-emission.test.ts` with the design cases: `point` starts once at or after 100 ms; a 700 ms pinch gives a start and 3 holds; `open_palm` ends once after 150 ms absent; point→pinch ends `point` before starting `pinch`; a lost hand ends at once; mirrored and unmirrored runs of the same frames give mirrored x and the same kinds; a 300 ms fast swipe has `path[0] = (x0, y0)` and at most 32 points.
    - **Property 38: pose and swipe emission rules**
    - **Validates: Requirements 94.5, 94.6, 94.7, 94.8, 94.9, 94.10, 51.5, 85.6**
  - [ ] 25.8 Write property tests for keyboard swipes
    - Create `test/pointer-fallback.property.test.ts`. For random `setKeyboardAnchor` call sequences (finite, non-finite, and out-of-range) and random arrow keys and space, the anchor equals the last valid call (default center), and each keyboard swipe has `x0, y0` at the anchor, a straight 0.2-width `path` in the key's direction, and `input: "keyboard"`.
    - **Property 46: keyboard swipes start at a valid anchor**
    - **Validates: Requirements 52.2, 52.5, 52.6, 52.7, 52.8**
  - [ ] 25.9 Implement the Camera_Pipeline
    - Create `skeleton/packages/inob-runtime/src/camera-pipeline.ts` from design § "src/camera-pipeline.ts" and expose it as `runtime.camera` in `runtime.ts`, with `start({ mirror?, fps? })`, `stop()`, `isActive()`, `configure(thresholds)`, and `getPreviewElement()`.
    - `start` calls `getUserMedia` only inside itself (apps call it from a click), starts `MediaPipeHands` with `gate: () => !paused && !document.hidden`, maps each frame with `mapHandFrame`, publishes one HandFrame per processed frame on `hand_frame`, runs `detectGestures`, and publishes each gesture only on the `gesture` channel with `input: "camera"`, `phase`, and `ts`.
    - On a hand-model or WASM load failure, publish `E_CAMERA_ASSET` naming the asset id on `error`, stop the camera, keep the Pointer_Fallback enabled, and show "Camera play is unavailable. Use your mouse or keyboard."
    - `stop()` stops every track within 500 ms and turns off the camera indicator. No HandFrame or video frame is passed to any network module.
    - _Requirements: 62.1, 62.2, 62.3, 94.1, 94.2, 94.3, 94.5, 94.11, 94.12, 94.13, 94.14, 94.15_
  - [ ] 25.10 Write unit tests for the Camera_Pipeline
    - Create `test/camera-pipeline.test.ts` with a mocked `getUserMedia` and a mock vision adapter that replays recorded observations: 10 frames publish 10 `hand_frame` messages; a swipe appears as one `gesture` message and in no Object queue; `payload.input === "camera"`; while paused zero HandFrames are published; a vision start rejected with `assetId` publishes an error naming the id, stops the camera, and shows the message; after `stop()` every track has `readyState === "ended"`; a `fetch` spy sees zero calls during the run.
    - _Requirements: 62.3, 94.2, 94.3, 94.5, 94.11, 94.13, 94.14, 94.15_
  - [ ] 25.11 Implement the `./look` User_Image adapter
    - Create `skeleton/packages/inob-adapters/src/look/user-image.ts` and `src/look/index.ts` (the `./look` export) from design § "./look": `userImageFromFile(file | blob)`, `userImageFromCanvas(canvas, submitEvent)` (requires a trusted submit event), `assertUserImage(value)`, `prepareUserImage(img)`, and `CameraInputError`.
    - `assertUserImage` accepts only branded User_Images and throws `CameraInputError` ("camera input never leaves the browser") for a `MediaStream`, `HTMLVideoElement`, `VideoFrame`, HandFrame, or unbranded Blob. `prepareUserImage` re-encodes through a canvas to JPEG at most 768 px wide, which removes EXIF and location data.
    - The module imports nothing from `src/vision/` and does not reference `getUserMedia` (boundary rule from task 1.3).
    - _Requirements: 53.1, 53.2, 53.5, 62.3_
  - [ ] 25.12 Write unit tests for User_Images
    - Create `test/user-image.test.ts` with the design cases: `new MediaStream()`, an `HTMLVideoElement`, a `VideoFrame` stub, and a HandFrame `{ ts, hands: [] }` each throw `CameraInputError`; a raw unbranded Blob throws; a canvas with a synthetic (untrusted) event throws; a fixture JPEG with GPS EXIF comes out with no `Exif`/APP1 marker and width ≤ 768; a 4000 px image comes out 768 px wide.
    - _Requirements: 53.1, 53.2, 53.5, 85.9_
  - [ ] 25.13 Implement `runtime.look`
    - Create `skeleton/packages/inob-runtime/src/look.ts` from design § "src/look.ts" and add `look(objectId, image, prompt?)` to the runtime. `RuntimeOptions.look` is `{ enabled, askConsent? }`; until task 35.12 sets the default, tests pass `askConsent`.
    - With the plugin not enabled, reject and send zero image bytes. Reject with an error naming `gemini` when the Brain has no Gemini entry. Call `assertUserImage`, ask consent for every image, and on cancel discard the image and send nothing. On confirm, call `prepareUserImage` and `runSlowLaneWithImage` (add it to `slow-lane.ts`): the `POST /llm` body gets `image: { mime: "image/jpeg", dataB64 }` and the Brain is filtered to its Gemini entries.
    - _Requirements: 53.1, 53.2, 53.3, 53.4, 53.6, 53.9, 53.10_
  - [ ] 25.14 Write unit tests for look requests
    - Create `test/look.test.ts` (happy-dom, fake `LlmTransport`, injected `askConsent`): a disabled plugin rejects with zero transport calls; an OpenAI-only Brain rejects naming `gemini`; a cancelled consent sends zero transport calls; a confirmed consent sends one request with `image.mime` `image/jpeg`; two looks ask consent twice; a `MediaStream` input rejects before any consent is asked.
    - _Requirements: 53.2, 53.3, 53.4, 53.6, 53.9, 53.10, 85.9_
  - [ ] 25.15 Implement `createSegmenter()` in `@inob/adapters/vision`
    - Create `skeleton/packages/inob-adapters/src/vision/segmenter.ts` from design § "src/vision/segmenter.ts" and export `createSegmenter`, `toMask`, and the types `Segmenter`, `SegmentMask`, `SegmentOptions`, and `SegmentImage` from `src/vision/index.ts`.
    - `createSegmenter()` wraps the `@mediapipe/tasks-vision` `InteractiveSegmenter` with WASM from `assetUrl("segmenter.wasm-dir")`, model `assetUrl("segmenter.magic-touch")` (task 19.13), and `outputConfidenceMasks: true`. A load failure throws an error carrying `assetId`.
    - `segment(image, { keypoint?, threshold? })` defaults the keypoint to the image center `{ x: 0.5, y: 0.5 }`, rejects a keypoint outside `[0, 1]` with a `RangeError`, calls `segment(image, { keypoint }, callback)`, copies the confidence mask inside the callback, and resolves to `{ width, height, mask: Uint8Array }` (255 = selected object, 0 = background). `close()` is idempotent, and later `segment` calls reject.
    - Everything runs in the browser: no network call other than the asset loads, and no camera access.
    - _Requirements: 51.7, 93.7, 93.12_
  - [ ] 25.16 Write unit tests for `createSegmenter()`
    - Create `test/segmenter.test.ts` with `vi.mock("@mediapipe/tasks-vision")` and configured assets, using the design `vision/segmenter` cases: `forVisionTasks` gets `assetUrl("segmenter.wasm-dir")` and `modelAssetPath` is `assetUrl("segmenter.magic-touch")`; `segment(img)` passes `{ keypoint: { x: 0.5, y: 0.5 } }`; a custom keypoint is passed through; a mocked 4×2 confidence mask gives `{ width: 4, height: 2 }` and a 255/0 `Uint8Array`; keypoint `{ x: 1.5 }` throws `RangeError` without calling the mock; a callback without masks rejects; `close()` twice calls the mock `close` once and a later `segment` rejects; a rejected `createFromOptions` gives an error with `assetId`; a `fetch` spy sees zero calls.
    - _Requirements: 51.7, 93.12_
  - [ ] 25.17 Make `runtime.look` resolve to the validated reply
    - Add the `LookTag` and `LookReply` types to `src/look.ts` and create `src/look-reply.ts` (pure `collectLookReply(chunks, config, manifest, menu)`) from design § "src/look.ts". It runs the same `StreamTagParser`, `validateStream`, and `sanitize` as chat replies.
    - Change `runSlowLaneWithImage` in `slow-lane.ts` to record every text delta while it plays the reply as before, and to return `collectLookReply(...)` when the stream ends, or `{ displayText: line, speechText: line, tags: [] }` with the fallback line it played.
    - Change `lookAt` and `Runtime.look(objectId, image, prompt?)` to return `Promise<LookReply | null>`: the validated reply on completion, `null` when consent is cancelled. Export `LookReply` and `LookTag` from `src/index.ts`.
    - _Requirements: 53.11, 53.12_
  - [ ] 25.18 Write unit tests for the look reply
    - Extend `test/look.test.ts` with the design cases: a mock stream `"Nice drawing! [action:Taunt][event:fled][event:bogus]"` with `ai.events: [fled]` plays the reply and resolves to `displayText` and `speechText` "Nice drawing!" and `tags` `[{ type: "action", value: "Taunt" }, { type: "event", value: "fled" }]`; a cancelled consent resolves to `null`; a stream timeout resolves to the fallback line with empty `tags`.
    - _Requirements: 53.11, 53.12_
  - [ ] 25.19 Write property tests for look reply tags
    - Create `test/look-reply.property.test.ts`. Generate object configs with random `ai.events`, manifests, Menus, and reply texts with random `[action:…]`, `[face:…]`, `[part:…]`, and `[event:…]` tags (including names outside the Menu, the manifest, and `ai.events`), split at random chunk boundaries. Check that `collectLookReply` returns only Menu `action`/`face`/`part` values (every action a manifest action) and `event` values in `ai.events`, that its `tags` equal the non-text items of `validateStream` over the same text, and that `displayText`/`speechText` equal `sanitize` of the validated text.
    - **Property 49: look reply tags pass the chat allow-list**
    - **Validates: Requirements 53.11, 53.12**

- [ ] 26. Checkpoint: Phase 4 gate
  - Run `npm run build`, `npm test`, `npm run check:boundaries`, and `npm run validate:assets`. All must exit 0. Confirm that Properties 25, 26, 37, 38, 46, and 49 pass, and that `camera-emission.test.ts`, `camera-pipeline.test.ts`, `pointer-fallback.test.ts`, `segmenter.test.ts`, `user-image.test.ts`, `look.test.ts`, and `look-reply.property.test.ts` pass. `check:boundaries` must report no `./look` camera import.
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 27. [Phase 5: Proxy and deploy] LLM provider clients
  - [ ] 27.1 Implement the provider clients in `@inob/adapters/llm`
    - Create the following under `skeleton/packages/inob-adapters/src/llm/`:
      - `errors.ts`, `provider-client.ts`, `sse-parse.ts` (from the design, extended to return `{ event, data }` pairs and to ignore `:` comment lines), and `openai-client.ts` (from the design).
      - `anthropic-client.ts`: `/v1/messages`, the `anthropic-version` header, `content_block_delta`, and the system message moved to the top-level `system` field.
      - `gemini-client.ts`: `:streamGenerateContent?alt=sse`, `candidates[0].content.parts[0].text`, the system message as `systemInstruction`, and an optional `image` on the last user message sent as `parts: [{ text }, { inlineData: { mimeType: "image/jpeg", data } }]`.
      - `index.ts`.
    - All three clients map HTTP 429 or a quota error body to `rate_limit`, and HTTP 5xx, network errors, or malformed SSE to `provider_error` with the status. They cancel the reader on abort. The OpenAI-compatible and Anthropic clients reject an `image` argument with `provider_error`.
    - These files must not use DOM globals; use only `fetch`, `TextDecoder`, and `ReadableStream`.
    - _Requirements: 2.9, 53.6, 53.9, 54.1, 54.2, 54.3, 54.4, 54.5, 54.6, 54.7_
  - [ ] 27.2 Write unit tests for the provider clients
    - Create `test/openai-client.test.ts` with the design cases (mocked `fetch`): 429 maps to `rate_limit`; 500 maps to `provider_error`; streamed deltas are yielded; abort stops the stream within 100 ms. Add: a quota body with status 200 or 403 maps to `rate_limit`.
    - Create `test/anthropic-client.test.ts` and `test/gemini-client.test.ts`: request shape (URL, headers, body); streamed text; error mapping; the Gemini `inlineData` image part with `mimeType: "image/jpeg"`; the OpenAI and Anthropic clients reject an image with `provider_error`.
    - _Requirements: 53.6, 53.9, 54.1, 54.3, 54.4, 54.5, 54.7, 83.3_
  - [ ] 27.3 Write unit and property tests for the SSE parser
    - Create `test/sse-parse.test.ts` with the design cases: `"data: a\n\n"` gives `["a"]`; a keep-alive line `":\n"` gives nothing. Add: CRLF line endings; an `event:` line paired with its data.
    - Create `test/sse-parse.property.test.ts` for **Property 27: SSE parser is chunk-split invariant**. Generate a random SSE stream from random events, encode it to bytes, split it into random byte chunks (decode with `TextDecoder` `stream: true`), and check that the same events come out.
    - **Property 27: SSE parser is chunk-split invariant**
    - **Validates: Requirements 54.6, 84.11**

- [ ] 28. [Phase 5: Proxy and deploy] Proxy server modules
  - [ ] 28.1 Implement the proxy support modules
    - Create the following under `skeleton/packages/inob-proxy/src/`:
      - `presets.ts`, `keys.ts`, `rate-limiter.ts`, and `schema.ts`, exactly as in design § "@inob/proxy". `schema.ts` uses strict zod schemas, so any URL field is rejected. The `/llm` body accepts an optional `image: { mime: "image/jpeg", dataB64 }` (design § "src/schema.ts").
      - `cors.ts`, with `originAllowed` and `corsHeaders` built from `INOB_CORS_ORIGINS`.
      - `env.ts`, a tiny `.env` reader that returns `{}` when the file is missing.
      - `log.ts`, a structured log of route, status, provider, duration, and the first 12 hex characters of the SHA-256 of the IP. It never logs message text, keys, or images.
    - _Requirements: 55.1, 55.2, 55.3, 55.4, 57.2, 57.4, 58.1, 58.2, 58.3, 58.4, 58.8, 59.2, 59.5, 60.3, 61.2_
  - [ ] 28.2 Implement `brain-chain.ts`
    - Implement design § "src/brain-chain.ts".
    - **Fix:** keep the cooldown map in a `BrainChain` instance (created once per handler) instead of module state, so tests are isolated.
    - Add an upstream `AbortSignal.timeout(30000)` combined with the request signal.
    - Emit the `meta` event only for the entry that is actually tried. Report skipped entries with reasons `key_not_allowed`, `key_missing`, `local_in_hosted`, or `cooldown` in a `meta.skipped` list.
    - A local preset in hosted mode is skipped. `base_url_env` is read only when the proxy is not hosted.
    - _Requirements: 55.3, 56.1, 56.2, 56.3, 56.4, 56.5, 56.6, 58.7, 60.4, 61.2, 61.3_
  - [ ] 28.3 Implement the routes and `handler.ts`
    - Create `src/routes/llm.ts`, `tts.ts`, `decide.ts`, and `health.ts`, and `src/handler.ts`, as in design § "src/handler.ts".
    - Apply the fixes:
      - The body limit is 64 KB, or 1.5 MB only when the parsed body has an image part. Check the raw size first, then reject an image larger than 1 MB.
      - Reject more than 24 messages or more than 16000 characters of total message text with 413.
      - `/llm` streams SSE events `meta`, `delta`, `error`, and `done`.
      - `/tts` rejects text longer than 600 characters, adds the provider key server-side, and returns the audio bytes. A local-TTS sub-route is available only when not hosted and reads `url_env`.
      - `/decide` forwards to `https://api.typesafe.ai/v1/systemone` with `JEV_API_KEY` over HTTP `fetch` and maps `yesno` to `choice` over `["yes","no"]`. Confirm the mapping against the `@typesafe-ai/sdk` docs and record the decision in the proxy README.
      - `/health` returns `{ ok, version, providers_configured }`, where `providers_configured` lists the preset names whose key is configured. It contains no values.
      - No response contains a key value or the upstream headers. Image data is held only in memory and never written to a log line.
      - An image larger than 1 MB gives 413. An image with a Brain that has no Gemini entry gives 400. With a Gemini entry, `routes/llm.ts` tries only the Gemini entries and forwards the image as the `inlineData` part of the user message.
    - _Requirements: 28.1, 28.2, 49.1, 49.5, 53.6, 53.7, 53.8, 53.9, 57.1, 57.2, 57.3, 57.4, 57.5, 57.6, 58.4, 58.5, 58.6, 58.8, 60.7_
  - [ ] 28.4 Write unit tests for keys, rate limiting, and presets
    - Create `test/keys.test.ts` (the design sample), `test/rate-limiter.test.ts` (21 requests in one minute give `rate_limit_ip`; over the daily cap gives `daily_cap`; the minute window resets with fake timers), and `test/presets.test.ts` (all 12 presets exist; the 5 local presets have `local: true` and localhost URLs).
    - _Requirements: 55.1, 55.2, 58.1, 58.2, 60.3, 60.4_
  - [ ] 28.5 Write unit tests for the brain chain
    - Create `test/brain-chain.test.ts` with mocked `fetch`. Design cases: entry 1 returns 429 and entry 2 succeeds, so entry 2 is used; all rate-limited gives `quota_exhausted`; an error after the first token is not retried.
    - Add: a mix of failures gives `all_failed`; a rate-limited entry is skipped for 60 s on the next request (fake timers); the `meta` event names the provider and model; skipped reasons are reported.
    - _Requirements: 56.1, 56.2, 56.3, 56.4, 56.5, 56.6_
  - [ ] 28.6 Write unit tests for the handler
    - Create `test/handler.test.ts` covering the full Requirement 85.2 list with mocked upstreams: success stream (meta, deltas, done); 429 then fallback; all rate-limited (`quota_exhausted`); invalid body (400); oversized body (413); bad origin (403); a disallowed Key_Name; a local preset rejected in hosted mode.
    - Also cover: health contains no key values (design sample); 25 messages give 413; `/tts` with 601 characters gives 400 or 413; a body with a `base_url` field gives 400; the log output contains no message text (spy on the logger); a response body never contains the fake key value.
    - Image cases from the design `handler` row: a 1.1 MB image gives 413; an OpenAI-only Brain with an image gives 400; a Gemini Brain forwards `inlineData.mimeType: "image/jpeg"` upstream; no log line contains any substring of the image base64.
    - _Requirements: 53.6, 53.7, 53.8, 53.9, 57.2, 57.5, 58.4, 58.5, 58.6, 58.8, 60.7, 61.2, 61.3, 85.2_

- [ ] 29. [Phase 5: Proxy and deploy] Proxy entry points and browser client
  - [ ] 29.1 Implement `lambda.ts`, `dev-server.ts`, and `client.ts`
    - Implement the three files as in the design.
    - Lambda: read keys from Secrets Manager when `INOB_SECRET_ARN` is set. Use a lazy `@aws-sdk/client-secrets-manager` import (add it as a dependency). Merge the secret into the env once per cold start.
    - Dev server: pass `hosted: false` and log "no keys configured" when the `.env` file is missing.
    - `client.ts`: fix the SSE handling to use `SseBuffer` across chunks, and implement `requestTts` and `requestDecide`. Use no Node built-ins.
    - Add the script `build:lambda` (esbuild bundles `src/lambda.ts` into `dist-lambda/lambda.mjs` with `--platform=node --target=node22`) and point the SAM `CodeUri` at it.
    - _Requirements: 2.8, 57.6, 57.7, 59.1, 59.2, 59.3, 59.5, 60.1, 64.2_
  - [ ] 29.2 Implement `scripts/dev.mjs`
    - Start the Dev_Proxy (`node skeleton/packages/inob-proxy/dist/dev-server.js`) and `npm run dev --workspace <project>` together. Forward their output and stop both on SIGINT.
    - Document in the proxy README the Vite `server.proxy` setting `/api` → `http://localhost:8787` (with the `/api` prefix rewritten away), which each project's `vite.config.ts` must include.
    - _Requirements: 59.4_
  - [ ] 29.3 Write unit tests for the client, dev server, and Lambda entry
    - Create `test/client.test.ts`: a mocked `fetch` SSE stream split mid-event gives the right `LlmChunk` sequence; HTTP 500 gives an `error` chunk.
    - Create `test/dev-server.test.ts`: start on an ephemeral port with no `.env`; `GET /health` returns 200 with no key values.
    - Create `test/lambda.test.ts`: stub the `awslambda` global and check that a streamed `/llm` response writes the chunks in order.
    - _Requirements: 57.6, 57.7, 59.1, 59.5, 64.2_

- [ ] 30. [Phase 5: Proxy and deploy] Connect the real proxy transports
  - [ ] 30.1 Use `@inob/proxy/client` as the default runtime transport
    - Modify `skeleton/packages/inob-runtime/src/runtime.ts` and `transports.ts`. The default `LlmTransport` is `streamLlm(proxyUrl, …)`. Cloud TTS adapters get `requestTts`. Replace the task 20.25 placeholders with the real defaults (`streamLlm`, the `buildVoiceChain` wrapper, `WebSpeechStt`, `SileroVad`); an injected `transports` field still wins (39.9–39.11).
    - The proxy URL comes from `import.meta.env.VITE_INOB_PUBLIC_PROXY_URL`, with `/api` as the default for dev.
    - Hosted mode is read from `VITE_INOB_PUBLIC_HOSTED`. It skips gpt-sovits and alltalk.
    - When `GET /health` fails at page load, set the bus "AI offline" status.
    - Only `VITE_INOB_PUBLIC_*` vars are read in client code.
    - _Requirements: 37.1, 49.4, 60.6, 65.2, 65.3, 39.9, 39.11_
  - [ ] 30.2 Write unit tests for the proxy wiring
    - Create `skeleton/packages/inob-runtime/test/runtime-proxy-wiring.test.ts` with mocked `fetch`: a tier-3 request posts to `${proxyUrl}/llm`; a failed health check sets the AI-offline status, and text still gets a tier-1 or tier-2 reply; a `quota_exhausted` error chunk pauses tier 3 for 60 s; a confirmed `runtime.look` posts one `${proxyUrl}/llm` body with the `image` field, and no other request carries image data.
    - Extend `test/runtime-transports.test.ts` with the default cases: with no `transports`, a tier-3 text posts once to `${proxyUrl}/llm`; an injected `tts` means the `buildVoiceChain` spy is never called; before any read of `runtime.stt`/`runtime.vad` neither `WebSpeechStt` nor `SileroVad` is constructed, the first read creates one instance each, and `getUserMedia` is never called; `connectMic(runtime)` uses `runtime.stt`/`runtime.vad`.
    - _Requirements: 30.5, 53.6, 65.2, 65.3, 39.9, 39.10, 39.11_

- [ ] 31. [Phase 5: Proxy and deploy] Local and Jev deciders
  - [ ] 31.1 Implement the local decider and the Jev decider
    - Create the following under `skeleton/packages/inob-adapters/src/decider/`:
      - `local-decider.ts`: `cosine` and `softmax` as in the design; choice and yesno scoring per Requirements 26.3 and 26.4; an embedding cache per object, refreshed when an object is added.
      - `embed-worker.ts`: a `@huggingface/transformers` feature-extraction pipeline running `Xenova/all-MiniLM-L6-v2`, quantized, with browser caching and progress events. Model files, the worker, and ONNX WASM load only from `assetUrl("decider.minilm")`, `assetUrl("decider.worker")`, and `assetUrl("ort.wasm")` (93.7).
      - `jev-decider.ts`: uses an injected `requestDecide` transport and converts the answers to Decisions.
      - `index.ts`.
    - The local decider takes an injectable `Embedder` so tests can run without the model.
    - _Requirements: 25.4, 26.1, 26.2, 26.3, 26.4, 28.2, 28.3, 28.4_
  - [ ] 31.2 Write unit tests for the deciders
    - Create `test/local-decider.test.ts` with a fake embedder: the choice result picks the best-matching example and its confidence equals the softmax probability (temperature 0.05); yesno treats the statement as a yes-side text; the cache is reused.
    - Create `test/jev-decider.test.ts`: the choice and yesno mappings in the request body; a response is converted to a Decision; a proxy error rejects.
    - _Requirements: 26.2, 26.3, 26.4, 28.2, 28.3, 28.4_
  - [ ] 31.3 Implement decider selection in the runtime
    - Modify `runtime.ts`. The decider is picked per object from `decider`. When at least one object uses `local` with a `decide` block, the local model download starts after the initial models and sounds have loaded, and progress is published on the bus.
    - The keyword decider answers while the local model loads. A Jev or local failure, or a call over 1000 ms, uses the keyword result.
    - Create `test/decider-selection.test.ts` covering these rules.
    - _Requirements: 25.5, 25.6, 26.5, 26.6, 28.4_

- [ ] 32. [Phase 5: Proxy and deploy] Deploy configuration
  - [ ] 32.1 Create the SAM template, Amplify config, and demo check
    - Create `skeleton/packages/inob-proxy/template.yaml` from the design. Make `MemorySize` (default 256) and `Timeout` (default 30) parameters next to `ReservedConcurrency` (default 5). Point `CodeUri` at `dist-lambda/`.
    - Create `skeleton/packages/inob-proxy/samconfig.toml` with no secrets.
    - Create the root `amplify.yml` as in the design.
    - Create `scripts/check-demo.mjs`. It reads `INOB_DEMO_PROXY_URL`, `INOB_DEMO_URL_1`, and `INOB_DEMO_URL_2` from the env or the README. It calls `GET /health` and loads each project URL, exits non-zero on any failure, and prints a clear message when the URLs are unset.
    - _Requirements: 63.1, 63.4, 63.6, 64.1, 64.3, 64.4, 64.5, 65.4_
  - [ ] 32.2 Write unit tests for the deploy config
    - Create `skeleton/test/deploy-config.test.ts`. Parse `template.yaml` with `yaml`, adding custom tags for `!Ref`, `!GetAtt`, `!If`, `!Not`, and `!Equals`. Assert: `Runtime: nodejs22.x`; `FunctionUrlConfig.InvokeMode: RESPONSE_STREAM`; `AuthType: NONE`; the parameter defaults 5, 256, and 30. Parse `amplify.yml` and assert the `appRoot` values `project-1` and `project-2`, and that `validate:assets` is in `preBuild`.
    - _Requirements: 63.1, 63.4, 64.1, 64.3_

- [ ] 33. Checkpoint: Phase 5 gate
  - Run `npm run build` (including `build:lambda`), `npm test`, `npm run check:boundaries`, and `npm run validate:assets`. All must exit 0. The handler image cases (53.6–53.9) must pass.
  - Start `node skeleton/packages/inob-proxy/dist/dev-server.js` with no `.env`, call `GET http://localhost:8787/health`, then stop it.
  - Do NOT run `npm run deploy:proxy`. Deploying is the user's decision.
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 34. [Phase 6: App-shell UI kit] UI foundations: theme tokens, fonts, base element, settings store
  - [ ] 34.1 Implement `theme.css`, the fonts, and `base-element.ts`
    - Create `skeleton/packages/inob-runtime/src/ui/theme.css` exactly as in design § "src/ui/theme.css — Halloween Theme_Tokens". Add a `--inob-focus` token (an outline using `--inob-slime`) and set `@font-face` rules for Atkinson Hyperlegible and Creepster that load `./fonts/*.woff2`.
    - Add `src/ui/fonts/AtkinsonHyperlegible-Regular.woff2`, `AtkinsonHyperlegible-Bold.woff2`, and `Creepster-Regular.woff2` from their official SIL OFL 1.1 sources, plus each `OFL.txt`. Add one row per font to `ASSETS-LICENSE.md` (path, source URL, author, license, changes). If the download fails, ask the user.
    - Create `src/ui/base-element.ts` exactly as in design § "UI kit". Add a `text(el, value)` helper that sets `textContent` only, and a `prefersReducedMotion()` helper that reads both `matchMedia("(prefers-reduced-motion: reduce)")` and the stored `reducedMotion` setting. Components never set `innerHTML` from model text.
    - _Requirements: 78.1, 78.2, 78.5, 78.6, 34.8_
  - [ ] 34.2 Implement `settings-store.ts` and settings application
    - Create `src/ui/settings-store.ts` exactly as in design § "src/ui/settings-store.ts" (`loadSettings`, `saveSettings`, key `inob.settings.v1`, strict zod schema, reset to defaults with a console warning on invalid data).
    - The design adds `aiMode: "auto"` to the three override values of Requirement 76.1. Keep it: `auto` means "no override, use each object's `ai.mode`".
    - Add `applySettings(runtime, settings)`. It pushes voice on/off, provider order, the Kokoro flag, the Web Speech voice, the AI mode override, the debug flag, and reduced motion to every loaded object in one synchronous pass, and emits a `settings` bus channel event. It must finish within 100 ms for 8 objects.
    - Add `subscribeSettings(fn)` so components and the runtime react to changes.
    - Gap closure (design § "src/ui/settings-store.ts"):
      - Add `captions: boolean` (default `true`).
      - Add `registerAppSettings(namespace, schema, defaults, controls?)`. `namespace` must match `^[a-z][a-z0-9-]{0,31}$` (throw otherwise); `schema` is a zod object schema; `controls` describes boolean, enum, and number-range controls with labels. App_Settings persist under `apps.<namespace>` inside `inob.settings.v1`. A stored namespace that fails its schema resets only that namespace to its defaults and logs a warning naming it. Unregistered namespaces are kept unchanged on save.
      - Add `getApp`/`setApp` and `onChange(key, fn)`. Every built-in or App_Setting change publishes `{ key, value, previous }` on the `settings` Bus_Channel (App keys as `<namespace>.<key>`) and calls each subscriber for that key within 100 ms.
    - _Requirements: 76.2, 76.3, 76.4, 76.6, 76.8, 76.9, 76.10, 76.12_
  - [ ] 34.3 Write unit tests for the settings store and the theme tokens
    - Create `skeleton/packages/inob-runtime/test/settings-store.test.ts` (`// @vitest-environment happy-dom`) with the design cases: bad stored JSON resets to defaults and warns (spy on `console.warn`); save then load round trips. Add: an unknown key (strict schema) resets to defaults; a wrong type (`voiceOn: "yes"`) resets to defaults; `applySettings` on 8 stub objects completes within 100 ms (`performance.now`) and every object receives the new AI mode; `aiMode: "auto"` clears the override. Gap cases from the design: empty storage gives `captions: true`; registering `slasher` makes its defaults readable; `"Bad_NS"` throws; stored `apps.slasher.volume = 3` is restored; a corrupt `apps.slasher.volume = "x"` resets only `slasher` with a warning naming it while a valid `apps.other` is untouched; `setApp("slasher", "volume", 5)` calls the `onChange` subscriber with `(5, previous)` and publishes `{ key: "slasher.volume" }` on `settings`.
    - Create `test/theme.test.ts`. Read `src/ui/theme.css` as text. Assert every token from the design block exists, including `--inob-pumpkin`, `--inob-night`, `--inob-bone`, `--inob-slime`, the two font families, the three sizes, the four spacings, the radius, the shadow, and the two durations. Resolve `var()` references and compute WCAG contrast ratios for these pairs: `--inob-fg` on `--inob-bg`, `--inob-fg` on `--inob-night-2`, `--inob-night` on `--inob-accent`, and `--inob-slime` on `--inob-bg`. Each must be at least 4.5. Assert that the `prefers-reduced-motion: reduce` block sets both durations to `0ms`.
    - _Requirements: 76.3, 76.4, 76.6, 76.8, 76.9, 76.10, 76.12, 78.1, 78.3, 78.5_
  - [ ] 34.4 Write property tests for App_Settings namespaces
    - Create `test/settings-store.property.test.ts`. For random stored `inob.settings.v1` documents with random `apps` entries and random registered namespace schemas, each registered namespace restores its stored values when they pass its schema and its defaults otherwise, and every other namespace's stored value is unchanged after the next save.
    - **Property 45: App_Settings namespaces are isolated**
    - **Validates: Requirements 76.9, 76.10**
  - [ ] 34.5 Add the page-wide `getSettingsStore()` accessor (app-design follow-up F2)
    - In `src/ui/settings-store.ts`, add design § "src/ui/settings-store.ts": the `Sink` type, `addSink(fn)` returning a remove function (the constructor `publish` argument becomes the first sink), and `getSettingsStore()`, which creates one `SettingsStore` on the first call (reading `inob.settings.v1` from `localStorage` at that moment, or an in-memory storage when `localStorage` is absent) and returns that same instance on every later call. `registerAppSettings`, `getApp`, `setApp`, and `onChange` stay methods on the store.
    - In `src/runtime.ts`, call `getSettingsStore().addSink((m) => bus.emitChannel("settings", m))` in `createRuntime`, and read `kokoroEnabled` for the `tts` factory context from that store.
    - _Requirements: 76.12, 76.13, 76.14_
  - [ ] 34.6 Write unit tests for the shared settings store
    - Create `test/settings-store-shared.test.ts` (happy-dom, `vi.resetModules()` before each case) with the design `ui/settings-store` (shared instance) cases: two calls return the same instance; a value written to `inob.settings.v1` before the first call is read; toggling captions in `<inob-settings>` sets `captions-off` on `<inob-subtitle>`; `registerAppSettings` then `setApp` on the shared store calls `onChange` and `getApp` reads the value back; one `setApp` reaches the `settings` channel of two runtimes; removing the `localStorage` global falls back to memory storage without throwing.
    - _Requirements: 76.12, 76.13, 76.14_

- [ ] 35. [Phase 6: App-shell UI kit] Web Components, UI barrel, and load-by-tag mount helper
  - [ ] 35.1 Implement `inob-stage.ts`
    - Create `src/ui/inob-stage.ts` (`<inob-stage>`) as in the design component table. It creates one shared three.js `WebGLRenderer` and scene for 3D objects and one PixiJS `Application` layer above it for 2D objects. Renderers come from `@inob/adapters/render` `createRenderer`, and the renderer constructors take injectable factories so tests can pass stubs.
    - Slots: the app sets `slots` (an array of `{ x, y, scale }` in stage units) and calls `place(objectId, slotIndex)`.
    - A `ResizeObserver` schedules one `requestAnimationFrame` that updates the camera aspect and both renderer sizes in the same frame.
    - Expose `frameStats()` (fps and p95 frame time over the last 120 frames). The source badge debug overlay displays it.
    - Pointer events on the canvas are converted to Stage_Pixels (`clientX - rect.left`, `clientY - rect.top`) and go to the runtime `pick` path from task 20.6.
    - The element implements the runtime `StageHost` (`context()` with scene, camera, `layer2d`, `size()`, and `reducedMotion()`; `attachObject`; `detachObject`; `setFrozen`; `toPixels`; `toNormalized`). `setFrozen(true)` stops calling `update(dt)` and stops re-rendering, so the last frame stays visible; `setFrozen(false)` restarts with `dt` measured from the resume moment.
    - Presentation (Requirement 91), using `stage-presentation.ts` from task 20.23: attributes `background` (`theme` default, or `transparent` with clear alpha 0 on both layers), `lighting` (`studio`, `candle` with flicker off under reduced motion, `moonlight`), `fog` (`none`, `light`, `dense`) with `fog-color`, and `slot-fit` (`contain` scales each Object to its Slot_Rect with a 5% margin using `getScreenBounds`, or `none`). Attribute changes apply in the next animation frame. `focus(objectId, { part?, durationMs = 600 })` and `resetCamera({ durationMs })` tween the camera with `easeInOutCubic`, or jump under reduced motion; an unknown id or a non-Manifest Part warns and leaves the camera unchanged.
    - Geometry (Requirement 92), using `stage-geometry.ts`: `listSlots()`, `getSlotRect(id)`, `getObjectSlot(objectId)`, `setSlots(defs)`, `toPixels`, `toNormalized`, and one `slotschange` event per animation frame carrying every slot after a resize or a layout change.
    - _Requirements: 40.6, 40.7, 73.3, 73.4, 89.6, 91.1, 91.2, 91.3, 91.4, 91.5, 91.6, 91.7, 91.8, 91.9, 91.10, 91.11, 92.3, 92.4, 92.5, 97.10_
  - [ ] 35.2 Implement `inob-chat.ts`
    - Create `src/ui/inob-chat.ts` (`<inob-chat>`) with a labelled text input (`maxlength=500`), a send button, and a mic button.
    - Enter or send with non-empty, trimmed text emits the runtime event `text { text }` to the selected target and clears the input. Empty text sends nothing.
    - A remaining-character count appears once the length exceeds 400.
    - When more than one object is loaded, a `<select>` lists each object name plus an "everyone" option, which sends the event to all objects.
    - The mic button calls `connectMic` from task 25.4 (only on click). It shows a listening state until `speechEnd` and writes partial transcripts into the input.
    - While the mic or camera is active, show a visible indicator and a button that turns the device off.
    - Target API (design § "src/ui/chat-targets.ts"): create the pure `src/ui/chat-targets.ts` with `computeTargets(objects, { tags, excluded, defaultTarget, current })` returning `{ listed, everyone, selected, sendEnabled }`. The element has a `default-target` attribute reflected by a `defaultTarget` property, a space-separated `target-tags` attribute, and `setExcluded(ids)`. It subscribes to the `objects` channel and refreshes the selector within one animation frame, keeping the current selection when it is still listed, else the default target, else the first listed Object, else disabling send. "everyone" sends one `text` Event per listed id, so excluded Objects never receive it.
    - _Requirements: 74.1, 74.2, 74.3, 74.4, 74.5, 74.6, 74.7, 74.8, 74.9, 74.10, 74.11, 62.1, 62.2, 78.4_
  - [ ] 35.3 Implement `inob-subtitle.ts`
    - Create `src/ui/inob-subtitle.ts` (`<inob-subtitle>`) with an `aria-live="polite"` region. It shows the speaking object's name and its current Display_Text.
    - Each sentence is revealed on the speech-start event of that sentence from the speech arbiter.
    - For `voice: none` or a `displayOnly` result, show the full sentence at once and keep it for `1500 + 50 * chars` ms.
    - Render Display_Text spans as text nodes inside `<strong>` or `<em>` only, never as HTML.
    - Reveal each sentence on that Object's `speech_start` message from the `speech` channel (task 20.16).
    - Captions: render a visible `div.caption` and a separate visually hidden `div[aria-live="polite"]`. Every sentence goes to the live region. With `store = getSettingsStore()` (task 34.5; never construct a store), `store.onChange("captions", v => this.toggleAttribute("captions-off", !v))` with `:host([captions-off]) .caption { display: none }` hides the visual text at once, including the sentence on screen, while the live region keeps updating.
    - _Requirements: 75.1, 75.2, 75.3, 75.4, 75.5, 75.6, 75.7, 34.8, 38.8_
  - [ ] 35.4 Implement `inob-settings.ts`
    - Create `src/ui/inob-settings.ts` (`<inob-settings>`) with native, labelled controls for every setting in Requirement 76.1: voice on/off, provider order (a list with move-up/move-down buttons), Kokoro enable, the Web Speech voice choice (from `speechSynthesis.getVoices()`), the AI mode override (`auto`, `off`, `fallback`, `always`), mic on/off, camera on/off, the debug overlay, and reduced motion.
    - Enabling Kokoro opens a confirmation dialog that states the size (about 100 MB). Kokoro is enabled only after the user confirms.
    - The element reads and writes the page-wide `getSettingsStore()` instance (task 34.5) and never constructs its own store. Every change calls `saveSettings` and `applySettings`. All controls work with Tab, Shift+Tab, Space, Enter, and the arrow keys, and focus outlines use `--inob-focus`.
    - Gap closure: add the Captions on/off control (default on). Control ids are `voice`, `providers`, `kokoro`, `webspeech-voice`, `ai-mode`, `mic`, `camera`, `debug`, `reduced-motion`, and `captions`; the `hide` attribute lists ids to omit entirely (not rendered, so not in the tab order), and their stored values stay unchanged. Render registered App_Settings `controls` in an "App" `<fieldset>` after the built-in controls with native labelled `checkbox`, `select`, and `range` inputs, and add `<slot name="app">` inside it.
    - _Requirements: 76.1, 76.2, 76.5, 76.6, 76.7, 76.11, 48.2, 48.3, 78.4_
  - [ ] 35.5 Implement `inob-loading.ts`
    - Create `src/ui/inob-loading.ts` (`<inob-loading>`). It subscribes to the runtime load-progress bus events and shows one line with a percentage each for models, sounds, the Local_Decider model, and Kokoro (Kokoro only when enabled).
    - It closes once all initial models and sounds have loaded, even while the decider or Kokoro is still loading. After it closes, a small progress chip shows the remaining downloads.
    - A failed step shows the item name and a Retry button that re-runs that step.
    - _Requirements: 77.1, 77.2, 77.3, 77.4_
  - [ ] 35.6 Implement `inob-source-badge.ts`
    - Create `src/ui/inob-source-badge.ts` (`<inob-source-badge>`). For each reply, it shows the tier label (`instant` for tier 1, `bark`, `AI` for tier 3, `fallback`) and the provider name for AI replies, read from the `tier` bus channel.
    - With debug on, it shows an overlay with the last 200 events from `debug.ts`, fast-lane time, decider time and decisions, TTFT, TTFA, response-validator warnings, and stage `frameStats()`.
    - While the bus "AI offline" status is set, it shows the text "AI offline, using built-in replies".
    - _Requirements: 79.1, 79.2, 79.3, 65.3, 89.6_
  - [ ] 35.7 Create the UI barrel, the mount helper, and the package exports
    - Create `src/ui/index.ts`. It exports every element class, `defineInobElements()` (registers all seven tags, including `<inob-consent>` from task 35.12; safe to call twice), the settings store module including `getSettingsStore` (task 34.5), `computeTargets`, `askImageConsent`, the pure Stage helpers from task 20.23, and `mountObjectsByTag`.
    - Create `src/ui/mount.ts` with `mountObjectsByTag({ runtime, stage, loading, indexUrl, tags, limit })`. It calls `loadObjectsByTag` from task 20.6, places each loaded object in the next stage slot in index order, feeds the loading screen, and reports each failure on the bus while the other objects continue.
    - Update `skeleton/packages/inob-runtime/package.json` so the `./ui` and `./theme.css` exports match design § "Other package.json exports". Add a `copy:assets` build step that copies `src/ui/theme.css` and `src/ui/fonts/` to `dist/ui/`.
    - _Requirements: 73.2, 73.5, 77.2_
  - [ ] 35.8 Write unit tests for the stage, chat box, and subtitles
    - Create `test/inob-stage.test.ts` (happy-dom, stub three and Pixi factories, stubbed `requestAnimationFrame` and `ResizeObserver`): a resize updates the camera aspect and both renderer sizes within one animation frame; `place` puts an object at its slot transform; `frameStats` reports fps from fake frame times.
    - Add the Stage gap cases: three resizes in one frame give one `slotschange` event carrying every slot; `getObjectSlot` returns the id or `null`; `background="transparent"` sets clear alpha 0; `lighting="moonlight"` swaps the light group after the next animation frame; `fog="dense"` applies `FogExp2`; `focus` on an unknown Part warns and leaves the camera unchanged; `focus` under reduced motion puts the camera at the target at once; `focus` without reduced motion reaches the target after `durationMs`; `resetCamera` returns to the default framing; `slot-fit="contain"` scales a stub Object to fit its slot; `setFrozen(true)` stops `update(dt)` calls; a `pointerdown` at client (110, 60) with the stage at (10, 10) calls `pick(100, 50)`.
    - Create `test/inob-chat.test.ts`: Enter sends `text` and clears the input; empty or whitespace-only text sends nothing; the counter is hidden at 400 characters and shows 50 at 450; input stops at 500; the target selector appears only with two or more objects; "everyone" sends to all objects; a mic click calls the injected `connectMic`, the listening state ends on `speechEnd`, and partial transcripts fill the input; no `getUserMedia` call happens before a click; the device indicator and its off button appear while the mic is active. Target cases: `default-target` is selected when listed; `target-tags="monster"` lists only tagged Objects; excluded Objects are omitted from the list and from "everyone"; an `objects` channel change refreshes the selector within one animation frame and keeps the current selection; removing the selected Object selects the default target, then the first listed Object, then disables send.
    - Create `test/inob-subtitle.test.ts` (fake timers): sentences appear one by one on speech-start; `displayOnly` text stays visible for `1500 + 50 * chars` ms and is then removed; the region has `aria-live="polite"`; input `<img src=x onerror=alert(1)>` renders as text and creates no `img` element; bold and italic spans render as `strong` and `em`; with captions off the `.caption` element is hidden while the live region still receives each sentence; changing the captions setting sets the `captions-off` attribute synchronously (within 100 ms), including for the sentence on screen.
    - _Requirements: 40.6, 40.7, 73.3, 73.4, 74.2, 74.3, 74.4, 74.5, 74.6, 74.7, 74.8, 74.9, 74.10, 74.11, 75.2, 75.3, 75.4, 75.5, 75.6, 75.7, 91.2, 91.3, 91.5, 91.6, 91.7, 91.8, 91.9, 91.10, 91.11, 92.3, 92.4, 97.10, 34.8, 62.1, 62.2_
  - [ ] 35.9 Write unit tests for the settings panel, loading screen, and source badge
    - Create `test/inob-settings.test.ts`: every Requirement 76.1 control exists and has an accessible name; keyboard-only operation (focus each control with Tab, toggle with Space, change the AI mode with the arrow keys) updates `localStorage` and calls `applySettings`; enabling Kokoro shows the about-100 MB confirmation and does nothing when the user cancels; the stored settings are restored on a fresh element. Gap cases: `hide="camera mic"` renders no camera or mic control, neither is in the tab order, and their stored values are unchanged; the captions control exists; registered boolean, enum, and range App controls render as labelled inputs in the "App" section and work by keyboard; `slot[name=app]` exists.
    - Create `test/inob-loading.test.ts`: four progress lines with percentages; the screen closes when models and sounds reach 100% while the decider is at 40%, and the chip then shows the decider; a failure shows the item and Retry, and Retry calls the step again.
    - Create `test/inob-source-badge.test.ts`: each tier maps to its label; an AI reply shows the provider name; debug mode shows the overlay fields and at most 200 events; the AI-offline status shows the exact offline text.
    - _Requirements: 48.3, 76.1, 76.2, 76.3, 76.5, 76.6, 76.7, 76.11, 77.1, 77.2, 77.3, 77.4, 79.1, 79.2, 79.3, 65.3_
  - [ ] 35.10 Write accessibility, theming, and mount-helper tests
    - Create `test/ui-a11y.test.ts`. `defineInobElements()` registers all seven tags and is safe to call twice. Every button, input, and select in each rendered element (including `<inob-consent>`) has an accessible name (label, `aria-label`, or text). Each component's CSS defines a `:focus-visible` outline using `var(--inob-focus)`.
    - In the same file, read every `src/ui/*.ts` file and assert it contains no CSS hex (`#rgb`, `#rrggbb`), `rgb(`, or `hsl(` color literals and no font-family names outside `theme.css`. `stage-presentation.ts` is exempt for its numeric three.js light colors (`0x...`), because those are scene lighting, not UI styling. This checks Requirement 78.2. Also assert that with reduced motion on, components set `animation: none` on decorative elements.
    - Create `test/mount.test.ts` with mocked `fetch` and stub renderers: objects matching all tags are placed in slots in index order; the limit is respected; one failing folder is reported on the bus and the rest are placed; the loading screen closes after the last initial object loads.
    - _Requirements: 73.2, 73.5, 78.2, 78.4, 78.5, 77.2_
  - [ ] 35.11 Write property tests for Chat_Box targets
    - Create `test/chat-targets.property.test.ts`. For random Object lists, tag filters, exclusion sets, default targets, and current selections, `computeTargets` lists exactly the Objects that have every filter tag and are not excluded (in input order), `everyone` equals the listed ids, and the selection is the current one when still listed, else the default target when listed, else the first listed Object, else none with `sendEnabled: false`.
    - **Property 44: Chat_Box targets follow tags, exclusions, and defaults**
    - **Validates: Requirements 74.7, 74.8, 74.9, 74.10, 74.11**
  - [ ] 35.12 Implement the `<inob-consent>` dialog
    - Create `src/ui/consent-dialog.ts` from design § "src/ui/consent-dialog.ts": the `<inob-consent>` element (a modal `<dialog>` with a focus trap, the image preview, the text "This image will be sent to Google Gemini through the inob proxy. Send it?", and Send and Cancel buttons; Escape cancels) and `askImageConsent(previewUrl): Promise<boolean>`.
    - Make `askImageConsent` the default `askConsent` of `runtime.look` (task 25.13) when the app does not pass one. Theme tokens and focus outlines follow Requirement 78.
    - _Requirements: 53.3, 53.4, 78.2, 78.4_
  - [ ] 35.13 Write the consent dialog tests
    - Extend `test/look.test.ts` (happy-dom, mocked `fetch`) with the dialog cases: with the default consent, clicking Cancel sends zero `fetch` calls and discards the image; a trusted click on Send sends one `POST /llm` with `image.mime` `image/jpeg`; two look requests open two dialogs; Escape cancels; the dialog text names Google Gemini and the proxy.
    - _Requirements: 53.3, 53.4, 53.6, 85.9_
  - [ ] 35.14 Add `<inob-stage>` `assignSlot` and the auto-assignment order (app-design follow-up F3)
    - In `src/ui/stage-geometry.ts`, add `pickAutoSlot(slotIds, assignment)` and the pure `SlotAssigner` class from design § "src/ui/stage-geometry.ts" (`attach`, `detach`, `setSlots`, `assign`, `slotOf`). `setSlots([])` throws a `RangeError`.
    - In `src/ui/inob-stage.ts`, replace the `slots`/`objectSlot` fields with a `SlotAssigner`. `attachObject`/`detachObject` call `layout.attach`/`layout.detach`. Add `assignSlot(objectId, slotId)`: it moves the Object's render to that slot, makes `getObjectSlot` return it, and queues one `slotschange`; an unattached Object id or a slot id not in the layout changes nothing, queues no `slotschange`, and reports `{ object_id, code: "E_SLOT_UNKNOWN", message }` naming the id through `setErrorSink` (console warning until a Runtime connects). `createRuntime` calls `stage.setErrorSink?.(m => bus.emitChannel("error", m))`.
    - Auto-assignment: an Object attached without an explicit slot takes the least-occupied slot, lowest layout index on ties. Until `setSlots` is called the layout is `defaultSlots(n)` for n attached Objects. Objects whose slot is removed by `setSlots` or a detach are re-placed by the same rule, in attach order. `place(objectId, i)` from task 35.1 calls `assignSlot(objectId, listSlots()[i].id)`.
    - _Requirements: 92.3, 92.4, 92.8, 92.9, 92.10, 92.11_
  - [ ] 35.15 Write unit and property tests for slot assignment
    - Create `test/slot-assign.property.test.ts` with the design unit cases: attaching a, b, c gives `slot-0`, `slot-1`, `slot-2`; after `setSlots` with three slots and a in `slot-0`, b takes the first empty slot; with 2 slots and 3 Objects the third goes to `slot-0`; removing an Object's slot with `setSlots` re-places it in the first empty slot; `setSlots([])` throws.
    - In the same file, the property: for random sequences of `attach`, `detach`, `assign` (known and unknown ids), and `setSlots`, every attached Object has exactly one slot in the current layout, detached Objects have none, `assign` with known ids makes `slotOf` return the slot and with an unknown id returns that id and changes nothing, and every auto-placed Object lands in a least-occupied slot with the lowest layout index among ties.
    - Extend `test/inob-stage.test.ts`: `assignSlot("a", "slot-2")` makes `getObjectSlot("a")` return `slot-2` and dispatches one `slotschange`; `assignSlot("a", "nope")` and `assignSlot("ghost", "slot-0")` change nothing, dispatch no `slotschange`, and send `E_SLOT_UNKNOWN` naming the id to the error sink.
    - **Property 50: every attached Object has exactly one valid slot**
    - **Validates: Requirements 92.8, 92.9, 92.10, 92.11**

- [ ] 36. Checkpoint: Phase 6 gate
  - Run `npm run build`, `npm test`, `npm run check:boundaries`, and `npm run validate:assets`. All must exit 0. Confirm that `skeleton/packages/inob-runtime/dist/ui/theme.css` and `dist/ui/fonts/` exist after the build.
  - Confirm that Properties 44, 45, and 50 pass, and that `inob-stage.test.ts`, `inob-subtitle.test.ts`, `inob-settings.test.ts`, `settings-store-shared.test.ts`, `slot-assign.property.test.ts`, and the consent cases of `look.test.ts` pass.
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 37. [Phase 7: Kiro Power, recipes, template] Kiro Power `skeleton/powers/inob`
  - [ ] 37.1 Create `plugin.json`, `mcp.json`, and the local schema copy
    - Create `skeleton/powers/inob/plugin.json` and `skeleton/powers/inob/mcp.json` exactly as in design § "Kiro Power: skeleton/powers/inob". Keep the six keywords and the six skill paths.
    - Download `https://agent-plugins.org/schemas/1.0.0/plugin.schema.json` to `skeleton/powers/inob/schema/plugin.schema.json`. Write `skeleton/powers/inob/schema/SOURCE.md` with the URL, the download date, and the SHA-256 of the file. If the download fails, ask the user for the file. Do not write a schema by hand.
    - Nothing under `skeleton/packages`, `skeleton/tools`, or the root scripts may import or read `skeleton/powers/`. The Power is optional.
    - _Requirements: 68.1, 68.2, 68.3, 68.6_
  - [ ] 37.2 Create the `new-object`, `wire-brain`, `add-voice`, and `draw-to-3d` skills
    - Create `skeleton/powers/inob/skills/new-object/SKILL.md`, `wire-brain/SKILL.md`, `add-voice/SKILL.md`, and `draw-to-3d/SKILL.md` with the exact content of the matching design sections.
    - Make these changes to the design text:
      - `wire-brain`: replace the hard-coded model name with "a current Flash-Lite-class model name from the Gemini docs", per open decision 4 in the design.
      - `add-voice`: link to `skeleton/recipes/gpt-sovits-server.md` by relative path, and add "Kokoro downloads about 100 MB; state the size before enabling it".
      - `add-voice` and `draw-to-3d`: add "Use only official sources with pinned versions or commit hashes in install commands".
    - Keep `new-object` and `wire-brain` ending with the verification step `npm run validate:assets`.
    - _Requirements: 69.1, 69.2, 69.3, 69.4, 70.1, 70.2, 70.3, 70.5, 70.6_
  - [ ] 37.3 Create the `blender-organs` and `blender-export` skills and the export script
    - Create `skills/blender-export/SKILL.md` from design § "skills/blender-organs/SKILL.md and skills/blender-export/SKILL.md", and save the bpy script as `skills/blender-export/export.py`. The SKILL.md links to the script file and also shows it inline.
    - **Fix:** the design script does `obj.name = rename[obj.name]` and then reads `rename[obj.name]` again, which raises `KeyError` after the rename. Store `new = rename[obj.name]` first, then assign `obj.name = new` and `obj.data.name = new`.
    - Create `skills/blender-organs/SKILL.md` and `skills/blender-organs/organs.py`. The script creates or renames mesh objects with clear Part names (`heart`, `lungs`, `liver`, `brain`, `stomach`), parents them under one `body` empty, and tells the user to run `blender-export` next.
    - Both skills include:
      - The Blender download with a pinned LTS version link from blender.org.
      - The download size, and a step to ask the user before downloading, because the download is larger than 500 MB on some platforms.
      - A verify step that calls `inspect_model` and checks that the Part names appear in the manifest.
    - _Requirements: 70.4, 70.5, 70.6_
  - [ ] 37.4 Write the Power validation tests
    - Create `skeleton/test/power.test.ts`.
    - Validate `plugin.json` against `skeleton/powers/inob/schema/plugin.schema.json` with `ajv` and `ajv-formats`. Choose `Ajv2020` or the draft-07 `Ajv` class from the schema's own `$schema` value. Make zero network calls.
    - Plugin checks: `keywords` contains `inob`, `vrm`, `glb`, `object.yaml`, `persona`, and `intelligent object`; every `skills` path exists; the six skill folders each contain `SKILL.md`; the `mcp` path exists.
    - `mcp.json` checks: it registers `vrm-inspector` with `command: "node"` and an `args` path ending in `skeleton/tools/vrm-inspector-mcp/dist/server.js`; it sets `INOB_ROOT`.
    - Secret check: no file under `skeleton/powers/` matches the secret prefixes from task 15.1.
    - Skill content checks:
      - `new-object` names `npm run new:object`, `inspect_model`, `ai.actions`, `ai.expressions`, `ai.parts`, and `validate_object`.
      - `wire-brain` names `.env.example`, `INOB_ALLOWED_KEY_NAMES`, and `.env`, and contains the zero-key-values rule.
      - `new-object` and `wire-brain` each have `npm run validate:assets` in their last step.
      - `add-voice` contains the Windows, macOS, and Linux GPU commands, ElevenLabs, GPT-SoVITS, the recipe link, and the reference-audio permission rule.
      - `draw-to-3d` names Meshy or Tripo, TripoSR or TRELLIS, and the sprite route, and contains the license check.
      - The `add-voice`, `draw-to-3d`, and both blender skills contain the 500 MB ask-first rule.
    - Python checks: when `python3` or `python` is on PATH, `py_compile` succeeds for `export.py` and `organs.py`; otherwise skip with a message. Also assert that `export.py` contains `export_format='GLB'` and does not read `rename[obj.name]` after assigning `obj.name`.
    - Optional-Power check: scan `skeleton/packages/**/src`, `skeleton/tools/**/src`, and `scripts/*.mjs` and assert none of them references `powers/`.
    - _Requirements: 68.1, 68.2, 68.3, 68.4, 68.5, 68.6, 69.1, 69.2, 69.3, 69.4, 70.1, 70.2, 70.3, 70.4, 70.5_

- [ ] 38. [Phase 7: Kiro Power, recipes, template] Recipes and object-template validation
  - [ ] 38.1 Write the four recipes
    - Create `skeleton/recipes/tauri-desktop.md`, `gpt-sovits-server.md`, `draw-to-3d.md`, and `blender.md`, following design § "Recipes (outlines, Requirement 71)".
    - Each recipe has these `##` sections in this order: `Purpose`, `Requirements (hardware and software)`, `Steps`, `Verify`, `License notes`, `Troubleshooting`.
    - Link only official sources. Pin each version or commit: a Tauri 2.x release tag, a GPT-SoVITS release tag or commit hash, a Blender LTS version, and TripoSR and TRELLIS commit hashes. Look the pins up at write time. If the network is unavailable, ask the user.
    - Include zero vendored third-party source code. Short shell commands and the repository's own config snippets are allowed.
    - `gpt-sovits-server.md` covers running GPT-SoVITS as a local server, setting `voice.url_env` (with the matching `.env` key such as `INOB_GPT_SOVITS_URL`), and keeping voice weights outside the repository.
    - `tauri-desktop.md` covers wrapping a project `dist/` build in Tauri, running the Dev_Proxy handler (`@inob/proxy/dev-server`) as a sidecar, and pointing `VITE_INOB_PUBLIC_PROXY_URL` at the sidecar.
    - `draw-to-3d.md` and `blender.md` include the 500 MB ask-first rule.
    - _Requirements: 71.1, 71.2, 71.3, 71.4, 71.5, 70.5, 70.6_
  - [ ] 38.2 Write the recipe tests
    - Create `skeleton/test/recipes.test.ts`.
    - All four files exist, and each has the six `##` headings in the required order.
    - Each recipe has at least one `https://` link. Every `github.com` link contains a release tag, `/tree/<tag-or-sha>`, `/commit/<sha>`, or `/releases/tag/`. Each `npm`, `pip`, or `cargo` install command in a code block pins a version (`@x.y.z`, `==x.y.z`, or `--version`).
    - No fenced code block is longer than 30 lines, and no code block contains a license header from another project (for example `Copyright (c)` or `SPDX-License-Identifier`). This checks for vendored code.
    - `gpt-sovits-server.md` contains `voice.url_env` and the outside-the-repository rule. `tauri-desktop.md` contains `sidecar` and `VITE_INOB_PUBLIC_PROXY_URL`.
    - _Requirements: 71.1, 71.2, 71.3, 71.4, 71.5_
  - [ ] 38.3 Write the object-template validation test
    - Create `skeleton/test/template.test.ts` for `skeleton/templates/object-template/` (created in task 16.1).
    - Parse `object.yaml` with `@inob/core` `parseObjectYaml`. Get the top-level field list from the core object schema shape and assert that the template uses every top-level field.
    - Assert that every top-level key line in the raw YAML has a comment line directly above it.
    - Run `@inob/scan` `validateFolder` on the template and expect zero errors and zero warnings.
    - Run `scanTree(templateDir, { check: true })` and expect no missing or stale manifest. Afterwards, assert that the template's file mtimes are unchanged.
    - Assert that `ASSETS-LICENSE.md` has rows for `skeleton/templates/object-template/model.glb` and `skeleton/templates/object-template/sounds/hit.ogg` with license `CC0-1.0`.
    - If any assertion fails, fix the template files (not the test) and regenerate `manifest.json` with `npm run scan`.
    - _Requirements: 72.1, 72.2, 87.2, 87.3, 4.7, 16.4_

- [ ] 39. Checkpoint: Phase 7 gate
  - Run `npm run build`, `npm test`, `npm run check:boundaries`, and `npm run validate:assets`. All must exit 0.
  - Temporarily rename `skeleton/powers` to `skeleton/powers.off`, run `npm run build` and `npm test -- --project inob-core --project inob-runtime`, rename it back, and confirm both runs exited 0 (Requirement 68.6).
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 40. [Phase 8: Docs, licensing, benchmarks, traceability] README, LICENSE, ASSETS-LICENSE, package READMEs
  - [ ] 40.1 Create `LICENSE` and finish `ASSETS-LICENSE.md`
    - Create the root `LICENSE` file with the standard MIT License text (copyright line `Copyright (c) 2025 inob contributors`).
    - Complete `ASSETS-LICENSE.md` as one table with the columns `path | source URL | author | license | changes`. It must have one row for each of:
      - the template model and sound (task 16.1)
      - each font (task 34.1)
      - the plugin schema copy (task 37.1)
      - the scanner, validator, and hand-landmark fixture packs (self-made, MIT, one row per fixture folder), including the gap-closure fixtures: `inob-scan/test/fixtures/glb-mouth/`, `inob-adapters/test/fixtures/hands/`, the EXIF fixture JPEG of task 25.12, the in-memory sprite fixture of task 20.19, and the Vite fixture app of task 41.8
    - Add a short rule above the table: prefer CC0 assets, add a row before committing any asset, and keep every file at or below 95 MB.
    - _Requirements: 87.1, 87.2, 87.3, 87.4, 78.6_
  - [ ] 40.2 Write the root `README.md`
    - Create `README.md` with these sections, in this order: pitch; Hosted demo links; quick start; architecture (a mermaid diagram of events, the fast and slow lanes, and the reply tiers, based on design § "Event flow" and § "Reply tiers"); object folder guide; object.yaml reference (link to `.kiro/steering/object-yaml.md` and `skeleton/packages/inob-core/schema/object.schema.json`); packages table; commands table (every command of requirements § 13 plus `check:secrets` from task 41.3); phase gate (the four commands of Requirement 83.5); security model; privacy; "Kiro features used"; decider experiment; performance budgets; licenses; credits.
    - Hosted demo links: write the three URLs on lines of the form `<!-- demo:proxy -->`, `<!-- demo:project-1 -->`, and `<!-- demo:project-2 -->` followed by the URL. This is the format `scripts/check-demo.mjs` parses. Use `TBD` until the user deploys. Add the AWS deploy steps: `npm run deploy:proxy`, then set `VITE_INOB_PUBLIC_PROXY_URL` in each Amplify app.
    - Quick start: `npm install` then `npm run dev:anatomy` with no `.env`. State that objects answer through tier 1 and tier 2 without keys.
    - Security model: keys only in `.env`, Lambda env, or Secrets Manager; Key_Names only in `object.yaml`; the allow-list; the rate limits; the `VITE_INOB_PUBLIC_` rule.
    - Privacy: use the README privacy text from design § "src/look.ts". Typed or spoken text goes to the LLM through the Proxy. An image leaves the device only when the user chooses it, confirms the per-image consent dialog, and the app enabled image input; it is re-encoded and its metadata removed first. Camera frames and hand-tracking data never leave the browser. Mic audio never leaves the device in the default setup.
    - Deploy steps also explain the CSP: the Vite plugin injects it as a `meta` tag, and `cspHeader(...)` (task 41.7) prints the same policy for Amplify custom headers.
    - Add the sentence "The skeleton contains no code copied from ChatVRM, Amica, or other projects."
    - "Kiro features used": one bullet per item, each a relative link plus one sentence on how it was used. Cover the three spec folders under `.kiro/specs/`, the three steering files, the two hook files, `.kiro/settings/mcp.json`, `skeleton/powers/inob/`, and every `*.property.test.ts` file (all 49 properties).
    - Decider experiment: put the markers `<!-- bench:decider:start -->` and `<!-- bench:decider:end -->` around a placeholder table. Performance budgets: put `<!-- bench:perf:start -->` and `<!-- bench:perf:end -->` around a link to `docs/bench/perf.md`.
    - _Requirements: 86.1, 86.2, 86.3, 86.4, 81.4, 83.5, 62.5, 63.5, 64.6, 88.1, 93.10_
  - [ ] 40.3 Write the package and tool READMEs
    - Replace the stub READMEs from task 1.2 in `skeleton/packages/inob-runtime`, `inob-adapters`, `inob-proxy`, `skeleton/tools/inob-scan`, and `vrm-inspector-mcp`. The core README is from task 12.1; extend it only if a name is missing.
    - Each README has a `## Public API` section that lists every name exported from each `exports` entry, and a `## Usage` section with one TypeScript (or shell, for the bins) example.
    - Keep the notes already added to the proxy README by tasks 28.3 and 29.2.
    - The Adapters README also contains: the optional Render_Adapter method table from design § "./render" (which of `detach`/`attach`/`isDetached`/`movePart` and `setPartOpacity` each of the VRM, GLB, and Sprite renderers implements); the generated Runtime_Asset_List table and per-group CSP sources between the markers written by task 41.6 (keep that block unchanged); and the gesture and pose thresholds with their defaults (swipe speed 1.2, swipe duration 80 ms, cooldown 150 ms, pinch ratio 0.35, pose start 100 ms, hold 200 ms, end 150 ms).
    - _Requirements: 86.5, 40.15, 93.1, 93.11, 94.12_
  - [ ] 40.4 Write the README and licensing tests
    - Create `skeleton/test/readme.test.ts`.
      - Every Requirement 86.1 section heading exists.
      - Each relative link target exists on disk.
      - The "Kiro features used" section links every file found on disk under `.kiro/steering/`, `.kiro/hooks/`, and `.kiro/specs/*/` (folder level), plus `.kiro/settings/mcp.json`, `skeleton/powers/inob`, and every `*.property.test.ts` found under `skeleton/`.
      - The no-copied-code sentence is present.
      - The quick start contains `npm install` and `npm run dev:anatomy`.
      - All three `<!-- demo:... -->` markers and both bench marker pairs exist.
      - Every package and tool README has `## Public API` and `## Usage` with a code block, and lists each name exported by its `src/index.ts` (or each `exports` barrel).
      - The Privacy section states that camera frames never leave the browser and that User_Images need per-image consent.
      - The Adapters README has the optional-method table with a row for each renderer, one asset-table row per `runtime-assets.json` id, a CSP list for each of the six groups (including `segmenter`), and the threshold defaults.
    - Create `skeleton/test/licensing.test.ts`.
      - `LICENSE` contains `MIT License` and the standard permission paragraph.
      - `ASSETS-LICENSE.md` has the five columns.
      - Every binary asset (`.glb`, `.vrm`, `.vrma`, `.png`, `.ogg`, `.wav`, `.mp3`, `.woff2`) under `skeleton/` is covered by a row, matched by exact path or by a fixture-folder row.
      - No file in the repository (skipping `node_modules`, `.git`, and `dist*`) is larger than 95 MB.
      - No `vendor/`, `third_party/`, or `*.min.js` path exists under `skeleton/`.
    - _Requirements: 86.1, 86.2, 86.3, 86.4, 86.5, 81.4, 87.1, 87.2, 87.4, 87.5, 40.15, 62.5, 93.1, 93.11, 94.12_

- [ ] 41. [Phase 8: Docs, licensing, benchmarks, traceability] Benchmarks, bundle checks, and demo check
  - [ ] 41.1 Implement `scripts/bench-decider.mjs` and its dataset
    - Create `scripts/lib/bench-stats.mjs` with the pure helpers `median(xs)`, `p95(xs)`, `deviceInfo()` (CPU model, cores, RAM, OS, Node version), `renderDeciderTable(rows, meta)`, and `replaceBlock(text, startMarker, endMarker, body)`.
    - Create `skeleton/bench/decider-dataset.json` with at least 60 labeled inputs. Cover a `choice` question (`greet`, `bye`, `insult`, `question`, `other`) with examples, and a `yesno` question. Each entry is `{ input, question, label }`. Write the inputs by hand; do not copy them from any dataset.
    - Create `scripts/bench-decider.mjs`.
      - It runs the dataset through three deciders:
        - the keyword decider
        - the local decider (from the built `@inob/adapters/decider`, with an `Embedder` backed by the `@huggingface/transformers` `feature-extraction` pipeline running `Xenova/all-MiniLM-L6-v2` quantized in Node)
        - the Jev decider, through the `@inob/proxy` handler in-process, only when `JEV_API_KEY` is set
      - It records each call's latency and accuracy, ignoring the local model's load time.
      - Columns: decider, median latency, p95 latency, accuracy, cost, works offline. Cost is "free (on device)" for local and keyword. For Jev, write the per-call price only if `INOB_JEV_COST_PER_CALL` is set, otherwise "see Jev pricing". Do not invent prices.
      - Without a key, the Jev row says "not measured" and gives the reason ("no JEV_API_KEY at run time").
      - The table header line states the date, the device, and the dataset size.
      - It writes `docs/bench/decider.md` and replaces the README block between the `bench:decider` markers.
    - _Requirements: 28.5, 88.1, 88.2, 88.3_
  - [ ] 41.2 Implement `scripts/bench-perf.mjs`
    - Create `scripts/lib/perf-report.mjs` with `renderPerfReport(results, meta)`. Each row is `{ budget, target, measured, status: "pass" | "fail" | "not measured", note }`.
    - Create `scripts/lib/perf-fixtures.mjs` with `makeStepBenchConfig()`, a valid `object.yaml` config with exactly 20 state vars, 20 `on` handler entries, and 20 `when` guards.
    - Create `scripts/bench-perf.mjs`. It imports from the built `dist/` packages and measures budgets 1 to 5 from design § "Performance budgets":
      1. Fast lane, event to reactions: run 1000 events through the runtime fast lane with a stub renderer and audio sink. Measure p95.
      2. `step` with the 20/20/20 config: 2000 iterations after warm-up. Measure p95.
      3. Local decider, 1 input with 4 questions after load: p95. Mark "not measured" when the model cannot load offline.
      4. Tier-1 reply to the start of Web Speech playback: from the `text` event to the stub `SpeechOutput.speak` call. Measure p95. Note that this is a Node approximation.
      5. Tier-3 time to first audio: measure the median TTFT through `INOB_BENCH_PROXY_URL` and the time until the first sentence is ready, when that URL is set. Otherwise mark "not measured" with the reason.
    - Add a bundle row for each built project with a `dist/.vite/manifest.json`. Sum the gzipped size of the entry chunk and its static imports, and compare the sum to 1.5 MB.
    - Add a `getScreenBounds` row (target 0.5 ms p95 per Object): load the `glb/sample.glb` fixture into a headless `GlbRenderer` with a stub `StageContext`, call `getScreenBounds()` 2000 times over random camera poses after warm-up, and measure p95. Note that this is a Node approximation of the Reference_Laptop.
    - Write `docs/bench/perf.md` and print the table. Exit 0 by default. With `--strict`, exit 1 when any measured row fails.
    - _Requirements: 89.1, 89.2, 89.3, 89.4, 89.5, 89.7, 89.8, 92.7_
  - [ ] 41.3 Implement the bundle secret scan
    - Create `scripts/check-bundle-secrets.mjs`. Export a pure `scanDirForValues(dir, values)` that returns each file and value found, checking `.js`, `.mjs`, `.css`, `.html`, and `.map` files.
    - The CLI does the following:
      - Generates random 40-character fake values for every Key_Name and setting in `.env.example`.
      - Builds each present project (`npm run build --workspace <project>`) with those values set in the child process environment. Only `VITE_INOB_PUBLIC_*` values may reach the bundle, so they are excluded from the scanned value list.
      - Scans each `project-*/dist`, prints every hit, and exits 1 on any hit.
      - Prints a skip message and exits 0 when no project folder exists.
      - Never touches the real `.env`.
    - Add the root script `"check:secrets": "node scripts/check-bundle-secrets.mjs"`.
    - _Requirements: 60.5, 60.6, 84.9_
  - [ ] 41.4 Make `check:demo` testable
    - Refactor `scripts/check-demo.mjs` (task 32.1) to export `checkDemo({ proxyUrl, urls, fetch })` and `readDemoUrls(env, readmeText)`.
    - `readDemoUrls` reads the URLs from `INOB_DEMO_PROXY_URL`, `INOB_DEMO_URL_1`, and `INOB_DEMO_URL_2`, or else from the README `<!-- demo:... -->` lines from task 40.2. `TBD` counts as unset.
    - When run directly, the script uses the real `fetch` with a 10 s timeout per call. It exits 1 on any failure and prints `demo URLs not set` and exits 1 when the URLs are unset.
    - _Requirements: 65.4, 63.5_
  - [ ] 41.5 Write unit tests for the benchmarks, the bundle scan, and the demo check
    - Create `skeleton/test/bench.test.ts`:
      - `median` and `p95` on known arrays, including length 1 and an even length.
      - `renderDeciderTable` output has the six column headers and the date, device, and dataset-size line, and the Jev row says "not measured" with the reason when given no Jev results.
      - `replaceBlock` changes only the text between the markers, gives the same result when run twice, and throws when a marker is missing.
      - The dataset has at least 50 entries, and every label is valid for its question.
      - `makeStepBenchConfig()` parses with core with zero issues and has exactly 20, 20, and 20 entries.
      - `renderPerfReport` contains the five budget rows, the bundle row, and the `getScreenBounds` row.
    - Create `skeleton/test/bundle-secrets.test.ts`: `scanDirForValues` finds a planted value in a temp `dist/assets/x.js` and finds nothing in a clean dir. When `project-1/` and `project-2/` exist, run the full CLI with a 300 s timeout and expect exit 0. Otherwise skip with `it.skipIf` and a message naming the missing projects.
    - Create `skeleton/test/check-demo.test.ts` with an injected fake `fetch`: all 200 gives 0; a failed health check gives 1; a project page with status 500 gives 1; a network error gives 1; `TBD` URLs give "demo URLs not set" and 1; env values override README values.
    - _Requirements: 28.5, 60.5, 63.5, 65.4, 84.9, 88.1, 88.2, 88.3, 89.2, 89.8, 92.7_
  - [ ] 41.6 Pin the Runtime_Asset_List and generate the Adapters README asset block
    - Create `scripts/pin-runtime-assets.mjs`. It reads `package-lock.json` and rewrites each `npm-copy` entry's `version` in `skeleton/packages/inob-adapters/runtime-assets.json` to the exact installed version. For each `remote` Hugging Face entry, replace `<commit>` with a commit hash looked up at build time; if the network is unavailable, ask the user and do not invent hashes. Confirm the WASM and worklet file names against the installed packages and fix the `files` lists (design open decision 5).
    - Create `scripts/gen-assets-readme.mjs`. It writes the asset table (id, group, kind, source, version, size, license, loader) and the per-group CSP source list into the Adapters README between `<!-- assets:start -->` and `<!-- assets:end -->`, reusing `replaceBlock` from `scripts/lib/bench-stats.mjs`. Running it twice gives the same file.
    - _Requirements: 93.1, 93.2, 93.11_
  - [ ] 41.7 Implement the Vite Asset_Plugin
    - Create `skeleton/packages/inob-adapters/src/vite/index.ts` from design § "./vite" (Node only): `inobAssets({ include, proxyUrl?, overrides? })` and `cspHeader(options)`.
    - On build, copy every `npm-copy` file of the included groups into `<outDir>/inob-assets/<group>/`; in the dev server, serve the same paths with the right MIME types. A missing file fails the build with an error naming the asset id and the expected path. An installed version different from the pin prints a warning naming the package and both versions.
    - Provide `virtual:inob-assets`, whose default export is the `defaultAssetConfig` for the build, so apps call `configureAssets` with it. Inject `buildCsp(...)` into `index.html` as a `meta` tag; `cspHeader` returns the same policy string.
    - Point the `./vite` export at `dist/vite/index.js`. It may be imported only from Vite or build configuration files (2.12).
    - _Requirements: 2.12, 61.6, 93.3, 93.4, 93.5, 93.6, 93.7, 93.9, 93.10_
  - [ ] 41.8 Write the Asset_Plugin tests
    - Create `skeleton/packages/inob-adapters/test/fixtures/vite-app/` (an `index.html`, a `main.ts`, and a `vite.config.ts` using `inobAssets`) and `test/vite-plugin.test.ts`, which runs `vite.build()` with `logLevel: "silent"` into a temp `outDir`. Cases from the design `vite` row: `include: ["vision", "vad"]` puts every listed file under `dist/inob-assets/<group>/`; a fixture package without `vision_wasm_internal.wasm` fails naming `vision.wasm-dir` and the path; a pin of `0.0.1` warns naming the package and both versions; `index.html` contains the CSP `meta` tag with each listed source; `virtual:inob-assets` has every included id; the dev server answers `/inob-assets/vad/vad.worklet.bundle.min.js` with 200 and `text/javascript`.
    - Extend `test/csp.property.test.ts`: Property 47 also asserts `cspHeader(o)` equals the policy in the injected meta tag; and a README-sync case regenerates the asset block with `scripts/gen-assets-readme.mjs` logic and compares it with the committed Adapters README block.
    - _Requirements: 85.7, 93.4, 93.5, 93.6, 93.9, 93.10, 93.11_
  - [ ] 41.9 Pin, serve, and document the `segmenter` asset group
    - In `scripts/pin-runtime-assets.mjs`, pin `segmenter.wasm-dir` to the installed `@mediapipe/tasks-vision` version (the same pin as `vision.wasm-dir`) and confirm the `segmenter.magic-touch` URL and its versioned path. If the network is unavailable, ask the user; do not invent a URL.
    - Make `scripts/gen-assets-readme.mjs` write the two `segmenter` rows and a `segmenter` CSP source list (`connect-src https://storage.googleapis.com`). In the Adapters README, document `createSegmenter()` under `./vision` with a usage example that removes the background of a user-picked photo, and state that it runs fully in the browser.
    - Confirm that `inobAssets({ include: ["segmenter"] })` copies the WASM files to `<outDir>/inob-assets/segmenter/` and serves them in dev through the `AssetGroup` type from task 19.13, with no other plugin change.
    - _Requirements: 51.7, 93.1, 93.3, 93.4, 93.11, 93.12_
  - [ ] 41.10 Write Asset_Plugin tests for the `segmenter` group
    - Extend `test/vite-plugin.test.ts`: `include: ["segmenter"]` puts the `@mediapipe/tasks-vision` WASM files under `dist/inob-assets/segmenter/`; `virtual:inob-assets` has `segmenter.wasm-dir` and `segmenter.magic-touch`; the injected CSP `connect-src` contains `https://storage.googleapis.com`; the README-sync case includes the `segmenter` rows.
    - _Requirements: 85.7, 93.1, 93.4, 93.12_

- [ ] 42. [Phase 8: Docs, licensing, benchmarks, traceability] Coverage-map and traceability tests
  - [ ] 42.1 Implement the coverage-map and traceability suite
    - Create `skeleton/test/lib/trace.mjs` with the pure functions below, and `skeleton/test/coverage-map.test.ts`, implementing design § "Coverage-map and traceability tests (Requirement 90.5, 90.6)". No task above created these files.
    - `missingFiles(root, list)` checks the design's `REQUIRED_TEST_FILES` list, copied verbatim, including its "gap closure" block (every gap-closure test file from tasks 1.8, 5.5, 6.6–6.10, 14.9, 15.6, 15.7, 19.7, 19.9, 19.10, 19.12, 20.14, 20.15, 20.17, 20.19, 20.21, 20.22, 20.24, 25.6–25.8, 25.10, 25.12, 25.14, 25.16, 25.19, 34.4, 35.8, 35.9, 35.11, and 41.8). Add the UI test files from tasks 34.3 and 35.8–35.10, because they test `@inob/runtime/ui` Public_Modules.
    - `untestedPublicModules(root)` checks Requirement 90.1. For each of the six packages, read the source modules re-exported by every `exports` barrel. Each module must be imported (by relative path `../src/<module>.js`) by at least one `test/**/*.test.ts` file in the same package. The failure message names each untested module.
    - `checkPropertyTags(root, reqIndex)` applies these fixes to the design:
      - Walk the directories recursively. Do not use the experimental `node:fs/promises` `glob`.
      - Read every leading `//` comment line, not only the first 3 lines, because a file may hold several properties.
      - Check each `n.m` reference against `reqIndex`, which `parseRequirementIndex(requirementsMd)` builds by counting the numbered criteria under each `### Requirement N` heading of `.kiro/specs/inob-skeleton/requirements.md` (Requirements 1–98). The design version only checks `n <= 98`.
      - Assert that the tags across all files cover Properties 1–50 and that each property number appears in exactly one file.
    - Each test failure message names every missing file, untested module, or bad tag.
    - The `untestedPublicModules` check covers the gap-closure barrels too: `@inob/scan/browser`, `@inob/adapters/assets`, `@inob/adapters/look`, and `@inob/adapters/vite`.
    - _Requirements: 90.1, 90.4, 90.5, 90.6, 83.1_
  - [ ] 42.2 Write unit tests for the traceability helpers
    - Create `skeleton/test/trace.test.ts` with fixture trees under `skeleton/test/fixtures/trace/`:
      - A missing listed file is named in the result.
      - A property test without a tag is reported.
      - A tag naming `99.1` is reported as an unknown requirement, and a tag naming `98.14` is accepted.
      - A tag naming `5.99` is reported as an unknown criterion.
      - A duplicate property number in two files is reported.
      - An exported module with no importing test is named.
      - A clean fixture passes.
    - Also test `parseRequirementIndex` against a three-requirement markdown sample.
    - _Requirements: 90.5, 90.6_

- [ ] 43. Final checkpoint: full suite and acceptance
  - Run these commands in order: `npm install`, `npm run check:boundaries`, `npm run build` (including `build:lambda`), `npm test`, `npm run validate:assets`, `npm run check:secrets`, and `npm run bench:perf`. Each must exit 0. If any fails, fix the cause and rerun the whole list.
  - Run `npm run bench:decider`. It downloads the local embedding model on first run; if the network is unavailable, ask the user before skipping. Confirm that `docs/bench/decider.md` and the README decider block were written.
  - Run `npm run check:demo` only when the demo URLs are set. Do NOT run `npm run deploy:proxy`.
  - Confirm that Properties 1–50 each have exactly one tagged, passing property test, and that the coverage-map and traceability tests pass. Confirm `npm run check:boundaries` covers the 2.11, 2.12, 98.14, and `./look` rules with zero findings, and that `bench:perf` reports the `getScreenBounds` row.
  - After this gate passes, the sibling specs `dr-bonez-anatomy-tutor` (project-1) and `slash-a-fiend-camera-slasher` (project-2) may start.
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- **Dependent specs:** project-1 (spec `dr-bonez-anatomy-tutor`) and project-2 (spec `slash-a-fiend-camera-slasher`) are built on this skeleton. Neither may start until every checkpoint in this plan (tasks 2, 7, 13, 18, 21, 26, 33, 36, 39, and the final checkpoint 43) has passed.
- **The apps rely on the gap-closure APIs, with no interim workarounds.** project-1 (`dr-bonez-anatomy-tutor`, gaps G1–G10) and project-2 (`slash-a-fiend-camera-slasher`, gaps G1, G2, G4, G6–G20) call these skeleton APIs directly: Part `detach`/`attach`/`movePart`, `setPartOpacity`/`setOpacity`, `clearHighlights`, and `pick` returning `{ hit, part }` (tasks 19.1–19.10); `claim` and `onBeforeReply` (6.5, 20.3, 20.20); GLB mouth morphs (14.2, 19.3); AI Tags on the `reaction` channel (20.1, 20.5); captions and `hide` (35.3, 35.4); `speech_start`/`speech_end` (20.16, 20.4); Stage background, lighting, fog, and framing (20.23, 35.1); the Runtime_Asset_List, `@inob/adapters/vite`, and the CSP (19.11, 19.13, 41.6–41.9); `createSegmenter` (25.15); `runtime.look` resolving to the validated reply (25.17); root vitest `project-*` configs (1.1, 1.8); `runtime.camera` (25.9); Pointer_Fallback `input` and `setKeyboardAnchor` (25.1); `getScreenBounds` and Slot_Rects (19.3–19.5, 35.1); `addObjectFromFiles` (20.18, 20.20); `@inob/scan/browser` (15.5); Chat_Box targets (35.2); App_Settings (34.2, 35.4); `pause`/`resume` (20.13, 20.20); `after_ms` and `by_state` (6.5, 20.13); and Emit_Entry payloads with `fanout.skip` (6.4, 20.1). The app-design follow-ups are `RuntimeOptions.transports` (20.25, 30.1), `getSettingsStore()` (34.5), and `<inob-stage>` `assignSlot` (35.14). The sibling specs must not copy, patch, or shim any of these.
- **Phase numbering differs from the design.** Design § "Build phase plan with test gates" lists 9 phases (0–8), with the UI kit in phase 7 and the Kiro config, Power, and docs in phase 8. This plan follows the user's order: Phase 6 is the UI kit, Phase 7 is the Power, recipes, and template, and Phase 8 is docs, licensing, benchmarks, and traceability. The Kiro steering files, hooks, and `mcp.json` are created early, in tasks 1.5–1.7 and 17.3. The gap-closure placement table in the Overview and fix 7 list where each design-phase gap item lands in this plan.
- **Requirement 53 was rewritten.** Its old criteria 53.2–53.5 are now 53.6–53.9 (image part to `/llm`, 1 MB limit, memory-only image data, missing Gemini entry). Tasks 27.1, 27.2, 28.3, 28.6, and 30.2 use the new numbers; 53.1–53.5 and 53.10 are the User_Image, consent, and re-encoding rules of tasks 25.11–25.14, 35.12, and 35.13. The added 53.11 and 53.12 (look resolves to the validated reply) are tasks 25.17–25.19.
- **Test sub-tasks are required, not optional.** No sub-task is marked `*`. Task 19.7 (GLB and VRM renderer tests) was optional before; it is now required because the coverage map lists `glb-renderer.test.ts`, and it falls back to code-built meshes if `GLTFLoader.parse` cannot run under happy-dom.
- Property tests cover Properties 1–50 from design § "Correctness Properties"; Properties 28–49 are the gap-closure properties and Property 50 is the app-design follow-up property (task 35.15), each in exactly one file named in its task.
- Each task lists the requirement criteria it covers (`_Requirements: X.Y_`). Property test sub-tasks name their property number from design § "Correctness Properties" and the criteria they validate.
- Checkpoints run fixed commands. When a command fails, fix the cause and rerun all of that checkpoint's commands before moving on.
- No task deploys anything. `npm run deploy:proxy` and Amplify setup are the user's decision.
- Tasks that need downloads (CC0 assets, fonts, the plugin schema, recipe version pins, the embedding model for `bench:decider`) must ask the user when the network is unavailable. Never invent license data, version pins, or prices.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.5", "1.6", "1.7"] },
    { "id": 2, "tasks": ["1.4"] },
    { "id": 3, "tasks": ["1.8"] },
    { "id": 4, "tasks": ["2"] },
    { "id": 5, "tasks": ["3.1"] },
    { "id": 6, "tasks": ["3.2", "3.3"] },
    { "id": 7, "tasks": ["3.4", "3.5", "4.1"] },
    { "id": 8, "tasks": ["4.2", "4.3", "5.1"] },
    { "id": 9, "tasks": ["4.4", "5.2", "5.3", "6.1"] },
    { "id": 10, "tasks": ["5.4", "6.2", "6.3"] },
    { "id": 11, "tasks": ["5.5", "6.4"] },
    { "id": 12, "tasks": ["6.5"] },
    { "id": 13, "tasks": ["6.6", "6.7", "6.8", "6.9", "6.10"] },
    { "id": 14, "tasks": ["7"] },
    { "id": 15, "tasks": ["8.1", "9.1", "9.2", "10.1", "11.1"] },
    { "id": 16, "tasks": ["8.2", "8.3", "9.3", "9.4", "10.2", "11.2", "11.3"] },
    { "id": 17, "tasks": ["8.4", "8.5", "11.4"] },
    { "id": 18, "tasks": ["12.1"] },
    { "id": 19, "tasks": ["13"] },
    { "id": 20, "tasks": ["14.1", "14.5"] },
    { "id": 21, "tasks": ["14.2", "14.4"] },
    { "id": 22, "tasks": ["14.3", "14.8"] },
    { "id": 23, "tasks": ["14.6", "14.9"] },
    { "id": 24, "tasks": ["14.7", "15.1"] },
    { "id": 25, "tasks": ["15.2", "15.5"] },
    { "id": 26, "tasks": ["15.3", "15.7", "16.1"] },
    { "id": 27, "tasks": ["15.4", "15.6", "16.2", "17.1"] },
    { "id": 28, "tasks": ["17.2"] },
    { "id": 29, "tasks": ["17.3"] },
    { "id": 30, "tasks": ["18"] },
    { "id": 31, "tasks": ["19.1", "19.8", "19.11", "20.1", "20.13", "20.16", "20.23"] },
    { "id": 32, "tasks": ["19.2", "19.3", "19.5", "19.9", "19.12", "19.13", "20.2", "20.8", "20.14", "20.15", "20.17", "20.18", "20.24"] },
    { "id": 33, "tasks": ["19.4", "19.10", "19.14", "20.3", "20.4", "20.19"] },
    { "id": 34, "tasks": ["19.6", "20.5", "20.9", "20.11"] },
    { "id": 35, "tasks": ["19.7", "20.6", "20.10", "20.22"] },
    { "id": 36, "tasks": ["20.20"] },
    { "id": 37, "tasks": ["20.7", "20.12", "20.25"] },
    { "id": 38, "tasks": ["20.21", "20.26"] },
    { "id": 39, "tasks": ["21"] },
    { "id": 40, "tasks": ["22.1", "23.1", "25.1", "25.11"] },
    { "id": 41, "tasks": ["22.2", "23.2", "23.4", "25.2", "25.3", "25.6", "25.7", "25.8", "25.12", "25.15"] },
    { "id": 42, "tasks": ["23.3", "25.9", "25.16"] },
    { "id": 43, "tasks": ["23.5", "24.1"] },
    { "id": 44, "tasks": ["24.2", "25.4", "25.10", "25.13"] },
    { "id": 45, "tasks": ["25.5", "25.14", "25.17"] },
    { "id": 46, "tasks": ["25.18", "25.19"] },
    { "id": 47, "tasks": ["26"] },
    { "id": 48, "tasks": ["27.1", "28.1"] },
    { "id": 49, "tasks": ["27.2", "27.3", "28.2", "28.4"] },
    { "id": 50, "tasks": ["28.3", "28.5"] },
    { "id": 51, "tasks": ["28.6", "29.1"] },
    { "id": 52, "tasks": ["29.2", "29.3", "31.1"] },
    { "id": 53, "tasks": ["30.1", "31.2"] },
    { "id": 54, "tasks": ["30.2", "31.3"] },
    { "id": 55, "tasks": ["32.1"] },
    { "id": 56, "tasks": ["32.2"] },
    { "id": 57, "tasks": ["33"] },
    { "id": 58, "tasks": ["34.1", "34.2"] },
    { "id": 59, "tasks": ["34.3", "34.4", "34.5", "35.1", "35.2", "35.5", "35.6", "35.12"] },
    { "id": 60, "tasks": ["35.3", "35.4", "35.11", "35.13", "35.14"] },
    { "id": 61, "tasks": ["34.6", "35.7", "35.8", "35.9"] },
    { "id": 62, "tasks": ["35.10", "35.15"] },
    { "id": 63, "tasks": ["36"] },
    { "id": 64, "tasks": ["37.1", "37.2", "37.3", "38.1", "38.3"] },
    { "id": 65, "tasks": ["37.4", "38.2"] },
    { "id": 66, "tasks": ["39"] },
    { "id": 67, "tasks": ["40.1", "41.1", "41.3", "41.7"] },
    { "id": 68, "tasks": ["40.2", "41.2", "41.4", "41.6"] },
    { "id": 69, "tasks": ["40.3", "41.9"] },
    { "id": 70, "tasks": ["40.4", "41.5", "41.8"] },
    { "id": 71, "tasks": ["41.10", "42.1"] },
    { "id": 72, "tasks": ["42.2"] },
    { "id": 73, "tasks": ["43"] }
  ]
}
```
