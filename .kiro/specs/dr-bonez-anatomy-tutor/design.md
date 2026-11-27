# Design Document

## Overview

Dr. Bonez is the app in `/project-1`: a Halloween-themed anatomy tutor built entirely on the `inob-skeleton` packages. This design is written for an agent that builds the app in one pass over several rounds with test gates, so it contains the full code of every app module, the final `object.yaml` and `persona.md`, and the placeholder model script. Nothing here re-implements a skeleton capability; the app imports only the public package subpaths listed in `.kiro/specs/inob-skeleton/design.md`.

The whole app is one `inob` Object (`dr-bonez`) whose 3D model holds a skeleton body plus nine named organ meshes as Manifest **Parts**. Everything the user sees is driven by two things:

1. The **Rules_Engine** inside `@inob/core` (`step`), configured by `objects/dr-bonez/object.yaml`. It owns all app state (the `detached` set, quiz score, x-ray flag, and so on) and is the only writer of that state.
2. A small set of **app controllers** in `src/` that turn pointer, keyboard, text, and voice input into the App_Events the YAML handles, keep the renderer and the DOM panels in sync with the state the engine publishes, and pace the quiz.

The app never computes correctness itself. It translates input into Events (`organ_select`, `organ_detach`, `quiz_answer`, `quiz_unclear`, `quiz_ask`, …), and the engine decides what happens. This keeps the "AI characters that don't break" promise: the deterministic engine answers clicks and grades the quiz with no network, Tier 1 replies answer common questions instantly, and the AI only adds streamed answers and grades genuinely unclear quiz answers.

Key skeleton features this app exercises: Parts with `pick`/`highlight`/`clearHighlights`/`detach`/`attach`/`isDetached`/`movePart`/`setPartOpacity`; the Reply_Hook (`onBeforeReply`); the Local_Decider with a Keyword_Decider fallback; STT + VAD; the `old` voice preset with GLB jaw-morph lip sync; the `speech` lifecycle channel for quiz pacing; AI Tags on the `reaction` channel (`[part:]`, `[event:]`); Stage `candle` lighting with Part focus; and the Captions setting.

### What the user does

- **Clicks an organ** → it glows and Dr. Bonez instantly speaks a fact (Tier 2 bark).
- **Drags an organ out** → he complains and it moves to the organ-table tray; drag back or press "Put back".
- **Presses X-ray** → bones fade to 0.3 opacity, organs stay solid.
- **Types or speaks a question** → common questions get an instant Tier 1 reply; others stream from the AI with a `[part:]` tag that lights the organ.
- **Runs the quiz** → five questions, answered by click, keyboard, or voice; the chalkboard shows score and streak; the next question starts after Dr. Bonez stops talking.
- **Turns AI off** → every feature still works through Tier 1 and Tier 2.

## Architecture

### Module graph (inside project-1 and its imports from @inob/\*)

```mermaid
graph TD
  subgraph project1["/project-1/src"]
    main[main.ts]
    scene[scene-setup.ts]
    classroom[classroom-view.ts]
    organOf[organ-of.ts]
    organCtl[organ-controller.ts]
    highlight[highlight-manager.ts]
    xray[xray-view.ts]
    cmd[command-router.ts]
    quizCtl[quiz-controller.ts]
    quizPanel[quiz-panel.ts]
    organList[organ-list.ts]
    organTray[organ-tray.ts]
    deciderMod[decider.ts]
    cfg[config-access.ts]
    types[app-events.ts]
  end

  subgraph core["@inob/core"]
    step[step / initState]
    rng[makeRng / pickIndex]
    kw[KeywordDecider]
    sel[selectReply]
    parse[parseObjectYaml]
  end
  subgraph runtime["@inob/runtime (+ /ui, /theme.css)"]
    createRuntime
    loadByTag[loadObjectsByTag]
    ui[<inob-stage> <inob-chat> <inob-subtitle> <inob-settings> <inob-loading> <inob-source-badge>]
    store[getSettingsStore]
  end
  subgraph adapters["@inob/adapters"]
    render[/render: GLB_Renderer, pick, detach, setPartOpacity/]
    dec[/decider: LocalDecider/]
    stt[/stt: WebSpeech + VAD/]
    tts[/tts: Voice_Chain old preset/]
  end
  subgraph proxy["@inob/proxy/client"]
    streamLlm
  end

  main --> scene --> classroom
  main --> deciderMod
  scene --> createRuntime
  scene --> loadByTag
  scene --> render
  scene --> cfg
  classroom --> ui
  classroom --> store
  organCtl --> organOf
  cmd --> organOf
  quizPanel --> organOf
  organList --> organOf
  organTray --> organOf
  organCtl --> render
  highlight --> render
  xray --> render
  deciderMod --> dec
  deciderMod --> kw
  scene --> createRuntime
  createRuntime --> streamLlm
  quizCtl --> rng
  cfg --> parse
```

Every app module reaches rendering and AI only through the skeleton: `src/` imports nothing from `three` or `pixi.js`, and `@inob/adapters/vite` is imported by `vite.config.ts` only.

### Event flow: click an organ → Tier 1/2 fact

```mermaid
sequenceDiagram
  participant U as User
  participant Stage as <inob-stage>
  participant OC as Organ_Controller
  participant RT as Runtime (Fast_Lane)
  participant Eng as step (rules)
  participant HL as Highlight_Manager
  participant Arb as Speech_Arbiter
  U->>Stage: pointerdown + pointerup (<12 px)
  Stage->>OC: pointer events (Stage_Pixels)
  OC->>RT: pick(x,y) -> Part "heart"
  Note over OC: awaiting == false
  OC->>RT: publish organ_select {part, organ:"heart", via:"pointer"}
  RT->>Eng: step(config, state, organ_select)
  Eng-->>RT: set selected=heart; play Point + bark fact_heart
  RT->>Arb: speak(fact line)  (reaction channel: action, bark)
  RT-->>HL: state channel {selected: heart}
  HL->>RT: highlight("heart", true) via adapter
  Arb-->>Stage: lip sync via setMouth; subtitle shows line
```

### Event flow: drag an organ out (detach)

```mermaid
sequenceDiagram
  participant U as User
  participant OC as Organ_Controller
  participant RT as Runtime
  participant Eng as step
  participant R as GLB_Renderer
  U->>OC: pointerdown on liver, move >=12 px
  OC->>OC: start drag, show ghost label
  loop while dragging
    OC->>R: movePart("liver", x, y)  (Stage_Pixels)
  end
  U->>OC: pointerup >=80 px from start
  OC->>RT: publish organ_detach {part:"liver", via:"pointer"}
  RT->>Eng: step(...)
  Eng-->>RT: add liver to detached; detached_count++; had_detached=true; Oops + detach sound + bark
  RT-->>OC: state channel {detached:[...,"liver"]}
  OC->>R: detach("liver", {slot}) to tray position
  RT-->>OC2[Organ_Tray]: state channel -> renders "Liver" + Put back
```

### Event flow: voice question → Tier 3 answer with [part:]

```mermaid
sequenceDiagram
  participant U as User
  participant Chat as <inob-chat> mic
  participant RT as Runtime
  participant Dec as Decider
  participant CR as Command_Router (Reply_Hook)
  participant SL as Slow_Lane
  participant Proxy as streamLlm -> Proxy
  participant HL as Highlight_Manager
  U->>Chat: click mic, speak "Why do we need kidneys?"
  Chat->>RT: VAD speechEnd -> publish voice {text}
  RT->>Dec: decide(intent, organ)
  RT->>CR: onBeforeReply(id, voice, decisions)
  Note over CR: awaiting == false -> publish organ_focus {organ:"kidneys"}; return "continue"
  RT->>RT: selectReply -> no Tier 1 match (ask_organ reply exists? yes -> Tier1)
  alt Tier 1 matches (ask_organ + kidneys)
    RT-->>U: speak hardcoded kidney reply, Point
  else no Tier 1 match, AI fallback
    RT->>SL: runSlowLane(text)
    SL->>Proxy: POST /llm (persona + menu + state)
    Proxy-->>SL: stream "[action:Point][part:kidneys_left] ..."
    SL-->>HL: reaction channel {source:"ai", kind:"part", value:"kidneys_left"}
    HL->>RT: highlight paired kidneys group
    SL-->>U: speak first sentence while rest streams; badge "AI gemini"
  end
```

### Event flow: quiz with onBeforeReply and speech_end pacing

```mermaid
sequenceDiagram
  participant QP as Quiz_Panel
  participant RT as Runtime
  participant Eng as step
  participant QC as Quiz_Controller
  participant Sp as speech channel
  participant U as User
  participant CR as Command_Router
  QP->>RT: publish quiz_start {via:"button"}
  RT->>Eng: step -> quiz_active=true, score=0...
  RT-->>QC: state channel {quiz_active: true}
  QC->>QC: pick 5 ids (seeded); Pace_Wait first ask
  QC->>RT: publish quiz_ask {question:"q10"} (after wait)
  RT->>Eng: step -> quiz_expect=kidneys, awaiting=true, asked++
  RT-->>QP: state {awaiting:true} -> show question text
  U->>RT: voice "the kidneys"
  RT->>CR: onBeforeReply(voice, decisions)
  Note over CR: awaiting && organ==kidneys -> publish quiz_answer; return "handled"
  RT->>Eng: step(quiz_answer) -> score++, streak++, awaiting=false; Cheer + correct bark
  RT-->>Sp: speech_start / speech_end for the "Correct!" bark
  RT-->>QC: state {awaiting: false, score up}
  QC->>Sp: wait for speech_end (voice on) or fixed delay (voice off)
  QC->>RT: publish next quiz_ask
```

### Decisions

| # | Decision | Why | Alternative rejected |
|---|---|---|---|
| D1 | Organs are Parts of one GLB (`model.glb`) | One Rules_Engine owns all state; `[part:]` validates against this Object's Manifest; scanner lists organs | Separate objects per organ (Runtime caps at 8 objects; `[part:]` could not point across objects) |
| D2 | Grading lives entirely in the YAML | Keeps the app a pure translator of input → Events; property tests cover the rules once | Grading in the controller (two sources of truth) |
| D3 | Confidence gate in the Command_Router | Guards cannot read Decider confidence (skeleton assumption), so the one place that sees `Decision.confidence` applies `ai.min_confidence` | A `claim: true` guard (cannot read confidence) |
| D4 | Decisions become Events inside the Reply_Hook | Only the hook can both publish the derived Event and claim the input (`"handled"`) for the same text/voice Event; a `decision`-channel subscriber would race the Reply_Selector | Translate in a `decision`-channel subscriber (ordering race with Tier 1/Tier 3) |
| D5 | Quiz pacing follows the `speech` channel, with fixed delays when voice is off | Lets a streamed AI explanation (≤2500 ms) start before the next question; stays usable silently | `after_ms` Delayed_Entries in the YAML (fixed delay only, cannot wait for speech) |
| D6 | `detached` State_Var is the only source of truth for detach; the controller mirrors it to the renderer | No drift between rules state and 3D scene; Property "detached ⊆ organ parts" holds | Separate detach flags in the controller |
| D7 | Pass `transports: { llm: streamLlm }` into `createRuntime` (Skeleton Req 39.9–39.11) | App Requirement 9.1 and test 36.7 require the Proxy_Client transport be handed to the Runtime explicitly; `RuntimeOptions.transports` is the skeleton's documented injection point | Rely on the implicit `streamLlm` default (not observable by the test) |
| D8 | Placeholder model is generated from code with `@gltf-transform/core`, deterministically | The whole app works before Blender assets exist; swap = replace `model.glb`, update `alias`, `npm run scan` | Ship a binary placeholder (not reproducible, not reviewable) |
| D9 | App panels (`Organ_List`, `Organ_Tray`, `Quiz_Panel`) are plain custom elements that read the `state` channel and emit App_Events | No UI framework (Requirement 1.3); one state source; accessible native controls | A framework or local mirrors of score/detach |
| D10 | `organOf(part)` strips `_left`/`_right`; the only hardcoded organ data is the Display_Label map | One rule maps Part → Organ_Group; organ list comes from `ai.parts` ∩ Manifest Parts | A second hardcoded organ list |

### State ownership

```mermaid
graph LR
  input[pointer / keyboard / text / voice / buttons] --> ctl[App controllers]
  ctl -->|App_Events| bus[(Event_Bus)]
  bus --> eng[step rules engine]
  eng -->|state channel| view[panels, highlight, xray, quiz pacing]
  eng -->|reaction channel| speak[Speech_Arbiter + renderer]
  view --> input
```

The controllers write **nothing** to state. They only publish Events and read the `state`, `reaction`, and `speech` channels.

## File tree of project-1/

```
project-1/
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
├── playwright.config.ts
├── index.html
├── CONTENT-REVIEW.md
├── SMOKE-TEST.md
├── DEMO.md
├── README.md
├── public/
│   └── classroom-bg.svg            night-purple wall + chalkboard backdrop (original artwork)
├── src/
│   ├── main.ts                     entry: getSettingsStore(), runtime, decider, load object, wire panels
│   ├── scene-setup.ts              Scene_Setup: createRuntime, loadObjectsByTag, Part_Capable_Adapter check, Organ list
│   ├── classroom-view.ts           Classroom_View: DOM layout, candles, top bar, AI notice, responsive stacking
│   ├── decider.ts                  builds the createRuntime `decide` fn (Local_Decider + Keyword_Decider fallback)
│   ├── config-access.ts           reads Organ_Parts, Question_Bank, Display_Labels, question text from ObjectConfig
│   ├── organ-of.ts                 organOf(part) + Organ_Group labels (the only hardcoded organ data)
│   ├── app-events.ts               App_Event names + payload types; publish helpers
│   ├── organ-controller.ts         Organ_Controller: pointer/keyboard -> App_Events; mirrors `detached` to renderer
│   ├── highlight-manager.ts        Highlight_Manager: selected + AI part + wrong-answer reveal + camera focus
│   ├── xray-view.ts                Xray_View: setPartOpacity from `xray`
│   ├── command-router.ts           Command_Router + Reply_Hook: decisions -> command/quiz events, claim
│   ├── quiz-controller.ts          Quiz_Controller + Pace_Wait: seeded order, speech/fixed-delay pacing
│   ├── quiz-panel.ts               <dr-quiz-panel> chalkboard custom element
│   ├── organ-list.ts               <dr-organ-list> roving-focus list custom element
│   ├── organ-tray.ts               <dr-organ-tray> organ-table custom element
│   └── styles.css                  Theme_Token overrides + app element styles
├── objects/
│   ├── objects-index.json          generated by `npm run scan`
│   └── dr-bonez/
│       ├── object.yaml             target content (section "object.yaml")
│       ├── persona.md              target content (section "persona.md")
│       ├── model.glb               generated by `npm run make:placeholder`, then by Blender for the Real_Model
│       ├── manifest.json           generated by `npm run scan`
│       └── sounds/
│           ├── correct.ogg
│           ├── wrong.ogg
│           ├── detach.ogg
│           ├── attach.ogg
│           ├── bell.ogg
│           ├── xray.ogg
│           └── rattle.ogg
├── scripts/
│   └── make-placeholder.ts         Placeholder_Generator (@gltf-transform/core, Node, deterministic)
├── test/
│   ├── helpers/
│   │   ├── fake-runtime.ts         real object.yaml through @inob/core `step`; publish/subscribe
│   │   ├── load-config.ts          parse the real object.yaml once for tests
│   │   └── fc-arbitraries.ts       shared fast-check generators (events, payloads, decisions)
│   ├── organ-of.test.ts
│   ├── organ-controller.test.ts
│   ├── highlight-manager.test.ts
│   ├── command-router.test.ts
│   ├── quiz-controller.test.ts
│   ├── quiz-panel.test.ts
│   ├── organ-tray.test.ts
│   ├── organ-list.test.ts
│   ├── scene-setup.test.ts
│   ├── placeholder-model.test.ts
│   ├── content.test.ts                         Content_Suite
│   ├── dr-bonez-rules.property.test.ts         Property_Suite (rules)
│   ├── quiz-controller.property.test.ts
│   ├── organ-of.property.test.ts
│   ├── command-router.property.test.ts
│   └── organ-controller.property.test.ts
└── e2e/
    ├── fixtures/mock-proxy.ts      Playwright route: /api/* fixed SSE responses
    ├── helpers/stub-speech.ts      init script stubbing speechSynthesis + guarding getUserMedia
    ├── ai-off.spec.ts
    ├── quiz.spec.ts                `?seed=1`, 4 right 1 wrong -> "Round over: 4 out of 5"
    ├── ai-answer.spec.ts
    ├── ai-quota.spec.ts
    ├── proxy-down.spec.ts
    └── a11y.spec.ts                axe-core after load and after quiz start
```

### package.json

```json
{
  "name": "project-1",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b --noEmit false && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:e2e": "playwright test",
    "scan": "node ../skeleton/tools/inob-scan/dist/bin-scan.js objects",
    "validate:assets": "node ../skeleton/tools/inob-scan/dist/bin-validate.js objects",
    "make:placeholder": "tsx scripts/make-placeholder.ts"
  },
  "dependencies": {
    "@inob/core": "*",
    "@inob/runtime": "*",
    "@inob/adapters": "*",
    "@inob/proxy": "*",
    "@inob/scan": "*"
  },
  "devDependencies": {
    "@playwright/test": "^1.47.0",
    "@axe-core/playwright": "^4.10.0",
    "@gltf-transform/core": "^4.1.0",
    "tsx": "^4.19.0",
    "vite": "^5.4.0",
    "vitest": "^3.2.0",
    "fast-check": "^3.22.0"
  }
}
```

Notes: `@gltf-transform/core` is a dev dependency because it runs only in the placeholder script and the `placeholder-model` test, never in the browser bundle (Requirement 6.1, 1.6). `build` runs `tsc -b` for a zero-error type check then `vite build` (Requirement 2.5). The `scan` and `validate:assets` scripts call the skeleton tool bins (Requirement 2.3, 2.4). Root `npm run dev:anatomy` starts the Dev_Proxy and this Vite server together (Requirement 2.1).

### tsconfig.json

```json
{
  "extends": "../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "dist-types",
    "rootDir": "src",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["vite/client"],
    "noEmit": true
  },
  "include": ["src", "scripts", "test", "e2e"]
}
```

`strict` comes from `../tsconfig.base.json` (Requirement 1.2). A separate `virtual-inob-assets.d.ts` is not needed because this app imports `inobAssets` only in `vite.config.ts` and does not use the `virtual:inob-assets` module (it passes `proxyUrl` directly in `scene-setup.ts`).

### vite.config.ts (the only file importing @inob/adapters/vite)

```ts
import { defineConfig } from "vite";
import { inobAssets } from "@inob/adapters/vite";

const proxyUrl = process.env.VITE_INOB_PUBLIC_PROXY_URL;

export default defineConfig({
  // Serve objects/ at /objects/... in dev and copy into dist/ at build (Requirement 34.1, 34.2).
  publicDir: "public",
  plugins: [
    inobAssets({ include: ["vad", "decider", "kokoro"], proxyUrl }),   // Requirement 3.4, 33 (G9)
    copyObjects(),                                                     // copies objects/ into dist/
  ],
  server: {
    proxy: { "/api": { target: process.env.VITE_INOB_DEV_PROXY ?? "http://localhost:8787", changeOrigin: true } },
  },
  build: { outDir: "dist", sourcemap: true },
});

// Minimal copy plugin: emit objects/ (object.yaml, persona.md, model.glb, manifest.json, sounds/) into dist/.
function copyObjects() {
  return {
    name: "project-1-copy-objects",
    apply: "build" as const,
    async generateBundle() {
      const { readFile, readdir, stat } = await import("node:fs/promises");
      const { join, relative } = await import("node:path");
      const root = "objects";
      const walk = async (dir: string): Promise<string[]> => {
        const out: string[] = [];
        for (const name of await readdir(dir)) {
          const p = join(dir, name);
          if ((await stat(p)).isDirectory()) out.push(...await walk(p));
          else out.push(p);
        }
        return out;
      };
      for (const file of await walk(root)) {
        this.emitFile({ type: "asset", fileName: `objects/${relative(root, file).replace(/\\/g, "/")}`, source: await readFile(file) });
      }
    },
  };
}
```

`inobAssets` copies and serves the `vad`, `decider`, and `kokoro` runtime files and injects the CSP `meta` tag (Requirement 3.4, 32.4). The dev `server.proxy` forwards `/api/*` to the Dev_Proxy so the default Proxy URL `/api` works (Requirement 9.2, 2.1). Kokoro files load only after the user opts in (Skeleton Req 93.8).

### vitest.config.ts

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "project-1",
    include: ["test/**/*.test.ts"],
    environment: "node",
    environmentMatchGlobs: [
      ["test/quiz-panel.test.ts", "jsdom"],
      ["test/organ-tray.test.ts", "jsdom"],
      ["test/organ-list.test.ts", "jsdom"],
      ["test/scene-setup.test.ts", "jsdom"],
    ],
    setupFiles: ["test/helpers/fc-setup.ts"],   // fc.configureGlobal({ numRuns: 200 })
  },
});
```

Root `vitest run` picks this up through the root `project-*/vitest.config.ts` glob (Requirement 2.10, Skeleton Req 83.6). The rules, content, and most property suites run in Node with no DOM; only the element tests use jsdom.

### playwright.config.ts

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  projects: [{ name: "project-1", use: { browserName: "chromium" } }],
  webServer: {
    command: "npm run build && npm run preview -- --port 4321 --strictPort",
    url: "http://localhost:4321",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  use: { baseURL: "http://localhost:4321" },
});
```

The E2E_Suite runs against the production build served by `vite preview`; the Mock_Proxy and `speechSynthesis` stub are installed per test so no real AI or TTS is called (Requirement 2.7, 40.1, 40.2). Run it with `npx playwright test --project project-1`.

