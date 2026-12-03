# Requirements Document — Slash It Out! (`project-2`)

## Introduction

This spec defines **Slash It Out!** (`/project-2`), the second showcase application built 100% on the lean `inob` skeleton (`/skeleton`). Read `.kiro/PLAN.md`, `.kiro/steering/boundaries.md`, `.kiro/steering/object-yaml.md`, and `.kiro/steering/skeleton-api.md` before building.

### 1. Concept

**Slash It Out!** is an open-ended **3-stage interactive sword, body-dodge, and tame-or-genocide action RPG** where the player wields a glowing sword (via webcam hand tracking or mouse/keyboard) and travels freely across **3 distinct worlds**, each guarded by an AI-powered **Local Legend** with its own persona, voice, AI brain, and unique mechanics:

1. **Stage 1 — Forest Scene (`Viper`, a Forest Snake):** Sly, hissing guardian of the emerald woods.
2. **Stage 2 — Lava Scene (`Lavars`, a Volcanic Turtle — 2 Forms!):** Starts in a sleepy, chill **Normal Form** (`lavars-normal`). When attacked or provoked, **transforms into Form 2 (`lavars-rage`)** with a creepier voice/sound and much harder lava attacks!
3. **Stage 3 — Futuristic Tech Scene (`Aegis-X`, a Humanoid Robot — 2 Forms!):** Starts as a polite **Humanoid Robot** (`aegis-normal`). When attacked, **transforms into a Super Weaponized Robot (`aegis-weaponized`)** unleashing intense barrages where the player must **slash to destroy/block projectiles** AND **dodge with their body** to evade laser beams!

### 2. The Open-Ended Morality & Coin Economy (500 Coins to Win!)

- **Win condition:** Reach **500 coins** through **any** playstyle:
  - **Pacifist / Tame / Negotiate route:** Talk to each Local Legend (by mic or chat), negotiate, and complete their unique interactive task/gesture/riddle to earn **up to 200 coins per legend** (`+50` for winning trust via conversation + `+150` for completing their interactive taming task = up to 600 coins total).
  - **Genocide / Fight route:** Draw your sword and slay any Local Legend for **200 coins** each (slaying all 3 = 600 coins = win) — **at the risk of dying**.
  - **Hybrid route:** Mix freely! (e.g., Tame Viper for 200 + Slay Lavars for 200 + Negotiate & Tame Aegis-X for 200 = win at 500+!).
- **Death & Stakes:** If the player's HP reaches `0`, **`coins` immediately reset to `0`**, all stages reset, and the Defeat screen offers an instant **Replay**.
- **Free Stage Travel:** A Stage Map lets the player travel freely between Forest, Lava, and Tech at any time (unless mid-attack/paused) so they can never get soft-locked.
- **No Draw-a-Monster:** Intentionally omitted so `project-2` focuses 100% on the 3 stages, 2 live transformations, sword+dodge combat, and open-ended negotiation/genocide gameplay.

### 3. Lean Skeleton Contract

1. **Pure-trait `object.yaml`:** All 5 character folders (`viper`, `lavars-normal`, `lavars-rage`, `aegis-normal`, `aegis-weaponized`) strictly follow `@inob/core` `ObjectSchema` (zero removed YAML rules-engine keys, zero committed raw API keys).
2. **100% Skeleton Reuse:** Uses `@inob/core`, `@inob/runtime`, `@inob/adapters` (`./render`, `./vision`, `./stt`, `./tts`, `./llm`), `@inob/proxy` (`./vite`, `./client`), and `@inob/scan` (including `./browser`).
3. **100% Playable Without Webcam, Mic, or AI:** Mouse swipe = sword slash; `A`/`D`/`S` or Arrow keys = body dodge; text chat + deterministic offline negotiation choices & fallback dialogue keep every stage, transformation, tame, and slay path fully playable with `features.ai = false`.

---

## Functional Requirements

