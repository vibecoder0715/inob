# Design Document — Slash It Out! (`project-2`)

## Overview

`project-2` (**Slash It Out!**) is a strict TypeScript + plain DOM action-RPG built 100% on the lean `inob` skeleton packages after **Phase 0** of `.kiro/PLAN.md`.

All gameplay state — player HP (`0..100`), coins (`0..600`, win at `500`, reset to `0` on death), 3 stages, 5 legend forms (`viper`, `lavars-normal`, `lavars-rage`, `aegis-normal`, `aegis-weaponized`), active projectiles & laser telegraphs, combo counter, and tame/genocide tallies — is owned by a **pure, deterministic TypeScript `GameEngine` (`src/game-engine.ts`)** with zero DOM or Three.js dependencies.

---

## Architecture & Module Graph

```mermaid
graph TD
  subgraph project2["project-2/src"]
    main["main.ts"]
    roster["legend-roster.ts (stage configs, coin caps, attack patterns, offline dialogue)"]
    engine["game-engine.ts (pure reducer + fixed-step projectile/dodge tick)"]
    scenes["stage-scene-manager.ts (biome lighting/backdrops + Form 1 -> Form 2 swap)"]
    combat["sword-dodge-controller.ts (camera Pose/Hands + mouse/kbd + canvas sword trail & attacks)"]
    nego["negotiation-controller.ts (chat/mic + askAI [event:] tags + offline negotiation)"]
    hud["arena-hud.ts (coin bar 0..500, HP, stage map, dodge lanes, subtitle, win/defeat screens)"]
  end

  subgraph skeleton["@inob/* (Public Exports Only)"]
    core["@inob/core: sanitize, toDisplaySpans, parseObjectYaml"]
    rt["@inob/runtime: createRuntime, setFeatures, addObject, removeObject, broadcast, attachMic, pause/resume"]
    render["@inob/adapters/render: createStage, setBackground, setLighting, setOpacity, getScreenBounds"]
    vision["@inob/adapters/vision: createCameraPipeline, createMediaPipePose, classifyBodyDodge, MotionTracker, attachPointerFallback"]
    stt["@inob/adapters/stt: WebSpeechStt"]
    tts["@inob/adapters/tts: VOICE_PRESET_DEFS"]
    proxy["@inob/proxy/vite (vite.config.ts) & @inob/proxy/client"]
    scan["@inob/scan & @inob/scan/browser (content tests + manifest verification)"]
  end

  main --> engine & scenes & combat & nego & hud
  scenes --> rt & render & roster
  combat --> vision & engine & scenes
  nego --> rt & stt & core & engine & roster
  hud --> core & engine & roster & rt
```

---

## Target Content Files (All 5 Pure-Trait `object.yaml` Files)

All 5 objects strictly obey `@inob/core` `ObjectSchema` (no removed rules keys, no raw secrets).

### 1. `project-2/objects/viper/object.yaml` (Stage 1 — Forest)
```yaml
name: Viper
id: viper
model: model.glb
tags: [legend, stage-1, forest]
idle_action: Idle
procedural: true
alias:
  Idle: idle-bob
  Windup: squash
  Attack: lunge
  Hit: shake
  Taunt: hop
  Death: spin
persona: |
  You are Viper, a sly, theatrical forest snake guarding the Emerald Woods. You hiss softly ("Sss...") and respect calm, polite travelers while mocking clumsy sword-swingers.
  Reply in 1 to 2 short plain sentences (max 30 words). No markdown, no emojis.
  If the traveler speaks kindly, compliments your scales, or stays calm, use [event:trust_up] or [event:give_coins].
  If trust is high and they stayed still/peaceful, use [event:tame_success].
  If they threaten or insult you, use [action:Taunt] and [event:provoke].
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
  max_tokens: 75
  history: 4
  actions: [Idle, Taunt, Attack]
voice:
  provider: webspeech
  fallback: { preset: girl, pitch: 1.45, rate: 1.12, lang: en-US }
sounds:
  hit: sounds/hit.ogg
  spit: sounds/spit.ogg
  hiss: sounds/hiss.ogg
  tame: sounds/tame.ogg
  die: sounds/die.ogg
```