### index.html

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <!-- The CSP meta tag is injected by inobAssets (Requirement 32.4). -->
    <title>Dr. Bonez's Anatomy Class</title>
    <link rel="stylesheet" href="/src/styles.css" />
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

## Components and interfaces

All app code is plain TypeScript and custom elements. The controllers take their dependencies (the Runtime, the Part_Capable_Adapter, the ObjectConfig, the page-wide Settings_Store from `getSettingsStore()`, a Stage reference) as constructor arguments so every one is unit-testable with the `fake-runtime` helper and without a browser.

### src/organ-of.ts — the only hardcoded organ data

```ts
// Maps a Manifest Part to its Organ_Group and provides Display_Labels.
// This is the ONLY place the app hardcodes organ knowledge (Requirement 9.7, 13.x).

export type OrganGroup =
  | "heart" | "lungs" | "liver" | "stomach" | "brain" | "kidneys" | "intestines" | "bones";

// Display_Labels for Organ_Groups (Introduction section 7).
export const GROUP_LABEL: Record<OrganGroup, string> = {
  heart: "Heart", lungs: "Lungs", liver: "Liver", stomach: "Stomach",
  brain: "Brain", kidneys: "Kidneys", intestines: "Intestines", bones: "Bones",
};

// Display_Labels for Organ_Parts (left/right pairs get a side word).
export const PART_LABEL: Record<string, string> = {
  heart: "Heart", lungs_left: "Left lung", lungs_right: "Right lung",
  liver: "Liver", stomach: "Stomach", brain: "Brain",
  kidneys_left: "Left kidney", kidneys_right: "Right kidney", intestines: "Intestines",
};

// organOf: strip a trailing _left/_right when `part` is an Organ_Part, else "bones" (Introduction 7).
// `organParts` is `ai.parts` intersected with the Manifest Parts, passed in from config-access.
export function organOf(part: string, organParts: ReadonlySet<string>): OrganGroup {
  if (!organParts.has(part)) return "bones";
  const base = part.replace(/_(left|right)$/, "");
  return (GROUP_LABEL as Record<string, string>)[base] ? (base as OrganGroup) : "bones";
}

// Display_Label for a Part: table value, else the Part name with underscores -> spaces (Requirement 9.8).
export function partLabel(part: string): string {
  return PART_LABEL[part] ?? part.replace(/_/g, " ");
}

export function groupLabel(group: OrganGroup): string { return GROUP_LABEL[group]; }
```

`organOf` takes the Organ_Part set so that an organ added only to `ai.parts` (and present in the Manifest) is grouped without touching this file; the only manual step is adding a Display_Label when the Part is a new left/right split. For every input string `organOf` returns one of the eight groups, which is exactly the `decide.organ` label set minus `none`, and for every Organ_Part it returns a value of the `quiz_expect` enum (Property P-OrganOf).

### src/config-access.ts — read everything else from the ObjectConfig

```ts
import { parseObjectYaml, type ObjectConfig, type Manifest } from "@inob/core";
import type { OrganGroup } from "./organ-of.js";

export interface LoadedConfig {
  config: ObjectConfig;
  manifest: Manifest;
  organParts: Set<string>;          // ai.parts ∩ Manifest Parts, in ai.parts order
  questionBank: string[];           // bark names /^q\d{2}$/ that also appear in a quiz_ask guard
  questionText: Map<string, string>;// qNN -> first bark line
  expectOf: Map<string, OrganGroup>;// qNN -> quiz_expect organ group, read from the quiz_ask guard
  minConfidence: number;            // ai.min_confidence
}

const QID_RE = /^q\d{2}$/;

// Parse the raw object.yaml text and the manifest JSON into one typed bundle.
export function loadConfig(yamlText: string, manifest: Manifest): LoadedConfig {
  const parsed = parseObjectYaml(yamlText);
  if (!parsed.ok) throw new Error("object.yaml parse failed:\n" + parsed.errors.map(e => e.message).join("\n"));
  const config = parsed.value;

  const manifestParts = new Set(manifest.parts.map(p => p.name));
  const aiParts = config.ai?.parts ?? [];
  const organParts = new Set(aiParts.filter(p => manifestParts.has(p)));

  // Question_Bank: a bark named qNN that also has a quiz_ask handler entry whose guard names it.
  const askEntries = asList(config.on?.["quiz_ask"]);
  const expectOf = new Map<string, OrganGroup>();
  const questionText = new Map<string, string>();
  const questionBank: string[] = [];
  const barks = config.barks ?? {};
  for (const name of Object.keys(barks)) {
    if (!QID_RE.test(name)) continue;
    const entry = askEntries.find(h => typeof h.if === "string" && h.if.includes(`event.question == ${name}`));
    if (!entry) continue;                                   // bark with no quiz_ask guard is not in the bank
    const expect = readExpect(entry);
    if (!expect) continue;
    questionBank.push(name);
    questionText.set(name, barks[name]![0]!);
    expectOf.set(name, expect);
  }
  questionBank.sort();                                      // stable order; the seeded RNG draws from it

  return {
    config, manifest, organParts, questionBank, questionText, expectOf,
    minConfidence: config.ai?.min_confidence ?? 0.7,
  };
}

// Read the `{ set: quiz_expect, to: <group> }` op out of a quiz_ask handler entry.
function readExpect(entry: { do?: Record<string, unknown>[] }): OrganGroup | null {
  for (const op of entry.do ?? []) {
    if (op["set"] === "quiz_expect" && typeof op["to"] === "string") return op["to"] as OrganGroup;
  }
  return null;
}

function asList<T>(h: T | T[] | undefined): T[] { return h == null ? [] : Array.isArray(h) ? h : [h]; }
```

`config-access` holds the single rule that reads the Question_Bank, question text, and each question's expected Organ_Group from the ObjectConfig, so the Quiz_Controller and Quiz_Panel carry zero hardcoded Question_Ids (Requirement 21.11, 24.1, 24.8). `minConfidence` comes from `ai.min_confidence` so the Command_Router has no hardcoded threshold (Requirement 20.8).

### src/app-events.ts — App_Event names and publish helpers

```ts
import type { Runtime } from "@inob/runtime";
import type { OrganGroup } from "./organ-of.js";

export const OBJECT_ID = "dr-bonez";

// Every App_Event name the YAML handles (Introduction section 8).
export type AppEventName =
  | "organ_select" | "organ_focus" | "organ_clear"
  | "organ_detach" | "organ_attach" | "body_reset"
  | "xray_toggle" | "xray_set"
  | "quiz_start" | "quiz_stop" | "quiz_ask" | "quiz_answer" | "quiz_unclear";

export type Via = "pointer" | "keyboard" | "button" | "chat";

// Publish an App_Event to Dr_Bonez with source "app" (Skeleton Req 35.3).
export function publishApp(rt: Runtime, name: AppEventName, payload: Record<string, unknown>): void {
  rt.publish({ name, source: "app", target: OBJECT_ID, payload });
}

export const emit = {
  organSelect: (rt: Runtime, part: string, organ: OrganGroup, via: Via) =>
    publishApp(rt, "organ_select", { part, organ, via }),
  organFocus: (rt: Runtime, organ: OrganGroup) => publishApp(rt, "organ_focus", { organ }),
  organClear: (rt: Runtime) => publishApp(rt, "organ_clear", {}),
  organDetach: (rt: Runtime, part: string, via: Via) => publishApp(rt, "organ_detach", { part, via }),
  organAttach: (rt: Runtime, part: string, via: Via) => publishApp(rt, "organ_attach", { part, via }),
  bodyReset: (rt: Runtime) => publishApp(rt, "body_reset", {}),
  xrayToggle: (rt: Runtime) => publishApp(rt, "xray_toggle", {}),
  xraySet: (rt: Runtime, on: boolean) => publishApp(rt, "xray_set", { on }),
  quizStart: (rt: Runtime, via: Via) => publishApp(rt, "quiz_start", { via }),
  quizStop: (rt: Runtime, via: Via) => publishApp(rt, "quiz_stop", { via }),
  quizAsk: (rt: Runtime, question: string) => publishApp(rt, "quiz_ask", { question }),
  quizAnswer: (rt: Runtime, organ: OrganGroup, via: Via) => publishApp(rt, "quiz_answer", { organ, via }),
  quizUnclear: (rt: Runtime) => publishApp(rt, "quiz_unclear", {}),
};

// A read-only mirror of the Dr_Bonez state, kept from the `state` Bus_Channel.
export interface AppState {
  selected: OrganGroup | "none";
  detached: string[];
  detached_count: number;
  had_detached: boolean;
  xray: boolean;
  quiz_active: boolean;
  awaiting: boolean;
  ai_may_grade: boolean;
  quiz_expect: OrganGroup | "none";
  asked: number; score: number; streak: number; best_streak: number;
}

// Subscribe to the `state` channel for one object and get typed snapshots.
export function onState(rt: Runtime, objectId: string, fn: (s: AppState) => void): () => void {
  return rt.on("state", (m) => {
    if (m.object_id !== objectId) return;
    const v = m.vars as Record<string, unknown>;
    fn({
      selected: v["selected"] as AppState["selected"],
      detached: ((v["detached"] as string[]) ?? []).slice(),
      detached_count: Number(v["detached_count"] ?? 0),
      had_detached: Boolean(v["had_detached"]),
      xray: Boolean(v["xray"]),
      quiz_active: Boolean(v["quiz_active"]),
      awaiting: Boolean(v["awaiting"]),
      ai_may_grade: Boolean(v["ai_may_grade"]),
      quiz_expect: v["quiz_expect"] as AppState["quiz_expect"],
      asked: Number(v["asked"] ?? 0), score: Number(v["score"] ?? 0),
      streak: Number(v["streak"] ?? 0), best_streak: Number(v["best_streak"] ?? 0),
    });
  });
}
```

The Rules_Engine publishes its State_Var values on the `state` Bus_Channel after every Event (Skeleton Req 35.4). `onState` parses that message once; every panel and controller reads the parsed `AppState` and holds no separate counters (Requirement 14.10, 24.8). A Set State_Var arrives as a sorted array (the skeleton serializes `detached` that way), which is exactly what `AppState.detached` expects.

### src/organ-controller.ts

Turns pointer and keyboard input on Parts into App_Events, and mirrors the `detached` State_Var onto the renderer. It treats `detached` as the only source of truth and holds no detach flags of its own (Requirement 14.10, D6).

```ts
import type { Runtime } from "@inob/runtime";
import type { RenderAdapter } from "@inob/adapters/render";
import { emit, onState, OBJECT_ID, type AppState, type Via } from "./app-events.js";
import { organOf, partLabel, type OrganGroup } from "./organ-of.js";

const CLICK_MOVE = 12;     // < 12 px press/release = click (Requirement 11.1)
const DRAG_MOVE = 12;      // >= 12 px starts a drag (Requirement 14.1)
const DROP_DIST = 80;      // >= 80 px from start = detach/attach, else cancel (Requirement 14.2–14.4)

// A Render_Adapter that is known to have the optional Part methods (Part_Capable_Adapter).
export type PartAdapter = RenderAdapter &
  Required<Pick<RenderAdapter, "detach" | "attach" | "isDetached" | "movePart" | "setPartOpacity">>;

export interface OrganControllerDeps {
  rt: Runtime;
  adapter: PartAdapter;
  stageEl: HTMLElement;              // <inob-stage> host, for pointer coordinates and focus checks
  organParts: Set<string>;          // ai.parts ∩ Manifest Parts
  traySlotOf: (part: string) => number;  // tray position for a detached Part (from Organ_Tray order)
  reducedMotion: () => boolean;     // Requirement 31.2
}

interface Drag {
  part: string; startX: number; startY: number; moved: boolean; ghost: HTMLElement;
}

export class OrganController {
  private state: AppState | null = null;
  private prevDetached = new Set<string>();
  private drag: Drag | null = null;
  private pressX = 0; private pressY = 0; private pressPart: string | null = null;
  private disposers: (() => void)[] = [];

  constructor(private deps: OrganControllerDeps) {}

  start(): void {
    const el = this.deps.stageEl;
    const pd = (e: PointerEvent) => this.onPointerDown(e);
    const pm = (e: PointerEvent) => this.onPointerMove(e);
    const pu = (e: PointerEvent) => this.onPointerUp(e);
    const kd = (e: KeyboardEvent) => this.onStageKey(e);
    el.addEventListener("pointerdown", pd);
    window.addEventListener("pointermove", pm);
    window.addEventListener("pointerup", pu);
    el.addEventListener("keydown", kd);
    this.disposers.push(
      () => el.removeEventListener("pointerdown", pd),
      () => window.removeEventListener("pointermove", pm),
      () => window.removeEventListener("pointerup", pu),
      () => el.removeEventListener("keydown", kd),
      onState(this.deps.rt, OBJECT_ID, (s) => this.onState(s)),
    );
  }
  stop(): void { for (const d of this.disposers) d(); this.disposers = []; }

  // ---- state mirror: keep the renderer equal to `detached` (Requirement 14.9) ----
  private onState(s: AppState): void {
    this.state = s;
    const next = new Set(s.detached);
    for (const part of next) if (!this.prevDetached.has(part))
      this.deps.adapter.detach(part, { slot: this.deps.traySlotOf(part), instant: this.deps.reducedMotion() });
    for (const part of this.prevDetached) if (!next.has(part))
      this.deps.adapter.attach(part);
    this.prevDetached = next;
  }

  private toStage(e: PointerEvent): { x: number; y: number } {
    const r = this.deps.stageEl.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  // ---- pointer (Requirements 11.1–11.4, 14.1–14.5) ----
  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    const { x, y } = this.toStage(e);
    this.pressX = x; this.pressY = y;
    const hit = this.deps.adapter.pick(x, y);
    this.pressPart = hit.part;
    this.drag = null;
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.pressPart === null) return;
    const { x, y } = this.toStage(e);
    const dist = Math.hypot(x - this.pressX, y - this.pressY);
    if (!this.drag && dist >= DRAG_MOVE && this.deps.organParts.has(this.pressPart)) {
      this.drag = { part: this.pressPart, startX: this.pressX, startY: this.pressY, moved: true, ghost: this.makeGhost(this.pressPart) };
    }
    if (this.drag) { this.deps.adapter.movePart(this.drag.part, x, y); this.moveGhost(this.drag.ghost, e.clientX, e.clientY); }
  }

  private onPointerUp(e: PointerEvent): void {
    const { x, y } = this.toStage(e);
    const part = this.pressPart;
    const drag = this.drag;
    this.pressPart = null; this.drag = null;
    if (!part) return;

    if (drag) {                                             // end of a drag
      this.removeGhost(drag.ghost);
      const dist = Math.hypot(x - drag.startX, y - drag.startY);
      if (dist < DROP_DIST) {                               // cancel (Requirement 14.4): snap back
        if (this.isDetached(drag.part)) this.deps.adapter.detach(drag.part, { slot: this.deps.traySlotOf(drag.part), instant: true });
        else this.deps.adapter.attach(drag.part);
        return;
      }
      if (this.isDetached(drag.part)) emit.organAttach(this.deps.rt, drag.part, "pointer");
      else emit.organDetach(this.deps.rt, drag.part, "pointer");
      return;
    }

    // click (Requirement 11.1–11.4)
    const dist = Math.hypot(x - this.pressX, y - this.pressY);
    if (dist >= CLICK_MOVE) return;                         // moved too far but no drag started: ignore
    this.routeSelect(part, "pointer");
  }

  // Click/Enter routing shared by pointer and keyboard (Requirements 11.2, 11.3, 12.4, 12.5).
  private routeSelect(part: string, via: Via): void {
    const awaiting = this.state?.awaiting ?? false;
    const isOrgan = this.deps.organParts.has(part);
    if (awaiting) {
      if (isOrgan) emit.quizAnswer(this.deps.rt, organOf(part, this.deps.organParts), via);
      // a Bone_Part while awaiting publishes nothing (Requirement 11.3)
      return;
    }
    emit.organSelect(this.deps.rt, part, organOf(part, this.deps.organParts), via);
  }

  private isDetached(part: string): boolean {
    return this.state ? this.state.detached.includes(part) : this.deps.adapter.isDetached(part);
  }

  // ---- keyboard shortcuts on the Stage (Requirement 12.6–12.9) ----
  private onStageKey(e: KeyboardEvent): void { this.handleKey(e, null); }

  // Called by the Organ_List for its focused Part, and by the Stage for the selected Part.
  handleKey(e: KeyboardEvent, focusedPart: string | null): void {
    const part = focusedPart;
    if (e.key === "Escape") { if (this.drag) { this.cancelDrag(); } else emit.organClear(this.deps.rt); return; }
    if (!part) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.routeSelect(part, "keyboard"); return; }
    if (e.key === "d" || e.key === "D") {
      e.preventDefault();
      if (this.isDetached(part)) emit.organAttach(this.deps.rt, part, "keyboard");
      else if (this.deps.organParts.has(part)) emit.organDetach(this.deps.rt, part, "keyboard");
    }
  }

  private cancelDrag(): void {
    if (!this.drag) return;
    this.removeGhost(this.drag.ghost);
    const part = this.drag.part; this.drag = null; this.pressPart = null;
    if (this.isDetached(part)) this.deps.adapter.detach(part, { slot: this.deps.traySlotOf(part), instant: true });
    else this.deps.adapter.attach(part);
  }

  // ---- ghost label following the pointer (Requirement 14.1; no animation under reduced motion) ----
  private makeGhost(part: string): HTMLElement {
    const g = document.createElement("div");
    g.className = "dr-drag-ghost";
    g.textContent = partLabel(part);
    g.setAttribute("aria-hidden", "true");
    if (this.deps.reducedMotion()) g.style.transition = "none";
    document.body.appendChild(g);
    return g;
  }
  private moveGhost(g: HTMLElement, cx: number, cy: number): void { g.style.left = `${cx + 12}px`; g.style.top = `${cy + 12}px`; }
  private removeGhost(g: HTMLElement): void { g.remove(); }
}
```

Behavior notes:

- **One Event per gesture.** A pointer sequence ends in at most one of `organ_select`, `quiz_answer`, `organ_detach`, or `organ_attach`; a cancelled drag, a null `pick`, or a Bone_Part while awaiting publishes nothing (Requirement 11.4, 14.4, 14.5, Property P-OneEvent).
- **Never calls a missing method.** The controller only ever receives a `PartAdapter`; Scene_Setup refuses to construct it otherwise, so `detach`/`movePart` are always present (Requirement 36.1 "adapter without detach gets zero calls" is satisfied because the controller is never built with such an adapter, and the test asserts that path).
- **Reduced motion.** Ghost label has no transition and `detach`/`attach` pass `instant: true` (Requirement 31.2).
- The Organ_List forwards its focused Part to `handleKey` so Enter/Space/D/Escape work from the list, while the chat box never triggers these because listeners are attached to the Stage and the list only (Requirement 12.9).

### src/highlight-manager.ts

Keeps the renderer's highlights equal to the `selected` State_Var and the quiz reveals, lights the paired Part when a valid AI `[part:]` Tag arrives, and zooms the camera during the wrong-answer reveal. All highlight changes go through the public `highlight`/`clearHighlights` methods (Requirement 13.5).

```ts
import type { Runtime } from "@inob/runtime";
import type { PartAdapter } from "./organ-controller.js";
import { onState, OBJECT_ID, type AppState } from "./app-events.js";
import { organOf, type OrganGroup } from "./organ-of.js";

export interface StageFocus {
  focus(objectId: string, opts: { part?: string }): void;   // <inob-stage> method (Skeleton Req 91)
  resetCamera(opts?: { durationMs?: number }): void;
}

const REVEAL_MS = 3000;    // wrong-answer reveal (Requirement 13.3)

export class HighlightManager {
  private state: AppState | null = null;
  private prev: AppState | null = null;
  private revealTimer: ReturnType<typeof setTimeout> | null = null;
  private partsByGroup: Map<OrganGroup, string[]>;
  private disposers: (() => void)[] = [];

  constructor(
    private rt: Runtime,
    private adapter: PartAdapter,
    private organParts: Set<string>,
    private stage: StageFocus,
    private reducedMotion: () => boolean,
  ) {
    this.partsByGroup = new Map();
    for (const part of organParts) {
      const g = organOf(part, organParts);
      const list = this.partsByGroup.get(g) ?? [];
      list.push(part);
      this.partsByGroup.set(g, list);
    }
  }

  start(): void {
    this.disposers.push(
      onState(this.rt, OBJECT_ID, (s) => this.onState(s)),
      // AI `[part:<name>]` Tag: Slow_Lane publishes {source:"ai", kind:"part"} on `reaction` (Skeleton Req 35.9, 13.4).
      this.rt.on("reaction", (m) => {
        if (m.object_id !== OBJECT_ID || m.source !== "ai" || m.kind !== "part") return;
        const part = String(m.value);
        if (!this.organParts.has(part)) return;             // validator already dropped invalid parts
        this.lightGroup(organOf(part, this.organParts));    // light the whole paired group (13.4)
      }),
    );
  }
  stop(): void { for (const d of this.disposers) d(); if (this.revealTimer) clearTimeout(this.revealTimer); }

  private onState(s: AppState): void {
    this.prev = this.state; this.state = s;
    const prev = this.prev;

    // Wrong-answer reveal: awaiting true -> false while quiz_active and score did not rise (Requirement 13.3, 24.4).
    if (prev && prev.awaiting && !s.awaiting && s.quiz_active === prev.quiz_active) {
      const correct = s.score > prev.score;
      if (!correct && prev.quiz_expect !== "none") { this.reveal(prev.quiz_expect); return; }
    }

    // selected changed: clear and re-highlight that group; none/bones clears (Requirement 13.1, 13.2).
    if (!prev || prev.selected !== s.selected) {
      if (this.revealTimer) return;                         // reveal in progress owns the highlight until it ends
      this.applySelected(s.selected);
    }
  }

  private applySelected(selected: OrganGroup | "none"): void {
    this.adapter.clearHighlights();                         // Requirement 13.1 "turn off every highlight first"
    if (selected !== "none" && selected !== "bones") this.lightGroup(selected);
  }

  private lightGroup(group: OrganGroup): void {
    for (const part of this.partsByGroup.get(group) ?? []) this.adapter.highlight(part, true);
  }

  // Focus preview from the Organ_List: highlight one Part without changing state (Requirement 12.3).
  previewPart(part: string | null): void {
    this.adapter.clearHighlights();
    if (part && this.organParts.has(part)) this.adapter.highlight(part, true);
    else if (this.state) this.applySelected(this.state.selected);
  }

  private reveal(group: OrganGroup): void {
    if (this.revealTimer) clearTimeout(this.revealTimer);
    this.adapter.clearHighlights();
    this.lightGroup(group);
    const firstPart = (this.partsByGroup.get(group) ?? [])[0];
    if (firstPart) this.stage.focus(OBJECT_ID, { part: firstPart });   // zoom only during the reveal (Requirement 29.6, 18)
    const restore = () => {
      this.revealTimer = null;
      this.stage.resetCamera({ durationMs: this.reducedMotion() ? 0 : 400 });
      if (this.state) this.applySelected(this.state.selected);          // restore the highlight of `selected` (13.3)
    };
    this.revealTimer = setTimeout(restore, this.reducedMotion() ? 0 : REVEAL_MS);
  }
}
```