### Requirement 1 — Workspace, Boundaries & Build Gates
1.1 `project-2` is a workspace member named `project-2` with strict TypeScript (`extends ../tsconfig.base.json`), Vite (`inobServerPlugin({ objectsDir: "./objects" })` + MediaPipe WASM serving plugin), Vitest (picked up by root `vitest.config.ts`), and Playwright.
1.2 `project-2/package.json` declares dependencies on `@inob/core`, `@inob/runtime`, `@inob/adapters`, `@inob/proxy`, and `@inob/scan`.
1.3 `npm run check:boundaries`, `npm run build`, `npm test`, and `npm run validate:assets --workspace project-2` all exit 0.

### Requirement 2 — Five Character Object Folders & Deterministic Placeholders
2.1 `project-2/objects/` contains **5 distinct object folders**, each with its own `object.yaml`, `persona.md` (or inline persona), `model.glb`, `manifest.json`, and `sounds/`:
- `viper` (tags: `[legend, stage-1, forest]`) — Forest snake
- `lavars-normal` (tags: `[legend, stage-2, lava, form-1]`) — Calm volcanic turtle
- `lavars-rage` (tags: `[legend, stage-2, lava, form-2]`) — Transformed magma turtle with creepier pitch/rate & roar sounds
- `aegis-normal` (tags: `[legend, stage-3, tech, form-1]`) — Polite humanoid robot (VRM drop-in ready)
- `aegis-weaponized` (tags: `[legend, stage-3, tech, form-2]`) — Super weaponized combat mech with heavy laser/missile sounds
2.2 Each object folder has its own `persona`, `voice` configuration, `sounds`, and `brain` fallback chain (Ollama local default + `$GEMINI_API_KEY` cloud fallback; objects may share the same underlying LLM model with per-character `temperature` and `max_tokens`).
2.3 A deterministic Node script `project-2/scripts/make-placeholders.ts` (`@gltf-transform/core`) generates visually distinct placeholder `.glb` models for all 5 folders (each ≤ 2 MB, byte-identical on repeated runs, with `aa` jaw/mouth morph targets and 6 procedural actions) so every stage and transformation works before custom Blender/VRM models are dropped in.

### Requirement 3 — Three Distinct Stage Scenes & Free Map Travel
3.1 **Forest Scene (Stage 1):** Emerald forest CSS/SVG parallax backdrop + `stage.setLighting("forest")` + `stage.setBackground(null)`. Loads `viper`.
3.2 **Lava Scene (Stage 2):** Glowing volcanic magma chamber backdrop + `stage.setLighting("lava")` + `stage.setBackground(null)`. Loads `lavars-normal` (or `lavars-rage` if already transformed).
3.3 **Futuristic Tech Scene (Stage 3):** Neon cyber-grid laboratory backdrop + `stage.setLighting("tech")` + `stage.setBackground(null)`. Loads `aegis-normal` (or `aegis-weaponized` if already transformed).
3.4 A compact **Stage Map** bar lets the player travel between Forest, Lava, and Tech anytime while alive, displaying each legend's current status (`Neutral`, `Hostile / Form 2`, `Tamed ✓`, `Slain ☠`) and remaining earnable coins. Switching stages calls `rt.removeObject(prevId)` → `rt.addObject(nextId)` cleanly without losing player HP, coins, or legend statuses.

### Requirement 4 — Sword Slash & Body Dodge Controls (Webcam + Fallback)
4.1 **Two input modes** selectable from the Title Screen and Settings:
- **Camera Mode (opt-in after clear privacy notice — frames stay in browser):** Uses `@inob/adapters/vision` `createCameraPipeline` + Phase 0 `createMediaPipePose` (single model tracking **hand swipes** for sword slash AND **head/shoulder lean/duck** via `classifyBodyDodge` for body dodge, plus hand poses for peaceful tasks!).
- **Mouse & Keyboard Mode (always available, zero camera needed):**
  - **Sword Slash:** Mouse/touch drag across the stage (via `attachPointerFallback`) or `Space` / `J` key.
  - **Body Dodge:** Hold `A` / `ArrowLeft` (dodge left), `D` / `ArrowRight` (dodge right), `S` / `ArrowDown` (duck).