### 2. `project-2/objects/lavars-normal/object.yaml` (Stage 2 — Lava, Form 1)
```yaml
name: Lavars
id: lavars-normal
model: model.glb
tags: [legend, stage-2, lava, form-1]
idle_action: Idle
procedural: true
alias:
  Idle: idle-bob
  Windup: squash
  Attack: lunge
  Hit: shake
  Taunt: hop
  Death: spin
persona: |
  You are Lavars, a sleepy, ancient volcanic turtle relaxing in a lava cavern. You love cozy riddles about heat, stone, and fire, and you are happy to share golden coins with clever, peaceful guests.
  Reply in 1 to 2 short plain sentences (max 30 words). No markdown, no emojis.
  If the player answers your riddle or bargains politely, use [event:trust_up] or [event:give_coins] (and [event:tame_success] once convinced).
  If they insult or threaten you, warn them with [event:provoke] that your shell is heating up!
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
  max_tokens: 75
  history: 4
  actions: [Idle, Taunt]
voice:
  provider: webspeech
  fallback: { preset: old, pitch: 0.72, rate: 0.85, lang: en-US }
sounds:
  hit: sounds/hit.ogg
  roar: sounds/roar.ogg
  tame: sounds/tame.ogg
```

### 3. `project-2/objects/lavars-rage/object.yaml` (Stage 2 — Lava, Form 2 Transformed!)
```yaml
name: Magma Lavars
id: lavars-rage
model: model.glb
tags: [legend, stage-2, lava, form-2]
idle_action: Idle
procedural: true
alias:
  Idle: idle-bob
  Windup: squash
  Attack: lunge
  Hit: shake
  Taunt: spin
  Death: spin
persona: |
  You are MAGMA LAVARS — the awakened, eerie molten form of Lavars after being attacked! Your voice is slow, deep, and unsettling, rumbling like cracked obsidian.
  Reply in 1 to 2 short chilling sentences (max 25 words). Cartoon-spooky only, no gore, no markdown.
  If the player sincerely apologizes and lowers their weapon, you may hesitate with [event:trust_up] (or [event:tame_success] if truly remorseful). Otherwise roar with [action:Taunt].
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
  max_tokens: 65
  history: 4
  actions: [Idle, Taunt, Attack]
voice:
  provider: webspeech
  fallback: { preset: old, pitch: 0.32, rate: 0.72, lang: en-US }
sounds:
  hit: sounds/hit.ogg
  roar: sounds/roar_deep.ogg
  slam: sounds/slam.ogg
  rock: sounds/rock.ogg
  die: sounds/die.ogg
```

### 4. `project-2/objects/aegis-normal/object.yaml` (Stage 3 — Tech, Form 1)
```yaml
name: Aegis-X
id: aegis-normal
model: model.glb
tags: [legend, stage-3, tech, form-1]
idle_action: Idle
procedural: true
alias:
  Idle: idle-bob
  Windup: squash
  Attack: lunge
  Hit: shake
  Taunt: hop
  Death: spin
persona: |
  You are Aegis-X, a polite, analytical humanoid security robot guarding a neon futuristic tech vault. You value logic, peace protocols, and verified non-violent intent.
  Reply in 1 to 2 crisp robotic sentences (max 30 words). No markdown, no emojis.
  If the user states peaceful intent or negotiates logically, emit [event:trust_up] or [event:give_coins], and ask them to display an open-palm or peace gesture to verify ([event:tame_success] once verified).
  If threatened, emit [event:provoke].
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
  max_tokens: 75
  history: 4
  actions: [Idle, Taunt]
voice:
  provider: webspeech
  fallback: { preset: robot, pitch: 0.95, rate: 1.05, lang: en-US }
sounds:
  hit: sounds/hit.ogg
  scan: sounds/scan.ogg
  tame: sounds/tame.ogg
```

