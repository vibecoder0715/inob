# Requirements Document — Dr. Bonez (`project-1`)

## Introduction

This spec defines **Dr. Bonez** (`/project-1`), the first showcase application built 100% on the lean `inob` skeleton (`/skeleton`). Read `.kiro/PLAN.md`, `.kiro/steering/boundaries.md`, `.kiro/steering/object-yaml.md`, and `.kiro/steering/skeleton-api.md` before building.

### 1. Concept & Visual Reference

Dr. Bonez is a **creepy-funny human skeletal anatomy teacher** — an anatomically accurate full human skeleton wearing cool dark sunglasses, showing bones, joints, ligaments, and tendons (matching the reference poster aesthetic: dark studio backdrop, crisp anatomical bone + muscle/tendon/ligament rendering, inset detail views, and a Back View).

- **Personality:** Eccentric, goofy, slightly creepy yet warm and enthusiastic skeleton professor who peppers accurate anatomy lessons with silly bone giggles and puns — e.g.:
  > *"Hehehe gaga! This is tendon and ligament! Tendon connects muscle to bone, while ligament connects bone to bone!"*
- **Signature UI:** Every response from Dr. Bonez pops out as a **floating comic speech bubble anchored directly to Dr. Bonez's skull/head** on the 3D stage (with a pointer tail aimed at his jaw and synchronized jaw lip sync), rather than only a flat bottom subtitle bar.
- **No internal soft organs:** Unlike earlier drafts, Dr. Bonez focuses strictly on **exact human skeletal & joint anatomy**: **bones (all 206 adult bones organized into clickable anatomical regions), joints, ligaments (bone-to-bone), and tendons (muscle-to-bone)**.

### 2. Core Principles & Lean Skeleton Contract

1. **Pure-trait `object.yaml`:** `project-1/objects/dr-bonez/object.yaml` contains ONLY valid fields of `@inob/core` `ObjectSchema` (`name`, `id`, `model`, `tags`, `idle_action`, `procedural`, `alias`, `persona`, `brain`, `ai`, `voice`, `sounds`). Zero removed rules-engine keys.
2. **100% Skeleton Reuse:** `project-1` depends on all 5 packages (`@inob/core`, `@inob/runtime`, `@inob/adapters`, `@inob/proxy`, `@inob/scan`), serves its objects via `@inob/proxy/vite` (`inobServerPlugin({ objectsDir: "./objects" })`), renders via `createStage` + `GlbRenderer`, and streams AI + voice + lip sync via `createRuntime` + `ObjectHandle`.
3. **Zero Skeleton Duplication:** App code never imports `three` or `pixi.js` directly, never re-implements tag parsing/sanitization/chunking/TTS/lip sync, and never forks skeleton code.
4. **100% Usable Offline / No AI / No Mic:** Every anatomical click, focus view, layer toggle, detach/inspect action, common Q&A, and quiz round works deterministically in TypeScript with `features.ai = false` and without a microphone.

---

## Functional Requirements

### Requirement 1 — Workspace, Boundaries & Build Gates
1.1 `project-1` is a workspace member named `project-1` with strict TypeScript (`extends ../tsconfig.base.json`), Vite (`inobServerPlugin({ objectsDir: "./objects" })`), Vitest (picked up by root `vitest.config.ts`), and Playwright.
1.2 `project-1/package.json` declares dependencies on `@inob/core`, `@inob/runtime`, `@inob/adapters`, `@inob/proxy`, and `@inob/scan`.
1.3 `npm run check:boundaries`, `npm run build`, `npm test`, and `npm run validate:assets --workspace project-1` all exit 0.
1.4 Committed `project-1/objects/dr-bonez/object.yaml` contains zero raw API keys (local Ollama primary + cloud fallback using `api_key: "$GEMINI_API_KEY"` or `""`).

### Requirement 2 — Exact Anatomical Model, Parts & Placeholder
2.1 Dr. Bonez is a single `.glb` object (`project-1/objects/dr-bonez/model.glb`) wearing dark sunglasses, exposing **15 clickable anatomical Parts** plus jaw lip-sync morph target `aa`:
- **Bones (9 regions covering all 206 adult bones):**
  1. `skull` — Skull (22 cranial & facial bones, plus 6 ear ossicles & hyoid)
  2. `spine` — Spine / Vertebral Column (33 vertebral segments at birth; 26 fused bones in adults: 7 cervical, 12 thoracic, 5 lumbar, sacrum, coccyx)
  3. `ribcage` — Ribcage & Sternum (24 ribs + sternum)
  4. `pelvis` — Pelvis / Pelvic Girdle (2 hip bones / os coxae)
  5. `humerus` — Upper Arm (Humerus)
  6. `radius_ulna` — Forearm (Radius & Ulna)
  7. `hand` — Hand (27 bones per hand: 8 carpals, 5 metacarpals, 14 phalanges)
  8. `femur` — Thigh Bone (Femur — longest & strongest bone in the body)
  9. `tibia_fibula` — Lower Leg (Tibia & Fibula)
  10. `foot` — Foot (26 bones per foot: 7 tarsals, 5 metatarsals, 14 phalanges)