4.2 **Visual Feedback:**
- A lightweight 2D `<canvas>` overlay draws the **glowing sword trail** following the player's sword hand/cursor, plus slash impact sparks.
- A crisp **Body Lane / Dodge Indicator** at the bottom of the screen shows the player's current lane (`LEFT` | `CENTER` | `RIGHT` | `DUCK`) in real time so webcam dodge calibration is effortless.
4.3 **Combat Action Rules:**
- **Slashing across the Legend's screen bounds (`obj.render.getScreenBounds()`):** Deals sword damage (with combo multiplier on rapid slashes), plays `Hit` + sound, and triggers hostility / transformation!
- **Slashing across an incoming destructible projectile (Venom Orb, Magma Boulder, Plasma Missile):** **Destroys / blocks** the projectile mid-air with sparks, awarding zero player damage (and small bonus stagger on Aegis-X!).
- **Body Dodge:** Unblockable attacks (**Viper Lunge**, **Lavars Shell Shockwave**, **Aegis-X Sweeping / Overhead Laser Beams**) telegraph a target zone (`left`, `center`, `right`, or `high`) for 900–1400 ms. Being outside that zone (or ducking for `high` lasers) when the attack resolves dodges all damage!

### Requirement 5 — Boss Mechanics & Live Form 1 → Form 2 Transformations
5.1 **Stage 1 — Viper (HP 100):**
- *Neutral initially:* Hisses playfully and mocks your sword.
- *Combat (if attacked or provoked):* Fires **Venom Orbs** (slash to destroy) and **Horizontal Lunges** targeting left/center/right (body-dodge).
- *Tame Task ("Calm the Serpent"):* Talk nicely / flatter Viper (`+50` coins & trust), then complete **Stillness / Slow-Wave Task**: hold your sword still or wave gently for 5 seconds without fast slashes (`+150` coins → Viper Tamed!).
5.2 **Stage 2 — Lavars (Form 1 HP 120 → Transforms immediately on first hit or provocation into Form 2 HP 150):**
- *Form 1 (`lavars-normal`):* Sleepy, philosophical lava turtle. Loves volcanic riddles & coin bargains.
- *Transformation Trigger:* First sword slash (or hostile taunt) triggers a dramatic screen shake, lava flash, `rt.removeObject("lavars-normal")` → `rt.addObject("lavars-rage")` (copying encounter context via `obj.addContext()`), creepy distorted voice preset (`pitch: 0.35, rate: 0.72`), and louder roar!
- *Form 2 (`lavars-rage`) Combat:* Launches **Falling Magma Boulders** (slash to shatter!) and **Shell-Slam Shockwaves** targeting lanes (body-dodge!).
- *Tame Task ("Volcanic Riddle / Bargain"):* Speak or type the answer to Lavars's volcanic riddle or negotiate a fair tribute (`+50` talk + `+150` riddle/peace task → Lavars Tamed! Even Form 2 can be calmed if the player apologizes sincerely while holding fire!).
5.3 **Stage 3 — Aegis-X (Form 1 HP 140 → Transforms on attack into Super Weaponized Robot HP 200):**
- *Form 1 (`aegis-normal`):* Polite futuristic security humanoid scanning the intruder.
- *Transformation Trigger:* First sword slash triggers alarm sirens, neon-red lighting surge, `rt.removeObject("aegis-normal")` → `rt.addObject("aegis-weaponized")`, booming robotic voice (`preset: "robot", pitch: 0.45`), and rapid weapon deployment!
- *Form 2 (`aegis-weaponized`) Combat:* Alternates intense **Plasma Orb Volleys** (must **slash** to destroy/deflect!) and **Sweeping / Overhead Laser Beams** (cannot be slashed — must **body-dodge** left/right or **duck**!).
- *Tame Task ("Peace Protocol Verification"):* Negotiate peacefully via chat/voice (`+50` coins), then pass the **Gesture Verification** — show an `open_palm` or `peace` gesture (or click the "Lower Sword / Peace Sign" button in fallback mode) for 2 seconds (`+150` coins → Aegis-X Tamed!).

