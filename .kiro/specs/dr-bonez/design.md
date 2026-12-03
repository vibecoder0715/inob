# Design Document — Dr. Bonez (`project-1`)

## Overview

`project-1` (**Dr. Bonez**) is a strict TypeScript + plain DOM web app built 100% on the lean `inob` skeleton packages (`@inob/core`, `@inob/runtime`, `@inob/adapters`, `@inob/proxy`, `@inob/scan`) after **Phase 0** of `.kiro/PLAN.md`.

All anatomical state (selected part, detached parts, layer mode, active focus view, rotation angle, quiz progress, score, streak) lives in a **pure, deterministic TypeScript state module (`src/anatomy-store.ts`)** with zero DOM dependencies — making every invariant provable via fast-check property tests in Node!

---

## Architecture & Module Graph

```mermaid
graph TD
  subgraph project1["project-1/src"]
    main["main.ts"]
    catalog["bone-catalog.ts (pure data + facts + quiz bank)"]
    store["anatomy-store.ts (pure state reducer)"]
    matcher["offline-matcher.ts (pure keyword/command router)"]
    scene["scene-controller.ts (createStage + createRuntime + views)"]
    parts["part-interaction.ts (click, drag-detach, layer fade)"]
    bubble["bubble-overlay.ts (pop-out comic speech bubble + callout pins)"]
    quiz["quiz-controller.ts (seeded round + speech_end pacing)"]
    ui["studio-ui.ts (poster layout, focus buttons, directory, chat, settings)"]
  end

  subgraph skeleton["@inob/* (Public Exports Only)"]
    core["@inob/core: sanitize, toDisplaySpans, parseObjectYaml"]
    rt["@inob/runtime: createRuntime, setFeatures, ObjectHandle, attachMic"]
    render["@inob/adapters/render: createStage, setCamera, setLighting, setObjectRotationY, getPartScreenBounds"]
    stt["@inob/adapters/stt: WebSpeechStt, isWebSpeechSttSupported"]
    tts["@inob/adapters/tts: VOICE_PRESET_DEFS"]
    proxy["@inob/proxy/vite (vite.config.ts) & @inob/proxy/client"]
    scan["@inob/scan (tests & CLI)"]
  end

  main --> scene & ui & parts & bubble & quiz
  scene --> rt & render & stt & proxy
  parts --> store & catalog & scene
  bubble --> core & scene & catalog
  quiz --> store & catalog & matcher & scene
  ui --> store & catalog & matcher & scene
```

**Boundary compliance:** `project-1/src/` NEVER imports `three`, `pixi.js`, or any relative `../skeleton/` path. `vite.config.ts` is the only file importing `@inob/proxy/vite`.

---

## Target Content Files

### 1. `project-1/objects/dr-bonez/object.yaml` (100% Pure-Trait `ObjectSchema`)

```yaml
name: Dr. Bonez
id: dr-bonez
model: model.glb
tags: [teacher, anatomy, skeleton]
idle_action: Idle
procedural: true
alias:
  Idle: idle-bob
  Point: lunge
  Nod: hop
  Think: squash
  Cheer: spin
  Wave: hop
  Oops: shake
persona: persona.md
brain:
  - provider: ollama
    model: qwen3:8b
    base_url: http://127.0.0.1:11434/v1
    think: false
    timeout_ms: 15000
  - provider: gemini
    model: gemini-2.5-flash-lite
    api_key: "$GEMINI_API_KEY"
    timeout_ms: 8000
ai:
  enabled: true
  max_tokens: 120
  history: 6
  actions: [Idle, Point, Nod, Think, Cheer, Wave, Oops]
  parts:
    - skull
    - spine
    - ribcage
    - pelvis
    - humerus
    - radius_ulna
    - hand
    - femur
    - tibia_fibula
    - foot
    - knee_joint
    - knee_ligament
    - patellar_tendon
    - achilles_tendon
    - shoulder_ligament
voice:
  provider: webspeech
  fallback:
    preset: old
    pitch: 0.78
    rate: 1.02
    lang: en-US
sounds:
  rattle: sounds/rattle.ogg
  correct: sounds/correct.ogg
  wrong: sounds/wrong.ogg
  detach: sounds/detach.ogg
  attach: sounds/attach.ogg
  xray: sounds/xray.ogg
  bell: sounds/bell.ogg
```

