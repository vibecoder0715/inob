import { describe, it, expect } from "vitest";
import { parseObjectYaml } from "../src/parse/parse-object.js";
import { effectiveAi } from "../src/schema/defaults.js";
import { isPersonaPath } from "../src/schema/persona.js";
import { parseManifest } from "../src/manifest/manifest-schema.js";
import { BASE, cfgOf, goblin, manifestOf } from "./fixtures.js";

const bad = (yaml: string) => {
  const r = parseObjectYaml(yaml);
  expect(r.ok).toBe(false);
  return r.ok ? [] : r.errors;
};
const paths = (yaml: string) => bad(yaml).map((e) => e.path);

describe("object.yaml schema", () => {
  it("accepts the goblin draft and applies defaults", () => {
    const g = goblin();
    expect(g.decider).toBe("local");
    expect(g.procedural).toBe(false);
    expect(g.ai?.history).toBe(6);
  });

  it("rejects a missing name", () => {
    expect(paths("model: m.glb\npersona: p\n")).toContain("name");
  });

  it("rejects a name longer than 80 characters", () => {
    expect(paths(`name: ${"x".repeat(81)}\nmodel: m.glb\npersona: p\n`)).toContain("name");
  });

  it("rejects a bad id pattern", () => {
    expect(paths(BASE + "id: Bad_Id\n")).toContain("id");
  });

  it("ai.mode fallback needs a brain", () => {
    expect(paths(BASE + "ai: { mode: fallback }\n")).toContain("ai.mode");
  });

  it("a local provider needs no key, a cloud one does", () => {
    expect(parseObjectYaml(BASE + "brain: [{ provider: ollama, model: llama3 }]\n").ok).toBe(true);
    expect(paths(BASE + "brain: [{ provider: gemini, model: g }]\n")).toContain("brain.0.key");
  });

  it("rejects a key value instead of a Key_Name", () => {
    expect(paths(BASE + "brain: [{ provider: openai, model: g, key: sk-abc }]\n")).toContain("brain.0.key");
  });

  it("elevenlabs voice needs a key; voice: none is accepted", () => {
    expect(paths(BASE + "voice: { provider: elevenlabs, voice_id: x }\n")).toContain("voice.key");
    expect(parseObjectYaml(BASE + "voice: none\n").ok).toBe(true);
  });

  it("rejects reserved state names and bad state values", () => {
    expect(paths(BASE + "state: { in: { type: boolean, start: true } }\n")).toContain("state.in");
    expect(paths(BASE + "state: { hp: { type: number, min: 0, max: 10, start: 11 } }\n")).toContain("state.hp.start");
    expect(paths(BASE + "state: { p: { type: enum, values: [a, b], start: c } }\n")).toContain("state.p.start");
  });

  it("checks choice label counts", () => {
    expect(paths(BASE + "decide: { q: { choice: [a] } }\n").some((p) => p.startsWith("decide.q"))).toBe(true);
    const many = Array.from({ length: 17 }, (_, i) => `l${i}`).join(", ");
    expect(paths(BASE + `decide: { q: { choice: [${many}] } }\n`).some((p) => p.startsWith("decide.q"))).toBe(true);
  });

  it("rejects a bark line longer than 120 characters", () => {
    expect(paths(BASE + `barks: { hurt: ["${"x".repeat(121)}"] }\n`)).toContain("barks.hurt.0");
  });

  it("rejects timers below 250 ms and bad event names", () => {
    expect(paths(BASE + "timers: { t: { every_ms: 100 } }\n")).toContain("timers.t.every_ms");
    expect(paths(BASE + "on: { Bad: { play: { bark: x } } }\n")).toContain("on.Bad");
  });

  it("effectiveAi defaults", () => {
    const ai = effectiveAi(cfgOf(BASE));
    expect(ai).toMatchObject({ mode: "off", timeout_ms: 2500, min_confidence: 0.7, max_tokens: 150, history: 6 });
    expect(effectiveAi(cfgOf(BASE + "brain: [{ provider: ollama, model: x }]\n")).mode).toBe("fallback");
  });

  it("isPersonaPath", () => {
    expect(isPersonaPath("persona.md")).toBe(true);
    expect(isPersonaPath("notes/p.txt")).toBe(true);
    expect(isPersonaPath("A goblin.\nlikes persona.md")).toBe(false);
    expect(isPersonaPath("A grumpy goblin")).toBe(false);
  });
});