### Requirement 6 — Coin Economy, Win & Death/Replay Loop
6.1 Player starts with **HP 100** and **Coins 0**.
6.2 Coin sources per Legend (capped at **200 coins per legend** so you can't farm one legend infinitely):
- Slaying a Legend → sets legend status to `slain`, awards **+200 coins** (minus any talk coins already collected from that legend, or cleanly capped at 200 total per legend? **Decision: Slaying awards a flat +200 coins on kill if not already tamed; taming awards +50 talk + +150 task = 200 coins; once a legend is `tamed` or `slain`, it yields 0 further coins — or betraying a tamed legend awards no extra coins, only guilt dialogue!** Let's enforce a strict per-legend cap of `200` coins so the player MUST engage with all 3 stages to reach `500` coins!).
  - *Check math:* 3 legends × max 200 coins = **600 max coins**, Win = **500 coins**. Thus reaching 500 ALWAYS requires resolving at least 3 legends (e.g. 200 + 200 + 100+ = 500), guaranteeing players experience all 3 stages on every winning run!
6.3 **Win:** The instant `coins >= 500`, play victory fanfare, pause combat (`rt.pause()`), and display the **Victory Screen** showing ending title (**Pacifist Legend**, **Genocide Conqueror**, or **Pragmatic Mercenary** based on tamed vs slain counts!), final coins, time, dodges, projectiles slashed, and **Play Again**.
6.4 **Death:** The instant `playerHp <= 0`, set **`coins = 0`**, pause combat (`rt.pause()`), play defeat sound, let the active legend gloat, and display the **Defeat Screen** showing `Coins lost -> 0` and an instant **Replay** button that resets HP to 100, coins to 0, and all 3 stages to fresh Form 1 states.

### Requirement 7 — AI Negotiation via Validated `[event:]` Tags + Offline Parity
7.1 Players can talk to the current Local Legend via chat input (`rt.userText`) or Mic (`WebSpeechStt` via `rt.attachMic`, muted while characters speak).
7.2 `obj.askAI(text, { extraContext: [stage, form, hp, trust, playerCoins, recentMotions], events: ["trust_up", "give_coins", "tame_success", "provoke", "transform"] })` lets the LLM dynamically react to negotiation, humor, insults, or apologies via validated `ai_tag` events!
7.3 **Safety clamp:** App TypeScript (`GameEngine`) enforces all numeric rules — an AI `[event:give_coins]` can NEVER exceed the legend's negotiation coin cap (`+50`) and can NEVER grant coins to a slain legend or resurrect a dead player.
7.4 **Offline / `ai_failed` parity:** When `features.ai === false` or `ai_failed` fires, every stage offers 3 quick-action negotiation chips (e.g. *"Flatter / Calm"*, *"Offer Deal / Answer Riddle"*, *"Taunt / Provoke"*) plus keyword matching on typed input, delivering instant character dialogue via `obj.say()` so both Pacifist and Genocide routes are 100% winnable with zero AI!

### Requirement 8 — Pause, Live Settings & Accessibility
8.1 Pause button / `P` / `Escape` calls `rt.pause()` / `rt.resume()`, freezing timers, projectile movement, speech, and camera detection. Hidden tabs auto-pause (`pauseOnHidden: true`).
8.2 Settings drawer uses `rt.setFeatures(...)` to toggle AI, Voice (TTS), Mic, Camera, and a **Relaxed Mode** (half enemy damage + longer dodge telegraphs for accessibility) live.
8.3 Subtitles render via `@inob/core` `toDisplaySpans()` text nodes only (zero XSS). All combat & negotiation actions are 100% keyboard accessible; `axe-core` reports 0 serious/critical issues.
