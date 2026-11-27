# Requirements Document

## Introduction

This document is spec 2 of 3 for the **inob (Intelligent Objects)** repository. It covers ONLY the app in `/project-1`: **Dr. Bonez**, a Halloween-themed anatomy tutor. Spec 1, `inob-skeleton` (folder `/skeleton`), is complete and defines every package this app uses. Spec 3, `slash-a-fiend-camera-slasher` (folder `/project-2`), is the second app.

The reader of this spec is an AI agent with no prior context. This Introduction tells the full story, lists every decision already made, and contains the full target content files (`object.yaml`, `persona.md`). Where this spec had to fill a gap, the choice is listed in section 13 ("Assumptions and decisions filled in by this spec"). An earlier version of this spec listed ten "Skeleton gaps" (G1–G10) with interim workarounds. The skeleton spec now closes all ten (its Introduction "Gap closure" table and Requirements 91–98). Section 12 ("Skeleton APIs used (formerly gaps)") maps each former gap to the skeleton requirements that cover it and to the app requirement that uses it. The app ships no interim workarounds and MUST NOT re-implement any skeleton capability inside `/project-1`.

Read these files before building:

- `.kiro/specs/inob-skeleton/requirements.md` (skeleton requirements; numbers below like "Skeleton Req 22.4" point there).
- `.kiro/specs/inob-skeleton/design.md` (public package APIs, object.yaml zod schema, rules engine `step`, runtime lanes, UI kit, adapters, proxy client, scanner).

### 1. What inob is (short version)

inob turns a static 3D or 2D asset plus one YAML file into an AI character called an **object**. One folder is one object: `object.yaml`, a model (`.glb`, `.vrm`, or sprite sheet), optional sounds, and a generated `manifest.json` that lists what the model can really do (animation clips, expressions, named parts).

The skeleton gives every object:

1. A deterministic **rules engine** that owns all state and reacts to events (clicks, text, voice, timers, app events) in under 16 ms with no network.
2. **Reply tiers**: Tier 1 hardcoded replies matched by a Decider (about 0 ms), Tier 2 barks (instant short lines), Tier 3 streamed AI replies through a key-holding Proxy (AWS Lambda).
3. A strict **prompt menu** built from the manifest, a **stream tag parser**, and a **response validator**, so the AI can never play a motion or highlight a part the model lacks.
4. A **sanitizer** so TTS never reads markdown symbols aloud, a sentence chunker so speech starts on the first sentence, a voice chain (configured voice → Kokoro → Web Speech), and lip sync.

Pitch (decided): **"AI characters that don't break."** Drop a model and one YAML file into a folder. The character reacts instantly, never plays a motion its model lacks, and keeps talking when the AI is slow, down, or missing.

### 2. Hackathon constraints

- Event: **Kiroween 2026**, category **Skeleton Crew**: "Build a skeleton code template lean enough to be clear but flexible enough to support various use cases. Show us its versatility with two distinct applications from your foundation."
- The repository holds the skeleton plus two separate app folders, `/project-1` (this app) and `/project-2`.
- Deadline: **December 4, 2026, 2:00 PM PT**.
- The hosted demo must stay **free and working until January 29, 2027** (end of judging). The free AI quota can run out, so the app must stay fully usable with no AI at all.
- A public **YouTube video under 3 minutes** shows both apps. This app gets about 40 seconds (section 11).
- **Judges may test without a microphone or camera.** Every feature of this app works with mouse, keyboard, and the text box only. This app uses no camera.
- The builder writes everything with AI agents in phases with test gates. No code may be copied from ChatVRM, Amica, or similar projects. Standard npm packages are allowed.

### 3. This app's role in proving versatility

The two apps are built on the same skeleton but differ on every axis a judge can see:

| Axis | project-1 Dr. Bonez (this spec) | project-2 Slash-a-Fiend |
|---|---|---|
| Genre | Education (anatomy for age 10+) | Action game |
| Main input | Click, drag, keyboard, voice, text | Webcam hand gestures, mouse/keyboard fallback |
| Objects on stage | One talking teacher with 9 clickable organ Parts | Several monsters loaded by tag |
| State shape | Sets (`detached` organs), enums, booleans, quiz score and streak | Numeric HP, combo, boss phases |
| AI role | Answers questions, points at organs with `[part:]` tags, may grade unclear quiz answers through `ai.events` | Taunts and mocks |
| Skeleton features stressed | Parts, `pick`, `highlight`/`clearHighlights`, `detach`/`attach`/`isDetached`/`movePart` with tray slots, `setPartOpacity`, `set` ops `add`/`remove`, `toggle`, edge-triggered guards, `repeat: true` guards, Tier 1 replies, Reply_Hook (`onBeforeReply`), Local_Decider, STT + VAD, voice preset `old`, GLB mouth morph lip sync, `speech` lifecycle Events, AI Tags on the `reaction` channel, `[part:]` and `[event:]` tags, Stage `candle` lighting and Part focus, Captions setting | Runtime Camera_Pipeline and gestures, sprite renderer, `others.<event>`, `addObjectFromFiles`, `pause`/`resume`, `emit` payloads, `after_ms` Delayed_Entries, Gemini image plugin for user drawings, numeric clamping |

### 4. The app in one paragraph

The user sees a spooky night classroom lit by flickering candle light, with a chalkboard. Dr. Bonez, a friendly skeleton teacher, stands at the front with stylized cartoon organs inside his ribcage. The user clicks an organ: the organ glows and Dr. Bonez instantly says a short, accurate fact. The user drags an organ out of the body: Dr. Bonez complains, and the organ moves to its own spot on the "organ table" tray, from where it can be put back. An x-ray button fades the bones to see-through while the organs stay solid. The user asks questions by typing or by voice. Common questions get instant hardcoded answers; other questions get a streamed AI answer in which Dr. Bonez points at the organ he talks about. A quiz mode asks 5 questions ("Which organ filters your blood to make urine?"); the user clicks the organ or says its name, and the chalkboard shows score and streak. Spoken replies use a free web voice ("old" preset) with lip sync and subtitles. With AI turned off, every feature still works.

### 5. Decided: organs are Parts of the one `dr-bonez` object

There are three ways to model the organs. This spec decides option A.

| Option | Description | Verdict |
|---|---|---|
| **A. Organs are named meshes (Parts) inside the single `dr-bonez` model** | One model file holds the skeleton body and 9 organ meshes. Clicks use `pick` → Part name. Detach uses the Render_Adapter `detach`/`attach` (Skeleton Req 40.8–40.10, 42.6). | **Chosen.** |
| B. Each organ is its own object folder | 9 organ objects + 1 teacher = 10 objects. | Rejected. The Runtime supports at most 8 objects (Skeleton Req 39.6). The AI `[part:]` tag is validated only against the speaking object's own Manifest Parts (Skeleton Req 31.2, 33.3), so Dr. Bonez could never point at an organ. 10 renderers, 10 YAML files, and cross-object state sync add cost with no benefit. |
| C. Teacher object + one separate "body" object holding the organs | 2 objects. | Rejected for the same `[part:]` validation reason, and because detach state and quiz state would live in two Rules_Engines. |

Why option A is right:

- `[part:heart]` from the AI is valid because `heart` is a Manifest Part of `dr-bonez` and is listed in `ai.parts`.
- All state (`detached` set, quiz score, x-ray) lives in one Rules_Engine, the only state writer.
- The scanner lists the organs automatically from mesh names, so the validator catches a missing or misspelled organ at build time.

### 6. Decided: assets

**Model format.** GLB (`model.glb`) is the shipped format. VRM is preferred by the user for humanoids, but (1) CC0 skeleton VRMs are rare, and (2) the VRM_Renderer detaches only Parts that are not skinned to humanoid bones (Skeleton Req 41.7), so every organ would need to be an unskinned mesh. The GLB_Renderer implements every optional Render_Adapter method this app needs (Skeleton Req 42.6, 42.7). A VRM version is possible later; it is out of scope for this spec.

