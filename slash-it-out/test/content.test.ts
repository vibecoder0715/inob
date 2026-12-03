import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REMOVED_KEYS, sanitize } from "@inob/core";
import { validateFolder } from "@inob/scan";
import { ENDINGS, LAVARS_RIDDLES, LEGENDS, STAGE_IDS, formOf } from "../src/legend-roster.ts";
import { OBJECTS_DIR, OBJECT_IDS, loadConfig, loadManifest } from "./helpers.ts";

const CORE_CLIPS = ["Idle", "Windup", "Attack", "Hit", "Taunt", "Death"];

describe("legend object folders", () => {
  it.each(OBJECT_IDS)("%s: pure traits, no raw keys, local qwen3:8b first", (id) => {
    const cfg = loadConfig(id);
    const raw = readFileSync(join(OBJECTS_DIR, id, "object.yaml"), "utf8");
    for (const k of Object.keys(REMOVED_KEYS)) expect(raw).not.toMatch(new RegExp(`^${k}:`, "m"));
    for (const b of cfg.brain ?? []) expect(b.api_key === undefined || b.api_key === "" || /^\$[A-Z_][A-Z0-9_]*$/.test(b.api_key)).toBe(true);
    expect(cfg.brain?.[0]).toMatchObject({ provider: "ollama", model: "qwen3:8b", think: false });
    expect(cfg.id).toBe(id);
  });

  it.each(OBJECT_IDS)("%s: validates, has the clips, aa mouth, sounds, and is at most 10 MB", async (id) => {
    const findings = await validateFolder(join(OBJECTS_DIR, id));
    expect(findings.filter((f) => f.severity === "error")).toEqual([]);
    const m = loadManifest(id);
    const actions = m.actions.map((a) => a.name);
    for (const c of CORE_CLIPS) expect(actions).toContain(c);
    for (const a of loadConfig(id).ai?.actions ?? []) expect(actions).toContain(a);
    expect(m.mouth.some((x) => x.shape === "aa" && x.meshes.length > 0)).toBe(true);
    for (const rel of Object.values(loadConfig(id).sounds ?? {})) expect(existsSync(join(OBJECTS_DIR, id, rel))).toBe(true);
    expect(statSync(join(OBJECTS_DIR, id, "model.glb")).size).toBeLessThanOrEqual(10 * 1024 * 1024);
  });

  it("GPT-SoVITS voice refs and public hit SFX exist for all legends", () => {
    for (const id of ["viper", "lavars-normal", "lavars-rage", "aegis-normal", "aegis-weaponized"] as const) {
      expect(existsSync(join(OBJECTS_DIR, id, "voice", "ref.wav"))).toBe(true);
      expect(existsSync(join(OBJECTS_DIR, id, "voice", "ref.txt"))).toBe(true);
      expect(statSync(join(OBJECTS_DIR, id, "voice", "ref.wav")).size).toBeGreaterThan(100_000);
    }
    const root = join(OBJECTS_DIR, "..");
    expect(existsSync(join(root, "public", "sfx", "hit.ogg"))).toBe(true);
    expect(statSync(join(root, "public", "sfx", "hit.ogg")).size).toBeGreaterThan(10_000);
  });

  it("every boss JSON attack has telegraph >= 600ms and matching clip & sound", () => {
    for (const stage of STAGE_IDS) {
      const f = formOf(LEGENDS[stage], LEGENDS[stage].form2 ? 2 : 1);
      const actions = loadManifest(f.objectId).actions.map((a) => a.name);
      const sounds = Object.keys(loadConfig(f.objectId).sounds ?? {});
      for (const a of f.attacks) {
        expect(a.telegraphMs).toBeGreaterThanOrEqual(600);
        expect(actions).toContain(a.action);
        expect(sounds).toContain(a.sound);
      }
    }
  });

  it("transforming legends bake TransformOut on Form 1 and TransformIn on Form 2", () => {
    for (const stage of ["lava", "tech"] as const) {
      const spec = LEGENDS[stage];
      expect(loadManifest(spec.form1.objectId).actions.map((a) => a.name)).toContain("TransformOut");
      expect(loadManifest(spec.form2!.objectId).actions.map((a) => a.name)).toContain("TransformIn");
    }
  });

  it("Form 2 voices differ clearly from Form 1 voices", () => {
    for (const stage of ["lava", "tech"] as const) {
      const v1 = loadConfig(LEGENDS[stage].form1.objectId).voice;
      const v2 = loadConfig(LEGENDS[stage].form2!.objectId).voice;
      const p1 = typeof v1 === "object" && v1.fallback ? v1.fallback.pitch ?? 1 : 1;
      const p2 = typeof v2 === "object" && v2.fallback ? v2.fallback.pitch ?? 1 : 1;
      expect(p1 - p2).toBeGreaterThanOrEqual(0.3);
    }
  });
});

describe("offline lines", () => {
  it("every line sanitizes to plain speech with no markdown or tags", () => {
    const lines: string[] = [];
    for (const s of STAGE_IDS) {
      for (const v of Object.values(LEGENDS[s].lines)) lines.push(...(Array.isArray(v) ? v : [v]));
      lines.push(LEGENDS[s].task.hint);
    }
    lines.push(...LAVARS_RIDDLES.map((r) => r.question), ...Object.values(ENDINGS).map((e) => e.line));
    for (const l of lines) {
      const s = sanitize(l);
      expect(s.speech).not.toMatch(/[*#[\]`]/);
      expect(s.speech.length).toBeGreaterThan(0);
      expect(l.length).toBeLessThanOrEqual(200);
    }
  });
});