- **Joints, Ligaments & Tendons (5 detailed anatomical structures):**
  11. `knee_joint` — Knee Joint (hinge/synovial joint with patella/kneecap)
  12. `knee_ligament` — Knee Ligaments (ACL / PCL / MCL / LCL — connect **bone to bone**)
  13. `patellar_tendon` — Patellar & Quadriceps Tendon (connects **muscle to bone** across the kneecap)
  14. `achilles_tendon` — Achilles / Calcaneal Tendon (strongest tendon, connects calf muscle to heel bone)
  15. `shoulder_ligament` — Shoulder Joint & Ligaments (ball-and-socket joint stabilized by glenohumeral ligaments)
- **Cosmetic / Lip-sync meshes (non-clickable or mapped to `skull`):** `sunglasses`, `jaw` (with `aa` morph target for `setMouth("aa", weight)`).
2.2 Before the final Blender model is swapped in, a deterministic Node script `project-1/scripts/make-placeholder.ts` (using `@gltf-transform/core`) generates `project-1/objects/dr-bonez/model.glb` containing a visually recognizable articulated skeleton silhouette with sunglasses, bone-ivory meshes, distinct blue-white ligament bands, pink-red tendon/muscle-attachment fibers, all 15 exact Part names above, and the `jaw` `aa` morph target. Running the script twice produces byte-identical output (≤ 2 MB).
2.3 Swapping in a real high-detail Blender GLB requires ONLY replacing `model.glb`, updating `alias` clip names in `object.yaml` if needed, and running `npm run validate:assets --workspace project-1` — zero TypeScript changes.

### Requirement 3 — Creepy-Funny Teacher Persona & Accuracy Guardrails
3.1 Dr. Bonez speaks in character: quirky, slightly spooky-goofy giggles (*"Hehehe gaga!"*, *"Rattle me ribs!"*, *"Click-clack!"*) paired with **100% scientifically accurate** human skeletal anatomy suitable for students age 10+.
3.2 Every canned fact, quiz question, and AI prompt upholds exact anatomical distinctions:
- **Tendon = connects muscle to bone** (e.g., Achilles tendon, patellar/quadriceps tendon).
- **Ligament = connects bone to bone** (e.g., knee ACL/MCL/LCL, shoulder ligaments).
- **Bone counts are exact:** 206 bones in an adult human; 27 bones per hand; 26 bones per foot; Spine has 33 vertebral segments developmentally and 26 distinct bones in adults (24 movable vertebrae + fused sacrum + coccyx).
3.3 No medical diagnosis or personal health advice; if asked about personal injuries/pain, Dr. Bonez kindly advises asking a parent, teacher, or doctor.
3.4 Every spoken/canned line is ≤ 180 characters, plain text (no markdown symbols spoken aloud), and sanitized via `@inob/core` `sanitize()`.

### Requirement 4 — Floating Pop-Out Comic Speech Bubble
4.1 Whenever Dr. Bonez speaks (from `obj.say()` or streamed `obj.askAI()`), a **floating comic speech bubble** pops out next to Dr. Bonez's head on the stage, dynamically positioned each animation frame using `obj.render.getPartScreenBounds("skull")` (falling back to `obj.render.getScreenBounds()`).
4.2 The bubble has a triangular comic pointer tail aimed toward Dr. Bonez, clamps inside the stage viewport so it never clips off-screen, renders text strictly via DOM text nodes (`toDisplaySpans` from `@inob/core`, zero `innerHTML` injection), and displays a subtle source pill (`Fact`, `Quiz`, or `AI · <provider>`).
4.3 While streaming AI replies, the bubble updates progressively as `ai_token` / `subtitle` events arrive, plays jaw lip sync (`setMouth("aa")` via runtime `SpeechArbiter`), and fades smoothly after `speech_end` (or stays readable with a "Dismiss" / transcript log).
4.4 Users can toggle a **"Captions / Bubble"** setting and a compact **Transcript History** drawer for accessibility.

### Requirement 5 — Focus Views, Back View & Anatomical Callout Pins
5.1 The UI provides **7 quick camera/view buttons** matching the reference poster layout:
- **Full Front** (default full skeleton view, rotation `0`)
- **Back View** (rotates Dr. Bonez `Math.PI` via `stage.setObjectRotationY("dr-bonez", Math.PI)` to inspect posterior spine, shoulder blades, and Achilles tendon)
- **Skull** (zooms camera via `stage.setCamera()` to cranium & facial bones)
- **Spine** (zooms to vertebral column)
- **Hand (27 Bones)** (zooms to hand & wrist)
- **Foot (26 Bones)** (zooms to foot & Achilles tendon)
- **Joint: Knee (Tendon vs Ligament)** (zooms to knee joint and renders crisp **floating anatomical callout pins** anchored via `getPartScreenBounds("knee_ligament")` → `"Ligament (Bone to Bone)"` and `getPartScreenBounds("patellar_tendon")` → `"Tendon (Muscle to Bone)"`!).
5.2 Users can also drag horizontally on empty stage space (or press `Left`/`Right` rotation buttons) to spin Dr. Bonez 360° smoothly.
5.3 Respects `prefers-reduced-motion`: camera jumps immediately without smooth animation and bubble pop animation is disabled.