**Real model (target).** One GLB, made by the user in Blender (AI-assisted, using the skeleton's `blender-organs` and `blender-export` skills), that combines:

- A CC0 animated skeleton character (for example a Quaternius or KayKit skeleton character; the builder confirms the CC0 license page and records it in `ASSETS-LICENSE.md`).
- 9 stylized low-poly organ meshes made by the user, named exactly: `heart`, `lungs_left`, `lungs_right`, `liver`, `stomach`, `brain`, `kidneys_left`, `kidneys_right`, `intestines`.
- The skeleton's bone mesh renamed to `skeleton_body`.
- A jaw shape key (morph target) named `aa` for lip sync. The Scanner records it in `manifest.mouth` and the GLB_Renderer `setMouth` drives it (Skeleton Req 13.7, 42.7, 50.3).

**Placeholder model (required first).** Before the real Blender assets exist, a script generates `objects/dr-bonez/model.glb` from code: a simple stick skeleton made of primitive shapes (bone white), a jaw mesh with an `aa` morph target, and 9 primitive organ meshes (spheres, capsules, rounded boxes in cartoon colors) with the exact Part names above. The placeholder has no animation clips, so the Scanner lists the 6 Procedural_Actions (`lunge`, `shake`, `hop`, `spin`, `squash`, `idle-bob`). The `alias` map in `object.yaml` maps the logical action names (`Idle`, `Point`, `Nod`, `Think`, `Cheer`, `Wave`, `Oops`) to those procedural actions. Swapping in the real model means: replace `model.glb`, update `alias` values to real clip names, run `npm run scan`. No other file changes.

**Sounds.** CC0 sounds (for example Kenney audio packs) in `objects/dr-bonez/sounds/`: `correct.ogg`, `wrong.ogg`, `detach.ogg`, `attach.ogg`, `bell.ogg`, `xray.ogg`, `rattle.ogg`.

**Organ style.** Stylized, cartoon, friendly colors. No blood, no gore. Halloween mood comes from the classroom and the skeleton, not from the organs.

### 7. Organ groups (decided naming convention)

Some organs are a left/right pair. Facts, quiz answers, and the `organ` decide question work on **Organ_Groups**; detach/attach and highlighting work on **Organ_Parts**.

| Organ_Part | Organ_Group | Display label |
|---|---|---|
| `heart` | `heart` | Heart |
| `lungs_left` | `lungs` | Left lung |
| `lungs_right` | `lungs` | Right lung |
| `liver` | `liver` | Liver |
| `stomach` | `stomach` | Stomach |
| `brain` | `brain` | Brain |
| `kidneys_left` | `kidneys` | Left kidney |
| `kidneys_right` | `kidneys` | Right kidney |
| `intestines` | `intestines` | Intestines |
| any other Part (`skeleton_body`, `jaw`) | `bones` | Bones |

Organ_Group display labels: Heart, Lungs, Liver, Stomach, Brain, Kidneys, Intestines, Bones.

Rule `organOf(part)`: if `part` is in `ai.parts`, strip a trailing `_left` or `_right`; otherwise return `bones`. The list of Organ_Parts is `ai.parts` intersected with the Manifest Parts. The app keeps no second hardcoded organ list except the display labels.

### 8. App events and state (decided)

The app publishes its own Events to Dr. Bonez through the Event_Bus (Skeleton Req 35.3) with `source: app`. The runtime's own `click` and `part_click` Events are left unhandled by the YAML, because the Organ_Controller needs drag detection and quiz routing.

| Event | Sent by | Payload | Meaning |
|---|---|---|---|
| `start` | Runtime | — | Object loaded. |
| `timer.idle` | Runtime | — | Every 45 s. |
| `text`, `voice` | Runtime (chat box, mic) | `{ text }` + decisions | User typed or spoke. Goes to Decider, Rules_Engine, the Command_Router's Reply_Hook, then the Reply_Selector unless the Reply_Hook returns `"handled"`. |
| `organ_select` | Organ_Controller | `{ part, organ, via }` | Click or Enter on a Part while no quiz question is open. |
| `organ_focus` | Command_Router | `{ organ }` | A typed or spoken organ question. Sets `selected` with no bark, so the organ glows while the Tier 1 reply speaks. |
| `organ_clear` | Organ_Controller | `{}` | Escape. Clears selection. |
| `organ_detach` | Organ_Controller | `{ part, via }` | Drag out, or `D` key on an attached organ. |
| `organ_attach` | Organ_Controller, Organ_Tray | `{ part, via }` | Drag back, `D` key on a detached organ, or "Put back". |
| `body_reset` | Organ_Tray | `{}` | "Put all back". |
| `xray_toggle` | X-ray button | `{}` | Flip x-ray. |
| `xray_set` | Command_Router | `{ on }` | Voice or text "x-ray on/off". |
| `quiz_start` | Quiz_Panel, Command_Router | `{ via }` | `via` is `button` or `chat`. |
| `quiz_stop` | Quiz_Panel, Command_Router | `{ via }` | Stop the round. |
| `quiz_ask` | Quiz_Controller | `{ question }` | Ask question id `q01`…`q14`. |
| `quiz_answer` | Organ_Controller, Command_Router | `{ organ, via }` | An answer the app could recognize. |
| `quiz_unclear` | Command_Router | `{}` | A typed or spoken answer the Decider could not map to an organ. Lets the AI grade it. |
| `answer_correct`, `answer_wrong` | Runtime, from AI `[event:]` tags only | — | AI grading, accepted only while `awaiting and ai_may_grade`. |

State (all in `object.yaml`, written only by the Rules_Engine):

| State_Var | Type | Meaning |
|---|---|---|
| `selected` | enum `none` + Organ_Groups + `bones` | Last selected Organ_Group. Drives highlighting and AI context. |
| `detached` | set, `max_size: 9` | Organ_Parts currently out of the body. |
| `detached_count` | number 0–9 | Size of `detached` (guards cannot measure set size). |
| `had_detached` | boolean | True after any detach until all organs are back. |
| `xray` | boolean | X-ray view on/off. |
| `quiz_active` | boolean | A quiz round is running. |
| `awaiting` | boolean | A quiz question is open. |
| `ai_may_grade` | boolean | The current answer was unclear, so AI events may grade it. |
| `quiz_expect` | enum `none` + Organ_Groups | Expected answer of the open question. |
| `asked` | number 0–5 | Questions asked this round. |
| `score` | number 0–5 | Correct answers this round. |
| `streak` | number 0–99 | Correct answers in a row. |
| `best_streak` | number 0–99 | Best streak this session. |

### 9. Target content file: `project-1/objects/dr-bonez/object.yaml`

This is the target file. It must pass `npm run validate:assets` with zero errors and zero warnings against the current skeleton schema. It uses none of the newer optional fields (`claim`, `after_ms`, `emit` payloads, `fanout`, `by_state`); the app gets quiz claiming from the Reply_Hook and quiz pacing from speech lifecycle Events instead. Model names in `brain` are confirmed against the free tiers at build time (skeleton design, open decision 4). Click facts are barks (`fact_*`): the skeleton calls barks Tier 2, because a click carries no text for the Decider. Typed and spoken organ questions use Tier 1 `replies`. Both are hardcoded, instant, and offline.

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

Notes on the file:

- The quiz bank is encoded with existing schema fields only: each question is a bark `qNN` (the question text), one `quiz_ask` handler entry (sets `quiz_expect`), and an Organ_Group answer. A new question needs one bark line and one handler entry.
- `streak > best_streak` uses `repeat: true` and `inc`, because Ops cannot copy one State_Var into another. Streak grows by 1 per event, so one `inc` keeps `best_streak >= streak`.
- `detached_count` mirrors the size of `detached`, because guards cannot measure a set. The add and the `inc` are guarded by the same condition, so the two stay equal.
- `had_detached` makes the "all organs back" guard fire only after a real detach, not at load time.
- The round-end guard does not reset `quiz_expect`, so the app can still reveal the last answer.

### 10. Target content file: `project-1/objects/dr-bonez/persona.md`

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

### 11. Demo video beats for this app (about 40 seconds)

| Time | Beat | What the viewer sees |
|---|---|---|
| 0–5 s | Arrival | Candle-lit classroom. Dr. Bonez waves: "Welcome to class!" Source badge shows "bark". |
| 5–12 s | Click a fact | Click the heart: it glows, Dr. Bonez points and says a heart fact with mouth movement and subtitles. Badge "bark", under 100 ms. |
| 12–18 s | Detach | Drag the liver out: "Hey! I was using that!" The liver lands on the organ table; click "Put back". |
| 18–21 s | X-ray | Press X-ray: the bones fade to see-through, the organs stay solid, "X-ray vision on!" |
| 21–29 s | Voice question | Click the mic, ask "Why do we need kidneys?" Streamed AI answer starts in about 1.5 s; the kidneys glow from a `[part:]` tag. Badge "AI · gemini". |
| 29–36 s | Quiz | Start quiz: "Which organ pumps blood all around your body?" Say "the heart": only "Correct!" is spoken, with no extra reply. Chalkboard shows 1/5 and streak 1. The next question starts right after Dr. Bonez stops talking. |
| 36–40 s | AI off | Open Settings, set AI mode off, type a question: instant hardcoded answer. Caption: "AI characters that don't break." |

### 12. Skeleton APIs used (formerly gaps)

An earlier version of this spec asked the skeleton for ten features (G1–G10) and shipped interim workarounds while they were missing. The `inob-skeleton` spec now closes all ten (its Introduction "Gap closure" table). The app uses the skeleton APIs below and ships none of the old workarounds: no runtime `typeof render.detach` check, no CSS-filter x-ray, no fixed-delay-only quiz pacing, no always-on captions, no closed jaw, no hand-copied runtime files, and no `npm test --workspace project-1` gate. The app still adds no code that re-implements a skeleton capability (no forks of skeleton code, no access to three.js internals, no private imports).

| Id | Former request | Covered by Skeleton Req | How project-1 uses it | App requirements |
|---|---|---|---|---|
| G1 | Optional `detach`/`attach`/`isDetached`/`movePart` on the Render_Adapter interface, with tray `slot` and `instant`; documented `pick` coordinate space; Part support in the VRM_Renderer | 14.7, 40.7–40.10, 40.13, 40.15, 41.6–41.7, 42.6 | The Organ_Controller drags an organ with `movePart` in Stage_Pixels, sends it to its tray slot with `detach(part, { slot, instant })`, returns it with `attach(part)`, and checks `isDetached` against the `detached` State_Var. Scene_Setup checks once at load that the adapter provides these methods. | 9.10, 14.1–14.5, 14.9, 31.2 |
| G2 | `setPartOpacity(part, value)` and object-level `setOpacity(value)` | 40.11–40.13, 41.6, 42.6 | The Xray_View sets every Bone_Part to opacity 0.3 and keeps every Organ_Part at 1 while `xray` is true, and restores opacity 1 when `xray` is false. | 16.5–16.6 |
| G3 | Handler-entry `claim: true` or runtime hook `onBeforeReply`, so a rules-handled `text`/`voice` Event skips the Reply_Selector and Tier 3 | 11.10, 29.10–29.13, 30.6, 98.11 | The Command_Router registers a Reply_Hook with `runtime.onBeforeReply` and returns `"handled"` for each `text` or `voice` Event it turned into `quiz_answer`, so only the grading feedback is spoken. The YAML uses no `claim` field (section 13 item 16). | 20.1, 20.9–20.11, 23.8 |
| G4 | Scanner records GLB morph targets `aa`, `ih`, `ou` in `manifest.mouth`; GLB_Renderer `setMouth` drives them | 13.7, 42.7 (with 50.3–50.5) | The Lip_Sync drives the jaw morph target `aa` while Dr_Bonez speaks. | 5.2, 6.3, 25.6, 36.8, 39.11 |
| G5 | AI-applied Tags on the `reaction` Bus_Channel with `source: ai`; `clearHighlights()` | 35.7–35.9, 40.14 | The Highlight_Manager listens for AI `part` Reactions to light the paired Part of the same Organ_Group, and calls `clearHighlights()` before each new highlight. | 13.1–13.4 |
| G6 | `captions` setting honored by `<inob-subtitle>`; `<inob-settings>` attribute that hides unused controls | 75.6–75.7, 76.6–76.7 | `<inob-settings hide="camera">` shows the Captions control and omits the camera control; `<inob-subtitle>` honors Captions. | 26.5, 27.1 |
| G7 | `speech_start` and `speech_end` per Object on the Event_Bus | 38.8–38.10, 39.8 | The Quiz_Controller opens the next question after Dr_Bonez stops speaking (Pace_Wait), with fixed delays only while voice is off and a 15-second cap. | 21.4, 21.6, 21.13–21.17 |
| G8 | `<inob-stage>` transparent background, camera framing, Lighting_Presets, optional fog | 91 | `<inob-stage background="transparent" lighting="candle" fog="none" slot-fit="contain">` sits over the classroom backdrop; `focus("dr-bonez", { part })` zooms to the right organ during the wrong-answer reveal, and `resetCamera()` returns. | 13.3, 29.6–29.7, 31.4 |
| G9 | Documented Runtime_Asset_List, the Vite plugin `@inob/adapters/vite`, documented CSP sources | 93 | `vite.config.ts` registers `inobAssets({ include: ["vad", "decider", "kokoro"], proxyUrl })`, which copies and serves the runtime files and injects the CSP `meta` tag; Amplify sends the same policy from `cspHeader`. | 3.4, 32.4, 34.1–34.3, 34.7 |
| G10 | Root `vitest.config.ts` includes `project-*/vitest.config.ts` | 83.6–83.7 | Root `npm test` runs the project-1 Unit_Suite, Property_Suite, and Content_Suite; every phase gate uses root `npm test`. | 2.10 |

The fallbacks that remain are real runtime degradations, not skeleton gaps: voice off in Settings, a browser without speech recognition, a blocked microphone, voice runtime files that fail to download, a Local_Decider model that fails to download, a model that fails to load, and AI that is off, offline, or out of quota (Requirements 9.6, 18.6, 18.7, 18.9, 21.15, 25.7, 25.8, 28).

### 13. Assumptions and decisions filled in by this spec

1. **Organs as Parts** of one GLB (section 5).
2. **GLB, not VRM**, for the shipped model (section 6).
3. **Organ_Group rule** `organOf(part)` strips `_left`/`_right` (section 7).
4. **App-owned pointer handling.** The Organ_Controller calls `pick` itself to tell a click from a drag, and publishes app Events. The YAML ignores the runtime's `click` and `part_click`.
5. **Grading lives in the YAML.** The Rules_Engine grades every answer. The app only translates input into `quiz_answer`, `quiz_unclear`, and `quiz_ask` Events and never computes correctness itself.
6. **Confidence gating in the app.** Guards cannot read Decider confidence, so the Command_Router publishes command and answer Events only when the Decision confidence is at least `ai.min_confidence`.
7. **AI grading only for unclear answers.** AI `answer_correct`/`answer_wrong` change state only while `awaiting and ai_may_grade`.
8. **Round length 5**, question bank 14, no repeats within a round.
9. **Quiz pacing follows speech.** While voice is on, the next question starts once Dr. Bonez has been silent for 600 ms, but no sooner than 1000 ms after the round starts or after a correct answer, and no sooner than 3000 ms after a wrong answer, so a streamed AI explanation (timeout 2500 ms) can start first. While voice is off, fixed delays apply: 2500 ms before the first question, 3500 ms after a correct answer, 6000 ms after a wrong answer. Every wait ends after 15 seconds at most, and "Next" skips it.
10. **Click facts are barks** (skeleton Tier 2 mechanism); text facts are Tier 1 replies.
11. **Seed URL parameter** `?seed=<integer>` fixes the quiz question order for tests and demos.
12. **Single session state**: nothing persists across reloads except skeleton settings in `localStorage`.
13. **No camera** in this app. `@inob/adapters/vision`, the Camera_Pipeline, and the Gemini image plugin (`@inob/adapters/look`) are not used. In both apps, camera frames and HandFrames never leave the browser (Skeleton Req 53.2, 62.3). project-2 uses the Gemini image plugin only on User_Images: a drawing the user chooses to submit, sent after per-image consent, for an optional "describe my drawing" persona suggestion.
14. **Language**: English (`en-US`) only.
15. **Content review**: every fact and quiz question has a source in `project-1/CONTENT-REVIEW.md`, reviewed by a human before the deadline.
16. **Reply_Hook, not `claim: true`.** A `claim: true` handler entry fires from a YAML guard, and guards cannot read Decision Confidence. The Command_Router already applies the confidence gate, so it is the one place that knows an input became a quiz answer. It claims that input by returning `"handled"` from `onBeforeReply`. Unclear answers return `"continue"`, so Tier 3 can grade them.
17. **X-ray opacity.** Every Bone_Part (`skeleton_body`, `jaw`, and any other non-organ Part) goes to opacity 0.3; Organ_Parts stay at 1. X-ray does not change highlights.
18. **Camera framing.** The Stage frames Dr. Bonez with `slot-fit="contain"`. The camera zooms to a Part only during the 3000 ms wrong-answer reveal and then resets. Ordinary clicks never zoom, so every organ stays in view and clickable.
19. **Drag behavior.** While dragging, the organ follows the pointer through `movePart`. A cancelled drag returns an attached organ with `attach(part)` and a detached organ to its tray slot with `detach(part, { slot })`.
20. **Runtime asset groups.** The app includes the `vad`, `decider`, and `kokoro` groups and excludes `vision` and `whisper`. Large model files load from the pinned remote URLs in the Runtime_Asset_List; Kokoro files load only after the user enables Kokoro (Skeleton Req 93.8).
21. **Pause on hidden page.** The app never calls `runtime.pause()` or `runtime.resume()`. It relies on the Runtime default `pauseOnHidden: true` (Skeleton Req 97.9) and holds its own quiz pacing while the `lifecycle` Bus_Channel reports `paused`.
22. **Speech kinds.** The Pace_Wait counts every Dr_Bonez Utterance on the `speech` Bus_Channel regardless of `kind` (`reply`, `ask_ai`, `bark`) and `reason`, so a barge-in (`stopped`) or a text-only line (`text_only`) also ends the wait.

### 14. Skeleton module usage matrix

| Skeleton module | Used by project-1 | How project-1 uses it |
|---|---|---|
| `@inob/core` | Yes | `parseObjectYaml` and `step` in tests; `makeRng`/`pickIndex` for the seeded question order; `KeywordDecider` and the Reply_Selector in content tests; types (`ObjectConfig`, `Manifest`, `Decision`). |
| `@inob/runtime` | Yes | `createRuntime`, `loadObjectsByTag`, `onBeforeReply` (Reply_Hook), Event_Bus `publish` and `on` for the `state`, `reaction` (including `source: ai`), `speech`, `tier`, `error`, `settings`, and `lifecycle` Bus_Channels; fast and slow lanes, Speech_Arbiter, Lip_Sync, timers, default pause on a hidden page. |
| `@inob/runtime/ui` + `theme.css` | Yes | `<inob-stage>` (`background="transparent"`, `lighting="candle"`, `slot-fit="contain"`, `focus`, `resetCamera`), `<inob-chat>`, `<inob-subtitle>` (Captions), `<inob-settings hide="camera">`, `<inob-loading>`, `<inob-source-badge>`, Theme_Tokens. |
| `@inob/adapters/render` | Yes | GLB_Renderer through the Runtime; `pick`, `highlight`, `clearHighlights`, `getParts`, `detach`/`attach`/`isDetached`/`movePart`, `setPartOpacity`, `setMouth` (through Lip_Sync); Procedural_Animator for placeholder actions. |
| `@inob/adapters/decider` | Yes | Local_Decider (`decider: local`); Keyword_Decider while the model loads or if its download fails. |
| `@inob/adapters/stt` | Yes | Web Speech STT + Silero VAD behind the chat mic button. |
| `@inob/adapters/tts` | Yes | Voice_Chain: Kokoro (opt-in) → Web Speech preset `old`. |
| `@inob/adapters/llm` | Yes, inside the Proxy | Provider_Clients for Gemini and NVIDIA. |
| `@inob/adapters/vite` | Yes, in `vite.config.ts` only | Asset_Plugin `inobAssets({ include: ["vad", "decider", "kokoro"], proxyUrl })`; `cspHeader` for the Amplify custom header. |
| `@inob/adapters/vision` | No | project-2 (Camera_Pipeline). |
| `@inob/adapters/look` (Gemini image plugin) | No | project-2, on user-submitted drawings only. |
| `@inob/proxy/client` | Yes | `streamLlm` passed explicitly as the runtime LLM transport. |
| `@inob/proxy` (Lambda + dev server) | Yes | Hosted demo and `npm run dev:anatomy`. |
| `@inob/scan` | Yes | `validate:assets` and `scan` scripts for `objects/`; scan API in content tests to read Manifest Parts and `mouth`. |
| `@inob/scan/browser` | No | project-2 (drawn sprite Objects). |
| `@inob/vrm-inspector-mcp`, Inob_Power | Builder only | Used in Kiro to inspect `model.glb` and to write `ai.parts` (skills `new-object`, `blender-organs`, `blender-export`). Not shipped in the app bundle. |

Skeleton features that project-2 covers instead of project-1:

| Skeleton feature | Skeleton Req | Why project-1 does not use it |
|---|---|---|
| Runtime Camera_Pipeline, `gesture` Events, HandFrames, Pointer_Fallback | 51, 52, 94 | No camera. Pointer input here goes through the Organ_Controller and `pick`. |
| `others.<event>` fan-out and `fanout.skip` | 11.14, 24 | One Object only. |
| `emit` entries with payloads | 11.13, 21.8, 24.6–24.9 | No Object-to-Object Events. |
| `after_ms` Delayed_Entries and `by_state` timer intervals | 11.11–11.12, 98 | Quiz pacing follows the `speech` Bus_Channel in the Quiz_Controller. |
| `runtime.addObjectFromFiles`, In_Memory_Objects, `@inob/scan/browser` | 95, 96 | All content is fixed at build time. |
| `runtime.pause()` and `runtime.resume()` calls | 97 | No pause menu; the default pause on a hidden page is enough. |
| `getScreenBounds()` and Slot_Rect reads | 92 | No overlays positioned on the model. |
| `<inob-chat>` target API, App_Settings | 74.7–74.11, 76.8–76.12 | One Object and no app-specific settings. |
| Gemini image plugin `@inob/adapters/look` | 53 | No image input. project-2 uses it only on a drawing the user chooses to submit, after per-image consent, for an optional "describe my drawing" persona suggestion. Camera frames never leave the browser. |

### 15. Out of scope

- VRM model for Dr. Bonez (GLB ships; section 6).
- Camera input, hand tracking, Gemini image input (project-2 covers them).
- A second character, `others.<event>` handlers, `emit` payloads, Delayed_Entries, in-memory Objects (project-2 covers them).
- Whisper STT.
- Directional pointing (aiming the arm at an organ). `Point` is one generic action.
- Organs outside the 9 listed, layers like muscles or blood vessels, medical imaging.
- User accounts, saved progress, leaderboards, teacher dashboards.
- Languages other than English.
- Re-implementing any skeleton capability inside `/project-1`.

### 16. Suggested build order (for the later tasks phase)

Each phase ends with a gate: `npm run check:boundaries`, root `npm test` (which includes project-1 through `project-*/vitest.config.ts`), `npm run validate:assets`, `npm run build` all exit 0.

1. Workspace package, Vite config with the Asset_Plugin, placeholder model generator, `object.yaml`, `persona.md`, sounds, scan + validate pass.
2. Rules property tests and content tests on the real `object.yaml` (Node only, through `@inob/core` `step`).
3. Scene_Setup, classroom layout and Stage presentation, loading, chat, subtitles, settings, source badge.
4. Organ_Controller, Highlight_Manager, Organ_List, Organ_Tray, Xray_View.
5. Command_Router with the Reply_Hook, Quiz_Controller with the Pace_Wait, Quiz_Panel.
6. Voice input, voice output, lip sync checks, accessibility pass, performance pass.
7. Playwright end-to-end suite, smoke checklist, content review, demo script, Amplify deploy.

### 17. Requirement index

| Group | Requirements |
|---|---|
| Project setup and boundaries | 1–3 |
| Object folder, models, content | 4–8 |
| Startup and layout | 9–10 |
| Organ interaction | 11–16 |
| Questions and AI answers | 17–19 |
| Quiz | 20–24 |
| Voice, subtitles, settings | 25–27 |
| AI-off and resilience | 28 |
| Theme, accessibility, safety | 29–32 |
| Performance, build, hosting | 33–35 |
| Testing | 36–40 |
| Docs, demo, Kiro, skeleton API use | 41–44 |

## Glossary

Terms from the skeleton (Object, Object_Folder, Object_Yaml, Manifest, Part, Action, Procedural_Action, Bark, Reply_Tier, Rules_Engine, Guard, Op, State_Var, Event, Event_Bus, Reaction, Fast_Lane, Slow_Lane, Decider, Local_Decider, Keyword_Decider, Decision, Confidence, Prompt_Builder, Menu, Tag, Response_Validator, Sanitizer, Display_Text, Speech_Text, Speech_Arbiter, Render_Adapter, GLB_Renderer, STT_Adapter, VAD, TTS_Adapter, Voice_Chain, Voice_Preset, Lip_Sync, Proxy, Dev_Proxy, Proxy_Client, Scanner, Asset_Validator, Theme_Tokens, Hosted_Demo, Reference_Laptop, Bus_Channel, Utterance, Claim, Reply_Hook, Stage_Pixels, Lighting_Preset, Captions, Runtime_Asset_List, Asset_Plugin, User_Image) keep their meaning from `.kiro/specs/inob-skeleton/requirements.md`. Terms used by this spec:

- **App**: The Dr. Bonez web app in `/project-1`, built with Vite and TypeScript.
- **Skeleton**: All code under `/skeleton`, specified by the `inob-skeleton` spec.
- **Runtime**: The `@inob/runtime` instance created by the App.
- **Dr_Bonez**: The single Object of the App, in `project-1/objects/dr-bonez/`, with id `dr-bonez`.
- **Dr_Bonez_Yaml**: The file `project-1/objects/dr-bonez/object.yaml` (target content in Introduction section 9).
- **Persona_File**: The file `project-1/objects/dr-bonez/persona.md` (target content in Introduction section 10).
- **Organ_Part**: A Part named in `ai.parts` of the Dr_Bonez_Yaml and present in the Manifest: `heart`, `lungs_left`, `lungs_right`, `liver`, `stomach`, `brain`, `kidneys_left`, `kidneys_right`, `intestines`.
- **Bone_Part**: Any Manifest Part of Dr_Bonez that is not an Organ_Part, for example `skeleton_body` and `jaw`.
- **Organ_Group**: The group name of a Part, computed by organOf: `heart`, `lungs`, `liver`, `stomach`, `brain`, `kidneys`, `intestines`, or `bones`.
- **organOf**: The App function that maps a Part name to its Organ_Group by the rule in Introduction section 7.
- **Display_Label**: The human-readable name of an Organ_Part or Organ_Group shown in the UI (table in Introduction section 7).
- **Real_Model**: The Blender-made `model.glb` combining a CC0 skeleton character and the user's organ meshes.
- **Placeholder_Model**: The `model.glb` built from code primitives by the Placeholder_Generator.
- **Placeholder_Generator**: The Node script `project-1/scripts/make-placeholder-model.mjs` that writes the Placeholder_Model.
- **Scene_Setup**: The App module `project-1/src/scene-setup.ts` that creates the Runtime, registers UI components, and loads Dr_Bonez.
- **Organ_Controller**: The App module `project-1/src/organ-controller.ts` that turns pointer and keyboard input on Parts into App Events.
- **Highlight_Manager**: The App module `project-1/src/highlight-manager.ts` that keeps Render_Adapter highlights equal to the `selected` State_Var and quiz reveals.
- **Organ_List**: The App element listing every Organ_Part as a focusable button, for keyboard and screen reader use.
- **Organ_Tray**: The App element ("organ table") that lists detached Organ_Parts with "Put back" buttons and a "Put all back" button.
- **Xray_Button**: The App toggle button for x-ray view.
- **Command_Router**: The App module `project-1/src/command-router.ts` that reads Decisions for `text` and `voice` Events through its Reply_Hook, publishes command and quiz Events, and claims inputs that became quiz answers.
- **Quiz_Controller**: The App module `project-1/src/quiz-controller.ts` that picks questions and paces a quiz round.
- **Quiz_Panel**: The App chalkboard element that shows the question, progress, score, streak, best streak, feedback, and quiz buttons.
- **Question_Id**: A quiz question id `q01` to `q14`, equal to a bark name in the Dr_Bonez_Yaml.
- **Question_Bank**: The set of Question_Ids that have both a bark and a `quiz_ask` handler entry in the Dr_Bonez_Yaml.
- **Round**: One quiz run of 5 questions from `quiz_start` until the round-end guard fires or `quiz_stop` arrives.
- **Classroom_View**: The App layout around the Stage: chalkboard, candles, desk, panels.
- **App_Event**: An Event published by the App with `source: app` and a name from the table in Introduction section 8.
- **Fact_Bark**: A bark named `fact_<group>` in the Dr_Bonez_Yaml.
- **Content_Review**: The file `project-1/CONTENT-REVIEW.md` that lists a source for every fact and question and the reviewer's name and date.
- **Unit_Suite**: The vitest unit test files in `project-1/test/` named `<module>.test.ts`.
- **Property_Suite**: The vitest fast-check property test files in `project-1/test/` named `<module>.property.test.ts`.
- **Content_Suite**: The vitest file `project-1/test/content.test.ts` that checks the Dr_Bonez_Yaml, Persona_File, and Manifest together.
- **E2E_Suite**: The Playwright test files in `project-1/e2e/`.
- **Mock_Proxy**: A Playwright network route that answers `/api/*` and the Proxy URL with fixed responses, so the E2E_Suite needs no real AI.
- **Smoke_Checklist**: The file `project-1/SMOKE-TEST.md` with manual checks.
- **Demo_Script**: The file `project-1/DEMO.md` with the video beats.
- **Skeleton_Gap**: One of the former requests G1 to G10 in Introduction section 12. All ten are closed by the Skeleton requirements listed there.
- **Xray_View**: The App module `project-1/src/xray-view.ts` that sets Part opacity from the `xray` State_Var through `setPartOpacity`.
- **Pace_Wait**: The wait the Quiz_Controller runs before publishing a `quiz_ask`, ended by Dr_Bonez speech lifecycle Events, by a fixed delay while voice is off, by a 15-second cap, or by "Next" (Requirement 21).
- **Part_Capable_Adapter**: The Dr_Bonez Render_Adapter after Scene_Setup has checked that it provides `detach`, `attach`, `isDetached`, `movePart`, and `setPartOpacity`.
- **Seed_Param**: The URL parameter `?seed=<integer>` that fixes the quiz question order.

## Requirements

### Requirement 1: Project folder and workspace package

**User Story:** As a hackathon judge, I want the anatomy app in its own folder, so that I can see it is a separate application built on the shared skeleton.

#### Acceptance Criteria

1. THE App SHALL live in the folder `/project-1` with its own `package.json` named `project-1`, registered as an npm workspace by the root `package.json`.
2. THE App SHALL be written in TypeScript with `strict` mode enabled, extending the root `tsconfig.base.json`.
3. THE App SHALL use Vite as its dev server and bundler and SHALL use no UI framework; the App's own elements SHALL be plain DOM or custom elements.
4. THE App `package.json` SHALL list `@inob/core`, `@inob/runtime`, `@inob/adapters`, `@inob/proxy`, and `@inob/scan` as dependencies.
5. THE App SHALL contain the folders `src/`, `objects/`, `scripts/`, `test/`, `e2e/`, and `public/`, and the files `index.html`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `CONTENT-REVIEW.md`, `SMOKE-TEST.md`, `DEMO.md`, and `README.md`.
6. THE App SHALL import zero modules from `three` or `pixi.js` directly in `src/`, so that all rendering goes through `@inob/adapters/render` and the Runtime.

### Requirement 2: Commands and scripts

**User Story:** As a builder, I want standard commands, so that the app runs, builds, and tests the same way as the rest of the repository.

#### Acceptance Criteria

1. WHEN `npm run dev:anatomy` runs at the repository root, THE Workspace_Root SHALL start the Dev_Proxy and the App's Vite dev server together, with Vite forwarding `/api/*` to the Dev_Proxy (Skeleton Req 59.4).
2. THE App `package.json` SHALL define the scripts `dev`, `build`, `preview`, `test`, `test:e2e`, `scan`, `validate:assets`, and `make:placeholder`.
3. THE App `validate:assets` script SHALL run the Asset_Validator (`inob-validate`) on `project-1/objects` and SHALL exit non-zero on any error.
4. THE App `scan` script SHALL run the Scanner (`inob-scan`) on `project-1/objects`, writing each `manifest.json` and `objects/objects-index.json`.
5. THE App `build` script SHALL run a TypeScript type check with zero errors and then the Vite production build.
6. THE App `test` script SHALL run the Unit_Suite, Property_Suite, and Content_Suite once with `vitest run` and SHALL make zero network calls.
7. THE App `test:e2e` script SHALL run the E2E_Suite once with Playwright against a production build served locally, and SHALL make zero calls to real AI services.
8. THE App `make:placeholder` script SHALL run the Placeholder_Generator.
9. WHEN `npm run build` runs at the repository root, THE Build SHALL build the App after all Skeleton packages.
10. WHEN `npm test` runs at the repository root, THE Test_Suite SHALL run the App's Unit_Suite, Property_Suite, and Content_Suite through `project-1/vitest.config.ts` (Skeleton Req 83.6), and every phase gate SHALL use root `npm test`.

### Requirement 3: Skeleton boundaries and module usage

**User Story:** As a hackathon judge, I want proof that the app uses only the skeleton's public API and every skeleton module, so that I can trust the versatility claim.

#### Acceptance Criteria

1. THE App SHALL import Skeleton code only through package names and subpaths listed in each Skeleton package's `exports` field.
2. THE App SHALL contain zero relative imports into `/skeleton`, zero deep imports such as `@inob/core/src/...`, and zero copies of Skeleton source code.
3. WHEN `npm run check:boundaries` runs, THE Boundary_Check SHALL report zero violations for `/project-1`.
4. THE App source SHALL import at least one export from each of `@inob/core`, `@inob/runtime`, `@inob/runtime/ui`, `@inob/adapters/render`, `@inob/adapters/decider`, `@inob/adapters/stt`, `@inob/adapters/tts`, and `@inob/proxy/client`, and THE App `vite.config.ts` SHALL import `inobAssets` from `@inob/adapters/vite` (the only App file that imports that subpath, Skeleton Req 2.12).
5. THE App SHALL use `@inob/scan` through its `scan` and `validate:assets` scripts and through the scan API in the Content_Suite.
6. THE App README SHALL contain the module usage matrix of Introduction section 14 with one sentence per Skeleton module, including the modules the App does not use and the note that project-2 covers them.
7. THE App SHALL use the Skeleton APIs listed in Introduction section 12 for every former Skeleton_Gap and SHALL contain zero code that re-implements a Skeleton capability.

### Requirement 4: Object folder and objects index

**User Story:** As an object author, I want Dr. Bonez to be one standard object folder, so that the skeleton tools validate and load it like any other object.

#### Acceptance Criteria

1. THE App SHALL contain exactly one Object_Folder, `project-1/objects/dr-bonez/`, holding `object.yaml`, `persona.md`, `model.glb`, `sounds/` with the 7 files named in the Dr_Bonez_Yaml `sounds` map, and a generated `manifest.json`.
2. THE App SHALL contain the generated file `project-1/objects/objects-index.json` listing Dr_Bonez with tags `teacher` and `anatomy`.
3. WHEN `npm run validate:assets` runs, THE Asset_Validator SHALL report zero errors and zero warnings for the Dr_Bonez Object_Folder.
4. THE Dr_Bonez Object_Folder SHALL contain zero files larger than 25 MB.
5. THE repository `ASSETS-LICENSE.md` SHALL contain one row for `model.glb` (or one row per source asset combined into the Real_Model) and one row per sound file, each with path, source URL, author, license, and changes made.
6. THE Manifest of Dr_Bonez SHALL be written only by the Scanner and SHALL be regenerated with `npm run scan` after every model change.

### Requirement 5: Organ Parts and the Real_Model

**User Story:** As a learner, I want every organ to be its own clickable piece, so that I can explore organs one at a time.

#### Acceptance Criteria

1. THE Real_Model SHALL contain one named mesh per Organ_Part with the exact names `heart`, `lungs_left`, `lungs_right`, `liver`, `stomach`, `brain`, `kidneys_left`, `kidneys_right`, and `intestines`.
2. THE Real_Model SHALL name the skeleton body mesh `skeleton_body` and SHALL contain a jaw morph target named `aa`, so that the Scanner lists `aa` in the Manifest `mouth` field (Skeleton Req 13.7).
3. THE Real_Model SHALL place each Organ_Part at its anatomical position inside the body and SHALL set each Organ_Part's origin at the center of that mesh, so that detach and attach move the organ as one piece.
4. THE Real_Model SHALL attach each Organ_Part to the chest or spine bone, so that Organ_Parts move with the body during clip Actions.
5. THE Real_Model SHALL keep each Organ_Part at or below 5,000 triangles and the whole model at or below 60,000 triangles.
6. THE Real_Model SHALL show the organs in a stylized cartoon style with friendly colors and zero blood or gore.
7. THE Real_Model SHALL use only assets licensed CC0 or made by the user, and every source asset SHALL be listed in `ASSETS-LICENSE.md`.
8. WHEN the Real_Model replaces the Placeholder_Model, THE builder SHALL change only `model.glb`, the `alias` values in the Dr_Bonez_Yaml, and the generated `manifest.json`.

### Requirement 6: Placeholder model generator

**User Story:** As a builder, I want a placeholder model made from code, so that the whole app works before the Blender assets are ready.

#### Acceptance Criteria

1. WHEN `npm run make:placeholder --workspace project-1` runs, THE Placeholder_Generator SHALL write `project-1/objects/dr-bonez/model.glb` using `@gltf-transform/core` in Node with zero browser APIs.
2. THE Placeholder_Model SHALL contain the 9 Organ_Part meshes with the exact names of Requirement 5.1, built from primitive shapes (spheres, capsules, or rounded boxes) in distinct cartoon colors.
3. THE Placeholder_Model SHALL contain a stick-figure skeleton built from primitive shapes in one mesh named `skeleton_body`, and a jaw mesh named `jaw` with one morph target named `aa`.
4. THE Placeholder_Model SHALL contain zero animation clips, so that the Scanner lists the Procedural_Actions `lunge`, `shake`, `hop`, `spin`, `squash`, and `idle-bob`.
5. THE Placeholder_Generator SHALL write identical bytes for identical runs (no timestamps, no random values).
6. THE Placeholder_Model SHALL be at most 2 MB.
7. THE Placeholder_Model SHALL be listed in `ASSETS-LICENSE.md` as original work under the repository's MIT license.

### Requirement 7: Dr_Bonez_Yaml and Persona_File content

**User Story:** As a builder, I want the full object.yaml and persona written in this spec, so that I can create them without guessing.

#### Acceptance Criteria

1. THE Dr_Bonez_Yaml SHALL match the target content of Introduction section 9 in every field, handler entry, guard, reply, bark, and sound, except for brain `model` values confirmed at build time and `alias` values updated for the Real_Model.
2. THE Persona_File SHALL match the target content of Introduction section 10.
3. THE Dr_Bonez_Yaml SHALL use only fields accepted by the current Skeleton Schema and SHALL contain zero `claim`, `after_ms`, `fanout`, `by_state`, or `emit` fields (Introduction section 9).
4. THE Dr_Bonez_Yaml SHALL store Key_Names only (`GEMINI_KEY_1`, `NVIDIA_KEY_1`) and zero key values.
5. THE Dr_Bonez_Yaml SHALL list Gemini as the first Brain_Entry and an NVIDIA free model as the second Brain_Entry (Skeleton Req 65.1).
6. THE Dr_Bonez_Yaml SHALL define, for every Organ_Group other than `bones`, one Fact_Bark with at least 2 lines and one Tier 1 reply with `when: { intent: ask_organ, organ: <group> }` with at least 2 lines.
7. THE Dr_Bonez_Yaml SHALL define at least 14 Question_Ids, at least 1 per Organ_Group other than `bones`, each with a one-line bark and exactly one `quiz_ask` handler entry that sets `quiz_expect` to that question's Organ_Group.
8. THE Dr_Bonez_Yaml SHALL keep every bark line at or below 120 characters and every reply line at or below 160 characters.
9. THE Dr_Bonez_Yaml SHALL define a `{ default: true }` reply and a `barks.idle` entry, so that the Skeleton fallback chain always has a line (Skeleton Req 30.3).
10. THE Dr_Bonez_Yaml SHALL name zero State_Vars after an Organ_Part, Organ_Group, or Question_Id, so that bare words in guards resolve to string literals (Skeleton Req 20.3).
11. THE Dr_Bonez_Yaml `ai.parts` list SHALL equal the list literal inside the `organ_detach` guard and the set of values removed by `body_reset`.

### Requirement 8: Content accuracy and review

**User Story:** As a parent or teacher, I want every fact to be correct and age-appropriate, so that children learn true things.

#### Acceptance Criteria

1. THE Content_Review SHALL list every fact line, reply line, and quiz question of the Dr_Bonez_Yaml with at least one reputable source link (for example a national health service, a university, or a children's health site run by a hospital).
2. THE Content_Review SHALL record the reviewer's name, the review date, and a pass mark for each line, and SHALL be completed before the hackathon deadline.
3. THE Dr_Bonez_Yaml SHALL use words a 10-year-old can read, with sentences of at most 20 words.
4. THE Dr_Bonez_Yaml SHALL give each quiz question exactly one correct Organ_Group, so that no other listed organ is also a fair answer.
5. THE Dr_Bonez_Yaml SHALL contain zero medical advice, zero frightening descriptions, and zero gore.
6. WHEN a fact line or quiz question changes, THE builder SHALL update the matching Content_Review row in the same commit.

### Requirement 9: Scene setup and startup

**User Story:** As a user, I want the classroom to load quickly and show progress, so that I know the app is working.

#### Acceptance Criteria

1. WHEN the App page loads, THE Scene_Setup SHALL import `@inob/runtime/ui` and `@inob/runtime/theme.css`, create the Runtime with `createRuntime`, and pass `streamLlm` from `@inob/proxy/client` as the LLM transport.
2. THE Scene_Setup SHALL read the Proxy URL from `import.meta.env.VITE_INOB_PUBLIC_PROXY_URL`, with `/api` as the default in development.
3. WHEN the Runtime is ready, THE Scene_Setup SHALL call `loadObjectsByTag` with the URL of `objects/objects-index.json`, tags `["teacher", "anatomy"]`, and `limit: 1`.
4. WHILE Dr_Bonez is loading, THE Scene_Setup SHALL show `<inob-loading>` with progress for the model, the sounds, and the Local_Decider model.
5. WHEN the model and sounds have loaded, THE Scene_Setup SHALL close the Loading_Screen, enable the Organ_List, the Organ_Tray, the Xray_Button, the Quiz_Panel, and the chat box, and Dr_Bonez SHALL receive Event `start`.
6. IF Dr_Bonez fails to load, THEN THE Scene_Setup SHALL show the failed item and a retry button through `<inob-loading>` and SHALL keep the page responsive.
7. THE Scene_Setup SHALL build the Organ_List from the Organ_Parts (Dr_Bonez_Yaml `ai.parts` intersected with Manifest Parts) and SHALL keep zero other hardcoded organ lists except Display_Labels.
8. IF an Organ_Part in `ai.parts` has no Display_Label, THEN THE Scene_Setup SHALL use the Part name with underscores replaced by spaces and SHALL log a console warning.
9. WHERE the URL contains the Seed_Param, THE Scene_Setup SHALL pass that integer to the Quiz_Controller as its seed; otherwise THE Scene_Setup SHALL use a seed from the current time.
10. WHEN Dr_Bonez has loaded, THE Scene_Setup SHALL check through the public Render_Adapter interface that the Dr_Bonez Render_Adapter provides `detach`, `attach`, `isDetached`, `movePart`, and `setPartOpacity` (Skeleton Req 40.8, 40.11, 42.6), pass the checked Part_Capable_Adapter to the Organ_Controller, Highlight_Manager, and Xray_View, and IF a method is missing, THEN show a load failure naming the missing method through `<inob-loading>`.

### Requirement 10: Classroom layout

**User Story:** As a user, I want a clear screen layout, so that I can find the teacher, the organs, the quiz, and the chat at once.

#### Acceptance Criteria

1. THE Classroom_View SHALL place `<inob-stage>` with Dr_Bonez in the center, the Quiz_Panel as a chalkboard above or beside the stage, the Organ_List and Organ_Tray in a side panel, and `<inob-chat>` plus `<inob-subtitle>` below the stage.
2. THE Classroom_View SHALL place `<inob-settings>` and `<inob-source-badge>` in a top bar together with the Xray_Button.
3. WHILE the viewport is at least 1024 pixels wide, THE Classroom_View SHALL show all panels without scrolling at 1366×768.
4. WHILE the viewport is narrower than 1024 pixels, THE Classroom_View SHALL stack the panels in one column in the order stage, subtitle, chat, Quiz_Panel, Organ_List, Organ_Tray.
5. THE Classroom_View SHALL work with touch input on a tablet of at least 768 pixels width.
6. WHILE AI mode is not `off`, THE Classroom_View SHALL show the one-line notice "Questions you type or say are sent to an AI service. Don't share personal information." next to the chat box.

### Requirement 11: Organ selection by pointer

**User Story:** As a learner, I want to click an organ and hear a fact right away, so that I can explore without typing.

#### Acceptance Criteria

1. WHEN the user presses and releases the pointer on the Stage with less than 12 pixels of movement, THE Organ_Controller SHALL call `pick(x, y)` on the Dr_Bonez Render_Adapter with the press position.
2. WHEN `pick` returns a Part and `awaiting` is false, THE Organ_Controller SHALL publish App_Event `organ_select` with payload `{ part, organ: organOf(part), via: "pointer" }` to Dr_Bonez.
3. WHEN `pick` returns a Part and `awaiting` is true, THE Organ_Controller SHALL publish App_Event `quiz_answer` with payload `{ organ: organOf(part), via: "pointer" }` when the Part is an Organ_Part, and SHALL publish nothing when the Part is a Bone_Part.
4. WHEN `pick` returns null, THE Organ_Controller SHALL publish no App_Event.
5. WHEN the Rules_Engine processes `organ_select` with an `organ` other than `bones`, THE Rules_Engine SHALL set `selected` to that Organ_Group and play Action `Point` and the matching Fact_Bark.
6. WHEN the Rules_Engine processes `organ_select` with `organ: bones`, THE Rules_Engine SHALL set `selected` to `bones` and play Action `Oops`, sound `rattle`, and bark `tickle`.
7. WHEN the user clicks an Organ_Part, THE App SHALL show the Fact_Bark line in `<inob-subtitle>` within 100 ms of the pointer release at the 95th percentile on the Reference_Laptop.
8. WHEN the same Organ_Group is selected twice in a row, THE Runtime SHALL pick a different Fact_Bark line than the previous one (Skeleton Req 9.7).

### Requirement 12: Organ keyboard navigation

**User Story:** As a keyboard or screen reader user, I want to reach every organ without a mouse, so that I can use the whole app.

#### Acceptance Criteria

1. THE Organ_List SHALL show one button per Organ_Part with its Display_Label as the accessible name, in the order of `ai.parts`.
2. THE Organ_List SHALL use one tab stop with roving focus, where Arrow Up and Arrow Down move focus between items and Home and End move to the first and last item.
3. WHEN an Organ_List item receives focus, THE Highlight_Manager SHALL highlight that Organ_Part as a focus preview without publishing an App_Event.
4. WHEN the user presses Enter or Space on an Organ_List item while `awaiting` is false, THE Organ_Controller SHALL publish `organ_select` with `via: "keyboard"`.
5. WHEN the user presses Enter or Space on an Organ_List item while `awaiting` is true, THE Organ_Controller SHALL publish `quiz_answer` with that item's Organ_Group and `via: "keyboard"`.
6. WHEN the user presses the D key on a focused Organ_List item, THE Organ_Controller SHALL publish `organ_detach` when the Organ_Part is attached and `organ_attach` when the Organ_Part is in `detached`.
7. WHEN the user presses Escape while focus is in the Organ_List or on the Stage, THE Organ_Controller SHALL publish `organ_clear`.
8. THE Organ_List SHALL mark each item with `aria-pressed="true"` when its Organ_Group equals `selected`, and SHALL show the text "(on the table)" in the accessible name when the Organ_Part is in `detached`.
9. THE Organ_Controller SHALL react to the D key and Escape only while focus is inside the Organ_List or on the Stage, so that typing in the chat box never triggers organ shortcuts.

### Requirement 13: Highlighting

**User Story:** As a learner, I want the organ being discussed to glow, so that I can connect the words to the body part.

#### Acceptance Criteria

1. WHEN the `selected` State_Var changes to an Organ_Group, THE Highlight_Manager SHALL turn off every Organ_Part highlight and then highlight every Organ_Part of that Organ_Group (both lungs for `lungs`, both kidneys for `kidneys`).
2. WHEN the `selected` State_Var changes to `none` or `bones`, THE Highlight_Manager SHALL turn off every Organ_Part highlight.
3. WHEN a quiz answer is graded wrong, THE Highlight_Manager SHALL highlight every Organ_Part of the `quiz_expect` Organ_Group for 3000 ms and then restore the highlight of `selected`.
4. WHEN a valid AI `[part:<name>]` Tag is applied, THE Runtime SHALL highlight that Organ_Part through the Slow_Lane (Skeleton Req 37), and THE Highlight_Manager SHALL clear that highlight at the next change of `selected`.
5. THE Highlight_Manager SHALL change highlights only through the public Render_Adapter `highlight(part, on)` method.

### Requirement 14: Detach and attach by drag

**User Story:** As a learner, I want to pull an organ out of the body and put it back, so that I can see where each organ sits.

#### Acceptance Criteria

1. WHEN the user presses the pointer on an Organ_Part and moves at least 12 pixels, THE Organ_Controller SHALL start a drag and show a ghost label with the Display_Label that follows the pointer.
2. WHEN a drag of an attached Organ_Part ends at least 80 pixels from its start point, THE Organ_Controller SHALL publish `organ_detach` with payload `{ part, via: "pointer" }`.
3. WHEN a drag of a detached Organ_Part ends at least 80 pixels from its start point, THE Organ_Controller SHALL publish `organ_attach` with payload `{ part, via: "pointer" }`.
4. WHEN a drag ends less than 80 pixels from its start point, THE Organ_Controller SHALL cancel the drag, remove the ghost label, and publish no App_Event.
5. WHEN the user presses Escape during a drag, THE Organ_Controller SHALL cancel the drag and publish no App_Event.
6. WHEN the Rules_Engine processes `organ_detach` for an Organ_Part that is not in `detached`, THE Rules_Engine SHALL add the Part to `detached`, increase `detached_count` by 1, set `had_detached` to true, and play Action `Oops`, sound `detach`, and bark `detach`.
7. WHEN the Rules_Engine processes `organ_detach` for a Part that is already in `detached` or is not an Organ_Part, THE Rules_Engine SHALL leave the state unchanged and produce no Reaction.
8. WHEN the Rules_Engine processes `organ_attach` for a Part in `detached`, THE Rules_Engine SHALL remove the Part from `detached`, decrease `detached_count` by 1, and play Action `Nod`, sound `attach`, and bark `attach`.
9. WHEN the `detached` State_Var changes, THE Organ_Controller SHALL call `detach(part, { slot })` for each newly added Organ_Part and `attach(part)` for each removed Organ_Part, where `slot` is the Part's position in the Organ_Tray.
10. THE Organ_Controller SHALL treat the `detached` State_Var as the only source of truth for detach state and SHALL hold zero separate detach flags.

### Requirement 15: Organ tray, reset, and detach guards

**User Story:** As a learner, I want an organ table where taken-out organs wait, so that I can put them back one by one or all at once.

#### Acceptance Criteria

1. THE Organ_Tray SHALL list every Organ_Part in `detached` with its Display_Label and a "Put back" button, in the order the Parts were detached.
2. WHEN the user activates a "Put back" button, THE Organ_Tray SHALL publish `organ_attach` with that Part and `via: "button"`.
3. WHILE `detached_count` is greater than 0, THE Organ_Tray SHALL show an enabled "Put all back" button; WHILE `detached_count` is 0, THE Organ_Tray SHALL show the text "All organs are inside Dr. Bonez." and a disabled "Put all back" button.
4. WHEN the user activates "Put all back", THE Organ_Tray SHALL publish `body_reset`.
5. WHEN the Rules_Engine processes `body_reset` while `detached_count` is greater than 0, THE Rules_Engine SHALL remove every Organ_Part from `detached`, set `detached_count` to 0, and play sound `attach`.
6. WHEN `detached_count` becomes 9, THE Rules_Engine SHALL play Action `Oops` and bark `empty` once (edge-triggered guard).
7. WHEN `detached_count` becomes 0 after at least one detach, THE Rules_Engine SHALL play Action `Cheer` and bark `all_back` once and set `had_detached` to false.
8. THE Rules_Engine SHALL keep `detached` a subset of the Organ_Parts and SHALL keep `detached_count` equal to the size of `detached` after every Event (invariant, tested in Requirement 37).

### Requirement 16: X-ray view

**User Story:** As a learner, I want an x-ray look, so that the organs stand out inside the skeleton.

#### Acceptance Criteria

1. THE Xray_Button SHALL be a toggle button with accessible name "X-ray" and `aria-pressed` equal to the `xray` State_Var.
2. WHEN the user activates the Xray_Button, THE App SHALL publish `xray_toggle`.
3. WHEN the Rules_Engine processes `xray_toggle`, THE Rules_Engine SHALL flip `xray` and play sound `xray` and bark `xray_on` when `xray` becomes true, or bark `xray_off` when `xray` becomes false.
4. WHEN the Rules_Engine processes `xray_set` with payload `{ on }`, THE Rules_Engine SHALL set `xray` to `on` and play sound `xray`.
5. WHILE `xray` is true, THE Xray_View SHALL call `setPartOpacity(part, 0.3)` for every Bone_Part (in the Placeholder_Model, the single mesh `skeleton_body`) and keep every Organ_Part at opacity 1 within one animation frame of the state change, and SHALL restore Bone_Part opacity to 1 when `xray` becomes false (Skeleton Req 40.11).
6. WHILE `xray` is true, THE App SHALL keep text contrast of every panel at or above 4.5:1, because only Stage parts change opacity.

### Requirement 17: Asking questions by text

**User Story:** As a judge without a microphone, I want to type questions, so that I can use every feature.

#### Acceptance Criteria

1. THE App SHALL show `<inob-chat>` with Dr_Bonez as the only target, a placeholder text "Ask Dr. Bonez about any organ…", and the mic button.
2. WHEN the user sends text, THE Runtime SHALL send Event `text` to Dr_Bonez, run the Decider for the `intent` and `organ` questions, and run the Rules_Engine and Reply_Selector in one Fast_Lane pass (Skeleton Req 29.6).
3. WHEN the text "what does the heart do?" is sent with AI mode `off` and the Keyword_Decider active, THE Runtime SHALL reply with a line from the `ask_organ` + `heart` Tier 1 reply and play Action `Point`.
4. WHILE `awaiting` is false, WHEN the `intent` Decision is `ask_organ` and the `organ` Decision is an Organ_Group other than `none`, both with Confidence at least `ai.min_confidence`, THE Command_Router SHALL publish `organ_focus` with that Organ_Group, and THE Rules_Engine SHALL set `selected` to that Organ_Group with zero Reactions, so that the organ glows while the Tier 1 reply speaks.
5. WHEN no Tier 1 reply matches and AI mode is `fallback` or `always`, THE Runtime SHALL start a Tier 3 request (Requirement 19).
6. WHEN no Tier 1 reply matches and AI mode is `off`, THE Runtime SHALL reply with a line from the `{ default: true }` reply.
7. THE App SHALL answer every `text` Event with a spoken or displayed reply in every combination of AI mode, network state, and Proxy state (Skeleton Req 30.6).

### Requirement 18: Asking questions by voice

**User Story:** As a learner, I want to ask out loud, so that talking to Dr. Bonez feels natural.

#### Acceptance Criteria

1. THE App SHALL keep the microphone off until the user activates the `<inob-chat>` mic button (Skeleton Req 45.7, 62.1).
2. WHEN the user activates the mic button, THE Runtime SHALL start the Web Speech STT_Adapter and Silero VAD from `@inob/adapters/stt` and show the listening state and live partial transcript in the chat input.
3. WHEN the VAD reports `speechEnd`, THE Runtime SHALL send Event `voice` with the final transcript within 300 ms (Skeleton Req 45.4).
4. WHEN the VAD reports `speechStart` while Dr_Bonez is speaking, THE Runtime SHALL stop Dr_Bonez's speech within 150 ms (barge-in, Skeleton Req 37.5).
5. WHILE the microphone is active, THE App SHALL show a visible "Mic on" indicator and a button to turn the microphone off (Skeleton Req 62.2).
6. IF the browser lacks speech recognition support, THEN THE App SHALL disable the mic button and show "Voice input is not supported in this browser. Type instead." (Skeleton Req 45.6).
7. IF the user denies microphone permission, THEN THE App SHALL show "Microphone blocked. You can still type your question." and keep the chat box usable.
8. THE App SHALL treat a `voice` Event exactly like a `text` Event for replies, commands, and quiz answers.

### Requirement 19: AI answers that point at organs

**User Story:** As a learner, I want Dr. Bonez to answer any anatomy question and show me the organ, so that I learn beyond the built-in facts.

#### Acceptance Criteria

1. WHEN a Tier 3 request starts for Dr_Bonez, THE Slow_Lane SHALL send the Prompt_Builder messages with the Persona_File text, the Menu (actions `Idle`, `Point`, `Nod`, `Think`, `Cheer`, `Wave`, `Oops`; the 9 Organ_Parts; events `answer_correct`, `answer_wrong`), and the state summary through the Proxy_Client.
2. WHEN the AI stream contains `[action:Point][part:kidneys_left]` before a sentence, THE Runtime SHALL play `Point` and highlight `kidneys_left` when that sentence starts to play.
3. IF the AI stream contains an Action, Part, or event name outside the Menu, THEN THE Response_Validator SHALL replace an invalid Action with `Idle` and drop an invalid Part or event, and speech SHALL continue (Skeleton Req 33).
4. WHEN the first sentence of a Tier 3 reply is complete, THE Runtime SHALL start speaking that sentence while the rest of the reply streams.
5. IF no valid text or Tag arrives within 2500 ms, THEN THE Runtime SHALL cancel the request and speak the Skeleton fallback line (Skeleton Req 30.1, 30.3).
6. WHEN a Tier 3 reply plays, THE `<inob-source-badge>` SHALL show "AI" and the provider name from the stream `meta` event.
7. WHEN the user sends a new `text` or `voice` Event during a Tier 3 reply, THE Runtime SHALL abort the running request and stop its queued speech (Skeleton Req 37.4).
8. THE App SHALL keep the last 4 conversation turns as AI history (`ai.history: 4`).

### Requirement 20: Command routing from Decisions

**User Story:** As a learner, I want to say "start the quiz" or "x-ray on", so that I can control the class by voice.

#### Acceptance Criteria

1. THE Command_Router SHALL subscribe to the Event_Bus `decision` channel for Dr_Bonez and SHALL act only on Decisions for `text` and `voice` Events.
2. WHEN the `intent` Decision is `start_quiz` with Confidence at least `ai.min_confidence` and `quiz_active` is false, THE Command_Router SHALL publish `quiz_start` with `via: "chat"`.
3. WHEN the `intent` Decision is `stop_quiz` with Confidence at least `ai.min_confidence` and `quiz_active` is true, THE Command_Router SHALL publish `quiz_stop` with `via: "chat"`.
4. WHEN the `intent` Decision is `xray_on` or `xray_off` with Confidence at least `ai.min_confidence`, THE Command_Router SHALL publish `xray_set` with `on: true` or `on: false`.
5. WHILE `awaiting` is true, WHEN the `organ` Decision is an Organ_Group other than `bones` and `none` with Confidence at least `ai.min_confidence` and the `intent` Decision is not `stop_quiz`, THE Command_Router SHALL publish `quiz_answer` with that Organ_Group and `via: "chat"`.
6. WHILE `awaiting` is true, WHEN the input is not published as `quiz_answer` and the `intent` Decision is `other`, `ask_organ`, or below `ai.min_confidence`, THE Command_Router SHALL publish `quiz_unclear`.
7. THE Command_Router SHALL publish at most one command Event and at most one quiz Event per input Event.
8. THE Command_Router SHALL read `ai.min_confidence` from the loaded Object_Config and SHALL hold zero hardcoded thresholds.

### Requirement 21: Quiz round flow

**User Story:** As a learner, I want a short quiz with a clear start and end, so that I can test myself in about a minute.

#### Acceptance Criteria

1. THE Quiz_Panel SHALL show a "Start quiz" button while `quiz_active` is false and a "Stop quiz" button and a "Next" button while `quiz_active` is true.
2. WHEN the user activates "Start quiz", THE Quiz_Panel SHALL publish `quiz_start` with `via: "button"`.
3. WHEN the Rules_Engine processes `quiz_start` while `quiz_active` is false, THE Rules_Engine SHALL set `quiz_active` to true, set `awaiting` and `ai_may_grade` to false, set `quiz_expect` to `none`, and set `asked`, `score`, and `streak` to 0.
4. WHEN `quiz_active` changes from false to true, THE Quiz_Controller SHALL choose 5 distinct Question_Ids from the Question_Bank with the seeded random generator of `@inob/core` and SHALL publish `quiz_ask` for the first one 2500 ms later.
5. WHEN the Rules_Engine processes `quiz_ask` with a Question_Id while `quiz_active` is true, `awaiting` is false, and `asked` is less than 5, THE Rules_Engine SHALL set `quiz_expect` to that question's Organ_Group, set `awaiting` to true, set `ai_may_grade` to false, increase `asked` by 1, and play Action `Think` and the question's bark.
6. WHEN `awaiting` changes from true to false while `quiz_active` stays true, THE Quiz_Controller SHALL publish the next `quiz_ask` 3500 ms later when `score` increased, and 6000 ms later when `score` did not increase.
7. WHEN the user activates "Next" while `awaiting` is false and a next Question_Id remains, THE Quiz_Controller SHALL cancel the pending delay and publish the next `quiz_ask` at once.
8. WHEN `quiz_active`, `asked` equals 5, and `awaiting` is false all hold after an Event, THE Rules_Engine SHALL set `quiz_active` to false, play Action `Cheer` and sound `bell`, and start `ask_ai` with the round-end prompt and its fallback lines (edge-triggered guard).
9. WHEN the user activates "Stop quiz", THE Quiz_Panel SHALL publish `quiz_stop` with `via: "button"`, and THE Rules_Engine SHALL set `quiz_active`, `awaiting`, and `ai_may_grade` to false and `quiz_expect` to `none`.
10. WHEN `quiz_active` becomes false, THE Quiz_Controller SHALL cancel every pending `quiz_ask`.
11. THE Quiz_Controller SHALL read the Question_Bank from the loaded Object_Config (bark names matching `^q\d{2}$` that also appear in a `quiz_ask` guard) and SHALL hold zero hardcoded Question_Ids.
12. THE Quiz_Controller SHALL produce the same question order for the same seed and Question_Bank (determinism).

### Requirement 22: Quiz grading rules

**User Story:** As a learner, I want fair, consistent grading, so that my score means something.

#### Acceptance Criteria

1. WHEN the Rules_Engine processes `quiz_answer` while `awaiting` is true and `organ` equals `quiz_expect`, THE Rules_Engine SHALL increase `score` and `streak` by 1, set `awaiting` and `ai_may_grade` to false, and play Action `Cheer`, sound `correct`, and bark `correct`.
2. WHEN the Rules_Engine processes `quiz_answer` while `awaiting` is true and `organ` differs from `quiz_expect`, THE Rules_Engine SHALL set `streak` to 0, set `awaiting` and `ai_may_grade` to false, play Action `Oops` and sound `wrong`, and start `ask_ai` with the wrong-answer prompt and its fallback lines.
3. WHEN the Rules_Engine processes `quiz_answer` while `awaiting` is false, THE Rules_Engine SHALL leave the state unchanged and produce no Reaction.
4. THE Rules_Engine SHALL grade each asked question at most once, so that `score` is at most `asked` after every Event.
5. THE Rules_Engine SHALL keep `score` within 0 to 5, `asked` within 0 to 5, and `streak` and `best_streak` within 0 to 99 after every Event (clamping, Skeleton Req 21).
6. WHEN `streak` becomes greater than `best_streak`, THE Rules_Engine SHALL increase `best_streak` by 1 in the same Event (`repeat: true` guard), so that `best_streak` is at least `streak` after every Event.
7. WHEN `streak` becomes 3, THE Rules_Engine SHALL play bark `streak` once (edge-triggered guard).
8. THE Rules_Engine SHALL leave `score` unchanged on a wrong answer, so that `score` never decreases during a Round.

### Requirement 23: Quiz answers by speech and AI grading

**User Story:** As a learner, I want to answer by saying the organ, and I want an unclear answer to get a fair hearing, so that I am not marked wrong for saying it my own way.

#### Acceptance Criteria

1. WHEN the user types or says a recognized organ name while `awaiting` is true, THE Command_Router SHALL publish `quiz_answer` (Requirement 20.5), and THE Rules_Engine SHALL grade it as in Requirement 22.
2. WHEN the Rules_Engine processes `quiz_unclear` while `awaiting` is true, THE Rules_Engine SHALL set `ai_may_grade` to true.
3. WHILE `awaiting` and `ai_may_grade` are true, WHEN a valid AI Tag `[event:answer_correct]` arrives, THE Rules_Engine SHALL increase `score` and `streak` by 1, set `awaiting` and `ai_may_grade` to false, and play Action `Cheer` and sound `correct`.
4. WHILE `awaiting` and `ai_may_grade` are true, WHEN a valid AI Tag `[event:answer_wrong]` arrives, THE Rules_Engine SHALL set `streak` to 0, set `awaiting` and `ai_may_grade` to false, and play Action `Oops` and sound `wrong`.
5. IF an `answer_correct` or `answer_wrong` Event arrives while `awaiting` or `ai_may_grade` is false, THEN THE Rules_Engine SHALL leave the state unchanged and produce no Reaction.
6. THE Rules_Engine SHALL change quiz state from AI output only through the `answer_correct` and `answer_wrong` events listed in `ai.events` (Skeleton Req 61.1).
7. WHILE AI mode is `off`, WHEN an unclear answer arrives, THE Runtime SHALL reply with the `{ default: true }` reply, and the question SHALL stay open.
8. WHEN the Command_Router turns a `text` or `voice` Event into `quiz_answer`, THE Command_Router SHALL return `"handled"` from its Reply_Hook registered with `runtime.onBeforeReply`, so that the Reply_Selector and Tier 3 are skipped for that Event and only the grading feedback is spoken (Skeleton Req 29.10–29.13).

### Requirement 24: Quiz panel (chalkboard)

**User Story:** As a learner, I want to see the question and my score, so that I can follow the quiz even with sound off.

#### Acceptance Criteria

1. WHILE `awaiting` is true, THE Quiz_Panel SHALL show the current question text, read from the question's bark in the loaded Object_Config.
2. WHILE `quiz_active` is true, THE Quiz_Panel SHALL show "Question N of 5" with N equal to `asked`, the `score`, the `streak`, and the `best_streak`.
3. WHILE `awaiting` is true, THE Quiz_Panel SHALL show the hint "Click the organ, press Enter on it in the organ list, or say its name."
4. WHEN `awaiting` changes from true to false while `quiz_active` was true, THE Quiz_Panel SHALL show "Correct!" with a check icon when `score` increased, or "Not quite. It was the <Display_Label of quiz_expect>." with a cross icon when `score` did not increase.
5. WHEN a Round ends, THE Quiz_Panel SHALL show "Round over: <score> out of 5" and the best streak until the next `quiz_start`.
6. THE Quiz_Panel SHALL announce feedback and the round result through an ARIA live region with `aria-live="polite"`.
7. THE Quiz_Panel SHALL show correct and wrong feedback with text and an icon, never with color alone.
8. THE Quiz_Panel SHALL derive every value it shows from the Dr_Bonez state received on the Event_Bus `state` channel and SHALL hold zero separate score or streak counters.

### Requirement 25: Voice output and lip sync

**User Story:** As a learner, I want Dr. Bonez to speak with a fitting voice and a moving jaw, so that he feels like a real teacher.

#### Acceptance Criteria

1. THE Runtime SHALL build the Dr_Bonez Voice_Chain from the Dr_Bonez_Yaml: Kokoro with voice `bm_george` when the user enabled Kokoro in Settings, then Web Speech with Voice_Preset `old`, language `en-US`, pitch 0.7, and rate 0.9.
2. WHILE Kokoro is not enabled in Settings, THE Runtime SHALL download zero Kokoro model files (Skeleton Req 48.2).
3. THE Runtime SHALL send only Speech_Text to every TTS_Adapter, so that zero `*`, `#`, `[`, `]`, or backtick characters and zero Tags are spoken.
4. WHEN a Tier 1 reply or bark is chosen, THE Runtime SHALL start Web Speech playback within 300 ms of the input Event at the 95th percentile on the Reference_Laptop (Skeleton Req 89.4).
5. THE Runtime SHALL play the sentences of one reply in order with no gap longer than 300 ms when the next sentence audio is ready.
6. WHILE Dr_Bonez speaks, THE Lip_Sync SHALL drive the `aa` morph target of the jaw through the GLB_Renderer `setMouth` (volume-based for Kokoro, boundary-based for Web Speech) and SHALL return the mouth weight to 0 within 150 ms after speech ends (Skeleton Req 13.7, 42.7).
7. WHILE voice is off in Settings, THE Runtime SHALL skip all TTS calls and show replies as Display_Text only.
8. IF every TTS_Adapter fails for a sentence, THEN THE Runtime SHALL show the sentence as Display_Text and continue with the next sentence (Skeleton Req 46.4).

### Requirement 26: Subtitles and captions

**User Story:** As a learner with sound off or with hearing loss, I want to read every line, so that I miss nothing.

#### Acceptance Criteria

1. THE App SHALL show `<inob-subtitle>` with the speaker name "Dr. Bonez" and the current Display_Text.
2. THE Subtitle_View SHALL reveal each sentence when its speech starts, and WHILE voice is off SHALL show each sentence for 1500 ms plus 50 ms per character (Skeleton Req 75.2, 75.3).
3. THE Subtitle_View SHALL render Display_Text as text nodes only, so that AI output cannot inject HTML.
4. THE Subtitle_View SHALL use an ARIA live region with `aria-live="polite"`.
5. WHILE captions are off in Settings, THE Subtitle_View SHALL hide the visual subtitle text and keep the ARIA live region (Skeleton Req 75.6).

### Requirement 27: Settings

**User Story:** As a user, I want to control AI, voice, and motion, so that the app fits my device and my classroom.

#### Acceptance Criteria

1. THE App SHALL show `<inob-settings>` with the Skeleton controls: AI mode override (`auto`, `off`, `fallback`, `always`), voice on/off, voice provider order, Kokoro enable with the about 100 MB download confirmation, Web Speech voice choice, mic on/off, debug overlay, and reduced motion.
2. WHEN the user changes a setting, THE Runtime SHALL apply the change to Dr_Bonez within 100 ms (Skeleton Req 76.2).
3. THE Settings_Panel SHALL store settings under the `localStorage` key `inob.settings.v1` and restore them on page load (Skeleton Req 76.3).
4. WHILE the AI mode override is `auto`, THE Runtime SHALL use `ai.mode: fallback` from the Dr_Bonez_Yaml.
5. WHEN the user sets AI mode to `off`, THE `<inob-source-badge>` SHALL show "instant" or "bark" for every following reply and SHALL show zero "AI" badges.
6. THE App SHALL store zero App-specific settings outside the Skeleton settings store.

### Requirement 28: AI off, offline, and quota exhausted

**User Story:** As a judge testing in January 2027 after the free AI quota is used up, I want the app to still teach and quiz, so that I can score it fairly.

#### Acceptance Criteria

1. WHILE AI mode is `off`, THE App SHALL provide every feature of Requirements 11 to 24 except Tier 3 answers and AI grading of unclear quiz answers.
2. WHILE AI mode is `off`, WHEN a wrong quiz answer or a Round end triggers `ask_ai`, THE Runtime SHALL speak a line from that `ask_ai.fallback` list (Skeleton Req 30.4).
3. IF the Proxy is unreachable at page load, THEN THE `<inob-source-badge>` SHALL show "AI offline, using built-in replies" and THE App SHALL stay fully usable with Tier 1 and Tier 2 (Skeleton Req 65.3).
4. IF the Proxy reports `quota_exhausted` or `daily_cap`, THEN THE Runtime SHALL skip Tier 3 for Dr_Bonez for 60 seconds and use the Skeleton fallback order (Skeleton Req 30.5).
5. WHEN `npm run dev:anatomy` runs with no root `.env` file, THE App SHALL load and answer through Tier 1 and Tier 2.
6. THE App SHALL produce a spoken or displayed reply for every `text` and `voice` Event with AI mode `off`, with the Proxy down, and with the quota exhausted.

### Requirement 29: Halloween classroom theme

**User Story:** As a judge, I want a fun, spooky look that still feels like a classroom, so that the app fits Kiroween and stays educational.

#### Acceptance Criteria

1. THE App SHALL use the Skeleton `theme.css` Theme_Tokens and SHALL restyle only by overriding Theme_Token custom properties and by styling its own elements.
2. THE Classroom_View SHALL show a night-purple classroom wall, a chalkboard for the Quiz_Panel, and three candles drawn as inline SVG with a CSS flicker animation.
3. THE App SHALL use only artwork made in the repository or CC0 artwork listed in `ASSETS-LICENSE.md`.
4. THE App SHALL contain zero jump scares, zero flashing content faster than 3 flashes per second, and zero gore.
5. THE App SHALL keep every sound effect peak at or below −3 dBFS and SHALL keep sound effects within 6 dB of each other in loudness.

### Requirement 30: Accessibility

**User Story:** As a learner with a disability, I want to use the app with a keyboard and a screen reader, so that I can learn like everyone else.

#### Acceptance Criteria

1. THE App SHALL meet WCAG 2.1 level AA for color contrast (at least 4.5:1 for text), visible focus outlines, accessible names, and keyboard operation of every control.
2. THE App SHALL offer a single-pointer and keyboard alternative to every drag: the D key in the Organ_List and the "Put back" and "Put all back" buttons in the Organ_Tray.
3. THE App SHALL give every clickable control a target size of at least 24×24 CSS pixels.
4. THE App SHALL set `lang="en"` on the page and SHALL use landmarks (`header`, `main`, `aside`) and one `h1` heading "Dr. Bonez's Anatomy Class".
5. THE App SHALL give the Stage an accessible name "Dr. Bonez, the skeleton teacher" and a text description that names the organs currently on the table.
6. THE App SHALL activate single-key shortcuts only while focus is inside the Organ_List or on the Stage (WCAG 2.1.4).
7. WHEN the E2E_Suite runs an axe-core scan on the loaded page, THE App SHALL show zero violations with impact `serious` or `critical`.

### Requirement 31: Reduced motion

**User Story:** As a user who gets dizzy from motion, I want calm visuals, so that I can use the app comfortably.

#### Acceptance Criteria

1. WHILE `prefers-reduced-motion: reduce` is set or the reduced motion setting is on, THE Classroom_View SHALL stop the candle flicker animation and show static candles.
2. WHILE reduced motion is active, THE Organ_Controller SHALL show the drag ghost label without animation and SHALL call `detach` and `attach` with `instant: true`.
3. WHILE reduced motion is active, THE Runtime SHALL scale Procedural_Action movement to 30 percent (Skeleton Req 44.4).
4. WHILE reduced motion is active, THE App SHALL switch the x-ray look on and off with zero transition time.

### Requirement 32: Child safety and privacy

**User Story:** As a parent, I want the app to be safe for children, so that I can let my child use it alone.

#### Acceptance Criteria

1. THE Persona_File SHALL tell the AI to give zero medical advice, to send personal health questions to a parent, teacher, or doctor, and to ask for zero personal details.
2. THE App SHALL send typed or spoken text off the device only in Tier 3 requests through the Proxy, and SHALL send zero audio off the device.
3. THE App SHALL use zero analytics, zero tracking scripts, and zero cookies, and SHALL store only the Skeleton settings in `localStorage`.
4. THE App `index.html` SHALL set a Content-Security-Policy that allows scripts only from the App origin and allows connections only to the App origin, the Proxy URL, and the model download hosts that the Skeleton documents (Skeleton Req 61.6, Skeleton_Gap G9).
5. THE App README SHALL contain a privacy section that states which inputs leave the device and that the microphone turns on only after a click.
6. THE Dr_Bonez_Yaml SHALL keep `ai.max_tokens` at 120 or less, so that AI replies stay short.

### Requirement 33: Performance budgets

**User Story:** As a user on a school laptop, I want the app to feel instant, so that I stay focused on learning.

#### Acceptance Criteria

1. THE Fast_Lane SHALL apply Dr_Bonez Reactions within 16 ms of Event arrival at the 95th percentile on the Reference_Laptop.
2. WHEN a Tier 3 reply streams from a Flash-Lite class model, THE Runtime SHALL start the first sentence's audio within 1500 ms of the `text` Event or VAD `speechEnd` at the median on the Reference_Laptop with a 20 Mbps connection.
3. THE Stage SHALL render Dr_Bonez at 50 frames per second or more on the Reference_Laptop, with and without x-ray.
4. THE Build SHALL keep the App's initial JavaScript at or below 1.5 MB gzipped, excluding model files and lazily loaded Decider, Kokoro, and VAD chunks.
5. THE Dr_Bonez Object_Folder SHALL total at most 15 MB.
6. WHEN the page loads on the Reference_Laptop with a 20 Mbps connection and an empty cache, THE Loading_Screen SHALL close within 5 seconds.
7. WHEN `npm run bench:perf` runs, THE benchmark report SHALL include a row for the App with the measured values of criteria 1, 2, and 4.

### Requirement 34: Build output

**User Story:** As a builder, I want a static build with every object file included, so that hosting needs no server code.

#### Acceptance Criteria

1. WHEN the App `build` script runs, THE Build SHALL write `project-1/dist/` with `index.html`, hashed JavaScript and CSS assets, `objects/objects-index.json`, and `objects/dr-bonez/` holding `object.yaml`, `persona.md`, `model.glb`, `manifest.json`, and every sound file.
2. THE Vite dev server SHALL serve the Object_Folder files at the same `/objects/...` URLs as the production build.
3. THE Build SHALL load the Local_Decider, Kokoro, Whisper, and VAD code as separate lazily loaded chunks.
4. THE Build SHALL contain zero values of any variable defined in the root `.env` file (Skeleton Req 60.5, 84.9).
5. THE Build SHALL expose to client code only env vars with the prefix `VITE_INOB_PUBLIC_`.
6. IF `npm run validate:assets` reports any error for `/project-1`, THEN THE Amplify build SHALL fail (Skeleton Req 63.4).

### Requirement 35: Hosting and deployment

**User Story:** As a judge, I want a public URL that works until the end of judging, so that I can try the app without installing anything.

#### Acceptance Criteria

1. THE App SHALL be hosted as its own AWS Amplify app built from the repository `amplify.yml` entry with `appRoot: project-1`.
2. THE Amplify app SHALL set `VITE_INOB_PUBLIC_PROXY_URL` to the Hosted_Demo Proxy Function URL.
3. THE Hosted_Demo Proxy SHALL list the App's Amplify origin in `INOB_CORS_ORIGINS`.
4. THE root README SHALL list the App's hosted URL on the line after `<!-- demo:project-1 -->`, so that `npm run check:demo` checks it.
5. THE App SHALL use zero hosting services other than AWS Amplify static hosting and the Skeleton Proxy on AWS Lambda.
6. THE Hosted_Demo of the App SHALL stay free and working until January 29, 2027, including after the AI free quota is used up (Requirement 28).

### Requirement 36: Unit tests

**User Story:** As a builder working in phases, I want named unit tests for every app module, so that each phase gate checks real behavior.

#### Acceptance Criteria

1. THE Unit_Suite SHALL include `project-1/test/organ-controller.test.ts` with cases: a press-release under 12 pixels on an Organ_Part publishes `organ_select`; the same while `awaiting` publishes `quiz_answer`; a Bone_Part while `awaiting` publishes nothing; a `pick` result of null publishes nothing; a drag of 80 pixels or more on an attached Organ_Part publishes `organ_detach`; the same on a detached Organ_Part publishes `organ_attach`; a drag under 80 pixels and Escape during a drag publish nothing; Enter, Space, D, and Escape in the Organ_List publish the right Events; the D key typed in the chat input publishes nothing; a change of `detached` calls `detach` with tray slots and `attach` for removed Parts; a Render_Adapter without `detach` gets zero calls.
2. THE Unit_Suite SHALL include `project-1/test/organ-of.test.ts` with cases: `lungs_left` gives `lungs`, `kidneys_right` gives `kidneys`, `heart` gives `heart`, `skeleton_body` gives `bones`, an unknown name gives `bones`.
3. THE Unit_Suite SHALL include `project-1/test/highlight-manager.test.ts` with cases: `selected` `lungs` highlights both lungs; `none` turns all highlights off; a wrong answer highlights the `quiz_expect` group for 3000 ms (fake timers) and then restores `selected`; `xray` true highlights every attached Organ_Part.
4. THE Unit_Suite SHALL include `project-1/test/command-router.test.ts` with cases: `start_quiz` at Confidence 0.8 publishes `quiz_start`; the same at 0.6 publishes nothing; `start_quiz` while `quiz_active` publishes nothing; `organ: heart` at 0.8 while `awaiting` publishes `quiz_answer`; `organ: none` while `awaiting` publishes `quiz_unclear`; `xray_on` publishes `xray_set` with `on: true`; `ask_organ` with `organ: liver` publishes `organ_focus`; Decisions for non-text Events are ignored; one input publishes at most one command Event and one quiz Event.
5. THE Unit_Suite SHALL include `project-1/test/quiz-controller.test.ts` with cases: `quiz_active` rising publishes the first `quiz_ask` after 2500 ms; a correct answer schedules the next after 3500 ms; a wrong answer after 6000 ms; "Next" publishes at once; `quiz_active` falling cancels pending asks; the Question_Bank is read from the Object_Config; the same seed gives the same order.
6. THE Unit_Suite SHALL include `project-1/test/quiz-panel.test.ts`, `project-1/test/organ-tray.test.ts`, and `project-1/test/organ-list.test.ts`, run in jsdom, covering rendering from state, feedback text, live regions, `aria-pressed`, roving focus, "Put back", and the disabled "Put all back" state.
7. THE Unit_Suite SHALL include `project-1/test/scene-setup.test.ts` with cases: `createRuntime` receives `streamLlm` from `@inob/proxy/client` as the LLM transport; the Proxy URL defaults to `/api`; `loadObjectsByTag` receives the index URL, tags `["teacher", "anatomy"]`, and `limit: 1`; the Organ_List equals `ai.parts` intersected with Manifest Parts; a missing Display_Label logs a warning; the Seed_Param is parsed; a load failure shows the retry state.
8. THE Unit_Suite SHALL include `project-1/test/placeholder-model.test.ts` that runs the Placeholder_Generator into a temp folder and checks with `@inob/scan`: 9 Organ_Parts plus `skeleton_body` and `jaw`, the 6 Procedural_Actions, the morph target `aa`, identical bytes on two runs, and a size of at most 2 MB.
9. THE Unit_Suite SHALL use a test helper `project-1/test/helpers/fake-runtime.ts` that runs the real Dr_Bonez_Yaml through `@inob/core` `step` and exposes `publish` and `subscribe`, so that controller tests use the real rules with zero browser rendering.

### Requirement 37: Rules property tests

**User Story:** As a maintainer, I want properties that prove the YAML rules never break, so that "AI characters that don't break" holds for this app too.

#### Acceptance Criteria

1. THE Property_Suite SHALL include `project-1/test/dr-bonez-rules.property.test.ts`, which parses the real Dr_Bonez_Yaml with `@inob/core` and runs `step` over random sequences of 1 to 200 Events drawn from every App_Event name, `answer_correct`, `answer_wrong`, `start`, and `timer.idle`, with random payloads that include unknown Part names, unknown Question_Ids, and missing fields.
2. THE Property_Suite SHALL check that `detached` holds only Organ_Parts after every Event (Property: detached set never contains unknown organs).
3. THE Property_Suite SHALL check that `detached_count` equals the size of `detached` after every Event.
4. THE Property_Suite SHALL check that `0 <= score <= asked <= 5` after every Event (Property: quiz score never negative and never above questions asked).
5. THE Property_Suite SHALL check that `best_streak >= streak` after every Event.
6. THE Property_Suite SHALL check that `score` never decreases between two `quiz_start` Events that start a Round.
7. THE Property_Suite SHALL check that `answer_correct` and `answer_wrong` Events leave the state unchanged unless `awaiting` and `ai_may_grade` were both true before the Event.
8. THE Property_Suite SHALL check that `score` increases by at most 1 between two consecutive `quiz_ask` Events that open a question.
9. THE Property_Suite SHALL check that every Action in every Reaction is a Manifest Action of Dr_Bonez or an `alias` key that maps to a Manifest Action.
10. THE Property_Suite SHALL check that `step` returns equal results for equal inputs and returns zero `E_ENGINE` log entries for every generated sequence.
11. THE Property_Suite SHALL run each property with at least 200 runs and SHALL start each property test with the comment `// Feature: dr-bonez-anatomy-tutor, Property <p>: <title> | Validates: Requirements <n>.<m>`.

### Requirement 38: App logic property tests

**User Story:** As a maintainer, I want properties for the app's own controllers, so that random input never produces wrong events.

#### Acceptance Criteria

1. THE Property_Suite SHALL include `project-1/test/quiz-controller.property.test.ts` that checks, for every seed and every Question_Bank of 5 to 32 ids, that the Quiz_Controller picks exactly 5 distinct ids from the Question_Bank and returns the same order for the same seed.
2. THE Property_Suite SHALL include `project-1/test/organ-of.property.test.ts` that checks, for every Part name string, that organOf returns a label of the `decide.organ` question other than `none`, and, for every Organ_Part, a value of the `quiz_expect` enum.
3. THE Property_Suite SHALL include `project-1/test/command-router.property.test.ts` that checks, for random Decisions and random state, that the Command_Router publishes at most one command Event and at most one quiz Event, and publishes `quiz_answer` or `quiz_unclear` only while `awaiting` is true.
4. THE Property_Suite SHALL include `project-1/test/organ-controller.property.test.ts` that checks, for random pointer paths (press, moves, release, cancel) and random `pick` results, that each gesture publishes at most one App_Event and only one of `organ_select`, `organ_detach`, `organ_attach`, or `quiz_answer`.
5. THE Property_Suite SHALL tag each property test with the comment format of Requirement 37.11.

### Requirement 39: Content tests

**User Story:** As a builder, I want the content checked by tests, so that a broken fact list or quiz bank fails the build.

#### Acceptance Criteria

1. THE Content_Suite SHALL parse the Dr_Bonez_Yaml with `@inob/core` with zero issues and SHALL run the Asset_Validator through `@inob/scan` on the Dr_Bonez Object_Folder with zero errors and zero warnings.
2. THE Content_Suite SHALL check that every Organ_Group other than `bones` has a Fact_Bark with at least 2 lines and an `ask_organ` Tier 1 reply with at least 2 lines (Property: every organ has at least one hardcoded fact).
3. THE Content_Suite SHALL check that every Question_Id has one bark line, exactly one `quiz_ask` handler entry, and a `quiz_expect` value that is an Organ_Group with at least one Manifest Part (Property: every quiz answer refers to an existing part).
4. THE Content_Suite SHALL check that every Organ_Group other than `bones` is the answer of at least one Question_Id.
5. THE Content_Suite SHALL check that `ai.parts`, the list literal in the `organ_detach` guard, and the values removed by `body_reset` are the same set, and that every entry is a Manifest Part.
6. THE Content_Suite SHALL check that every bark line is at most 120 characters, every reply line is at most 160 characters, and every sentence is at most 20 words.
7. THE Content_Suite SHALL check that every fact line, reply line, and question line appears in the Content_Review with a source link and a pass mark.
8. THE Content_Suite SHALL check a phrase table of at least 20 inputs against the Keyword_Decider and the Reply_Selector of `@inob/core`, including "what does the heart do?", "tell me about the lungs", "how do kidneys work", "start the quiz", "turn on the x-ray", "tell me a joke", and "hello", each giving the expected Tier 1 reply.
9. THE Content_Suite SHALL check that zero State_Var names equal an Organ_Part, Organ_Group, or Question_Id.
10. THE Content_Suite SHALL check that every Organ_Part has a Display_Label and that the Persona_File is at most 2500 characters.

### Requirement 40: End-to-end tests

**User Story:** As a builder, I want browser tests that run without real AI, so that I can prove the demo flow works before deploying.

#### Acceptance Criteria

1. THE E2E_Suite SHALL run in Playwright Chromium against the App production build, with the Mock_Proxy answering every Proxy request and with zero calls to real AI or TTS services.
2. THE E2E_Suite SHALL stub `speechSynthesis` with an init script that fires `start` and `end` events at once, so that tests do not wait for real speech.
3. THE E2E_Suite SHALL set AI mode `off` through `localStorage` key `inob.settings.v1` for the AI-off scenarios and `fallback` for the AI scenarios.
4. THE E2E_Suite SHALL include an AI-off scenario that checks: the Loading_Screen closes within 10 seconds; the subtitle shows the `hello` bark; Enter on "Heart" in the Organ_List shows a `fact_heart` line and sets `aria-pressed="true"`; the D key on "Liver" lists Liver in the Organ_Tray; "Put back" empties the Organ_Tray and shows the `all_back` line; the Xray_Button toggles `aria-pressed`; typing "what does the liver do?" shows a liver reply.
5. THE E2E_Suite SHALL include an AI-off quiz scenario with `?seed=1` that maps each question text to its answer from the Dr_Bonez_Yaml, answers 4 questions right and 1 wrong through the Organ_List, and checks "Round over: 4 out of 5".
6. THE E2E_Suite SHALL include an AI scenario where the Mock_Proxy streams `[action:Point][part:kidneys_left] Your kidneys clean your blood. They make urine.` for an unmatched question, and SHALL check that the subtitle shows both sentences, contains zero `[` characters, and the Source_Badge shows "AI".
7. THE E2E_Suite SHALL include a scenario where the Mock_Proxy returns an `error` event with kind `quota_exhausted`, and SHALL check that a fallback line is shown and the Source_Badge shows "AI offline, using built-in replies".
8. THE E2E_Suite SHALL include a scenario where every Proxy request fails at page load, and SHALL check that the App stays usable through the Organ_List and the chat box.
9. THE E2E_Suite SHALL check with an init script that `getUserMedia` is called zero times during every scenario that does not click the mic button.
10. THE E2E_Suite SHALL run an axe-core scan after load and after starting a quiz, and SHALL report zero `serious` or `critical` violations.

### Requirement 41: Smoke test checklist

**User Story:** As the demo owner, I want a short manual checklist, so that I can check what automated tests cannot cover before recording and before the deadline.

#### Acceptance Criteria

1. THE Smoke_Checklist SHALL contain checks for: real microphone input with barge-in; Kokoro opt-in download and voice; Web Speech `old` voice on Windows, macOS, and Android Chrome; jaw lip sync; pointer click and drag on each of the 9 Organ_Parts; x-ray look; a full quiz by voice; a Tier 3 answer with `[part:]` highlighting from the real Proxy; the hosted URL with AI on and with AI off; tablet touch input; keyboard-only use; a screen reader pass with NVDA or VoiceOver; reduced motion.
2. THE Smoke_Checklist SHALL give each check an expected result in one sentence and a pass or fail box.
3. THE Smoke_Checklist SHALL include a check that swapping the Placeholder_Model for the Real_Model needs only the file changes of Requirement 5.8.

### Requirement 42: Demo script and app README

**User Story:** As the builder recording the video, I want a scripted demo, so that the anatomy segment fits in about 40 seconds and shows the key features.

#### Acceptance Criteria

1. THE Demo_Script SHALL list the beats of Introduction section 11 with exact inputs (organ to click, organ to drag, spoken question, quiz seed, settings change) and the expected screen for each beat.
2. THE Demo_Script SHALL fit the anatomy segment in 45 seconds or less and SHALL show the Source_Badge in at least the "bark", "AI", and "instant" states.
3. THE App README SHALL contain: a one-paragraph description, how to run (`npm install`, `npm run dev:anatomy`), controls (mouse, keyboard, voice, text), the module usage matrix, the Skeleton APIs used table of Requirement 44.4, the privacy section, and asset credits.
4. THE App README SHALL state that the App works with no `.env` file and no AI key.

### Requirement 43: Kiro steering for anatomy content

**User Story:** As a builder using Kiro agents, I want content rules loaded when editing Dr. Bonez files, so that every agent writes accurate, child-safe content.

#### Acceptance Criteria

1. THE repository SHALL include `.kiro/steering/anatomy-content.md` with front matter `inclusion: fileMatch` and `fileMatchPattern: "project-1/objects/**"`.
2. THE `anatomy-content.md` steering file SHALL state: facts must be accurate and listed in the Content_Review with a source; words for age 10+; at most 20 words per sentence; bark lines at most 120 characters; zero medical advice and zero gore; each quiz question has exactly one correct Organ_Group; Organ_Part names are fixed by Requirement 5.1.
3. THE root README "Kiro features used" section SHALL link to `anatomy-content.md` and to this spec folder.

### Requirement 44: Skeleton API use

**User Story:** As a maintainer, I want the app to use only public skeleton APIs, so that the skeleton stays the single foundation for both apps.

#### Acceptance Criteria

1. THE App SHALL use the Skeleton APIs listed in Introduction section 12 for every former Skeleton_Gap.
2. THE App SHALL contain zero forks, patches, or private imports of Skeleton code.
3. IF the App needs a capability the Skeleton lacks, THEN the maintainer SHALL add it to the `inob-skeleton` spec as a new requirement instead of building it in `/project-1`.
4. THE App README SHALL list the Skeleton APIs used, one row per former gap id, with the Skeleton requirement that covers it.