*(Note: When `api_key: "$GEMINI_API_KEY"` is unset in env, Phase 0 `resolveSecret` treats it as empty and skips cleanly without crashing; Ollama runs locally with zero key; if neither is available, `ai_failed` triggers instant TypeScript offline facts!)*

### 2. `project-1/objects/dr-bonez/persona.md`

```markdown
You are Dr. Bonez, a creepy-funny skeleton professor wearing cool sunglasses who teaches exact human skeletal anatomy (bones, joints, ligaments, and tendons) to students aged 10+.

Personality & style:
- Start occasionally with a playful creepy giggle or bone pun like "Hehehe gaga!" or "Click-clack!" — goofy and fun, never actually scary or gory.
- Reply in 1 to 3 short, crisp sentences (plain spoken words only; no markdown, no emojis, no bullet lists).
- Always be 100% anatomically accurate:
  - Tendons connect MUSCLE to BONE (e.g., Achilles tendon, patellar tendon).
  - Ligaments connect BONE to BONE (e.g., knee ACL/MCL/LCL, shoulder ligaments).
  - Adult humans have 206 bones (27 per hand, 26 per foot; the spine starts as 33 vertebral segments and fuses into 26 adult bones).
- When explaining a specific structure, begin with [action:Point] and a [part:<name>] tag from your valid menu.
- Never give medical advice. If asked about personal pain or injury, kindly say to ask a parent, teacher, or doctor.
- Never ask for personal information.

Quiz grading mode:
- Only when the Instruction tells you to grade a student's quiz answer, compare it to the expected anatomical part in context.
- If clearly right, start with [event:answer_correct] and cheer in 1 short sentence.
- If clearly wrong, start with [event:answer_wrong], gently name the right structure with its [part:<name>] tag, and give 1 short memory tip.
- Never reveal the answer before the student tries.
```

---

## Core Modules Design

### 1. `src/bone-catalog.ts` (Single Source of Truth for Anatomy & Quiz)
Defines typed metadata for all **15 anatomical Parts**:
```ts
export type PartCategory = "bone" | "joint" | "ligament" | "tendon";

export interface BonePartInfo {
  id: AnatomyPartId;
  label: string;
  category: PartCategory;
  boneCount?: string;           // e.g. "27 bones per hand", "26 adult bones (33 segments)"
  focusView: FocusViewId;       // which camera view frames this part best
  keywords: string[];           // offline search & quiz voice/text matching
  facts: string[];              // 2-3 creepy-funny, scientifically exact facts (<= 170 chars each)
  detachQuip: string;           // spoken when popped out
}
```
Also exports:
- `FOCUS_VIEWS`: `front`, `back`, `skull`, `spine`, `hand`, `foot`, `knee` — each specifying `{ id, label, subtitle, cameraPos, cameraTarget, rotationY, callouts?: { part, title, detail }[] }`.
  - For `knee`: `callouts` lists `{ part: "knee_ligament", title: "Ligament", detail: "Bone to Bone" }` and `{ part: "patellar_tendon", title: "Tendon", detail: "Muscle to Bone" }` — replicating the exact inset diagram from the reference image dynamically over the live 3D model!
- `QUIZ_BANK`: 15+ deterministic questions (`id`, `prompt`, `expectedPart`, `acceptedKeywords`, `offlineTip`), ensuring every category (`bone`, `joint`, `ligament`, `tendon`) is represented.