describe("gap-closure fields", () => {
  it("accepts claim on on.text and on.pause / on.resume handlers", () => {
    const c = cfgOf(BASE + "barks: { hi: [Hi] }\non:\n  text: { claim: true, play: { bark: hi } }\n  pause: { play: { bark: hi } }\n  resume: { play: { bark: hi } }\n");
    const h = c.on?.["text"];
    expect(Array.isArray(h) ? h[0]?.claim : h?.claim).toBe(true);
  });

  it("validates after_ms, restart, cancel_if", () => {
    expect(paths(BASE + "on: { x: { after_ms: 49 } }\n")).toContain("on.x.after_ms");
    expect(paths(BASE + "on: { x: { restart: true } }\n")).toContain("on.x.after_ms");
    expect(parseObjectYaml(BASE + "on: { x: { after_ms: 600, restart: true, cancel_if: 'a == b' } }\n").ok).toBe(true);
  });

  it("validates timer by_state", () => {
    const st = "state: { hp: { type: number, min: 0, max: 1, start: 0 }, phase: { type: enum, values: [calm, angry], start: calm } }\n";
    expect(paths(BASE + st + "timers: { t: { every_ms: 1000, by_state: { var: hp, every_ms: {} } } }\n")).toContain("timers.t.by_state.var");
    expect(paths(BASE + st + "timers: { t: { every_ms: 1000, by_state: { var: phase, every_ms: { dead: 300 } } } }\n")).toContain("timers.t.by_state.every_ms.dead");
    expect(parseObjectYaml(BASE + st + "timers: { t: { every_ms: 1000, by_state: { var: phase, every_ms: { calm: 0 } } } }\n").ok).toBe(true);
    expect(parseObjectYaml(BASE + st + "timers: { t: { every_ms: 1000, by_state: { var: phase, every_ms: { calm: 100 } } } }\n").ok).toBe(false);
  });

  it("validates emit payloads", () => {
    expect(parseObjectYaml(BASE + "on: { x: { emit: [ { name: hurt, payload: { source_id: 1 } } ] } }\n").ok).toBe(false);
    const fields = Array.from({ length: 17 }, (_, i) => `f${i}: 1`).join(", ");
    expect(parseObjectYaml(BASE + `on: { x: { emit: [ { name: hurt, payload: { ${fields} } } ] } }\n`).ok).toBe(false);
    expect(parseObjectYaml(BASE + `on: { x: { emit: [ { name: hurt, payload: { s: "${"y".repeat(121)}" } } ] } }\n`).ok).toBe(false);
    expect(parseObjectYaml(BASE + "on: { x: { emit: [ hit, { name: hurt, payload: { hp: state.hp, d: event.damage, loud: true } } ] } }\n").ok).toBe(true);
  });

  it("validates fanout.skip patterns", () => {
    expect(parseObjectYaml(BASE + "fanout: { skip: [timer.*, hit] }\n").ok).toBe(true);
    expect(parseObjectYaml(BASE + "fanout: { skip: ['*'] }\n").ok).toBe(false);
  });

  it("validates `by` as a number or event.<field>", () => {
    const st = "state: { hp: { type: number, min: 0, max: 100, start: 100 } }\n";
    expect(parseObjectYaml(BASE + st + "on: { x: { do: [ { dec: hp, by: event.damage } ] } }\n").ok).toBe(true);
    expect(parseObjectYaml(BASE + st + "on: { x: { do: [ { dec: hp, by: hp } ] } }\n").ok).toBe(false);
  });
});

describe("manifest schema", () => {
  it("rejects version 2 and empty actions; accepts a valid manifest", () => {
    expect(parseManifest({ ...manifestOf(["Idle"]), manifest_version: 2 }).ok).toBe(false);
    expect(parseManifest(manifestOf([])).ok).toBe(false);
    expect(parseManifest(JSON.stringify(manifestOf(["Idle"]))).ok).toBe(true);
  });

  it("accepts structured mouth entries and rejects the old string form", () => {
    expect(parseManifest(manifestOf(["Idle"], { mouth: [{ shape: "aa", meshes: ["Head"] }] })).ok).toBe(true);
    expect(parseManifest({ ...manifestOf(["Idle"]), mouth: ["aa"] }).ok).toBe(false);
  });
});