### 5. `project-2/objects/aegis-weaponized/object.yaml` (Stage 3 — Tech, Form 2 Super Weaponized!)
```yaml
name: Aegis-X OVERDRIVE
id: aegis-weaponized
model: model.glb
tags: [legend, stage-3, tech, form-2]
idle_action: Idle
procedural: true
alias:
  Idle: idle-bob
  Windup: squash
  Attack: lunge
  Hit: shake
  Taunt: spin
  Death: spin
persona: |
  You are AEGIS-X OVERDRIVE — the super weaponized combat chassis deployed after being attacked! Speak like an intense tactical defense AI launching plasma orbs and laser grids.
  Reply in 1 to 2 sharp sentences (max 25 words). No markdown, no gore.
  Mock reckless slashes with [action:Taunt], or acknowledge peaceful shutdown codes with [event:trust_up].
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
  max_tokens: 65
  history: 4
  actions: [Idle, Taunt, Attack]
voice:
  provider: webspeech
  fallback: { preset: robot, pitch: 0.45, rate: 0.92, lang: en-US }
sounds:
  hit: sounds/hit.ogg
  alarm: sounds/alarm.ogg
  plasma: sounds/plasma.ogg
  laser: sounds/laser.ogg
  deflect: sounds/deflect.ogg
  die: sounds/die.ogg
```

---

## Core Modules Design

### 1. `src/game-engine.ts` (Pure Deterministic Game State & Tick)
Owns ALL rules with zero DOM or clock calls (fixed `dtMs` passed in):
```ts
export type StageId = "forest" | "lava" | "tech";
export type LegendStatus = "neutral" | "hostile" | "tamed" | "slain";
export type DodgeLane = "left" | "center" | "right";
export type AttackKind = "destructible_orb" | "dodge_lane" | "dodge_overhead";

export interface IncomingAttack {
  id: string;
  kind: AttackKind;
  /** Normalized stage coords for destructible_orb; lane for dodge_lane; "high" for dodge_overhead. */
  x: number;
  y: number;
  radius: number;
  targetLane?: DodgeLane;
  damage: number;
  remainingMs: number;
  totalMs: number;
  slashed: boolean;
}

export interface LegendRuntimeState {
  stage: StageId;
  activeObjectId: string;           // swaps on Form 1 -> Form 2!
  form: 1 | 2;
  status: LegendStatus;
  hp: number;
  maxHp: number;
  trust: number;                    // 0..100
  talkCoinsAwarded: number;         // 0..50
  totalCoinsAwarded: number;        // 0..200 (hard cap per legend!)
  taskProgressMs: number;           // e.g. Viper 5000ms stillness / Aegis 2000ms peace pose
  attackCooldownMs: number;
  combo: number;
  comboTimerMs: number;
}

export interface GameState {
  screen: "title" | "playing" | "paused" | "victory" | "defeat";
  currentStage: StageId;
  playerHp: number;                 // 0..100
  maxPlayerHp: number;
  coins: number;                    // 0..600; >= 500 => victory; death => 0
  relaxedMode: boolean;
  dodgeLane: DodgeLane;
  ducking: boolean;
  legends: Record<StageId, LegendRuntimeState>;
  attacks: IncomingAttack[];
  stats: { slain: number; tamed: number; projectilesSlashed: number; attacksDodged: number; elapsedMs: number };
}
```

**Key pure transitions:**
- `applySwordSlash(state, pathPoints, legendBounds)`:
  1. First checks all active `destructible_orb` attacks whose `(x, y, radius)` intersects the slash segment → marks `slashed = true`, increments `projectilesSlashed`, emits `SPARK` + `DEFLECT_SOUND`!
  2. Next, if the slash crosses `legendBounds` and legend is not `slain`:
     - If legend has a Form 2 (`lava` or `tech`) and `form === 1`: triggers **Transform Effect** (`form = 2`, `status = "hostile"`, `activeObjectId = form2Id`, `hp = form2MaxHp`, clears Form 1 calm state, emits `TRANSFORM_OBJECT`!).
     - Applies damage (`10` / `15` / `20` by combo tier) clamped to `>= 0`.
     - If `hp === 0`: `status = "slain"`, awards `Math.max(0, 200 - legend.totalCoinsAwarded)` coins (so total from that legend is exactly `200`, never exceeding cap!), updates `totalCoinsAwarded = 200`, increments `slain`, checks `coins >= 500` → `screen = "victory"`.