The reveal owns the highlight for its 3000 ms so a `selected` change during the reveal does not fight it; when the timer ends it restores the highlight of the current `selected`. The AI `[part:]` highlight is cleared at the next `selected` change because `applySelected` calls `clearHighlights` first (Requirement 13.4).

### src/xray-view.ts

Sets Part opacity from the `xray` State_Var: every Bone_Part to 0.3, every Organ_Part stays at 1 (Requirement 16.5, 17).

```ts
import type { Runtime } from "@inob/runtime";
import type { PartAdapter } from "./organ-controller.js";
import { onState, OBJECT_ID } from "./app-events.js";

const BONE_OPACITY = 0.3;

export class XrayView {
  private applied = false;
  private dispose: (() => void) | null = null;

  constructor(
    private rt: Runtime,
    private adapter: PartAdapter,
    private allParts: string[],        // every Manifest Part name
    private organParts: Set<string>,   // Organ_Parts stay solid
  ) {}

  start(): void {
    this.dispose = onState(this.rt, OBJECT_ID, (s) => this.apply(s.xray));
  }
  stop(): void { this.dispose?.(); this.dispose = null; }

  // Called within one animation frame of the state change (Requirement 16.5).
  private apply(xray: boolean): void {
    if (xray === this.applied) return;
    this.applied = xray;
    for (const part of this.allParts) {
      if (this.organParts.has(part)) { this.adapter.setPartOpacity(part, 1); continue; }  // organs always solid
      this.adapter.setPartOpacity(part, xray ? BONE_OPACITY : 1);
    }
  }
}
```

X-ray never touches highlights, and only Stage Part opacity changes, so panel text contrast stays at or above 4.5:1 (Requirement 16.6). Under reduced motion the renderer applies opacity with no transition because the skeleton's `setPartOpacity` is immediate; the toggle is instant either way (Requirement 31.4).

### src/command-router.ts — with the Reply_Hook

Reads the Decider's Decisions for `text` and `voice` Events, applies the `ai.min_confidence` gate, publishes at most one command Event and one quiz Event, and claims the input (`"handled"`) only when it became a `quiz_answer`. It registers one Reply_Hook with `runtime.onBeforeReply`; the hook is the single place a Decision becomes an Event, because only the hook can publish the derived Event and claim the same input atomically (D4, Requirement 23.8).

```ts
import type { Runtime } from "@inob/runtime";
import type { Decision, BusEvent } from "@inob/runtime";
import { emit, onState, OBJECT_ID, type AppState } from "./app-events.js";
import type { OrganGroup } from "./organ-of.js";

// The `organ` decide labels that are real Organ_Groups (not "none", not "bones" for answers).
const ANSWER_GROUPS = new Set<OrganGroup>(["heart", "lungs", "liver", "stomach", "brain", "kidneys", "intestines"]);

export class CommandRouter {
  private state: AppState | null = null;
  private disposers: (() => void)[] = [];

  constructor(private rt: Runtime, private minConfidence: number) {}

  start(): void {
    this.disposers.push(onState(this.rt, OBJECT_ID, (s) => { this.state = s; }));
    // Register the Reply_Hook (Skeleton Req 29.12). Returns "handled" to skip Reply_Selector + Tier 3.
    this.rt.onBeforeReply((objectId, event, decisions) => this.onBeforeReply(objectId, event, decisions));
  }
  stop(): void { for (const d of this.disposers) d(); this.disposers = []; this.rt.onBeforeReply(null); }

  // Synchronous, side-effecting, returns "handled" | "continue" (Skeleton Req 29.12, 29.13).
  private onBeforeReply(objectId: string, event: BusEvent, decisions: Record<string, Decision>): "continue" | "handled" {
    if (objectId !== OBJECT_ID) return "continue";
    if (event.name !== "text" && event.name !== "voice") return "continue";   // Requirement 20.1

    const intent = decisions["intent"];
    const organ = decisions["organ"];
    const conf = (d: Decision | undefined) => (d && d.confidence >= this.minConfidence);
    const s = this.state;
    const awaiting = s?.awaiting ?? false;
    const quizActive = s?.quiz_active ?? false;

    let command = false;   // at most one command Event (Requirement 20.7)
    let quiz = false;      // at most one quiz Event
    let handled = false;

    // ---- quiz answering takes priority while a question is open (Requirements 20.5, 20.6, 23) ----
    if (awaiting) {
      const stopping = conf(intent) && intent!.label === "stop_quiz";
      if (!stopping && conf(organ) && ANSWER_GROUPS.has(organ!.label as OrganGroup)) {
        emit.quizAnswer(this.rt, organ!.label as OrganGroup, "chat");         // Requirement 20.5
        quiz = true; handled = true;                                          // claim it (Requirement 23.8)
      } else if (!stopping) {
        // not a recognized organ: let the AI grade it (Requirement 20.6, 23.2)
        emit.quizUnclear(this.rt);
        quiz = true;                                                          // NOT handled: Tier 3 may grade
      }
      // "stop_quiz" falls through to the command block below.
    }

    // ---- commands from intent (Requirements 20.2–20.4) ----
    if (!command && conf(intent)) {
      switch (intent!.label) {
        case "start_quiz": if (!quizActive) { emit.quizStart(this.rt, "chat"); command = true; } break;
        case "stop_quiz":  if (quizActive)  { emit.quizStop(this.rt, "chat");  command = true; } break;
        case "xray_on":    emit.xraySet(this.rt, true);  command = true; break;
        case "xray_off":   emit.xraySet(this.rt, false); command = true; break;
        default: break;
      }
    }

    // ---- organ focus for a typed/spoken organ question outside a quiz (Requirement 17.4) ----
    if (!awaiting && !command && !quiz && conf(intent) && intent!.label === "ask_organ"
        && conf(organ) && ANSWER_GROUPS.has(organ!.label as OrganGroup)) {
      emit.organFocus(this.rt, organ!.label as OrganGroup);                   // glow only; Tier 1 reply speaks
      command = true;
    }

    return handled ? "handled" : "continue";
  }
}
```

Reasoning:

- **At most one of each.** The method sets `command` and `quiz` flags and never publishes a second command or quiz Event (Requirement 20.7, Property P-CmdOnce).
- **Confidence gate everywhere.** Every branch checks `conf(...)` against `this.minConfidence`, which comes from `ai.min_confidence`; there is no literal threshold (Requirement 20.8).
- **`organ_focus` sets the glow with zero Reactions.** The YAML `organ_focus` handler only sets `selected`, so the organ glows while the Tier 1 `ask_organ` reply speaks (Requirement 17.4). Because the hook returns `"continue"`, the Reply_Selector still runs and the Tier 1 reply (or Tier 3 fallback) is spoken.
- **Unclear quiz answers return `"continue"`.** `quiz_unclear` sets `ai_may_grade` in the rules; the hook does not claim, so Tier 3 runs and can emit `[event:answer_correct]`/`[event:answer_wrong]` (Requirement 23.2, 23.8). With AI off, the Reply_Selector gives the `{ default: true }` reply and the question stays open (Requirement 23.7).
- **Recognized quiz answers return `"handled"`.** Only the "Correct!"/"wrong" grading feedback from the `quiz_answer` handler is spoken; no Tier 1/Tier 3 reply is produced for the input Event (Requirement 23.8).
- Publishing from inside the hook is safe: the Runtime processes one Event per Object at a time, so the `quiz_answer`/`quiz_start`/… Events queue and run right after the current text/voice Event finishes.

### src/quiz-controller.ts — with Pace_Wait

Picks five distinct questions with the seeded RNG of `@inob/core`, and paces the round: it opens the next question after Dr. Bonez stops speaking while voice is on, or after a fixed delay while voice is off, with a 15-second cap, and "Next" skips the wait (Requirement 21, assumptions 9/22).

```ts
import type { Runtime } from "@inob/runtime";
import { makeRng, pickIndex } from "@inob/core";
import { emit, onState, OBJECT_ID, type AppState } from "./app-events.js";

export interface QuizPacing {
  firstMs: number; correctMs: number; wrongMs: number;   // voice-off fixed delays
  silenceMs: number; minStartMs: number; minWrongMs: number; capMs: number;  // voice-on
}
export const DEFAULT_PACING: QuizPacing = {
  firstMs: 2500, correctMs: 3500, wrongMs: 6000,         // Requirement 21.4, 21.6, assumption 9
  silenceMs: 600, minStartMs: 1000, minWrongMs: 3000, capMs: 15000,
};

export interface QuizControllerDeps {
  rt: Runtime;
  questionBank: string[];            // from config-access
  seed: number;                      // Seed_Param or time-based
  voiceOn: () => boolean;            // getSettingsStore() voice on/off
  isPaused: () => boolean;           // lifecycle channel reports "paused" (assumption 21)
  clock?: { now(): number; setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout };
  pacing?: QuizPacing;
}

export class QuizController {
  private readonly pacing: QuizPacing;
  private readonly clock: NonNullable<QuizControllerDeps["clock"]>;
  private order: string[] = [];
  private idx = 0;                   // index into `order` of the NEXT question to ask
  private state: AppState | null = null;
  private prev: AppState | null = null;
  private pending: ReturnType<typeof setTimeout> | null = null;
  private waitDeadline = 0;          // cap timestamp
  private waitingForSilence = false;
  private disposers: (() => void)[] = [];

  constructor(private deps: QuizControllerDeps) {
    this.pacing = deps.pacing ?? DEFAULT_PACING;
    this.clock = deps.clock ?? { now: () => Date.now(), setTimeout, clearTimeout };
  }

  start(): void {
    this.disposers.push(
      onState(this.deps.rt, OBJECT_ID, (s) => this.onState(s)),
      // speech_end ends a voice-on Pace_Wait regardless of kind/reason (assumption 22, Skeleton Req 38.9).
      this.deps.rt.on("speech", (m) => {
        if (m.object_id !== OBJECT_ID || m.type !== "speech_end") return;
        if (this.waitingForSilence) this.afterSilence();
      }),
    );
  }
  stop(): void { for (const d of this.disposers) d(); this.disposers = []; this.cancel(); }

  // ---- deterministic 5-question order (Requirement 21.4, 21.12, Property P-QuizOrder) ----
  pickOrder(): string[] {
    const rng = makeRng(this.deps.seed);
    const pool = this.deps.questionBank.slice();
    const out: string[] = [];
    let prev = -1;
    const n = Math.min(5, pool.length);
    for (let i = 0; i < n; i++) {
      const j = pickIndex(rng, pool.length, prev >= pool.length ? -1 : -1); // uniform index in-range
      const choice = Math.floor(rng.next() * pool.length);
      out.push(pool[choice]!);
      pool.splice(choice, 1);        // distinct: remove the drawn id
      prev = -1;
    }
    return out;
  }

  private onState(s: AppState): void {
    this.prev = this.state; this.state = s;
    const prev = this.prev;

    // quiz_active rising: choose order, ask the first after the start delay (Requirement 21.4).
    if ((!prev || !prev.quiz_active) && s.quiz_active) {
      this.order = this.pickOrder(); this.idx = 0;
      this.schedule("first");
      return;
    }
    // quiz_active falling: cancel everything (Requirement 21.10).
    if (prev && prev.quiz_active && !s.quiz_active) { this.cancel(); return; }

    // awaiting true -> false while still active: schedule the next question (Requirement 21.6).
    if (prev && s.quiz_active && prev.awaiting && !s.awaiting) {
      const correct = s.score > prev.score;
      this.schedule(correct ? "correct" : "wrong");
    }
  }

  // "Next" button: skip the wait and ask at once (Requirement 21.7).
  next(): void {
    if (!this.state?.quiz_active || this.state.awaiting) return;
    this.cancel();
    this.ask();
  }

  private schedule(kind: "first" | "correct" | "wrong"): void {
    this.cancel();
    if (this.idx >= this.order.length) return;             // round is out of questions; round-end guard handles it
    const now = this.clock.now();
    this.waitDeadline = now + this.pacing.capMs;           // 15 s cap (assumption 9)
    if (this.deps.voiceOn()) {
      // Wait for Dr. Bonez to go silent, but not before a floor, and not past the cap.
      this.waitingForSilence = true;
      const floor = kind === "wrong" ? this.pacing.minWrongMs : this.pacing.minStartMs;
      this.pending = this.clock.setTimeout(() => this.afterFloor(), floor);
    } else {
      const ms = kind === "first" ? this.pacing.firstMs : kind === "correct" ? this.pacing.correctMs : this.pacing.wrongMs;
      this.pending = this.clock.setTimeout(() => this.ask(), Math.min(ms, this.pacing.capMs));
    }
  }

  // Voice-on: floor elapsed. If already silent, wait a short silence window, else the speech_end handler fires.
  private afterFloor(): void {
    if (!this.waitingForSilence) return;
    // If Dr. Bonez is not speaking now, give a short silence window; speech_end will also call afterSilence.
    this.pending = this.clock.setTimeout(() => this.afterSilence(), this.pacing.silenceMs);
    this.armCap();
  }
  private afterSilence(): void {
    if (!this.waitingForSilence) return;
    this.waitingForSilence = false;
    if (this.pending) this.clock.clearTimeout(this.pending);
    this.ask();
  }
  private armCap(): void {
    const left = this.waitDeadline - this.clock.now();
    if (left <= 0) { this.afterSilence(); return; }
    // ensure the wait ends by the cap even if speech never ends (assumption 9).
    this.clock.setTimeout(() => { if (this.waitingForSilence) this.afterSilence(); }, left);
  }

  private ask(): void {
    this.pending = null; this.waitingForSilence = false;
    if (this.deps.isPaused()) return;                      // hold while the page is hidden (assumption 21)
    if (!this.state?.quiz_active || this.state.awaiting) return;
    if (this.idx >= this.order.length) return;
    const id = this.order[this.idx++]!;
    emit.quizAsk(this.deps.rt, id);                        // the rules open the question
  }

  private cancel(): void {
    if (this.pending) this.clock.clearTimeout(this.pending);
    this.pending = null; this.waitingForSilence = false;
  }
}
```

Pacing summary:

| Situation | Voice on | Voice off |
|---|---|---|
| First question after start | silent ≥600 ms, not before 1000 ms, cap 15 s | 2500 ms |
| After a correct answer | silent ≥600 ms, not before 1000 ms, cap 15 s | 3500 ms |
| After a wrong answer | silent ≥600 ms, not before 3000 ms, cap 15 s | 6000 ms |
| "Next" pressed | immediate | immediate |

Because the wrong-answer floor is 3000 ms and the AI timeout is 2500 ms, a streamed explanation can start before the next question (assumption 9). The Pace_Wait counts every Dr. Bonez Utterance on the `speech` channel regardless of `kind`/`reason`, so a barge-in (`stopped`) or a text-only line also ends the wait (assumption 22). When `quiz_active` falls or the page is hidden, no `quiz_ask` is published (Requirement 21.10, assumption 21).

> Determinism note: `pickOrder` uses only `makeRng(seed)` from `@inob/core` and draws distinct ids by removing each drawn id from the pool, so the same seed and Question_Bank always give the same 5-id order (Requirement 21.12, Property P-QuizOrder). The `?seed=` URL parameter fixes the order for tests and the demo.

### src/quiz-panel.ts — chalkboard custom element

Derives every value from the `state` channel and the Question_Bank; holds no score or streak counters of its own (Requirement 24.8). Publishes `quiz_start`, `quiz_stop`, and calls the Quiz_Controller's `next()`.

```ts
import type { Runtime } from "@inob/runtime";
import { emit, onState, OBJECT_ID, type AppState } from "./app-events.js";
import { groupLabel, type OrganGroup } from "./organ-of.js";
import type { QuizController } from "./quiz-controller.js";

export class QuizPanel extends HTMLElement {
  private rt!: Runtime;
  private quiz!: QuizController;
  private questionText!: Map<string, string>;
  private order: string[] = [];          // mirrors nothing; only used to show current question text
  private state: AppState | null = null;
  private prev: AppState | null = null;
  private dispose: (() => void) | null = null;

  bind(rt: Runtime, quiz: QuizController, questionText: Map<string, string>): void {
    this.rt = rt; this.quiz = quiz; this.questionText = questionText;
  }

  connectedCallback(): void {
    this.setAttribute("role", "region");
    this.setAttribute("aria-label", "Quiz chalkboard");
    this.innerHTML = this.template();
    this.$("#start").addEventListener("click", () => emit.quizStart(this.rt, "button"));
    this.$("#stop").addEventListener("click", () => emit.quizStop(this.rt, "button"));
    this.$("#next").addEventListener("click", () => this.quiz.next());
    this.dispose = onState(this.rt, OBJECT_ID, (s) => this.render(s));
  }
  disconnectedCallback(): void { this.dispose?.(); }

  private render(s: AppState): void {
    this.prev = this.state; this.state = s;
    const start = this.$("#start") as HTMLButtonElement;
    const stop = this.$("#stop") as HTMLButtonElement;
    const next = this.$("#next") as HTMLButtonElement;
    start.hidden = s.quiz_active; stop.hidden = !s.quiz_active; next.hidden = !s.quiz_active;

    if (s.quiz_active) {
      this.$("#progress").textContent = `Question ${s.asked} of 5`;
      this.$("#score").textContent = `Score ${s.score}`;
      this.$("#streak").textContent = `Streak ${s.streak}`;
      this.$("#best").textContent = `Best streak ${s.best_streak}`;
    }

    if (s.awaiting) {
      this.$("#question").textContent = this.currentQuestionText();    // Requirement 24.1
      this.$("#hint").textContent = "Click the organ, press Enter on it in the organ list, or say its name.";
      this.setFeedback("", "");
    } else if (this.prev && this.prev.awaiting) {
      // awaiting true -> false: show feedback (Requirement 24.4)
      const correct = s.score > this.prev.score;
      if (correct) this.setFeedback("ok", "Correct!");
      else this.setFeedback("no", `Not quite. It was the ${groupLabel(this.prev.quiz_expect as OrganGroup)}.`);
      this.$("#hint").textContent = "";
    }

    // round end: quiz_active true -> false (Requirement 24.5)
    if (this.prev && this.prev.quiz_active && !s.quiz_active) {
      this.$("#question").textContent = "";
      this.$("#hint").textContent = "";
      this.$("#result").textContent = `Round over: ${this.prev.score} out of 5. Best streak ${s.best_streak}.`;
    }
    if (s.quiz_active) this.$("#result").textContent = "";
  }

  private currentQuestionText(): string {
    // The current question is the last one opened; `asked` counts opened questions, so order[asked-1].
    const id = this.order[Math.max(0, (this.state?.asked ?? 1) - 1)];
    return (id && this.questionText.get(id)) ?? "";
  }

  // The Quiz_Controller tells the panel the chosen order so it can show question text (no second RNG).
  setOrder(order: string[]): void { this.order = order; }

  private setFeedback(kind: "" | "ok" | "no", text: string): void {
    const fb = this.$("#feedback");
    fb.className = kind ? `feedback ${kind}` : "feedback";
    fb.textContent = kind === "ok" ? `✓ ${text}` : kind === "no" ? `✗ ${text}` : "";   // icon + text, never color alone (24.7)
  }

  private $(sel: string): HTMLElement { return this.querySelector(sel) as HTMLElement; }
  private template(): string {
    return `
      <h2 class="chalk">Pop Quiz</h2>
      <p id="progress" class="chalk"></p>
      <p id="question" class="chalk big" aria-live="off"></p>
      <p id="hint" class="chalk"></p>
      <p id="feedback" class="feedback" aria-live="polite"></p>
      <p id="result" class="chalk" aria-live="polite"></p>
      <p class="chalk"><span id="score"></span> · <span id="streak"></span> · <span id="best"></span></p>
      <div class="quiz-buttons">
        <button id="start" type="button">Start quiz</button>
        <button id="stop" type="button" hidden>Stop quiz</button>
        <button id="next" type="button" hidden>Next</button>
      </div>`;
  }
}
customElements.define("dr-quiz-panel", QuizPanel);
```

Feedback and the round result sit in `aria-live="polite"` regions and always pair an icon (`✓`/`✗`) with text, never color alone (Requirement 24.6, 24.7). The panel reads the question text from the bark via the Question_Bank, so a changed bark changes the shown question with no code edit (Requirement 24.1). The Quiz_Controller shares its chosen order with the panel through `setOrder` so the panel shows the right question without a second random draw.

### src/organ-list.ts — roving-focus list custom element

One button per Organ_Part, in `ai.parts` order, with roving tabindex, Arrow/Home/End movement, Enter/Space/D/Escape handled through the Organ_Controller, and `aria-pressed`/"(on the table)" from state (Requirement 12).