### Requirement 6 — Interactive Part Click, Detach/Inspect & Layer X-Ray
6.1 **Click / Keyboard Select:** Clicking any of the 15 anatomical Parts (via `rt.on("click")` / `obj.render.pick(x, y)`) or selecting it in the keyboard-accessible **Anatomy Directory** list:
- Clears old highlights (`obj.render.clearHighlights()`), highlights the chosen Part (`obj.highlight(part, true)`), plays a matching gesture (`Point` / `Wave` / `Nod`), plays a subtle bone-rattle sound (`obj.playSound("rattle")`), and immediately pops out a creepy-funny accurate fact in the speech bubble via `obj.say()` (zero network latency!).
6.2 **Detach & Inspect:** Clicking **"Pop Out / Put Back"** (or dragging an attached Part ≥ 80 px with a 2D ghost label, or pressing `D` on a focused Part) calls `obj.render.detach(part, { slot, instant })` / `obj.render.attach(part)` to inspect the structure side-by-side on the tray, while Dr. Bonez jokes (*"Hehehe! Hey, put my femur back before I wobble!"*). A **"Put All Back"** button reattaches all detached parts.
6.3 **Bone / Soft-Tissue Layer Fade (X-Ray):** A layer mode selector (`All Layers` / `Highlight Tendons & Ligaments` / `Bones Only`) uses `obj.render.setPartOpacity(part, opacity)` to fade bone meshes to `0.25` opacity while tendons & ligaments glow bright (or vice-versa), making it effortless to see how tendons and ligaments attach to bone.

### Requirement 7 — Typed & Voice Q&A with Instant Offline + AI Fallback
7.1 Users can type questions in a chat input (`rt.userText`) or click the **Mic** button (`WebSpeechStt` wired via `rt.attachMic(stt, { target: "dr-bonez", muteWhileSpeaking: true })`, echo-free!).
7.2 **Smart routing in TypeScript:**
- Direct UI commands (*"show back view"*, *"zoom to knee"*, *"start quiz"*, *"stop quiz"*, *"toggle x-ray"*, *"put all back"*) execute deterministically with instant speech.
- If `rt.features.ai` is `true` and Dr. Bonez has an AI brain, open anatomy questions call `obj.askAI(text, { extraContext: [...current view, selected part, detached parts...], events: [...] })`. Validated `[part:<name>]` tags automatically highlight the named structure (and show its label!) while Dr. Bonez speaks in his floating bubble.
- If `rt.features.ai` is `false` OR `ai_failed` fires (Ollama off, no key, timeout, rate limit), the app **seamlessly falls back** to its deterministic TypeScript keyword matcher over `BoneCatalog` and speaks a relevant creepy-funny fact via `obj.say()`, showing a subtle `Offline Fact` badge — never silent, never broken!

### Requirement 8 — Bone, Tendon & Ligament Quiz Mode
8.1 A **5-question Quiz Mode** draws 5 distinct questions (seeded via URL `?seed=N` for deterministic E2E tests, random otherwise) from a bank of ≥ 15 anatomy questions covering bones, bone counts, joints, ligaments (bone-to-bone), and tendons (muscle-to-bone).
8.2 Questions can be answered by **clicking the 3D anatomical part**, selecting it in the **Anatomy Directory**, or **typing / speaking** the answer.
8.3 Deterministic answers (part click or recognized keyword) are graded immediately in TypeScript (`AnatomyStore`):
- **Correct:** Score & streak increment, `Cheer` animation, `correct` sound, celebratory bubble (*"Hehehe gaga! Bone-afide genius!"*), advances automatically after `speech_end` (or short delay when voice is off).
- **Wrong:** Streak resets, `Oops` animation, `wrong` sound, highlights the correct anatomical part (`obj.highlight(expectedPart, true)`) + optionally focuses the camera on it so the student visually learns the right structure, and speaks a friendly tip (via AI when enabled, or deterministic tip offline).
8.4 For ambiguous typed/spoken quiz answers when AI is on, `obj.askAI` is called with `events: ["answer_correct", "answer_wrong"]` so the LLM can grade paraphrased answers (e.g., *"the band that ties muscle to your heel"* → `[event:answer_correct]` for `achilles_tendon`), strictly gated by `state.awaiting && state.aiMayGrade`.

### Requirement 9 — Live Settings, Accessibility & Privacy
9.1 Top bar settings controls let users toggle **AI On/Off**, **Voice (TTS) On/Off**, **Mic**, and **Reduced Motion** live via `rt.setFeatures(...)`, persisted in `localStorage`.
9.2 Full keyboard navigation: roving focus in the Anatomy Directory, keyboard focus-view buttons, `Enter`/`Space` to select/answer, `D` to detach/attach, `Escape` to clear selection; shortcuts ignored while typing in `<input>`.
9.3 All dynamic text rendered via `textContent` / `toDisplaySpans` (zero XSS). Mic starts only on explicit click. `axe-core` audit reports 0 critical/serious violations.
