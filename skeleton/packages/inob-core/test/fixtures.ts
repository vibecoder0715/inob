import { parseObjectYaml } from "../src/parse/parse-object.js";
import type { ObjectConfig } from "../src/schema/object-schema.js";
import type { Manifest } from "../src/manifest/manifest-types.js";

export const GOBLIN_YAML = `name: Grub the Goblin
model: model.glb
persona: |
  A cowardly, sarcastic goblin. Short lines.
tags: [monster, goblin]
brain:
  - { provider: gemini, model: gemini-flash-lite, key: GEMINI_KEY_1 }
  - { provider: ollama, model: llama3.2 }
ai:
  mode: fallback
  timeout_ms: 2500
  min_confidence: 0.7
  actions: [Idle, Taunt, Roar]
  expressions: [happy, angry]
  events: []
voice:
  provider: webspeech
  fallback: { preset: boy, pitch: 0.8, rate: 1.0, lang: en-US }
decide:
  intent: { choice: [greet, taunt, other], examples: { greet: ["hello", "hi there", "hey"], taunt: ["you are weak", "loser"] } }
  rude:   { yesno: "The user is insulting the monster", examples: { yes: ["stupid", "ugly"], no: ["thanks"] } }
replies:
  - when: { intent: greet }
    say: ["Oi! Who goes there?", "Not another hero..."]
    action: Taunt
  - when: { default: true }
    say: ["Bah."]
sounds: { hit: sounds/hit.ogg, die: sounds/die.ogg }
barks:
  hurt: ["Gah!", "You'll pay!"]
  mock: ["Ha! Did that hurt?", "Better you than me!"]
  idle: ["Grr."]
state:
  hp:    { type: number, min: 0, max: 100, start: 100 }
  combo: { type: number, min: 0, max: 10,  start: 0 }
  phase: { type: enum, values: [calm, angry, dead], start: calm }
  detached: { type: set, start: [] }
on:
  slash:
    do:   [ { dec: hp, by: 10 }, { inc: combo } ]
    play: { action: Hit, sound: hit, bark: hurt }
    emit: [ hit ]
  others.hit:
    play: { action: Taunt, bark: mock }
when:
  - if: "hp <= 0"
    do:   [ { set: phase, to: dead } ]
    play: { action: Death, sound: die }
    ask_ai: "You died. Say your last words."
  - if: "hp <= 40 and phase == calm"
    do:   [ { set: phase, to: angry } ]
    play: { action: Roar }
    ask_ai: "You are now enraged."
`;

export function goblin(): ObjectConfig {
  const r = parseObjectYaml(GOBLIN_YAML);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

/** Parse YAML that must be valid; throws with the issues otherwise. */
export function cfgOf(yaml: string): ObjectConfig {
  const r = parseObjectYaml(yaml);
  if (!r.ok) throw new Error(JSON.stringify(r.errors, null, 2));
  return r.value;
}

export const BASE = `name: T\nmodel: m.glb\npersona: p\n`;

export function manifestOf(actions: string[], extra: Partial<Manifest> = {}): Manifest {
  return {
    manifest_version: 1,
    scanner_version: "test",
    object_id: "t",
    model_type: "glb",
    source_hashes: {},
    actions: actions.map((name) => ({ name, source: "clip" as const, duration_ms: 1000 })),
    expressions: [],
    parts: [],
    bones: [],
    mouth: [],
    sounds: [],
    has_voice_ref: false,
    warnings: [],
    ...extra,
  };
}

export const GOBLIN_MANIFEST = manifestOf(["Idle", "Taunt", "Roar", "Hit", "Death"], { expressions: ["happy", "angry"] });