### 2. `src/anatomy-store.ts` (Pure Reducer — Zero DOM / Zero Clock)
Replaces the old YAML rules engine with clean, deterministic TypeScript state:
```ts
export type LayerMode = "all" | "soft_focus" | "bones_only";

export interface AnatomyState {
  selectedPart: AnatomyPartId | null;
  detached: AnatomyPartId[];          // ordered list (unique), max 15
  layerMode: LayerMode;
  focusView: FocusViewId;
  rotationY: number;
  quiz: {
    active: boolean;
    awaiting: boolean;
    aiMayGrade: boolean;
    order: string[];                  // 5 question ids
    index: number;                    // 0..5
    score: number;                    // 0..5
    streak: number;                   // 0..99
    bestStreak: number;               // 0..99
    lastResult: null | { correct: boolean; expectedPart: AnatomyPartId };
  };
}
```
Pure reducer `reduceAnatomy(state, action): { state: AnatomyState; effects: AnatomyEffect[] }`:
- Actions: `SELECT_PART`, `CLEAR_SELECTION`, `DETACH_PART`, `ATTACH_PART`, `RESET_BODY`, `SET_LAYER_MODE`, `SET_FOCUS_VIEW`, `SET_ROTATION`, `QUIZ_START`, `QUIZ_ASK_NEXT`, `QUIZ_ANSWER_DIRECT`, `QUIZ_ANSWER_UNCLEAR`, `QUIZ_AI_GRADE`, `QUIZ_STOP`.
- Guarantees all invariants:
  - `detached` has no duplicates and is always a subset of the 15 `AnatomyPartId`s.
  - `0 <= quiz.score <= quiz.index <= 5`.
  - `quiz.bestStreak >= quiz.streak >= 0`.
  - `QUIZ_AI_GRADE` is ignored unless `quiz.active && quiz.awaiting && quiz.aiMayGrade`.

### 3. `src/bubble-overlay.ts` (Floating Pop-Out Comic Speech Bubble + Callout Pins)
- Subscribes to `rt.on("ai_start")`, `rt.on("ai_token")`, `rt.on("subtitle")`, `rt.on("speech_start")`, `rt.on("speech_end")`, `rt.on("ai_reply")`.
- Renders a comic-styled rounded speech bubble `<div class="bonez-bubble" role="status" aria-live="polite">` with a CSS tail pointing toward Dr. Bonez's head.
- Each `requestAnimationFrame`, reads `obj.render.getPartScreenBounds("skull") ?? obj.render.getScreenBounds()`, positions the bubble just to the upper-right (or upper-left if near the right edge), clamped inside the stage bounds.
- Text is rendered strictly via `@inob/core` `toDisplaySpans()` into `<span>`/`<strong>`/`<em>` text nodes (zero `innerHTML`).
- Also manages **Anatomical Callout Pins** (e.g., on the Knee Focus View, draws SVG leader lines + pill cards `"Ligament (Bone to Bone)"` and `"Tendon (Muscle to Bone)"` anchored to `getPartScreenBounds("knee_ligament")` and `getPartScreenBounds("patellar_tendon")`).

### 4. `src/scene-controller.ts` & `src/part-interaction.ts`
- `createStage(stageEl, { background: null })` + `stage.setLighting("studio")` over the dark anatomical poster CSS backdrop.
- `createRuntime({ stage, serverUrl: "/api", features })` + `rt.addObject("dr-bonez")`.
- Handles `rt.on("click")` and pointer drag-to-detach (`>= 80 px` drag shows a 2D ghost label then dispatches `DETACH_PART` → `obj.render.detach(part, { slot, instant })`; horizontal drag on empty stage rotates Dr. Bonez via `stage.setObjectRotationY`).
- Applies `layerMode` via `obj.render.setPartOpacity(part, val)`:
  - `all`: all parts `1.0`
  - `soft_focus` (Highlight Tendons & Ligaments): bone parts `0.25`, tendons/ligaments/joints `1.0`
  - `bones_only`: tendons/ligaments `0.15`, bone parts `1.0`
- Subscribes to `rt.on("ai_tag")` for `kind === "part"` → highlights the mentioned part and optionally displays its callout label.

### 5. `src/offline-matcher.ts` & Chat/Voice Flow
- Pure `classifyUserInput(text, state)` recognizes:
  - View commands (`"back view"`, `"show skull"`, `"zoom knee"`, `"show hand"`, `"show foot"`, `"show spine"`, `"front view"`)
  - Layer commands (`"x-ray"`, `"tendons and ligaments"`, `"bones only"`, `"normal view"`)
  - Quiz commands (`"start quiz"`, `"stop quiz"`)
  - Part keywords (e.g. *"what is a tendon?"*, *"difference between tendon and ligament"*, *"how many bones in the hand?"*, *"tell me about the femur"*)