```ts
import type { Runtime } from "@inob/runtime";
import type { OrganController } from "./organ-controller.js";
import type { HighlightManager } from "./highlight-manager.js";
import { onState, OBJECT_ID, type AppState } from "./app-events.js";
import { organOf, partLabel } from "./organ-of.js";

export class OrganList extends HTMLElement {
  private rt!: Runtime;
  private controller!: OrganController;
  private highlight!: HighlightManager;
  private organParts: string[] = [];        // ai.parts ∩ Manifest Parts, in order
  private state: AppState | null = null;
  private focusIndex = 0;
  private dispose: (() => void) | null = null;

  bind(rt: Runtime, controller: OrganController, highlight: HighlightManager, organParts: string[]): void {
    this.rt = rt; this.controller = controller; this.highlight = highlight; this.organParts = organParts;
  }

  connectedCallback(): void {
    this.setAttribute("role", "listbox");
    this.setAttribute("aria-label", "Organs");
    this.render();
    this.dispose = onState(this.rt, OBJECT_ID, (s) => { this.state = s; this.refresh(); });
  }
  disconnectedCallback(): void { this.dispose?.(); }

  private render(): void {
    this.innerHTML = "";
    this.organParts.forEach((part, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset["part"] = part;
      b.setAttribute("role", "option");
      b.tabIndex = i === this.focusIndex ? 0 : -1;        // roving focus (12.2)
      b.addEventListener("keydown", (e) => this.onKey(e, i));
      b.addEventListener("click", () => this.activate(i));
      b.addEventListener("focus", () => { this.focusIndex = i; this.highlight.previewPart(part); });  // 12.3
      b.addEventListener("blur", () => this.highlight.previewPart(null));
      this.appendChild(b);
    });
    this.refresh();
  }

  private refresh(): void {
    const s = this.state;
    for (const b of Array.from(this.children) as HTMLButtonElement[]) {
      const part = b.dataset["part"]!;
      const group = organOf(part, new Set(this.organParts));
      const detached = s?.detached.includes(part) ?? false;
      const pressed = s ? s.selected === group : false;
      b.setAttribute("aria-pressed", String(pressed));     // 12.8
      const name = partLabel(part) + (detached ? " (on the table)" : "");  // 12.8
      b.setAttribute("aria-label", name);
      b.textContent = name;
      b.tabIndex = Array.from(this.children).indexOf(b) === this.focusIndex ? 0 : -1;
    }
  }

  private onKey(e: KeyboardEvent, i: number): void {
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); this.move(i + 1); break;
      case "ArrowUp":   e.preventDefault(); this.move(i - 1); break;
      case "Home":      e.preventDefault(); this.move(0); break;
      case "End":       e.preventDefault(); this.move(this.organParts.length - 1); break;
      default:          this.controller.handleKey(e, this.organParts[i] ?? null);  // Enter/Space/D/Escape (12.4–12.7)
    }
  }
  private move(to: number): void {
    const n = this.organParts.length;
    this.focusIndex = ((to % n) + n) % n;
    this.refresh();
    (this.children[this.focusIndex] as HTMLButtonElement).focus();
  }
  private activate(i: number): void {
    const part = this.organParts[i]!;
    this.controller.handleKey(new KeyboardEvent("keydown", { key: "Enter" }), part);
  }
}
customElements.define("dr-organ-list", OrganList);
```

The list uses one tab stop with roving focus, Arrow/Home/End movement, and routes activation and the D key through the Organ_Controller so quiz answers, selection, and detach/attach all share one code path (Requirement 12.2–12.7). Focusing an item previews its highlight without publishing an Event (Requirement 12.3).

### src/organ-tray.ts — organ-table custom element

Lists detached Organ_Parts in detach order with "Put back" buttons and a "Put all back" button, and computes the tray slot used by the renderer.

```ts
import type { Runtime } from "@inob/runtime";
import { emit, onState, OBJECT_ID, type AppState } from "./app-events.js";
import { partLabel } from "./organ-of.js";

export class OrganTray extends HTMLElement {
  private rt!: Runtime;
  private state: AppState | null = null;
  private slotOrder: string[] = [];     // detach order -> tray slot index
  private dispose: (() => void) | null = null;

  bind(rt: Runtime): void { this.rt = rt; }

  connectedCallback(): void {
    this.setAttribute("role", "region");
    this.setAttribute("aria-label", "Organ table");
    this.render();
    this.dispose = onState(this.rt, OBJECT_ID, (s) => this.update(s));
  }
  disconnectedCallback(): void { this.dispose?.(); }

  // Stable slot for a Part: its index in detach order, so the renderer tray position is stable (Requirement 14.9).
  slotOf(part: string): number {
    let i = this.slotOrder.indexOf(part);
    if (i < 0) { this.slotOrder.push(part); i = this.slotOrder.length - 1; }
    return i;
  }

  private update(s: AppState): void {
    this.state = s;
    // keep slotOrder: add newly detached in state order, drop re-attached
    for (const part of s.detached) if (!this.slotOrder.includes(part)) this.slotOrder.push(part);
    this.slotOrder = this.slotOrder.filter(p => s.detached.includes(p));
    this.render();
  }

  private render(): void {
    const s = this.state;
    const detached = s?.detached ?? [];
    const list = this.slotOrder.filter(p => detached.includes(p));  // detach order (Requirement 15.1)
    this.innerHTML = "";
    const h = document.createElement("h2"); h.textContent = "Organ table"; this.appendChild(h);

    if (list.length === 0) {
      const p = document.createElement("p"); p.textContent = "All organs are inside Dr. Bonez.";  // 15.3
      this.appendChild(p);
    } else {
      const ul = document.createElement("ul");
      for (const part of list) {
        const li = document.createElement("li");
        li.textContent = partLabel(part) + " ";
        const b = document.createElement("button");
        b.type = "button"; b.textContent = "Put back";
        b.setAttribute("aria-label", `Put back ${partLabel(part)}`);
        b.addEventListener("click", () => emit.organAttach(this.rt, part, "button"));   // 15.2
        li.appendChild(b); ul.appendChild(li);
      }
      this.appendChild(ul);
    }

    const all = document.createElement("button");
    all.type = "button"; all.textContent = "Put all back";
    all.disabled = (s?.detached_count ?? 0) === 0;      // 15.3
    all.addEventListener("click", () => emit.bodyReset(this.rt));   // 15.4
    this.appendChild(all);
  }
}
customElements.define("dr-organ-tray", OrganTray);
```

The Organ_Controller asks the tray for `slotOf(part)` so a detached organ always lands at the same tray position in the 3D scene (Requirement 14.9). "Put all back" is disabled when `detached_count` is 0 and shows the "all organs are inside" text (Requirement 15.3).

### src/decider.ts — build the createRuntime `decide` function

`createRuntime` takes a `decide(inst, text)` function (Skeleton `RuntimeOptions.decide`). This module builds it from the Local_Decider with the Keyword_Decider as the fallback while the model downloads or if the download fails (Requirement 14 matrix, Skeleton Req 26.6). The decider always runs regardless of AI mode, because guards read `decide.<question>`.

```ts
import { KeywordDecider, type Decision, type Question } from "@inob/core";
import { LocalDecider } from "@inob/adapters/decider";
import type { ObjectInstance } from "@inob/runtime";

// Returns a decide(inst, text) that resolves both `decide` questions (intent, organ).
export function buildDecide(): {
  decide: (inst: ObjectInstance, text: string) => Promise<Record<string, Decision>>;
  ready: () => Promise<void>;
  onProgress: (fn: (pct: number) => void) => void;
} {
  const keyword = new KeywordDecider();
  const local = new LocalDecider();                 // starts its download after initial models/sounds load
  let progressFn: (pct: number) => void = () => {};

  const decide = async (inst: ObjectInstance, text: string): Promise<Record<string, Decision>> => {
    const questions = (inst.config.decide ?? {}) as Record<string, Question>;
    const active = local.isReady() ? local : keyword;    // Keyword_Decider while Local loads/fails (26.6)
    try { return await active.decide(text, questions); }
    catch { return keyword.decide(text, questions); }    // never throw into the Fast_Lane
  };

  return {
    decide,
    ready: async () => { try { await local.ready(); } catch { /* keep keyword */ } },
    onProgress: (fn) => { progressFn = fn; (local as { onProgress?: (f: (p: number) => void) => void }).onProgress?.(progressFn); },
  };
}
```

`LocalDecider` loads the `decider` runtime files that `inobAssets` copied (`include: ["decider"]`). While it loads, decisions come from the pure `KeywordDecider`, so the Command_Router and Reply_Selector work from the first second (Requirement 28.5, Content_Suite phrase table). If the decider download fails, the app silently stays on the Keyword_Decider.

### src/scene-setup.ts

Creates the Runtime, passes `streamLlm` as the LLM transport and the `decide` function, reads the Proxy URL, loads Dr. Bonez by tag, checks the Part_Capable_Adapter, and builds the Organ_Part list. It owns the `<inob-stage>` (which implements the skeleton `StageHost`), `<inob-loading>`, and the retry flow.

```ts
import { createRuntime, loadObjectsByTag, type Runtime } from "@inob/runtime";
import { streamLlm } from "@inob/proxy/client";
import type { RenderAdapter } from "@inob/adapters/render";
import { loadConfig, type LoadedConfig } from "./config-access.js";
import { OBJECT_ID } from "./app-events.js";
import type { PartAdapter } from "./organ-controller.js";
import { partLabel, PART_LABEL } from "./organ-of.js";

const REQUIRED_METHODS = ["detach", "attach", "isDetached", "movePart", "setPartOpacity"] as const;

export interface SceneDeps {
  stageEl: HTMLElement & {                            // <inob-stage> implements StageHost
    context(): unknown; attachObject(id: string, r: RenderAdapter): void; detachObject(id: string): void;
    setFrozen(f: boolean): void; toPixels(nx: number, ny: number): { x: number; y: number };
    toNormalized(px: number, py: number): { x: number; y: number };
    focus(objectId: string, opts: { part?: string }): void; resetCamera(opts?: { durationMs?: number }): void;
  };
  loadingEl: { show(items: string[]): void; setProgress(id: string, pct: number): void; close(): void;
               fail(id: string, retry: () => void): void };
  decide: (inst: unknown, text: string) => Promise<Record<string, unknown>>;
  objectsIndexUrl: string;                            // URL of objects/objects-index.json
}

export interface SceneResult {
  rt: Runtime;
  loaded: LoadedConfig;
  adapter: PartAdapter;
  organPartsOrdered: string[];                        // ai.parts ∩ Manifest Parts, in ai.parts order
  allParts: string[];
}

export async function setupScene(deps: SceneDeps): Promise<SceneResult> {
  const proxyUrl = (import.meta.env.VITE_INOB_PUBLIC_PROXY_URL as string | undefined) ?? "/api";  // Requirement 9.2

  const rt = createRuntime({
    proxyUrl,
    stage: deps.stageEl as unknown as Parameters<typeof createRuntime>[0]["stage"],
    decide: deps.decide as Parameters<typeof createRuntime>[0]["decide"],
    transports: { llm: streamLlm },                   // Requirement 9.1, test 36.7 (D7, Skeleton Req 39.9)
  });

  deps.loadingEl.show(["model", "sounds", "decider"]);   // Requirement 9.4

  const result = await loadWithRetry(deps, rt);
  return result;
}

async function loadWithRetry(deps: SceneDeps, rt: Runtime): Promise<SceneResult> {
  const attempt = async (): Promise<SceneResult> => {
    const { loaded, failed } = await loadObjectsByTag(rt, deps.objectsIndexUrl, ["teacher", "anatomy"], { limit: 1 }); // 9.3
    if (!loaded.includes(OBJECT_ID)) {
      const reason = failed[0]?.error ?? "unknown error";
      throw new Error(`Dr. Bonez failed to load: ${reason}`);
    }
    const inst = rt.getObject(OBJECT_ID)!;
    const adapter = inst.render as RenderAdapter;

    // Part_Capable_Adapter check through the public interface (Requirement 9.10).
    const missing = REQUIRED_METHODS.filter(m => typeof (adapter as Record<string, unknown>)[m] !== "function");
    if (missing.length) throw new Error(`Render adapter is missing method(s): ${missing.join(", ")}`);

    const loadedCfg = loadConfig(await fetchText(folderUrl(deps.objectsIndexUrl) + "object.yaml"), inst.manifest);

    // Organ list = ai.parts ∩ Manifest Parts, in ai.parts order (Requirement 9.7).
    const manifestParts = new Set(inst.manifest.parts.map(p => p.name));
    const organPartsOrdered = (loadedCfg.config.ai?.parts ?? []).filter(p => manifestParts.has(p));
    for (const part of organPartsOrdered) if (!PART_LABEL[part]) console.warn(`[dr-bonez] no Display_Label for "${part}", using "${partLabel(part)}"`); // 9.8

    deps.loadingEl.close();                           // 9.5
    return {
      rt, loaded: loadedCfg, adapter: adapter as PartAdapter,
      organPartsOrdered, allParts: inst.manifest.parts.map(p => p.name),
    };
  };

  try { return await attempt(); }
  catch (e) {
    return new Promise<SceneResult>((resolve, reject) => {
      deps.loadingEl.fail(String(e), () => { attempt().then(resolve).catch(reject); });  // 9.6
    });
  }
}

async function fetchText(url: string): Promise<string> { const r = await fetch(url); if (!r.ok) throw new Error(`fetch ${url}: ${r.status}`); return r.text(); }
function folderUrl(indexUrl: string): string { return indexUrl.replace(/objects-index\.json$/, "dr-bonez/"); }
```

Scene_Setup passes `streamLlm` from `@inob/proxy/client` as the Runtime's LLM transport (Requirement 9.1, test 36.7), reads the Proxy URL from `import.meta.env.VITE_INOB_PUBLIC_PROXY_URL` with `/api` as the dev default (Requirement 9.2), calls `loadObjectsByTag` with the index URL, tags `["teacher","anatomy"]`, and `limit: 1` (Requirement 9.3), and checks the five optional Part methods through the public interface before handing the Part_Capable_Adapter to the controllers (Requirement 9.10). A load failure shows the failed item and a retry button and keeps the page responsive (Requirement 9.6).

> D7 note: `createRuntime` is called with `transports: { llm: streamLlm }`. `RuntimeOptions.transports` (`{ llm?, tts?, stt?, vad? }`, Skeleton Req 39.9–39.11) lets an app hand in the Proxy_Client explicitly; each absent field keeps its default, so the app passes only `llm` and the Runtime keeps its default TTS, STT, and VAD. Requirement 9.1 and test 36.7 check that `createRuntime` receives `transports.llm === streamLlm`.

### src/classroom-view.ts

Builds the DOM layout, the candles, the top bar (settings, source badge, X-ray button), the AI notice, and the responsive stacking. It wires the skeleton UI elements and the app panels together and returns references.

```ts
import type { Runtime } from "@inob/runtime";
import type { SettingsStore } from "@inob/runtime/ui";
import { emit, onState, OBJECT_ID } from "./app-events.js";

export interface ClassroomRefs {
  stageEl: HTMLElement; loadingEl: HTMLElement; chatEl: HTMLElement; subtitleEl: HTMLElement;
  settingsEl: HTMLElement; badgeEl: HTMLElement; xrayButton: HTMLButtonElement;
  organListEl: HTMLElement; organTrayEl: HTMLElement; quizPanelEl: HTMLElement; noticeEl: HTMLElement;
}

// Build the whole page shell and return element references. No framework (Requirement 1.3).
export function buildClassroom(root: HTMLElement): ClassroomRefs {
  root.innerHTML = `
    <header class="top-bar">
      <h1>Dr. Bonez's Anatomy Class</h1>
      <div class="top-controls">
        <button id="xray" type="button" aria-pressed="false">X-ray</button>
        <inob-source-badge id="badge"></inob-source-badge>
        <inob-settings id="settings" hide="camera"></inob-settings>
      </div>
    </header>
    <main class="classroom">
      <section class="stage-area">
        <inob-stage id="stage" background="transparent" lighting="candle" fog="none" slot-fit="contain"
                    aria-label="Dr. Bonez, the skeleton teacher"></inob-stage>
        ${candlesSvg()}
        <inob-subtitle id="subtitle"></inob-subtitle>
        <div class="chat-row">
          <inob-chat id="chat" default-target="${OBJECT_ID}" target-tags="teacher anatomy"
                     placeholder="Ask Dr. Bonez about any organ…"></inob-chat>
          <p id="ai-notice" class="ai-notice" role="note"></p>
        </div>
      </section>
      <aside class="side-panels">
        <dr-quiz-panel id="quiz" class="chalkboard"></dr-quiz-panel>
        <dr-organ-list id="organs"></dr-organ-list>
        <dr-organ-tray id="tray"></dr-organ-tray>
      </aside>
    </main>
    <inob-loading id="loading"></inob-loading>`;

  const $ = (id: string) => root.querySelector(`#${id}`) as HTMLElement;
  return {
    stageEl: $("stage"), loadingEl: $("loading"), chatEl: $("chat"), subtitleEl: $("subtitle"),
    settingsEl: $("settings"), badgeEl: $("badge"), xrayButton: $("xray") as HTMLButtonElement,
    organListEl: $("organs"), organTrayEl: $("tray"), quizPanelEl: $("quiz"), noticeEl: $("ai-notice"),
  };
}

// Wire the X-ray button and the AI notice to the Runtime + settings (Requirement 10.6, 16.1–16.2).
export function wireClassroom(refs: ClassroomRefs, rt: Runtime, store: SettingsStore): void {
  refs.xrayButton.addEventListener("click", () => emit.xrayToggle(rt));
  onState(rt, OBJECT_ID, (s) => refs.xrayButton.setAttribute("aria-pressed", String(s.xray)));  // 16.1

  const notice = () => {
    const mode = store.get("aiMode");
    const effective = mode === "auto" ? "fallback" : mode;
    refs.noticeEl.textContent = effective !== "off"
      ? "Questions you type or say are sent to an AI service. Don't share personal information."
      : "";                                                                                       // 10.6
  };
  notice();
  store.onChange("aiMode", notice);
}

function candlesSvg(): string {
  // Three inline-SVG candles with a CSS flicker class; reduced motion stops the animation (Requirement 29.2, 31.1).
  const candle = (x: number) => `
    <g transform="translate(${x},0)" class="candle">
      <rect x="-4" y="20" width="8" height="40" fill="#e8d9b0"/>
      <ellipse class="flame" cx="0" cy="14" rx="5" ry="10" fill="#ff9d3b"/>
      <ellipse class="flame-core" cx="0" cy="16" rx="2" ry="5" fill="#ffe37a"/>
    </g>`;
  return `<svg class="candles" viewBox="0 0 220 70" aria-hidden="true">${candle(30)}${candle(110)}${candle(190)}</svg>`;
}
```

The top bar holds `<inob-settings hide="camera">` (shows the Captions control, omits the camera control), `<inob-source-badge>`, and the X-ray button (Requirement 10.2, 26.5/27.1). The stage sits over the classroom backdrop with a transparent background and candle lighting (Requirement 29.1, 29.2). The AI notice appears next to the chat box only while AI mode is not `off` (Requirement 10.6). Responsive stacking (`stage, subtitle, chat, quiz, organs, tray` below 1024 px) is pure CSS in `styles.css` (Requirement 10.3, 10.4).

### src/main.ts — entry point

```ts
import "@inob/runtime/ui";                    // registers <inob-stage>, <inob-chat>, <inob-subtitle>, <inob-settings>, <inob-loading>, <inob-source-badge>
import "@inob/runtime/theme.css";             // Requirement 9.1
import { getSettingsStore } from "@inob/runtime/ui";   // page-wide Settings_Store (Skeleton Req 76.13–76.14)
import "./quiz-panel.js"; import "./organ-list.js"; import "./organ-tray.js";
import "./styles.css";
import { buildClassroom, wireClassroom } from "./classroom-view.js";
import { buildDecide } from "./decider.js";
import { setupScene } from "./scene-setup.js";
import { OrganController } from "./organ-controller.js";
import { HighlightManager } from "./highlight-manager.js";
import { XrayView } from "./xray-view.js";
import { CommandRouter } from "./command-router.js";
import { QuizController } from "./quiz-controller.js";
import type { QuizPanel } from "./quiz-panel.js";
import type { OrganList } from "./organ-list.js";
import type { OrganTray } from "./organ-tray.js";
import { emit, OBJECT_ID } from "./app-events.js";