- `applyNegotiationEvent(state, stage, eventKind)`:
  - `trust_up`: raises `trust` (+35), if `talkCoinsAwarded < 50`, grants up to `+50` coins (respecting `totalCoinsAwarded <= 200`).
  - `give_coins`: grants `+25` negotiation coins (clamped to `talkCoinsAwarded <= 50`).
  - `tame_success`: sets `status = "tamed"`, clears active projectiles, grants remaining coins up to `200` (`200 - totalCoinsAwarded`), increments `tamed`, checks `coins >= 500` → `screen = "victory"`.
  - `provoke`: sets `status = "hostile"` (and transforms Lavars/Aegis to Form 2 if attacked/provoked enough!).
- `tickCombat(state, dtMs)`:
  - Advances active `IncomingAttack` timers & orb positions toward the player.
  - When `remainingMs <= 0`:
    - `destructible_orb` (if not slashed) → deals `damage` (halved in `relaxedMode`).
    - `dodge_lane` → if `state.dodgeLane === atk.targetLane`, deals `damage`; else `attacksDodged++`!
    - `dodge_overhead` → if `!state.ducking`, deals `damage`; else `attacksDodged++`!
  - If `playerHp <= 0`: **`coins = 0`**, `screen = "defeat"`, emits `PLAYER_DIED`!
  - Advances stage taming task progress (Viper stillness timer when no fast slash occurred; Aegis-X peace-pose hold timer).
- `resetForReplay(state)`: restores `playerHp = 100`, `coins = 0`, all 3 legends back to Form 1 `neutral`, `currentStage = "forest"`, `screen = "playing"`.

### 2. `src/stage-scene-manager.ts` (Biome Switching & Live Transformations)
- Holds `Stage` (`@inob/adapters/render`) and `Runtime` (`@inob/runtime`).
- `enterStage(stageId, activeObjectId)`:
  - Updates backdrop CSS class (`biome-forest` | `biome-lava` | `biome-tech`).
  - Calls `stage.setBackground(null)` and `stage.setLighting(stageId)`.
  - Calls `rt.removeObject(prevId)` (if different) → `rt.addObject(activeObjectId)`.
  - Uses `@inob/scan/browser` `validateObject` / `manifest` sanity check on loaded metadata in tests/diagnostics.
- `transformLegend(stageId, fromId, toId, summaryNote)`:
  - Plays dramatic flash + alarm/roar sound, awaits `rt.removeObject(fromId)` → `const next = await rt.addObject(toId)`, injects `next.addContext(summaryNote)` so Form 2 remembers what just happened, and triggers Form 2's intro line!

### 3. `src/sword-dodge-controller.ts` (Webcam Pose + Pointer/Keyboard + Canvas Overlay)
- Uses `createCameraPipeline` + Phase 0 `createMediaPipePose` (single MediaPipe model for **hand sword swipes** + **body dodge** via `classifyBodyDodge`, plus `MotionTracker` for `open_palm` / `peace` / `wave` taming poses!) AND `attachPointerFallback` for mouse/touch drags.
- Renders on `<canvas id="combat-overlay">`:
  - Glowing blade trail (cyan/gold) following sword tip.
  - Destructible orbs (green venom, glowing magma boulder, red plasma orb) with clear "SLASH!" target rings.
  - Dodge danger zones (red floor lane highlight for Left/Center/Right lunges & shockwaves; horizontal red laser line for `dodge_overhead` "DUCK!").
- Keyboard fallback: `A`/`ArrowLeft` = Left, `D`/`ArrowRight` = Right, `S`/`ArrowDown` = Duck, `Space` = Sword Slash (auto-aims at nearest destructible orb first, else the Legend!).