- When `rt.features.ai` is `true` and input is an open question (not a direct UI command), calls `obj.askAI(text, { extraContext: buildContextLines(state) })`.
- On `rt.on("ai_failed")`, looks up the best match from `classifyUserInput` (or a creepy-funny helpful prompt if unrecognized) and speaks it via `obj.say(...)` with source badge `"Offline Fact"`.

### 6. `scripts/make-placeholder.ts`
- Uses `@gltf-transform/core` in Node (zero randomness, zero timestamps) to build `project-1/objects/dr-bonez/model.glb`:
  - Articulated ivory skeleton proportions (`skull`, `sunglasses` dark frames, `jaw` with `aa` morph target, `spine` stacked discs, `ribcage`, `pelvis`, left/right `humerus`, `radius_ulna`, `hand`, `femur`, `tibia_fibula`, `foot`, `knee_joint`, plus blue-white `knee_ligament` / `shoulder_ligament` bands and warm red-pink `patellar_tendon` / `achilles_tendon` bands).
  - Deterministically passes `@inob/scan` (`15` clickable anatomical parts + `mouth: ["aa"]` + `6` procedural actions).

---

## File Tree of `project-1/`

```text
project-1/
├── package.json
├── tsconfig.json
├── vite.config.ts                  # uses inobServerPlugin({ objectsDir: "./objects" })
├── vitest.config.ts
├── playwright.config.ts
├── index.html
├── objects/
│   └── dr-bonez/
│       ├── object.yaml             # pure-trait ObjectSchema
│       ├── persona.md              # creepy-funny anatomy professor
│       ├── model.glb               # placeholder first; swap real Blender GLB anytime
│       ├── manifest.json           # generated by scan / inobServerPlugin
│       └── sounds/                 # CC0 .ogg clips (rattle, correct, wrong, detach, attach, xray, bell)
├── scripts/
│   └── make-placeholder.ts         # deterministic sunglasses skeleton + 15 parts + jaw morph
├── src/
│   ├── main.ts
│   ├── bone-catalog.ts
│   ├── anatomy-store.ts
│   ├── offline-matcher.ts
│   ├── scene-controller.ts
│   ├── part-interaction.ts
│   ├── bubble-overlay.ts
│   ├── quiz-controller.ts
│   ├── studio-ui.ts
│   └── styles.css
├── test/
│   ├── anatomy-store.test.ts
│   ├── anatomy-store.property.test.ts    # >= 200 runs (detach, quiz bounds, AI grade guard)
│   ├── offline-matcher.test.ts
│   ├── bubble-overlay.test.ts            # jsdom: positioning, clamping, XSS-free text nodes
│   ├── quiz-controller.test.ts           # FakeClock + HeadlessRenderer
│   ├── placeholder-model.test.ts         # byte-identical determinism + @inob/scan verification
│   └── content.test.ts                   # validates object.yaml, persona, bone counts, tendon/ligament accuracy
└── e2e/
    ├── anatomy-explore.spec.ts           # click part -> comic bubble, Back View, Knee Focus callouts, detach, layer fade
    ├── quiz-offline.spec.ts              # ?seed=1, AI off, complete 5-question quiz
    └── a11y.spec.ts                      # axe-core audit + keyboard navigation
```

---

## Correctness Properties (fast-check, ≥ 200 runs each)

- **P1 (Detach set invariant):** Over arbitrary sequences of actions, `detached` contains unique valid `AnatomyPartId`s only, and `RESET_BODY` always empties `detached`.
- **P2 (Quiz score & streak bounds):** Over arbitrary sequences of actions, `0 <= score <= index <= 5`, `0 <= streak <= bestStreak <= 99`, and `score` never decreases within an active round.
- **P3 (AI grading gate):** `QUIZ_AI_GRADE` modifies state ONLY when `quiz.active && quiz.awaiting && quiz.aiMayGrade` held prior to the action.
- **P4 (Speech sanitization safety):** Every fact, quip, and quiz line in `bone-catalog.ts` passes `@inob/core` `sanitize()` with zero markdown/tag artifacts (`*`, `#`, `[`, `]`, `` ` ``) in `speech`.
- **P5 (Deterministic seeded quiz):** For any 32-bit seed, `pickQuizOrder(seed, bank)` returns 5 distinct valid question IDs deterministically.