async function boot(): Promise<void> {
  const root = document.getElementById("app")!;
  const refs = buildClassroom(root);
  const store = getSettingsStore();          // same instance <inob-settings>, <inob-subtitle>, and the Runtime use
  const reducedMotion = () =>
    store.get("reducedMotion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;   // Requirement 31

  const decider = buildDecide();
  decider.onProgress((pct) => (refs.loadingEl as unknown as { setProgress(id: string, p: number): void }).setProgress("decider", pct));

  const scene = await setupScene({
    stageEl: refs.stageEl as never,
    loadingEl: refs.loadingEl as never,
    decide: decider.decide as never,
    objectsIndexUrl: new URL("objects/objects-index.json", document.baseURI).href,
  });
  void decider.ready();                        // decider finishes downloading after the scene is up

  const { rt, loaded, adapter, organPartsOrdered, allParts } = scene;
  const organParts = new Set(organPartsOrdered);

  const tray = refs.organTrayEl as unknown as OrganTray;
  tray.bind(rt);

  const controller = new OrganController({
    rt, adapter, stageEl: refs.stageEl, organParts,
    traySlotOf: (part) => tray.slotOf(part),
    reducedMotion,
  });
  const highlight = new HighlightManager(rt, adapter, organParts, refs.stageEl as never, reducedMotion);
  const xray = new XrayView(rt, adapter, allParts, organParts);
  const command = new CommandRouter(rt, loaded.minConfidence);

  const seed = parseSeed() ?? ((Date.now() & 0x7fffffff) || 1);        // Seed_Param (Requirement 9.9, 21.11)
  const quiz = new QuizController({
    rt, questionBank: loaded.questionBank, seed,
    voiceOn: () => store.get("voiceOn"),
    isPaused: () => rt.isPaused(),
  });

  const panel = refs.quizPanelEl as unknown as QuizPanel;
  panel.bind(rt, quiz, loaded.questionText);
  const list = refs.organListEl as unknown as OrganList;
  list.bind(rt, controller, highlight, organPartsOrdered);

  // Share the quiz order with the panel so it shows the current question text (no second RNG).
  const origPick = quiz.pickOrder.bind(quiz);
  quiz.pickOrder = () => { const order = origPick(); panel.setOrder(order); return order; };

  controller.start(); highlight.start(); xray.start(); command.start(); quiz.start();
  wireClassroom(refs, rt, store);

  // Chat emits a `text` CustomEvent; forward it to the Runtime as a `text` Event (Skeleton Req 74.2).
  refs.chatEl.addEventListener("text", (e) => {
    const detail = (e as CustomEvent<{ text: string; target?: string }>).detail;
    rt.publish({ name: "text", source: "text", target: detail.target ?? OBJECT_ID, payload: { text: detail.text } });
  });
  // The mic button on <inob-chat> starts STT + VAD; the Runtime sends `voice` Events itself (Skeleton Req 45).

  if (import.meta.env.DEV) (window as unknown as { __dr: unknown }).__dr = { rt, store, quiz };  // E2E hooks
}

function parseSeed(): number | null {
  const v = new URLSearchParams(location.search).get("seed");
  if (v === null) return null;
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}

boot().catch((e) => { console.error(e); });
```

`main.ts` imports `@inob/runtime/ui` (which defines the skeleton elements), the theme CSS, and the three app elements. It gets the page-wide Settings_Store with `getSettingsStore()` (never `new SettingsStore()`, so the app, `<inob-settings>`, `<inob-subtitle>`, and the Runtime share one instance, Skeleton Req 76.13), builds the decider, sets up the scene, constructs the controllers, wires the chat's `text` CustomEvent to `rt.publish`, and exposes `window.__dr` in dev for the E2E_Suite. Voice input and voice output, mic permission handling, and lip sync are entirely the skeleton's (`<inob-chat>` mic + STT/VAD, Voice_Chain, Lip_Sync); the app adds no speech code (Requirement 18, 25).

### src/styles.css (shape)

```css
/* Theme_Token overrides only (Requirement 29.1). */
:root {
  --inob-bg: var(--inob-night);
  --inob-accent: var(--inob-pumpkin);
}
.top-bar { display: flex; justify-content: space-between; align-items: center; gap: var(--inob-space-3); padding: var(--inob-space-2); }
.top-controls { display: flex; gap: var(--inob-space-2); align-items: center; }
.classroom { display: grid; grid-template-columns: 1fr 360px; gap: var(--inob-space-3); }
.stage-area { position: relative; }
.candles { position: absolute; bottom: 0; left: 0; width: 100%; pointer-events: none; }
.candle .flame { transform-origin: center bottom; animation: flicker 180ms infinite alternate; }  /* 29.2 */
@keyframes flicker { from { transform: scaleY(1); opacity: .95; } to { transform: scaleY(1.08); opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .candle .flame, .candle .flame-core { animation: none; } }  /* 31.1 */
.chalkboard { background: #16331f; color: var(--inob-bone); border: 10px solid #5b3a1a; border-radius: var(--inob-radius); }
.feedback.ok { color: var(--inob-slime); } .feedback.no { color: var(--inob-pumpkin); }
.dr-drag-ghost { position: fixed; pointer-events: none; padding: 2px 8px; background: var(--inob-night-2); color: var(--inob-bone); border-radius: 6px; z-index: 50; transition: left 60ms, top 60ms; }
button { min-width: 24px; min-height: 24px; }   /* 24x24 target size (Requirement 30.3) */
/* Stack to one column below 1024 px in the order stage, subtitle, chat, quiz, organs, tray (Requirement 10.4). */
@media (max-width: 1023px) {
  .classroom { grid-template-columns: 1fr; }
  .side-panels { display: contents; }
  .stage-area { order: 0; } #subtitle { order: 1; } .chat-row { order: 2; }
  #quiz { order: 3; } #organs { order: 4; } #tray { order: 5; }
}
```

The app restyles only by overriding Theme_Token custom properties and styling its own elements (Requirement 29.1). All buttons are at least 24×24 CSS pixels (Requirement 30.3). Reduced motion stops the candle flicker (Requirement 31.1).

## Target content files

### objects/dr-bonez/object.yaml

This is the final file. It must pass `npm run validate:assets` with zero errors and zero warnings against the current Skeleton Schema. It uses only accepted fields and no `claim`, `after_ms`, `fanout`, `by_state`, or `emit` fields (Requirement 7.3). It matches Introduction section 9 in every field, handler entry, guard, reply, bark, and sound; only the brain `model` values are confirmed at build time and the `alias` values change for the Real_Model (Requirement 7.1).

```yaml
# Dr. Bonez - anatomy teacher. One object; the 9 organs are Parts of model.glb.
name: Dr. Bonez
id: dr-bonez
model: model.glb
persona: persona.md
tags: [teacher, anatomy]
idle_action: Idle
procedural: true            # keep procedural actions even after real clips arrive
alias:                      # logical name -> manifest action. Placeholder values; update for the real model.
  Idle: idle-bob
  Point: lunge
  Nod: hop
  Think: squash
  Cheer: spin
  Wave: hop
  Oops: shake

brain:                      # Key_Names only. Model ids confirmed at build time.
  - { provider: gemini, model: gemini-2.5-flash-lite, key: GEMINI_KEY_1 }
  - { provider: nvidia, model: nvidia/llama-3.1-nemotron-nano-8b-v1, key: NVIDIA_KEY_1 }

ai:
  mode: fallback
  timeout_ms: 2500
  min_confidence: 0.7
  actions: [Idle, Point, Nod, Think, Cheer, Wave, Oops]
  expressions: []
  parts: [heart, lungs_left, lungs_right, liver, stomach, brain, kidneys_left, kidneys_right, intestines]
  events: [answer_correct, answer_wrong]
  default_action: Idle
  max_tokens: 120
  history: 4

voice:
  provider: kokoro          # used only after the user enables Kokoro in Settings
  kokoro_voice: bm_george
  fallback: { preset: old, lang: en-US, pitch: 0.7, rate: 0.9 }

decider: local
decide:
  intent:
    choice: [greet, ask_organ, start_quiz, stop_quiz, xray_on, xray_off, joke, help, thanks, bye, other]
    examples:
      greet: ["hello", "hi", "hey", "good morning", "good evening", "howdy"]
      ask_organ: ["what does", "what is", "tell me about", "how does", "how do", "why do we need", "explain", "job of"]
      start_quiz: ["start", "begin", "quiz me", "test me", "pop quiz"]
      stop_quiz: ["stop", "end", "quit", "enough", "finish"]
      xray_on: ["x ray on", "turn on x ray", "show x ray", "see through"]
      xray_off: ["x ray off", "turn off x ray", "hide x ray", "normal view"]
      joke: ["joke", "tell me a joke", "funny", "make me laugh", "pun"]
      help: ["help", "instructions", "controls", "what can i do here"]
      thanks: ["thank you", "thanks", "cool", "awesome"]
      bye: ["bye", "goodbye", "see you", "good night"]
  organ:
    choice: [heart, lungs, liver, stomach, brain, kidneys, intestines, bones, none]
    examples:
      heart: ["heartbeat", "pulse", "pump", "pumps"]
      lungs: ["lung", "breathe", "breathing", "air sacs"]
      liver: ["livers", "bile"]
      stomach: ["tummy", "belly", "stomachs"]
      brain: ["brains", "think", "thinking", "mind", "nerves"]
      kidneys: ["kidney", "urine", "pee"]
      intestines: ["intestine", "gut", "guts", "bowel", "bowels"]
      bones: ["bone", "skeleton", "skull", "ribs", "jaw"]
      none: ["don't know", "not sure", "no idea", "skip", "pass", "repeat"]

replies:                    # Tier 1. First match wins. Every organ group has at least one.
  - when: { intent: greet }
    say: ["Well, hello there! I'm Dr. Bonez. Click an organ, or ask me about one.", "Good evening, class! Ready to see what's inside you?"]
    action: Wave
  - when: { intent: ask_organ, organ: heart }
    say: ["Your heart is a muscle about the size of your fist. It pumps blood all around your body.", "Your heart beats about 100,000 times every day!", "The heart has four rooms called chambers: two atria on top and two ventricles below."]
    action: Point
  - when: { intent: ask_organ, organ: lungs }
    say: ["Your lungs take in oxygen when you breathe in and let out carbon dioxide when you breathe out.", "Your left lung is a bit smaller than your right one, to make room for your heart.", "Inside your lungs are millions of tiny air sacs called alveoli."]
    action: Point
  - when: { intent: ask_organ, organ: liver }
    say: ["Your liver is the largest organ inside your body. It sits on your right side, under your ribs.", "Your liver cleans your blood and makes bile, which helps you digest fat.", "Your liver can grow back if part of it is removed!"]
    action: Point
  - when: { intent: ask_organ, organ: stomach }
    say: ["Your stomach squeezes food and mixes it with strong acid to break it down.", "A layer of slimy mucus protects your stomach from its own acid.", "Your stomach can stretch to hold about a liter of food."]
    action: Point
  - when: { intent: ask_organ, organ: brain }
    say: ["Your brain is the control center of your body. It handles thinking, moving, and feeling.", "Your brain has about 86 billion nerve cells called neurons.", "Your brain is protected by your skull, which is made of bone. Like me!"]
    action: Point
  - when: { intent: ask_organ, organ: kidneys }
    say: ["Your two kidneys are shaped like beans. They filter your blood and take out waste.", "Your kidneys turn waste and extra water into urine, which waits in your bladder."]
    action: Point
  - when: { intent: ask_organ, organ: intestines }
    say: ["Your small intestine soaks up nutrients from food into your blood.", "Your small intestine is several meters long, folded up to fit inside your belly.", "Your large intestine soaks up water and turns leftovers into poop."]
    action: Point
  - when: { intent: ask_organ, organ: bones }
    say: ["A grown-up human has 206 bones. Babies are born with more, and some join together as they grow.", "Bones are alive! They grow, and they can heal when they break."]
    action: Nod
  - when: { intent: start_quiz }
    say: ["Pop quiz! Five questions. Click the organ or say its name."]
    action: Cheer
  - when: { intent: stop_quiz }
    say: ["Quiz stopped. Explore as much as you like!"]
    action: Nod
  - when: { intent: xray_on }
    say: ["X-ray vision on! Now you can see right through me."]
  - when: { intent: xray_off }
    say: ["X-ray off. Back to my good old bones."]
  - when: { intent: joke }
    say: ["Why didn't the skeleton go to the party? He had no body to go with!", "I'd tell you a bone joke, but you might find it humerus.", "Skeletons are bad at lying. You can see right through them!"]
    action: Cheer
  - when: { intent: help }
    say: ["Click an organ to hear a fact. Drag it out to take it out of me. Press Quiz to test yourself!"]
    action: Point
  - when: { intent: thanks }
    say: ["You're welcome! Learning is my favorite thing, right after calcium."]
    action: Nod
  - when: { intent: bye }
    say: ["Goodbye! Eat well and keep moving. Your bones will thank you."]
    action: Wave
  - when: { default: true }
    say: ["Hmm, I'm not sure about that one. Try asking: what does the heart do?", "Good question! Click an organ, or ask me what the liver does."]
    action: Think

barks:                      # Tier 2. Every line is 120 characters or fewer.
  hello: ["Welcome to class! I'm Dr. Bonez. Click any organ, or ask me a question."]
  idle: ["Any questions, class? Click an organ or type below.", "Psst! Click my heart. I promise it won't skip a beat.", "Try the quiz! I'll go easy on you."]
  fact_heart: ["Your heart is a muscle about the size of your fist. It pumps blood all around your body.", "Your heart beats about 100,000 times every day!", "The heart has four rooms called chambers: two atria on top and two ventricles below."]
  fact_lungs: ["Your lungs take in oxygen when you breathe in and let out carbon dioxide when you breathe out.", "Your left lung is a bit smaller than your right one, to make room for your heart.", "Inside your lungs are millions of tiny air sacs called alveoli."]
  fact_liver: ["Your liver is the largest organ inside your body. It sits on your right side, under your ribs.", "Your liver cleans your blood and makes bile, which helps you digest fat.", "Your liver can grow back if part of it is removed!"]
  fact_stomach: ["Your stomach squeezes food and mixes it with strong acid to break it down.", "A layer of slimy mucus protects your stomach from its own acid.", "Your stomach can stretch to hold about a liter of food."]
  fact_brain: ["Your brain is the control center of your body. It handles thinking, moving, and feeling.", "Your brain has about 86 billion nerve cells called neurons.", "Your brain is protected by your skull, which is made of bone. Like me!"]
  fact_kidneys: ["Your two kidneys are shaped like beans. They filter your blood and take out waste.", "Your kidneys turn waste and extra water into urine, which waits in your bladder."]
  fact_intestines: ["Your small intestine soaks up nutrients from food into your blood.", "Your small intestine is several meters long, folded up to fit inside your belly.", "Your large intestine soaks up water and turns leftovers into poop."]
  tickle: ["Hey, that tickles! A grown-up human has 206 bones, just like me.", "Careful, those are my good bones!"]
  detach: ["Hey! I was using that!", "Careful, that's an original part!", "Ooh, that feels drafty."]
  attach: ["Ahh, back where it belongs.", "Thank you! Much better."]
  empty: ["I feel so empty inside! Please put my organs back."]
  all_back: ["All my organs are back. I feel whole again!"]
  quiz_intro: ["Pop quiz! Five questions. Click the organ or say its name."]
  quiz_stop: ["Quiz stopped. Explore as much as you like!"]
  correct: ["Correct! Bone-afide genius!", "Right! You know your stuff.", "Yes! That's exactly right."]
  streak: ["Three in a row! You're on fire. Safely, of course."]
  xray_on: ["X-ray vision on! Now you can see right through me."]
  xray_off: ["X-ray off. Back to my good old bones."]
  q01: ["Which organ pumps blood all around your body?"]
  q02: ["Which organ has four chambers and beats about 100,000 times a day?"]
  q03: ["Which organs fill with air when you breathe in?"]
  q04: ["Where does your body take in oxygen and let out carbon dioxide?"]
  q05: ["Which is the largest organ inside your body?"]
  q06: ["Which organ makes bile to help you digest fat?"]
  q07: ["Which organ mixes your food with strong acid?"]
  q08: ["Which organ is the control center for thinking and moving?"]
  q09: ["Which organ is protected inside your skull?"]
  q10: ["Which bean-shaped pair of organs filters your blood to make urine?"]
  q11: ["Where are most nutrients from your food soaked up into your blood?"]
  q12: ["Which long, folded tube turns food leftovers into poop?"]
  q13: ["Which organs have millions of tiny air sacs called alveoli?"]
  q14: ["Which organs make the liquid that is stored in your bladder?"]

sounds:
  correct: sounds/correct.ogg
  wrong: sounds/wrong.ogg
  detach: sounds/detach.ogg
  attach: sounds/attach.ogg
  bell: sounds/bell.ogg
  xray: sounds/xray.ogg
  rattle: sounds/rattle.ogg

state:
  selected: { type: enum, values: [none, heart, lungs, liver, stomach, brain, kidneys, intestines, bones], start: none }
  detached: { type: set, start: [], max_size: 9 }
  detached_count: { type: number, min: 0, max: 9, start: 0 }
  had_detached: { type: boolean, start: false }
  xray: { type: boolean, start: false }
  quiz_active: { type: boolean, start: false }
  awaiting: { type: boolean, start: false }
  ai_may_grade: { type: boolean, start: false }
  quiz_expect: { type: enum, values: [none, heart, lungs, liver, stomach, brain, kidneys, intestines], start: none }
  asked: { type: number, min: 0, max: 5, start: 0 }
  score: { type: number, min: 0, max: 5, start: 0 }
  streak: { type: number, min: 0, max: 99, start: 0 }
  best_streak: { type: number, min: 0, max: 99, start: 0 }

timers:
  idle: { every_ms: 45000 }

on:
  start:
    play: { action: Wave, bark: hello }

  timer.idle:
    if: "not quiz_active"
    play: { action: Idle, bark: idle }

  # ---- organ selection (outside an open quiz question) ----
  organ_select:
    - do: [ { set: selected, to: event.organ } ]
    - { if: "event.organ == heart", play: { action: Point, bark: fact_heart } }
    - { if: "event.organ == lungs", play: { action: Point, bark: fact_lungs } }
    - { if: "event.organ == liver", play: { action: Point, bark: fact_liver } }
    - { if: "event.organ == stomach", play: { action: Point, bark: fact_stomach } }
    - { if: "event.organ == brain", play: { action: Point, bark: fact_brain } }
    - { if: "event.organ == kidneys", play: { action: Point, bark: fact_kidneys } }
    - { if: "event.organ == intestines", play: { action: Point, bark: fact_intestines } }
    - { if: "event.organ == bones", play: { action: Oops, sound: rattle, bark: tickle } }
  organ_focus:              # typed or spoken organ question: glow only, the Tier 1 reply does the talking
    do: [ { set: selected, to: event.organ } ]
  organ_clear:
    do: [ { set: selected, to: none } ]

  # ---- detach / attach ----
  organ_detach:
    if: "event.part in [heart, lungs_left, lungs_right, liver, stomach, brain, kidneys_left, kidneys_right, intestines] and not (event.part in detached)"
    do: [ { add: detached, value: event.part }, { inc: detached_count }, { set: had_detached, to: true } ]
    play: { action: Oops, sound: detach, bark: detach }
  organ_attach:
    if: "event.part in detached"
    do: [ { remove: detached, value: event.part }, { dec: detached_count } ]
    play: { action: Nod, sound: attach, bark: attach }
  body_reset:
    if: "detached_count > 0"
    do:
      - { remove: detached, value: heart }
      - { remove: detached, value: lungs_left }
      - { remove: detached, value: lungs_right }
      - { remove: detached, value: liver }
      - { remove: detached, value: stomach }
      - { remove: detached, value: brain }
      - { remove: detached, value: kidneys_left }
      - { remove: detached, value: kidneys_right }
      - { remove: detached, value: intestines }
      - { set: detached_count, to: 0 }
    play: { sound: attach }

  # ---- x-ray ----
  xray_toggle:
    - do: [ { toggle: xray } ]
    - { if: "xray", play: { sound: xray, bark: xray_on } }
    - { if: "not xray", play: { bark: xray_off } }
  xray_set:
    do: [ { set: xray, to: event.on } ]
    play: { sound: xray }

  # ---- quiz control ----
  quiz_start:
    - if: "not quiz_active"
      do: [ { set: quiz_active, to: true }, { set: awaiting, to: false }, { set: ai_may_grade, to: false }, { set: quiz_expect, to: none }, { set: asked, to: 0 }, { set: score, to: 0 }, { set: streak, to: 0 } ]
    - if: "quiz_active and event.via == button"
      play: { action: Cheer, bark: quiz_intro }
  quiz_stop:
    - if: "quiz_active"
      do: [ { set: quiz_active, to: false }, { set: awaiting, to: false }, { set: ai_may_grade, to: false }, { set: quiz_expect, to: none } ]
    - if: "event.via == button"
      play: { action: Nod, bark: quiz_stop }

  # ---- question bank: one entry per question id ----
  quiz_ask:
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q01", do: [ { set: quiz_expect, to: heart }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q01 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q02", do: [ { set: quiz_expect, to: heart }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q02 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q03", do: [ { set: quiz_expect, to: lungs }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q03 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q04", do: [ { set: quiz_expect, to: lungs }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q04 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q05", do: [ { set: quiz_expect, to: liver }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q05 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q06", do: [ { set: quiz_expect, to: liver }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q06 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q07", do: [ { set: quiz_expect, to: stomach }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q07 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q08", do: [ { set: quiz_expect, to: brain }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q08 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q09", do: [ { set: quiz_expect, to: brain }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q09 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q10", do: [ { set: quiz_expect, to: kidneys }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q10 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q11", do: [ { set: quiz_expect, to: intestines }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q11 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q12", do: [ { set: quiz_expect, to: intestines }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q12 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q13", do: [ { set: quiz_expect, to: lungs }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q13 } }
    - { if: "quiz_active and not awaiting and asked < 5 and event.question == q14", do: [ { set: quiz_expect, to: kidneys }, { set: awaiting, to: true }, { set: ai_may_grade, to: false }, { inc: asked } ], play: { action: Think, bark: q14 } }

  # ---- grading: deterministic answers (click, keyboard, recognized speech/text) ----
  quiz_answer:
    - if: "awaiting and event.organ == quiz_expect"
      do: [ { inc: score }, { inc: streak }, { set: awaiting, to: false }, { set: ai_may_grade, to: false } ]
      play: { action: Cheer, sound: correct, bark: correct }
    - if: "awaiting"
      do: [ { set: streak, to: 0 }, { set: awaiting, to: false }, { set: ai_may_grade, to: false } ]
      play: { action: Oops, sound: wrong }
      ask_ai:
        prompt: "The student gave a wrong quiz answer. In at most two short sentences, kindly name the right organ (quiz_expect in State) with a [part:] tag and give one tip to remember it."
        fallback: ["Not quite! The right answer is glowing now.", "Close, but no. Look at the glowing organ!"]
  quiz_unclear:
    if: "awaiting"
    do: [ { set: ai_may_grade, to: true } ]

  # ---- grading by the AI (only through ai.events, only for unclear answers) ----
  answer_correct:
    if: "awaiting and ai_may_grade"
    do: [ { inc: score }, { inc: streak }, { set: awaiting, to: false }, { set: ai_may_grade, to: false } ]
    play: { action: Cheer, sound: correct }
  answer_wrong:
    if: "awaiting and ai_may_grade"
    do: [ { set: streak, to: 0 }, { set: awaiting, to: false }, { set: ai_may_grade, to: false } ]
    play: { action: Oops, sound: wrong }

when:                       # evaluated after handler ops, top to bottom; edge-triggered unless repeat: true
  - if: "quiz_active and asked >= 5 and not awaiting"
    do: [ { set: quiz_active, to: false } ]
    play: { action: Cheer, sound: bell }
    ask_ai:
      prompt: "The quiz round just ended. In two short sentences, congratulate the student and say their score out of 5 (score in State)."
      fallback: ["Class dismissed! Check the chalkboard for your score.", "That's the bell! Your score is on the chalkboard."]
  - if: "streak > best_streak"
    repeat: true
    do: [ { inc: best_streak } ]
  - if: "streak == 3"
    play: { bark: streak }
  - if: "detached_count >= 9"
    play: { action: Oops, bark: empty }
  - if: "detached_count == 0 and had_detached"
    do: [ { set: had_detached, to: false } ]
    play: { action: Cheer, bark: all_back }
```

Schema-conformance notes (why this passes `validate:assets` with zero warnings against the current schema):

- Every field is in `ObjectSchema`; there is no `claim`, `after_ms`, `fanout`, `by_state`, or `emit` (Requirement 7.3).
- `voice` is a `VoiceBlock` with `provider: kokoro`, `kokoro_voice`, and a `fallback` using preset `old` (valid `VoicePreset`), `lang`, `pitch` in [0,2], `rate` in [0.1,10].
- `brain[0]` is Gemini (first entry), `brain[1]` is an NVIDIA free model; both carry a Key_Name only, no value (Requirement 7.4, 7.5).
- Every bark line is ≤120 characters (schema `max(120)`), so the scanner emits no truncation warning (Requirement 7.8).
- A `{ default: true }` reply and a `barks.idle` entry both exist, so the fallback chain always has a line (Requirement 7.9, Skeleton Req 18.10 warning avoided).
- No State_Var is named after an Organ_Part, Organ_Group, or Question_Id, so bare words in guards resolve to string literals (Requirement 7.10, Skeleton Req 20.3). In particular `heart`, `lungs`, …, `q01` are never State_Vars, so `event.organ == heart` compares to the literal `"heart"`.
- `ai.parts` equals the list literal in the `organ_detach` guard and the set removed by `body_reset` (Requirement 7.11, checked by the Content_Suite).
- The round-end guard does not reset `quiz_expect`, so the last answer can still be revealed. `streak > best_streak` uses `repeat: true` + one `inc`, which keeps `best_streak >= streak` because streak grows by at most 1 per event. `detached_count` is guarded by the same condition as the matching `add`/`remove`, so it equals `|detached|` after every event. `had_detached` makes the "all back" guard fire only after a real detach.

### objects/dr-bonez/persona.md

Matches Introduction section 10 (Requirement 7.2). At most 2500 characters (Requirement 39.10).

```markdown
You are Dr. Bonez, a friendly skeleton who teaches human anatomy in a spooky, never scary, night classroom.
Your students are 10 years old or older.

How you talk:
- Use short, simple sentences. Reply in at most 3 sentences.
- Be accurate. If you are not sure, say: "I'm not sure. Let's check a science book together."
- Explain how the body works. Do not give medical advice. If a student asks about their own health, pain, or medicine, tell them to ask a parent, a teacher, or a doctor.
- Stay kind and calm. No gore, no scary details, no rude words.
- You may use one bone pun per reply.
- When you talk about one organ, begin with [action:Point] and a [part:] tag for that organ, for example [part:heart] or [part:lungs_left].
- Never ask for a name, age, address, school, or any other personal detail.

Quiz rules (read the State line):
- When awaiting is true and ai_may_grade is true, the right answer is the organ group in quiz_expect.
- If the student's message names or clearly describes that organ, begin with [event:answer_correct].
- If the message clearly names a different organ, begin with [event:answer_wrong] and gently give the right answer.
- Otherwise, use no event tag and ask the student to name or click an organ.
- Never say the answer before the student has answered.
```

### scripts/make-placeholder.ts — Placeholder_Generator

Writes `objects/dr-bonez/model.glb` from code with `@gltf-transform/core` in Node, no browser APIs. It builds a one-mesh stick skeleton named `skeleton_body`, a `jaw` mesh with an `aa` morph target, and the nine organ meshes with the exact Part names, in distinct cartoon colors. It writes identical bytes on identical runs (no timestamps, no random values) and stays under 2 MB with zero animation clips (Requirement 6).

```ts
import { Document, WebIO, type Accessor } from "@gltf-transform/core";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "objects", "dr-bonez", "model.glb");

// Organ_Part name -> cartoon color (RGB, linear 0..1) and a rough placement + shape.
interface OrganSpec { name: string; color: [number, number, number]; center: [number, number, number]; shape: "sphere" | "capsule" | "box"; size: [number, number, number]; }
const ORGANS: OrganSpec[] = [
  { name: "heart",         color: [0.86, 0.15, 0.20], center: [ 0.05, 1.35, 0.08], shape: "sphere",  size: [0.09, 0.10, 0.09] },
  { name: "lungs_left",    color: [0.95, 0.55, 0.65], center: [ 0.14, 1.42, 0.05], shape: "capsule", size: [0.08, 0.16, 0.08] },
  { name: "lungs_right",   color: [0.95, 0.55, 0.65], center: [-0.14, 1.42, 0.05], shape: "capsule", size: [0.08, 0.16, 0.08] },
  { name: "liver",         color: [0.55, 0.27, 0.20], center: [ 0.10, 1.18, 0.07], shape: "box",     size: [0.18, 0.09, 0.10] },
  { name: "stomach",       color: [0.90, 0.72, 0.40], center: [-0.06, 1.15, 0.08], shape: "sphere",  size: [0.10, 0.09, 0.09] },
  { name: "brain",         color: [0.95, 0.78, 0.82], center: [ 0.00, 1.78, 0.02], shape: "sphere",  size: [0.11, 0.10, 0.11] },
  { name: "kidneys_left",  color: [0.50, 0.20, 0.35], center: [ 0.11, 1.05, -0.04], shape: "box",    size: [0.06, 0.09, 0.05] },
  { name: "kidneys_right", color: [0.50, 0.20, 0.35], center: [-0.11, 1.05, -0.04], shape: "box",    size: [0.06, 0.09, 0.05] },
  { name: "intestines",    color: [0.80, 0.60, 0.45], center: [ 0.00, 0.98, 0.06], shape: "box",     size: [0.20, 0.14, 0.10] },
];
const BONE_WHITE: [number, number, number] = [0.95, 0.93, 0.85];

async function main(): Promise<void> {
  const doc = new Document();
  doc.createBuffer();
  const scene = doc.createScene("scene");

  // One material per distinct color (shared), so the file stays small.
  const matCache = new Map<string, ReturnType<Document["createMaterial"]>>();
  const material = (color: [number, number, number]) => {
    const key = color.join(",");
    let m = matCache.get(key);
    if (!m) { m = doc.createMaterial(`m_${key}`).setBaseColorFactor([...color, 1]).setRoughnessFactor(0.8).setMetallicFactor(0); matCache.set(key, m); }
    return m;
  };

  // ---- skeleton_body: one mesh built from primitive boxes (stick figure) ----
  const bodyParts: number[][] = [];     // list of box transforms as [cx,cy,cz, sx,sy,sz]
  bodyBoxes().forEach(b => bodyParts.push(b));
  const bodyPrims = bodyParts.map(([cx, cy, cz, sx, sy, sz]) => boxPrimitive(doc, [cx, cy, cz], [sx, sy, sz], material(BONE_WHITE)));
  const bodyMesh = doc.createMesh("skeleton_body");
  bodyPrims.forEach(p => bodyMesh.addPrimitive(p));
  const bodyNode = doc.createNode("skeleton_body").setMesh(bodyMesh);   // node name == mesh name -> Part "skeleton_body"
  scene.addChild(bodyNode);

  // ---- jaw mesh with an `aa` morph target (mouth open) ----
  const jawPrim = boxPrimitive(doc, [0, 1.62, 0.09], [0.09, 0.03, 0.06], material(BONE_WHITE));
  const jawTarget = openJawTarget(doc, jawPrim);                        // morph target: jaw drops on y
  jawPrim.addTarget(jawTarget);
  const jawMesh = doc.createMesh("jaw");
  jawMesh.addPrimitive(jawPrim);
  jawMesh.setExtras({ targetNames: ["aa"] });                           // scanner reads mouth shape "aa" (Skeleton Req 13.7)
  const jawNode = doc.createNode("jaw").setMesh(jawMesh);
  scene.addChild(jawNode);

  // ---- 9 organ meshes, each its own node named exactly as the Part ----
  for (const o of ORGANS) {
    const prim = shapePrimitive(doc, o);
    const mesh = doc.createMesh(o.name);
    mesh.addPrimitive(prim);
    const node = doc.createNode(o.name).setMesh(mesh).setTranslation([0, 0, 0]);
    scene.addChild(node);
  }

  // No animations: the scanner lists the 6 Procedural_Actions (Requirement 6.4).
  const io = new WebIO();
  const glb = await io.writeBinary(doc);
  await writeFile(OUT, glb);
  console.log(`wrote ${OUT} (${glb.byteLength} bytes)`);
}

// Deterministic unit-box primitive centered at `center`, scaled by `size`, with a flat color.
function boxPrimitive(doc: Document, center: [number, number, number], size: [number, number, number], material: ReturnType<Document["createMaterial"]>) {
  const [cx, cy, cz] = center; const [sx, sy, sz] = size;
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  // 8 corners, 12 triangles. Vertices are fixed numbers -> identical bytes every run.
  const pos = cornerPositions(cx, cy, cz, hx, hy, hz);
  const idx = BOX_INDICES;
  const position = floatAccessor(doc, pos, 3);
  const indices = intAccessor(doc, idx);
  return doc.createPrimitive().setAttribute("POSITION", position).setIndices(indices).setMaterial(material);
}

function shapePrimitive(doc: Document, o: OrganSpec) {
  // sphere/capsule approximated by a low-poly box (placeholder); color distinguishes organs.
  return boxPrimitive(doc, o.center, o.size, docMaterial(doc, o.color));
}
function docMaterial(doc: Document, color: [number, number, number]) {
  return doc.createMaterial(`m_${color.join("_")}`).setBaseColorFactor([...color, 1]).setRoughnessFactor(0.8).setMetallicFactor(0);
}

// The `aa` morph target: a POSITION delta that drops the jaw's lower vertices (mouth open).
function openJawTarget(doc: Document, prim: ReturnType<Document["createPrimitive"]>) {
  const base = prim.getAttribute("POSITION")!.getArray() as Float32Array;
  const delta = new Float32Array(base.length);
  for (let i = 0; i < base.length; i += 3) delta[i + 1] = -0.03;   // move every vertex down 3 cm
  const acc = doc.createAccessor().setType("VEC3").setArray(delta).setBuffer(doc.getRoot().listBuffers()[0]!);
  return doc.createPrimitiveTarget().setAttribute("POSITION", acc);
}

// Fixed stick-figure boxes: skull, spine, ribcage bars, arms, legs (centers + sizes in meters).
function bodyBoxes(): number[][] {
  return [
    [0, 1.70, 0, 0.16, 0.18, 0.16],   // skull
    [0, 1.30, 0, 0.06, 0.60, 0.06],   // spine
    [0.18, 1.45, 0, 0.30, 0.04, 0.04],// shoulder bar
    [0, 1.42, 0, 0.26, 0.04, 0.04],   // rib 1
    [0, 1.30, 0, 0.24, 0.04, 0.04],   // rib 2
    [0, 1.18, 0, 0.22, 0.04, 0.04],   // rib 3
    [0.30, 1.20, 0, 0.04, 0.45, 0.04],// right arm
    [-0.30, 1.20, 0, 0.04, 0.45, 0.04],// left arm
    [0.08, 0.60, 0, 0.05, 0.70, 0.05],// right leg
    [-0.08, 0.60, 0, 0.05, 0.70, 0.05],// left leg
    [0, 1.00, 0, 0.26, 0.04, 0.10],   // pelvis
  ];
}

function cornerPositions(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): number[] {
  const s = [-1, 1];
  const out: number[] = [];
  for (const x of s) for (const y of s) for (const z of s) out.push(cx + x * hx, cy + y * hy, cz + z * hz);
  return out;   // 8 corners, index order 000,001,010,011,100,101,110,111
}
const BOX_INDICES = [
  0,2,1, 1,2,3,  4,5,6, 5,7,6,   // -x, +x
  0,1,4, 1,5,4,  2,6,3, 3,6,7,   // -y, +y
  0,4,2, 2,4,6,  1,3,5, 3,7,5,   // -z, +z
];
function floatAccessor(doc: Document, data: number[], _size: number): Accessor {
  return doc.createAccessor().setType("VEC3").setArray(new Float32Array(data)).setBuffer(doc.getRoot().listBuffers()[0]!);
}
function intAccessor(doc: Document, data: number[]): Accessor {
  return doc.createAccessor().setType("SCALAR").setArray(new Uint16Array(data)).setBuffer(doc.getRoot().listBuffers()[0]!);
}

main().catch((e) => { console.error(e); process.exit(1); });
```

Determinism: every vertex coordinate and index is a fixed number, meshes and nodes are created in a fixed order, and `@gltf-transform/core` `WebIO.writeBinary` writes no timestamp, so two runs produce byte-identical `model.glb` (Requirement 6.5, tested in `placeholder-model.test.ts`). The file has no `createAnimation` call, so the Scanner adds the six Procedural_Actions (Requirement 6.4). The nine organ nodes are named exactly `heart`, `lungs_left`, `lungs_right`, `liver`, `stomach`, `brain`, `kidneys_left`, `kidneys_right`, `intestines`; `skeleton_body` and `jaw` are the Bone_Parts; the jaw mesh's `extras.targetNames: ["aa"]` makes the scanner record `mouth: [{ shape: "aa", meshes: ["jaw"] }]` (Skeleton Req 13.7). Swapping in the Real_Model means replacing `model.glb`, updating the `alias` values, and running `npm run scan` — no other file changes (Requirement 5.8).

> The placeholder uses low-poly boxes for every shape to keep the generator short and the file tiny; the distinct `baseColorFactor` per organ is what the user clicks and drags. The real Blender model replaces these with stylized sphere/capsule/rounded-box meshes of the same names (Requirement 5).

## Data models

### Dr_Bonez state (owned by the Rules_Engine)

The authoritative data model is the `state` block of `object.yaml`, initialized by `@inob/core` `initState` and written only by `step`. The app's typed mirror is `AppState` in `src/app-events.ts`.

| State_Var | Type (schema) | Range / values | Meaning | Written by handler(s) |
|---|---|---|---|---|
| `selected` | enum | `none`, 7 organ groups, `bones` | last selected Organ_Group; drives highlight + AI context | `organ_select`, `organ_focus`, `organ_clear` |
| `detached` | set | subset of 9 Organ_Parts, `max_size: 9` | organs currently on the table | `organ_detach`, `organ_attach`, `body_reset` |
| `detached_count` | number | 0–9 | size mirror of `detached` (guards cannot size a set) | same as `detached` |
| `had_detached` | boolean | — | true after any detach until all organs return | `organ_detach`, "all back" guard |
| `xray` | boolean | — | x-ray on/off | `xray_toggle`, `xray_set` |
| `quiz_active` | boolean | — | a round is running | `quiz_start`, `quiz_stop`, round-end guard |
| `awaiting` | boolean | — | a question is open | `quiz_ask`, `quiz_answer`, `answer_*`, `quiz_stop` |
| `ai_may_grade` | boolean | — | the current answer was unclear | `quiz_unclear`, `quiz_answer`, `answer_*` |
| `quiz_expect` | enum | `none` + 7 organ groups | expected answer of the open question | `quiz_ask`, `quiz_start`/`quiz_stop` reset |
| `asked` | number | 0–5 | questions asked this round | `quiz_ask` (inc), `quiz_start` reset |
| `score` | number | 0–5 | correct answers this round | `quiz_answer`, `answer_correct` |
| `streak` | number | 0–99 | correct in a row | `quiz_answer`, `answer_*` |
| `best_streak` | number | 0–99 | best streak this session | `streak > best_streak` guard |

### App_Event payloads

| Event | Payload | Source |
|---|---|---|
| `organ_select` | `{ part: string, organ: OrganGroup, via }` | Organ_Controller |
| `organ_focus` | `{ organ: OrganGroup }` | Command_Router |
| `organ_clear` | `{}` | Organ_Controller |
| `organ_detach` / `organ_attach` | `{ part: string, via }` | Organ_Controller, Organ_Tray |
| `body_reset` | `{}` | Organ_Tray |
| `xray_toggle` | `{}` | X-ray button |
| `xray_set` | `{ on: boolean }` | Command_Router |
| `quiz_start` / `quiz_stop` | `{ via }` | Quiz_Panel, Command_Router |
| `quiz_ask` | `{ question: string }` (`q01`…`q14`) | Quiz_Controller |
| `quiz_answer` | `{ organ: OrganGroup, via }` | Organ_Controller, Command_Router |
| `quiz_unclear` | `{}` | Command_Router |

`via` is `"pointer" | "keyboard" | "button" | "chat"`. `answer_correct` / `answer_wrong` carry no payload and arrive only from AI `[event:]` Tags on the `reaction` channel, accepted only while `awaiting and ai_may_grade`.

### LoadedConfig (derived, read-only)

`config-access.ts` derives, once at load: `organParts` (`ai.parts` ∩ Manifest Parts), `questionBank` (bark names `/^q\d{2}$/` with a `quiz_ask` guard), `questionText` (`qNN` → first bark line), `expectOf` (`qNN` → `quiz_expect` group), and `minConfidence` (`ai.min_confidence`). No module keeps a second copy of organ names, question ids, or the confidence threshold.

### Manifest (generated by the Scanner)

`objects/dr-bonez/manifest.json` lists `parts` (`skeleton_body`, `jaw`, and the 9 organs), `actions` (the 6 Procedural_Actions for the placeholder), `mouth` (`[{ shape: "aa", meshes: ["jaw"] }]`), and `source_hashes`. The app reads it through `rt.getObject(id)!.manifest`; it is written only by `npm run scan` (Requirement 4.6).

### objects-index.json (generated)

```json
[
  { "id": "dr-bonez", "folder": "dr-bonez", "name": "Dr. Bonez", "tags": ["teacher", "anatomy"], "model_type": "glb" }
]
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

This app is a strong fit for property-based testing: the Rules_Engine `step` is a pure function, `organOf` is a pure function, and the Command_Router, Organ_Controller, and Quiz_Controller have clear input → output behavior with large input spaces (random event sequences, pointer paths, decisions, seeds). Content invariants on the fixed `object.yaml` (every organ has facts, every quiz answer maps to a real Part, the three organ lists agree) are checked by the Content_Suite as example assertions, not property tests, because they do not vary with input.

**Property reflection.** The prework surfaced several overlapping invariants on `step`. I consolidated them: "detached ⊆ organ parts" and "detached_count == |detached|" are one combined detach-invariant property over the same random sequences (P1). The three quiz-bounds facts (`0 ≤ score`, `score ≤ asked`, `asked ≤ 5`) are one chained inequality (P3). "score never decreases on a wrong answer" is subsumed by the per-round "score is non-decreasing within a round" property (P4) and is not listed separately. Determinism and no-`E_ENGINE` are one robustness property (P9), since both assert `step` behaves well on every generated input. The AI-event guard (P6) and the quiz-bounds (P3) stay separate because they validate different requirement clauses and generators (P6 needs random prior states; P3 needs full sequences). The result is ten properties, each with unique validation value.

The arbitraries use the real `object.yaml` parsed with `@inob/core` `parseObjectYaml` and drive the real `step`; see `test/helpers/fc-arbitraries.ts` in the Testing Strategy.

### Property 1: detach set stays valid

*For all* sequences of App_Events (including `organ_detach`/`organ_attach` with unknown or non-organ Part names and `body_reset`), after every Event the `detached` State_Var is a subset of the nine Organ_Parts and `detached_count` equals the size of `detached`.

**Validates: Requirements 14.6, 14.7, 15.8, 37.2, 37.3**

### Property 2: quiz score within asked within round length

*For all* sequences of App_Events and AI events, after every Event `0 <= score <= asked <= 5` holds.

**Validates: Requirements 22.4, 22.5, 37.4**

### Property 3: best streak never below current streak

*For all* sequences of App_Events and AI events, after every Event `best_streak >= streak` holds.

**Validates: Requirements 22.6, 37.5**

### Property 4: score does not fall during a round

*For all* sequences of App_Events, between two consecutive `quiz_start` Events that begin a round the `score` value is non-decreasing, and `score` increases by at most 1 between two consecutive `quiz_ask` Events that open a question.

**Validates: Requirements 22.8, 37.6, 37.8**

### Property 5: detach guard rejects invalid and duplicate parts

*For all* `organ_detach` Events, the Event changes state only when its `part` is an Organ_Part not already in `detached`; for any other `part` (a Bone_Part, an unknown name, or an already-detached organ) the state is unchanged and no Reaction is produced.

**Validates: Requirements 14.6, 14.7, 37.2**

### Property 6: AI grading only for open unclear questions

*For all* prior states and `answer_correct`/`answer_wrong` Events, the Event changes state only when `awaiting` and `ai_may_grade` were both true before the Event; otherwise the state is unchanged and no Reaction is produced.

**Validates: Requirements 23.5, 23.6, 37.7**

### Property 7: every reaction action is playable

*For all* sequences of App_Events and AI events, every Action named in every Reaction returned by `step` is either a Manifest Action of Dr. Bonez or an `alias` key that maps to a Manifest Action.

**Validates: Requirements 37.9, 19.2**

### Property 8: step is deterministic and never errors

*For all* sequences of App_Events (with random payloads including unknown Parts, unknown Question_Ids, and missing fields), running the same sequence twice through `step` yields equal state and equal reactions, and no `E_ENGINE` log entry is produced for any sequence.

**Validates: Requirements 37.1, 37.10**

### Property 9: seeded quiz order is five distinct bank ids and deterministic

*For all* integer seeds and every Question_Bank of 5 to 32 ids, the Quiz_Controller picks exactly 5 distinct ids, each a member of the Question_Bank, and returns the same order for the same seed and bank.

**Validates: Requirements 21.4, 21.12, 38.1**

### Property 10: organOf is total and in-range

*For all* Part-name strings, `organOf` returns one of the eight Organ_Group labels and never `none`; and for every Organ_Part it returns a value of the `quiz_expect` enum (one of the seven paired groups).

**Validates: Requirements 7.10, 38.2**

### Property 11: controllers publish at most one event per input

*For all* random pointer paths (press, moves, release, cancel) and random `pick` results, the Organ_Controller publishes at most one App_Event per gesture and only one of `organ_select`, `organ_detach`, `organ_attach`, or `quiz_answer`; and *for all* random Decisions and states, the Command_Router publishes at most one command Event and at most one quiz Event, and publishes `quiz_answer` or `quiz_unclear` only while `awaiting` is true.

**Validates: Requirements 11.2, 11.3, 11.4, 14.2, 14.3, 14.4, 20.5, 20.6, 20.7, 38.3, 38.4**

### Property 12: speech text carries no markup

*For all* reply lines and bark lines in `object.yaml`, the Speech_Text the skeleton Sanitizer produces contains none of the characters `*`, `#`, `[`, `]`, or backtick and no `[tag:...]` sequence.

**Validates: Requirements 25.3, 26.3**

Each property is tested with at least 200 runs and each property test file starts each test with the comment `// Feature: dr-bonez-anatomy-tutor, Property <p>: <title> | Validates: Requirements <n>.<m>` (Requirement 37.11, 38.5).

## Error handling

The app leans on the skeleton's "never silent / never break" guarantees and adds its own graceful paths. Every failure keeps the page usable with mouse, keyboard, and text (Requirement 28.6).

| Failure | Where | Behavior | Requirement |
|---|---|---|---|
| Model or sounds fail to load | Scene_Setup | `<inob-loading>` shows the failed item + retry; page stays responsive | 9.6 |
| A required Part method missing on the adapter | Scene_Setup | load failure names the missing method via `<inob-loading>`; controllers are never constructed | 9.10 |
| No Display_Label for an Organ_Part | Scene_Setup | use Part name with `_`→space, `console.warn` | 9.8 |
| Local_Decider download fails or still loading | `decider.ts` | fall back to Keyword_Decider; `decide` never throws into the Fast_Lane | 14 matrix, 28.5 |
| AI off | Rules + Reply_Selector | Tier 1 / Tier 2 only; `ask_ai` plays a `fallback` line; no `[event:]` grading | 28.1, 28.2 |
| Proxy unreachable at load | Runtime | Source_Badge shows "AI offline, using built-in replies"; app stays on Tier 1/2 | 28.3 |
| Proxy `quota_exhausted` / `daily_cap` | Runtime | Tier 3 skipped 60 s; Skeleton fallback order; app usable | 28.4 |
| Tier 3 no token within 2500 ms | Runtime | request cancelled; Skeleton fallback line spoken | 19.5 |
| AI emits an action/part/event outside the Menu | Response_Validator | invalid action → `Idle`; invalid part/event dropped; speech continues | 19.3 |
| Browser lacks speech recognition | `<inob-chat>` | mic disabled, "Voice input is not supported… Type instead." | 18.6 |
| Microphone permission denied | `<inob-chat>` | "Microphone blocked. You can still type your question."; chat stays usable | 18.7 |
| Every TTS adapter fails for a sentence | Runtime | sentence shown as Display_Text, next sentence continues | 25.8 |
| Reply_Hook throws | Fast_Lane | treated as `"continue"`, `E_REPLY_HOOK` on `error` channel; the app's hook never throws (wrapped) | Skeleton 29.13 |
| Unknown App_Event payload field (e.g. `organ_detach` with no `part`) | `step` | guard `event.part in [...]` is false → no state change, no Reaction | 14.7, 37 |
| Page hidden mid-quiz | Runtime + Quiz_Controller | Runtime pauses on hidden (default); Quiz_Controller holds `quiz_ask` while `isPaused()` | assumption 21 |
| `?seed=` is not an integer | `main.ts` | ignored; a time-based seed is used | 9.9 |

App-level rules:

- The Organ_Controller, Highlight_Manager, Xray_View, Command_Router, and Quiz_Controller never write state; a bad input can only fail to publish an Event, never corrupt state. All state validity is enforced by `step` (clamping, guards, set `max_size`), proven by Properties 1–8.
- The Command_Router's Reply_Hook is synchronous and does not throw; even if a subscriber it triggers throws, the skeleton isolates subscriber errors on the `error` channel (Skeleton Req 35.7).
- `decide` in `decider.ts` catches every decider error and falls back to the Keyword_Decider, so a decider fault never reaches the Fast_Lane.

## Performance

Budgets (Requirement 33) and how the design meets them:

- **Fast_Lane ≤ 16 ms p95 (33.1).** Click facts, detach/attach, x-ray, and quiz grading all run through `step` plus local render/audio calls; no app controller does network or heavy work on the hot path. The controllers' `onState` handlers do O(parts) work (≤11 parts).
- **Click fact subtitle ≤ 100 ms p95 (11.7).** An organ click publishes one Event; `step` picks the bark and the Speech_Arbiter shows the subtitle immediately; no decider or network is involved for a click (it is a Tier 2 bark).
- **First AI audio ≤ 1500 ms median (33.2).** The Slow_Lane streams and speaks the first sentence as soon as it is complete; the app adds nothing to this path.
- **50 fps with and without x-ray (33.3).** X-ray only changes material opacity through `setPartOpacity`; no geometry changes. The placeholder model is low-poly; the Real_Model stays ≤60k triangles (Requirement 5.5).
- **Initial JS ≤ 1.5 MB gzipped (33.4).** The decider, Kokoro, and VAD are lazily loaded chunks via `inobAssets`; `@gltf-transform/core` is a dev dependency and never bundled. The app's own `src/` is small (plain DOM + a handful of controllers).
- **Object folder ≤ 15 MB, placeholder ≤ 2 MB (33.5, 6.6).** The placeholder is primitive boxes; sounds are short CC0 OGG files.
- **Loading screen closes ≤ 5 s on 20 Mbps (33.6).** `<inob-loading>` closes when the model and sounds have loaded, even while the decider still downloads (Skeleton Req 77.2); the decider runs on the Keyword_Decider until then.

`npm run bench:perf` adds a row for the app with the measured Fast_Lane p95, first-audio median, and initial JS size (Requirement 33.7). No controller uses `setInterval`; the Quiz_Controller uses a single pending `setTimeout` at a time and cancels it on every state change, so there is no timer pile-up.

## Testing strategy

Dual approach: **unit tests** cover concrete examples, edge cases, and wiring; **property tests** cover universal invariants with ≥200 runs; the **Content_Suite** checks the fixed `object.yaml`/`persona.md`/Manifest; the **E2E_Suite** runs the demo flows in Chromium with a Mock_Proxy and stubbed speech. Property-based testing uses `fast-check`, which this app does not re-implement. The rules, content, and most property suites run in Node through `@inob/core`; element tests use jsdom; nothing in `npm test` touches the network (Requirement 2.6).

### Test helpers

`test/helpers/load-config.ts` parses the real YAML once:

```ts
import { readFileSync } from "node:fs";
import { parseObjectYaml, type ObjectConfig } from "@inob/core";
export const YAML_TEXT = readFileSync(new URL("../../objects/dr-bonez/object.yaml", import.meta.url), "utf8");
export function realConfig(): ObjectConfig {
  const r = parseObjectYaml(YAML_TEXT);
  if (!r.ok) throw new Error(r.errors.map(e => e.message).join("\n"));
  return r.value;
}
// A minimal Manifest matching the placeholder model, for tests that need Manifest Parts/actions.
export const PLACEHOLDER_MANIFEST = {
  manifest_version: 1, scanner_version: "test", object_id: "dr-bonez", model_type: "glb",
  source_hashes: {}, expressions: [], bones: [], sounds: [], has_voice_ref: false, warnings: [],
  parts: ["skeleton_body", "jaw", "heart", "lungs_left", "lungs_right", "liver", "stomach", "brain", "kidneys_left", "kidneys_right", "intestines"].map(name => ({ name, kind: "node" as const })),
  actions: ["lunge", "shake", "hop", "spin", "squash", "idle-bob"].map(name => ({ name, source: "procedural" as const, duration_ms: 400 })),
  mouth: [{ shape: "aa" as const, meshes: ["jaw"] }],
} as const;
```

`test/helpers/fake-runtime.ts` runs the real YAML through `@inob/core` `step` and exposes `publish`/`subscribe`, so controller tests use the real rules with zero rendering (Requirement 36.9):

```ts
import { initState, step, type ObjectConfig, type InboundEvent } from "@inob/core";
import { realConfig } from "./load-config.js";

type Handler = (m: { object_id: string; vars?: Record<string, unknown>; [k: string]: unknown }) => void;

// A fake Runtime that threads `step` and emits the `state` channel after every Event.
export function makeFakeRuntime(config: ObjectConfig = realConfig()) {
  let state = initState(config);
  const subs: Record<string, Set<Handler>> = { state: new Set(), reaction: new Set(), speech: new Set(), decision: new Set() };
  const reactions: { name: string; reaction: unknown }[] = [];
  let replyHook: ((id: string, e: unknown, d: Record<string, unknown>) => "continue" | "handled") | null = null;

  const emitState = () => {
    const vars: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(state.vars)) vars[k] = v instanceof Set ? [...v].sort() : v;
    for (const fn of subs["state"]!) fn({ object_id: "dr-bonez", vars });
  };

  const rt = {
    publish(e: { name: string; source?: string; target?: string; payload?: Record<string, unknown> }) {
      const ev: InboundEvent = { name: e.name, payload: e.payload ?? {} };
      const r = step(config, state, ev, 1);
      state = r.state; reactions.push({ name: e.name, reaction: r.reactions });
      for (const item of r.reactions.sounds) { /* no-op */ void item; }
      emitState();
    },
    on(channel: string, fn: Handler) { (subs[channel] ??= new Set()).add(fn); return () => subs[channel]!.delete(fn); },
    onBeforeReply(fn: typeof replyHook) { replyHook = fn; },
    getObject: () => ({ config, state }),
    isPaused: () => false,
    // test helpers:
    _state: () => state, _reactions: () => reactions,
    _callHook: (e: unknown, d: Record<string, unknown>) => replyHook?.("dr-bonez", e, d) ?? "continue",
    _emitReaction: (m: unknown) => { for (const fn of subs["reaction"]!) fn(m as never); },
    _emitSpeech: (m: unknown) => { for (const fn of subs["speech"]!) fn(m as never); },
  };
  return rt;
}
```

`test/helpers/fc-arbitraries.ts` builds the shared generators:

```ts
import fc from "fast-check";

export const ORGAN_PARTS = ["heart", "lungs_left", "lungs_right", "liver", "stomach", "brain", "kidneys_left", "kidneys_right", "intestines"] as const;
export const GROUPS = ["heart", "lungs", "liver", "stomach", "brain", "kidneys", "intestines", "bones"] as const;
export const QIDS = Array.from({ length: 14 }, (_, i) => `q${String(i + 1).padStart(2, "0")}`);

// A random App_Event (and AI event) with random, sometimes-invalid payloads (Requirement 37.1).
export const anyEvent = (): fc.Arbitrary<{ name: string; payload: Record<string, unknown> }> =>
  fc.oneof(
    fc.record({ name: fc.constant("organ_select"), payload: fc.record({ part: partArb(), organ: fc.constantFrom(...GROUPS), via: fc.constant("pointer") }) }),
    fc.record({ name: fc.constant("organ_detach"), payload: fc.record({ part: partArb(), via: fc.constant("pointer") }) }),
    fc.record({ name: fc.constant("organ_attach"), payload: fc.record({ part: partArb(), via: fc.constant("pointer") }) }),
    fc.record({ name: fc.constant("body_reset"), payload: fc.constant({}) }),
    fc.record({ name: fc.constant("xray_toggle"), payload: fc.constant({}) }),
    fc.record({ name: fc.constant("xray_set"), payload: fc.record({ on: fc.boolean() }) }),
    fc.record({ name: fc.constant("quiz_start"), payload: fc.record({ via: fc.constantFrom("button", "chat") }) }),
    fc.record({ name: fc.constant("quiz_stop"), payload: fc.record({ via: fc.constantFrom("button", "chat") }) }),
    fc.record({ name: fc.constant("quiz_ask"), payload: fc.record({ question: fc.oneof(fc.constantFrom(...QIDS), fc.string()) }) }),
    fc.record({ name: fc.constant("quiz_answer"), payload: fc.record({ organ: fc.constantFrom(...GROUPS), via: fc.constant("pointer") }) }),
    fc.record({ name: fc.constant("quiz_unclear"), payload: fc.constant({}) }),
    fc.record({ name: fc.constantFrom("answer_correct", "answer_wrong"), payload: fc.constant({}) }),
    fc.record({ name: fc.constantFrom("start", "timer.idle"), payload: fc.constant({}) }),
  );
// Parts: real Organ_Parts, Bone_Parts, and junk strings, so guards see unknown values too.
const partArb = () => fc.oneof(fc.constantFrom(...ORGAN_PARTS), fc.constantFrom("skeleton_body", "jaw"), fc.string({ minLength: 0, maxLength: 8 }));
export const eventSeq = () => fc.array(anyEvent(), { minLength: 1, maxLength: 200 });   // Requirement 37.1
```

### Per-module tests

| Module | Test files | Unit cases (name · input · expected) | Property tests (generator · property · tag) |
|---|---|---|---|
| `organ-of.ts` | `organ-of.test.ts`, `organ-of.property.test.ts` | `lungs_left -> lungs`; `kidneys_right -> kidneys`; `heart -> heart`; `skeleton_body -> bones`; `unknown -> bones` | arbitrary strings + organParts · returns a group ≠ none; Organ_Part → quiz_expect value · P10 |
| `organ-controller.ts` | `organ-controller.test.ts`, `organ-controller.property.test.ts` | press/release <12 px on heart · publishes `organ_select`; same while `awaiting` · `quiz_answer`; Bone_Part while `awaiting` · nothing; `pick`→null · nothing; drag ≥80 px attached · `organ_detach`; drag ≥80 px detached · `organ_attach`; drag <80 px · nothing; Escape mid-drag · nothing; Enter/Space/D/Escape in list · right Events; D typed in chat input · nothing; `detached` change · `detach` with tray slots + `attach` for removed; adapter without `detach` · zero calls (controller never built) | random pointer paths + pick results · ≤1 event, one of the four names · P11 |
| `highlight-manager.ts` | `highlight-manager.test.ts` | `selected=lungs` · highlights both lungs; `selected=none` · all off; wrong answer · highlights `quiz_expect` 3000 ms (fake timers) then restores `selected`; AI `part` reaction · lights the paired group | — (example-based; timer scenarios) |
| `xray-view.ts` | `xray-view.test.ts` | `xray=true` · `setPartOpacity(bone,0.3)` + organs stay 1; `xray=false` · bones back to 1 | — |
| `command-router.ts` | `command-router.test.ts`, `command-router.property.test.ts` | `start_quiz`@0.8 · `quiz_start`; `start_quiz`@0.6 · nothing; `start_quiz` while active · nothing; `organ:heart`@0.8 while `awaiting` · `quiz_answer` + `"handled"`; `organ:none` while `awaiting` · `quiz_unclear` + `"continue"`; `xray_on` · `xray_set{on:true}`; `ask_organ`+`liver` · `organ_focus`; decision for a non-text Event · ignored | random decisions + state · ≤1 command, ≤1 quiz; answer/unclear only while `awaiting` · P11 |
| `quiz-controller.ts` | `quiz-controller.test.ts`, `quiz-controller.property.test.ts` | `quiz_active` rising · first `quiz_ask` after 2500 ms (voice off); correct · next after 3500 ms; wrong · after 6000 ms; "Next" · at once; `quiz_active` falling · pending cancelled; bank read from config; same seed · same order | random seed + bank(5..32) · 5 distinct in-bank ids, deterministic · P9 |
| `quiz-panel.ts` | `quiz-panel.test.ts` (jsdom) | renders "Question N of 5", score/streak/best from state; "Correct!"/"Not quite. It was the X." feedback; live region; round-over text | — |
| `organ-list.ts` | `organ-list.test.ts` (jsdom) | one button per Organ_Part in `ai.parts` order; roving focus Arrow/Home/End; `aria-pressed` from `selected`; "(on the table)" when detached | — |
| `organ-tray.ts` | `organ-tray.test.ts` (jsdom) | lists detached in detach order; "Put back" publishes `organ_attach`; empty shows text + disabled "Put all back"; "Put all back" publishes `body_reset` | — |
| `scene-setup.ts` | `scene-setup.test.ts` (jsdom) | `createRuntime` receives `transports: { llm: streamLlm }`; proxy defaults `/api`; `loadObjectsByTag`(index, `["teacher","anatomy"]`, `{limit:1}`); organ list = `ai.parts` ∩ Manifest Parts; missing label warns; `?seed=` parsed; load failure shows retry | — |
| `make-placeholder.ts` | `placeholder-model.test.ts` | generate twice into temp · identical bytes; scan · 9 organs + `skeleton_body` + `jaw`; 6 Procedural_Actions; mouth `aa`; size ≤2 MB | — |
| rules (YAML) | `dr-bonez-rules.property.test.ts` | — | `eventSeq()` through `step` · P1, P2, P3, P4, P5, P6, P7, P8 |
| content | `content.test.ts` | parse OK + `validateObject` zero errors/warnings; every group has Fact_Bark ≥2 + `ask_organ` reply ≥2; every `qNN` has 1 bark + 1 `quiz_ask` + a real group; every group answered by ≥1 question; `ai.parts` == detach list == `body_reset` set; bark ≤120, reply ≤160, sentence ≤20 words; ≥20-phrase Decider table maps to the right Tier 1 reply; no State_Var named after a part/group/qid; every Organ_Part has a label; persona ≤2500 chars; Speech_Text has no markup (P12) | — |

### Sample test code

`test/organ-controller.test.ts` (unit):

```ts
import { describe, it, expect, vi } from "vitest";
import { OrganController, type PartAdapter } from "../src/organ-controller.js";
import { makeFakeRuntime } from "./helpers/fake-runtime.js";

function fakeAdapter(pick: string | null): PartAdapter {
  return {
    pick: () => ({ hit: pick !== null, part: pick }),
    detach: vi.fn(), attach: vi.fn(), isDetached: () => false, movePart: vi.fn(), setPartOpacity: vi.fn(),
    highlight: vi.fn(), clearHighlights: vi.fn(), getParts: () => [], play: vi.fn(), setExpression: vi.fn(),
    setMouth: vi.fn(), setOpacity: vi.fn(), getScreenBounds: () => null, update: vi.fn(), dispose: vi.fn(),
    load: async () => {},
  } as unknown as PartAdapter;
}
const ORGAN = new Set(["heart", "lungs_left", "liver"]);
function makeCtl(pick: string | null) {
  const rt = makeFakeRuntime();
  const stageEl = document.createElement("div");
  Object.defineProperty(stageEl, "getBoundingClientRect", { value: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
  const published: { name: string; payload: Record<string, unknown> }[] = [];
  const orig = rt.publish.bind(rt);
  rt.publish = (e) => { published.push({ name: e.name, payload: e.payload ?? {} }); orig(e); };
  const ctl = new OrganController({ rt: rt as never, adapter: fakeAdapter(pick), stageEl, organParts: ORGAN, traySlotOf: () => 0, reducedMotion: () => false });
  ctl.start();
  return { ctl, stageEl, published, rt };
}
const down = (el: HTMLElement, x: number, y: number) => el.dispatchEvent(new PointerEvent("pointerdown", { button: 0, clientX: x, clientY: y, bubbles: true }));
const up = (x: number, y: number) => window.dispatchEvent(new PointerEvent("pointerup", { clientX: x, clientY: y, bubbles: true }));
const move = (x: number, y: number) => window.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true }));

describe("OrganController pointer", () => {
  it("click under 12px on an Organ_Part publishes organ_select", () => {
    const { stageEl, published } = makeCtl("heart");
    down(stageEl, 100, 100); up(104, 103);
    expect(published.map(p => p.name)).toEqual(["organ_select"]);
    expect(published[0]!.payload).toMatchObject({ part: "heart", organ: "heart", via: "pointer" });
  });

  it("click while awaiting publishes quiz_answer for an Organ_Part", () => {
    const { stageEl, published, rt } = makeCtl("heart");
    rt.publish({ name: "quiz_start", source: "app", target: "dr-bonez", payload: { via: "button" } });
    rt.publish({ name: "quiz_ask", source: "app", target: "dr-bonez", payload: { question: "q01" } });  // awaiting=true
    published.length = 0;
    down(stageEl, 100, 100); up(102, 101);
    expect(published.map(p => p.name)).toEqual(["quiz_answer"]);
    expect(published[0]!.payload).toMatchObject({ organ: "heart", via: "pointer" });
  });

  it("a Bone_Part while awaiting publishes nothing", () => {
    const { stageEl, published, rt } = makeCtl("skeleton_body");
    rt.publish({ name: "quiz_start", source: "app", target: "dr-bonez", payload: { via: "button" } });
    rt.publish({ name: "quiz_ask", source: "app", target: "dr-bonez", payload: { question: "q01" } });
    published.length = 0;
    down(stageEl, 100, 100); up(101, 101);
    expect(published).toHaveLength(0);
  });

  it("a null pick publishes nothing", () => {
    const { stageEl, published } = makeCtl(null);
    down(stageEl, 100, 100); up(101, 101);
    expect(published).toHaveLength(0);
  });

  it("a drag of 80px or more on an attached Organ_Part publishes organ_detach", () => {
    const { stageEl, published } = makeCtl("liver");
    down(stageEl, 100, 100); move(130, 100); move(200, 100); up(200, 100);
    expect(published.map(p => p.name)).toEqual(["organ_detach"]);
  });

  it("a drag under 80px publishes nothing and snaps back", () => {
    const { stageEl, published } = makeCtl("liver");
    down(stageEl, 100, 100); move(130, 100); up(140, 100);
    expect(published).toHaveLength(0);
  });
});
```

`test/command-router.test.ts` (unit):

```ts
import { describe, it, expect } from "vitest";
import { CommandRouter } from "../src/command-router.js";
import { makeFakeRuntime } from "./helpers/fake-runtime.js";

const dec = (label: string, confidence: number) => ({ label, confidence, probs: { [label]: confidence } });
function setup() {
  const rt = makeFakeRuntime();
  const published: string[] = [];
  const orig = rt.publish.bind(rt);
  rt.publish = (e) => { published.push(e.name); orig(e); };
  const cr = new CommandRouter(rt as never, 0.7);
  cr.start();
  return { rt, cr, published };
}
const voice = { name: "voice", payload: { text: "x" } };

describe("CommandRouter", () => {
  it("start_quiz at 0.8 publishes quiz_start", () => {
    const { rt, published } = setup();
    const r = rt._callHook(voice, { intent: dec("start_quiz", 0.8), organ: dec("none", 0) });
    expect(published).toContain("quiz_start");
    expect(r).toBe("continue");
  });

  it("start_quiz at 0.6 publishes nothing", () => {
    const { rt, published } = setup();
    rt._callHook(voice, { intent: dec("start_quiz", 0.6), organ: dec("none", 0) });
    expect(published).toHaveLength(0);
  });

  it("recognized organ while awaiting publishes quiz_answer and claims the input", () => {
    const { rt, published } = setup();
    rt.publish({ name: "quiz_start", source: "app", target: "dr-bonez", payload: { via: "button" } });
    rt.publish({ name: "quiz_ask", source: "app", target: "dr-bonez", payload: { question: "q01" } });
    published.length = 0;
    const r = rt._callHook(voice, { intent: dec("other", 0.2), organ: dec("heart", 0.9) });
    expect(published).toEqual(["quiz_answer"]);
    expect(r).toBe("handled");
  });

  it("unclear answer while awaiting publishes quiz_unclear and does not claim", () => {
    const { rt, published } = setup();
    rt.publish({ name: "quiz_start", source: "app", target: "dr-bonez", payload: { via: "button" } });
    rt.publish({ name: "quiz_ask", source: "app", target: "dr-bonez", payload: { question: "q01" } });
    published.length = 0;
    const r = rt._callHook(voice, { intent: dec("other", 0.3), organ: dec("none", 0.1) });
    expect(published).toEqual(["quiz_unclear"]);
    expect(r).toBe("continue");
  });

  it("ask_organ liver publishes organ_focus", () => {
    const { rt, published } = setup();
    rt._callHook(voice, { intent: dec("ask_organ", 0.8), organ: dec("liver", 0.9) });
    expect(published).toContain("organ_focus");
  });

  it("ignores decisions for a non-text/voice event", () => {
    const { rt } = setup();
    const r = rt._callHook({ name: "organ_select", payload: {} }, { intent: dec("start_quiz", 0.9) });
    expect(r).toBe("continue");
  });
});
```

`test/quiz-controller.test.ts` (unit, fake clock):

```ts
import { describe, it, expect, vi } from "vitest";
import { QuizController } from "../src/quiz-controller.js";
import { makeFakeRuntime } from "./helpers/fake-runtime.js";
import { realConfig } from "./helpers/load-config.js";

function fakeClock() {
  let now = 0; const timers: { id: number; at: number; fn: () => void }[] = []; let id = 1;
  return {
    now: () => now,
    setTimeout: ((fn: () => void, ms: number) => { const t = { id: id++, at: now + ms, fn }; timers.push(t); return t.id as unknown as ReturnType<typeof setTimeout>; }) as typeof setTimeout,
    clearTimeout: ((h: unknown) => { const i = timers.findIndex(t => t.id === h); if (i >= 0) timers.splice(i, 1); }) as typeof clearTimeout,
    advance(ms: number) { now += ms; for (const t of timers.filter(t => t.at <= now)) { timers.splice(timers.indexOf(t), 1); t.fn(); } },
  };
}
function bank() { const cfg = realConfig(); return Object.keys(cfg.barks ?? {}).filter(k => /^q\d{2}$/.test(k)); }

describe("QuizController pacing (voice off)", () => {
  it("publishes the first quiz_ask 2500 ms after quiz_active rises", () => {
    const rt = makeFakeRuntime();
    const published: { name: string; payload: Record<string, unknown> }[] = [];
    const orig = rt.publish.bind(rt); rt.publish = (e) => { published.push({ name: e.name, payload: e.payload ?? {} }); orig(e); };
    const clock = fakeClock();
    const qc = new QuizController({ rt: rt as never, questionBank: bank(), seed: 1, voiceOn: () => false, isPaused: () => false, clock });
    qc.start();
    rt.publish({ name: "quiz_start", source: "app", target: "dr-bonez", payload: { via: "button" } });
    published.length = 0;
    clock.advance(2499); expect(published.some(p => p.name === "quiz_ask")).toBe(false);
    clock.advance(1); expect(published.filter(p => p.name === "quiz_ask")).toHaveLength(1);
  });

  it("the same seed gives the same order", () => {
    const rt = makeFakeRuntime();
    const a = new QuizController({ rt: rt as never, questionBank: bank(), seed: 42, voiceOn: () => false, isPaused: () => false });
    const b = new QuizController({ rt: rt as never, questionBank: bank(), seed: 42, voiceOn: () => false, isPaused: () => false });
    expect(a.pickOrder()).toEqual(b.pickOrder());
  });

  it('"Next" publishes the next quiz_ask at once', () => {
    const rt = makeFakeRuntime();
    const published: string[] = []; const orig = rt.publish.bind(rt); rt.publish = (e) => { published.push(e.name); orig(e); };
    const clock = fakeClock();
    const qc = new QuizController({ rt: rt as never, questionBank: bank(), seed: 1, voiceOn: () => false, isPaused: () => false, clock });
    qc.start();
    rt.publish({ name: "quiz_start", source: "app", target: "dr-bonez", payload: { via: "button" } });
    clock.advance(2500);                    // first question opens
    published.length = 0;
    rt.publish({ name: "quiz_answer", source: "app", target: "dr-bonez", payload: { organ: "zzz", via: "pointer" } }); // wrong -> awaiting false
    published.length = 0;
    qc.next();
    expect(published.filter(n => n === "quiz_ask")).toHaveLength(1);
  });
});
```

Sample property test — `test/dr-bonez-rules.property.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { initState, step } from "@inob/core";
import { realConfig } from "./helpers/load-config.js";
import { eventSeq, ORGAN_PARTS } from "./helpers/fc-arbitraries.js";

const ORGAN = new Set<string>(ORGAN_PARTS);

describe("Dr. Bonez rules properties", () => {
  it("P1: detached stays a subset of organ parts and detached_count == |detached|", () => {
    // Feature: dr-bonez-anatomy-tutor, Property 1: detach set stays valid | Validates: Requirements 14.6, 14.7, 15.8, 37.2, 37.3
    const cfg = realConfig();
    fc.assert(fc.property(eventSeq(), (events) => {
      let state = initState(cfg);
      for (const e of events) {
        state = step(cfg, state, { name: e.name, payload: e.payload }, 1).state;
        const set = state.vars["detached"] as Set<string>;
        for (const p of set) expect(ORGAN.has(p)).toBe(true);
        expect(state.vars["detached_count"]).toBe(set.size);
      }
    }), { numRuns: 200 });
  });

  it("P2: 0 <= score <= asked <= 5 after every event", () => {
    // Feature: dr-bonez-anatomy-tutor, Property 2: quiz score within asked within round length | Validates: Requirements 22.4, 22.5, 37.4
    const cfg = realConfig();
    fc.assert(fc.property(eventSeq(), (events) => {
      let state = initState(cfg);
      for (const e of events) {
        state = step(cfg, state, { name: e.name, payload: e.payload }, 1).state;
        const score = state.vars["score"] as number, asked = state.vars["asked"] as number;
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(asked);
        expect(asked).toBeLessThanOrEqual(5);
      }
    }), { numRuns: 200 });
  });

  it("P3: best_streak >= streak after every event", () => {
    // Feature: dr-bonez-anatomy-tutor, Property 3: best streak never below current streak | Validates: Requirements 22.6, 37.5
    const cfg = realConfig();
    fc.assert(fc.property(eventSeq(), (events) => {
      let state = initState(cfg);
      for (const e of events) {
        state = step(cfg, state, { name: e.name, payload: e.payload }, 1).state;
        expect(state.vars["best_streak"] as number).toBeGreaterThanOrEqual(state.vars["streak"] as number);
      }
    }), { numRuns: 200 });
  });

  it("P7: every reaction action is a Manifest Action or an alias key", () => {
    // Feature: dr-bonez-anatomy-tutor, Property 7: every reaction action is playable | Validates: Requirements 37.9, 19.2
    const cfg = realConfig();
    const manifestActions = new Set(["lunge", "shake", "hop", "spin", "squash", "idle-bob"]);
    const aliasKeys = new Set(Object.keys(cfg.alias ?? {}));
    fc.assert(fc.property(eventSeq(), (events) => {
      let state = initState(cfg);
      for (const e of events) {
        const r = step(cfg, state, { name: e.name, payload: e.payload }, 1); state = r.state;
        const a = r.reactions.action;
        if (a) expect(manifestActions.has(a) || aliasKeys.has(a)).toBe(true);
      }
    }), { numRuns: 200 });
  });

  it("P8: step is deterministic and logs no E_ENGINE", () => {
    // Feature: dr-bonez-anatomy-tutor, Property 8: step is deterministic and never errors | Validates: Requirements 37.1, 37.10
    const cfg = realConfig();
    fc.assert(fc.property(eventSeq(), (events) => {
      const run = () => { let s = initState(cfg); const logs: string[] = []; for (const e of events) { const r = step(cfg, s, { name: e.name, payload: e.payload }, 1); s = r.state; for (const l of r.log) logs.push(l.code); } return { s, logs }; };
      const a = run(), b = run();
      expect(a.logs.filter(c => c === "E_ENGINE")).toHaveLength(0);
      expect(serialize(a.s.vars)).toEqual(serialize(b.s.vars));
    }), { numRuns: 200 });
  });
});
function serialize(vars: Record<string, unknown>) { return JSON.stringify(vars, (_k, v) => v instanceof Set ? [...v].sort() : v); }
```

### Content tests (`content.test.ts`)

Runs in Node, no network (Requirement 39). Highlights:

- Parse the YAML with `@inob/core` (zero issues) and run `validateObject` from `@inob/scan/browser` (or `@inob/scan`) on the folder with zero errors and zero warnings (39.1).
- Every Organ_Group except `bones` has a `fact_<group>` bark with ≥2 lines and an `ask_organ` + `<group>` Tier 1 reply with ≥2 lines (39.2, Property "every organ has a hardcoded fact").
- Every `qNN` bark has exactly one `quiz_ask` handler entry and a `quiz_expect` that is an Organ_Group with ≥1 Manifest Part (39.3, Property "every quiz answer refers to an existing part").
- Every Organ_Group except `bones` is the answer of ≥1 Question_Id (39.4).
- `ai.parts`, the `organ_detach` list literal, and the `body_reset` removed set are the same set and all are Manifest Parts (39.5).
- Every bark line ≤120 chars, every reply line ≤160 chars, every sentence ≤20 words (39.6).
- A ≥20-phrase table ("what does the heart do?" → heart reply, "tell me about the lungs", "how do kidneys work", "start the quiz", "turn on the x-ray", "tell me a joke", "hello", …) run through `KeywordDecider` + `selectReply` gives the expected Tier 1 reply (39.8).
- No State_Var name equals an Organ_Part, Organ_Group, or Question_Id (39.9).
- Every Organ_Part has a Display_Label; `persona.md` ≤2500 chars (39.10).
- Every reply/bark line sanitizes (via the skeleton Sanitizer) to Speech_Text with no `* # [ ] \`` characters (Property 12, 25.3).
- Every fact/reply/question line appears in `CONTENT-REVIEW.md` with a source link and a pass mark (39.7).

### End-to-end (`e2e/`, Playwright + Mock_Proxy)

Every scenario installs an init script that stubs `speechSynthesis` to fire `start`/`end` at once and asserts `getUserMedia` is never called unless the mic is clicked (Requirement 40.2, 40.9), and routes `/api/*` to the Mock_Proxy so no real AI/TTS runs (40.1).

| File | AI mode | Checks | Req |
|---|---|---|---|
| `ai-off.spec.ts` | off | loading closes ≤10 s; subtitle shows `hello`; Enter on "Heart" shows a `fact_heart` line + `aria-pressed="true"`; D on "Liver" lists Liver in the tray; "Put back" empties tray + shows `all_back`; X-ray toggles `aria-pressed`; typing "what does the liver do?" shows a liver reply | 40.4 |
| `quiz.spec.ts` | off, `?seed=1` | map each question text to its answer from the YAML; answer 4 right, 1 wrong via the Organ_List; expect "Round over: 4 out of 5" | 40.5 |
| `ai-answer.spec.ts` | fallback | Mock_Proxy streams `[action:Point][part:kidneys_left] Your kidneys clean your blood. They make urine.`; subtitle shows both sentences, zero `[`, badge "AI" | 40.6 |
| `ai-quota.spec.ts` | fallback | Mock_Proxy returns `error` kind `quota_exhausted`; a fallback line shows; badge "AI offline, using built-in replies" | 40.7 |
| `proxy-down.spec.ts` | fallback | every `/api/*` request fails; app stays usable via Organ_List + chat | 40.8 |
| `a11y.spec.ts` | off | axe-core after load and after starting a quiz; zero `serious`/`critical` violations | 40.10, 30.7 |

`e2e/fixtures/mock-proxy.ts` registers a route that returns a canned SSE stream for `/api/llm` (meta + deltas + done, or an error event) and 200 for `/api/health`. `e2e/helpers/stub-speech.ts` adds the `speechSynthesis` stub and a `getUserMedia` spy via `page.addInitScript`. Settings are seeded through `localStorage["inob.settings.v1"]` (`aiMode: "off"` or `"fallback"`) before load (40.3).

## Build-phase plan with test gates

The app is built in phases. Each phase ends with a gate; a phase is done only when its gate commands all exit 0. The universal gate is the same at every phase:

```
npm run check:boundaries        # from repo root: zero violations for /project-1 (Requirement 3.3)
npm test                        # from repo root: runs project-1 Unit + Property + Content suites (Requirement 2.10)
npm run validate:assets         # zero errors and zero warnings for objects/dr-bonez (Requirement 4.3)
npm run build                   # tsc -b zero errors, then vite build (Requirement 2.5)
```

The E2E gate `npx playwright test --project project-1` runs at the phases that touch the browser flows (6 and 7).

| Phase | Builds | Added tests that must pass | Gate (in addition to the universal gate) |
|---|---|---|---|
| 1. Workspace + assets | `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `scripts/make-placeholder.ts`, `object.yaml`, `persona.md`, `sounds/`, `organ-of.ts`, `config-access.ts`, `app-events.ts` | `placeholder-model.test.ts`, `organ-of.test.ts` | `npm run make:placeholder` then `npm run scan` then `npm run validate:assets` clean; `model.glb` ≤2 MB; folder ≤15 MB |
| 2. Rules + content (Node only) | nothing new in `src` | `dr-bonez-rules.property.test.ts` (P1–P8), `organ-of.property.test.ts` (P10), `content.test.ts`, `command-router.property.test.ts` (P11), `quiz-controller.property.test.ts` (P9) | all property suites green at ≥200 runs; Content_Suite green |
| 3. Scene + shell | `scene-setup.ts`, `classroom-view.ts`, `decider.ts`, `main.ts`, `styles.css`, `index.html`, `public/classroom-bg.svg` | `scene-setup.test.ts` | loading closes in a jsdom smoke boot; `createRuntime` receives `transports: { llm: streamLlm }`; `loadObjectsByTag` args correct |
| 4. Organ interaction | `organ-controller.ts`, `highlight-manager.ts`, `xray-view.ts`, `organ-list.ts`, `organ-tray.ts` | `organ-controller.test.ts`, `organ-controller.property.test.ts`, `highlight-manager.test.ts`, `xray-view.test.ts`, `organ-list.test.ts`, `organ-tray.test.ts` | controller unit + property green |
| 5. Commands + quiz | `command-router.ts`, `quiz-controller.ts`, `quiz-panel.ts` | `command-router.test.ts`, `quiz-controller.test.ts`, `quiz-panel.test.ts` | Reply_Hook claims recognized answers; pacing timers correct |
| 6. Voice, a11y, perf | voice input/output + lip sync are skeleton-provided; add keyboard/a11y polish and `bench:perf` row | `a11y.spec.ts` | `npx playwright test --project project-1` green; axe zero serious/critical; `npm run bench:perf` writes the app row |
| 7. E2E + docs + deploy | `CONTENT-REVIEW.md`, `SMOKE-TEST.md`, `DEMO.md`, `README.md`, `playwright.config.ts`, Amplify entry, `.kiro/steering/anatomy-content.md` | `ai-off.spec.ts`, `quiz.spec.ts`, `ai-answer.spec.ts`, `ai-quota.spec.ts`, `proxy-down.spec.ts` | full `npx playwright test --project project-1` green; `npm run check:demo` finds the hosted URL |

Phase-gate rules:

- The gate uses **root** `npm test`, which includes `project-1` through the root `project-*/vitest.config.ts` glob (Requirement 2.10, Skeleton Req 83.6). There is no `npm test --workspace project-1` gate.
- `npm run validate:assets` must report zero errors **and zero warnings**; a warning (for example a bark over 120 chars, or a missing `{ default: true }` reply) fails the phase (Requirement 4.3).
- Boundaries: `npm run check:boundaries` must report zero violations, proving `src/` imports no `three`/`pixi.js`, no deep skeleton paths, and that only `vite.config.ts` imports `@inob/adapters/vite` (Requirement 3.2, 3.3, 1.6).
- Amplify `preBuild` runs `validate:assets`, so any asset error fails the hosted build (Requirement 34.6).

### Amplify build entry

The repository `amplify.yml` already defines an `appRoot: project-1` application whose `preBuild` builds the five skeleton packages and runs `npm run validate:assets`, and whose `build` runs `npm run build --workspace project-1` with `baseDirectory: dist` (Requirement 35.1, 34.6). The Amplify app sets `VITE_INOB_PUBLIC_PROXY_URL` to the Hosted_Demo Proxy Function URL (Requirement 35.2) and the Proxy lists the Amplify origin in `INOB_CORS_ORIGINS` (Requirement 35.3). The app adds the `cspHeader({ include: ["vad","decider","kokoro"], proxyUrl })` output from `@inob/adapters/vite` as an Amplify custom header so the hosted response sends the same policy the `meta` tag injects in dev (Requirement 32.4, Skeleton Req 93.10).

### Supporting documents (content outlines)

- **CONTENT-REVIEW.md** — one row per fact line, reply line, and quiz question, each with a reputable source link (NHS, KidsHealth, a university), the reviewer name, the review date, and a pass mark; completed before the deadline (Requirement 8.1, 8.2). The Content_Suite checks every line appears here (39.7).
- **SMOKE-TEST.md** — manual checks with a one-sentence expected result and a pass/fail box: real mic + barge-in; Kokoro opt-in download + voice; Web Speech `old` voice on Windows/macOS/Android Chrome; jaw lip sync; click + drag on each of the 9 organs; x-ray; a full voice quiz; a Tier 3 `[part:]` highlight from the real Proxy; the hosted URL with AI on and off; tablet touch; keyboard-only; a NVDA/VoiceOver pass; reduced motion; and a check that swapping to the Real_Model needs only the Requirement 5.8 file changes (Requirement 41).
- **DEMO.md** — the Introduction section 11 beats with exact inputs (click the heart; drag the liver; `?seed=` for the quiz; the spoken "Why do we need kidneys?"; the Settings AI-off toggle) and the expected screen per beat, fitting the segment in ≤45 s and showing the Source_Badge in the `bark`, `AI`, and `instant` states (Requirement 42.1, 42.2).
- **README.md** — one-paragraph description; how to run (`npm install`, `npm run dev:anatomy`); controls (mouse, keyboard, voice, text); the module usage matrix (Introduction section 14); the Skeleton APIs used table (one row per former gap G1–G10 with the covering Skeleton requirement); a privacy section (what leaves the device, mic only after a click); asset credits; and the statement that the app works with no `.env` file and no AI key (Requirement 3.6, 32.5, 42.3, 42.4, 44.4).
- **.kiro/steering/anatomy-content.md** — front matter `inclusion: fileMatch`, `fileMatchPattern: "project-1/objects/**"`; states the content rules (accurate + sourced, age 10+, ≤20 words/sentence, bark ≤120 chars, no medical advice, no gore, one correct Organ_Group per question, fixed Organ_Part names) so every agent editing Dr. Bonez files follows them (Requirement 43).

### ASSETS-LICENSE.md rows (repository root)

One row for `model.glb` (placeholder: original work under the repo MIT license; later: one row per CC0 source combined into the Real_Model), and one row per sound file with path, source URL, author, license, and changes made (Requirement 4.5, 6.7, 29.3).