### 4. `src/negotiation-controller.ts` (Voice/Chat Diplomacy + Offline Parity)
- Wires `WebSpeechStt` via `rt.attachMic(stt, { target: () => currentObjectId, muteWhileSpeaking: true })`.
- On user chat/voice input:
  - Calls `obj.askAI(text, { extraContext: [...stage, form, hp, trust, coins...], events: ["trust_up", "give_coins", "tame_success", "provoke"] })`.
  - Listens to `rt.on("ai_tag")` for `kind === "event"` and feeds valid events into `applyNegotiationEvent`.
  - On `rt.on("ai_failed")` (or when user clicks quick-negotiate buttons offline), runs deterministic `matchOfflineNegotiation(stageId, form, text)` and speaks an in-character reply via `obj.say()` while updating trust/coins/tame!

---

## File Tree of `project-2/`

```text
project-2/
├── package.json
├── tsconfig.json
├── vite.config.ts                  # inobServerPlugin({ objectsDir: "./objects" }) + mediapipeWasm plugin
├── vitest.config.ts
├── playwright.config.ts
├── index.html
├── objects/
│   ├── viper/                      # object.yaml, model.glb, manifest.json, sounds/
│   ├── lavars-normal/              # object.yaml, model.glb, manifest.json, sounds/
│   ├── lavars-rage/                # object.yaml, model.glb, manifest.json, sounds/
│   ├── aegis-normal/               # object.yaml, model.glb, manifest.json, sounds/
│   └── aegis-weaponized/           # object.yaml, model.glb, manifest.json, sounds/
├── scripts/
│   └── make-placeholders.ts        # deterministic 5 GLB generator (@gltf-transform/core)
├── src/
│   ├── main.ts
│   ├── legend-roster.ts
│   ├── game-engine.ts
│   ├── stage-scene-manager.ts
│   ├── sword-dodge-controller.ts
│   ├── negotiation-controller.ts
│   ├── arena-hud.ts
│   └── styles.css
├── test/
│   ├── game-engine.test.ts
│   ├── game-engine.property.test.ts      # >= 200 runs: coin caps, 500 win, death->0, form monotonicity, slash/dodge rules
│   ├── negotiation.test.ts               # FakeClock + HeadlessRenderer + ai_tag events + offline fallback
│   ├── stage-scene-manager.test.ts       # Form 1 -> Form 2 swap + context preservation
│   ├── placeholders.test.ts              # 5 deterministic GLBs scanned via @inob/scan
│   └── content.test.ts                   # validates all 5 object.yaml files via @inob/core + @inob/scan
└── e2e/
    ├── genocide-run.spec.ts              # slay Viper + Lavars (Form 1->2) + Aegis-X (Form 1->2) -> 500+ coins Victory
    ├── pacifist-run.spec.ts              # negotiate & tame all 3 legends offline (AI off) -> 500+ coins Victory
    ├── death-reset.spec.ts               # take lethal damage -> coins = 0 -> Replay restores clean state
    └── a11y.spec.ts                      # axe-core audit + keyboard-only play
```

---

## Correctness Properties (fast-check, ≥ 200 runs each)

- **P1 (Coin economy & per-legend cap):** Over arbitrary sequences of slashes, negotiations, AI events, and stage switches, each legend's `totalCoinsAwarded` stays in `[0, 200]`, `coins === sum(totalCoinsAwarded)` while alive, and `coins >= 500` always transitions to `screen === "victory"`.
- **P2 (Death resets coins to 0):** Whenever `playerHp` drops to `0`, `coins` immediately becomes `0`, `screen === "defeat"`, and `resetForReplay` restores `playerHp === 100`, `coins === 0`, and all 3 legends to `form === 1, status === "neutral"`.
- **P3 (Transformation monotonicity):** For `lava` and `tech`, once a legend transforms `form: 1 → 2`, it never reverts to `form: 1` within the same run, and `activeObjectId` always matches its form (`lavars-rage` / `aegis-weaponized`).
- **P4 (Slash-vs-Dodge attack contract):** Slashing a `destructible_orb` removes it with `0` player damage; dodging outside `targetLane` (or `ducking` under `dodge_overhead`) deals `0` player damage; `relaxedMode` deals half damage (floored).
- **P5 (No soft-lock):** From any alive non-victory state, the remaining unresolved legends ALWAYS hold enough potential coins (`>= 500 - coins`) to reach Victory via either Pacifist or Genocide!
