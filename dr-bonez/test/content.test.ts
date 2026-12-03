import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REMOVED_KEYS, sanitize } from "@inob/core";
import { validateFolder } from "@inob/scan";
import { EXTRA_REGIONS, FOCUS_VIEWS, LINES, PARTS, PART_IDS, QUIZ_BANK, anatomyKnowledge, detachMeshOf, meshesOf, regionOf, RIG_BONES } from "../src/bone-catalog.ts";
import { SYSTEM_MAX_CHARS } from "@inob/core";
import { OBJECT_DIR, loadConfig, loadManifest, persona } from "./helpers.ts";

const allLines = (): string[] => [
  ...PART_IDS.flatMap((p) => [...PARTS[p].facts, PARTS[p].detachQuip]),
  ...Object.values(EXTRA_REGIONS).flatMap((r) => r.facts),
  ...Object.values(FOCUS_VIEWS).map((v) => v.spoken),
  ...QUIZ_BANK.flatMap((q) => [q.prompt, q.offlineTip]),
  ...Object.values(LINES).flatMap((v): string[] => (typeof v === "string" ? [v] : typeof v === "function" ? [] : [...v])),
  LINES.quizDone(3, 5), LINES.quizDone(5, 5), LINES.quizDone(0, 5),
];

describe("dr-bonez object folder", () => {
  it("object.yaml is pure traits with no raw keys", () => {
    const cfg = loadConfig();
    expect(cfg.model).toBe("model.vrm");
    const raw = readFileSync(join(OBJECT_DIR, "object.yaml"), "utf8");
    for (const k of Object.keys(REMOVED_KEYS)) expect(raw).not.toMatch(new RegExp(`^${k}:`, "m"));
    for (const b of cfg.brain ?? []) expect(b.api_key === undefined || b.api_key === "" || /^\$[A-Z_][A-Z0-9_]*$/.test(b.api_key)).toBe(true);
    expect(cfg.brain?.[0]).toMatchObject({ provider: "ollama", model: "qwen3:8b", think: false });
  });

  it("validates with @inob/scan (no errors)", async () => {
    const findings = await validateFolder(OBJECT_DIR);
    expect(findings.filter((f) => f.severity === "error")).toEqual([]);
  });

  it("the model has every catalog part, the jaw mouth shapes, and the motions", () => {
    const m = loadManifest();
    const names = m.parts.map((p) => p.name);
    for (const id of PART_IDS) {
      expect(names).toContain(id);
      const mesh = detachMeshOf(id, names);
      expect(mesh).not.toBeNull();
      expect(regionOf(mesh)).toBe(id);
      expect(RIG_BONES.has(mesh!)).toBe(false);        // never the armature bone (it carries the upper body)
    }
    expect(detachMeshOf("spine", names)).toBe("spine__lumbar");
    for (const id of loadConfig().ai?.parts ?? []) expect(names).toContain(id);
    expect(m.model_type).toBe("vrm");
    expect(m.expressions).toEqual(expect.arrayContaining(["aa", "ih", "ou", "happy", "surprised", "angry"]));
    const actions = m.actions.map((a) => a.name);
    for (const a of ["Idle", "Point", "Nod", "Think", "Cheer", "Wave", "Oops", "Dab", "Laugh"]) expect(actions).toContain(a);
    for (const a of loadConfig().ai?.actions ?? []) expect(actions).toContain(a);
    // every mesh belongs to a known region
    for (const n of names) expect(regionOf(n)).not.toBeNull();
    expect(meshesOf("hand", names)).toEqual(expect.arrayContaining(["hand", "hand__r"]));
    expect(statSync(join(OBJECT_DIR, "model.vrm")).size).toBeLessThanOrEqual(10 * 1024 * 1024)   // optimized: WebP textures + meshopt;
  });

  it("every sound in object.yaml exists", () => {
    for (const rel of Object.values(loadConfig().sounds ?? {})) expect(existsSync(join(OBJECT_DIR, rel))).toBe(true);
  });

  it("persona states the tendon and ligament rules and the exact bone counts", () => {
    const p = persona();
    expect(p).toMatch(/Tendons connect MUSCLE to BONE/);
    expect(p).toMatch(/Ligaments connect BONE to BONE/);
    expect(p).toMatch(/206 bones/);
    expect(p).toMatch(/27 in each hand/);
    expect(p).toMatch(/26 in each foot/);
    expect(p).toMatch(/33 vertebral segments/);
  });
});

describe("catalog content", () => {
  it("P4: every spoken line is short and sanitizes to plain speech", () => {
    for (const line of allLines()) {
      expect(line.length).toBeLessThanOrEqual(180);
      const s = sanitize(line);
      expect(s.speech).not.toMatch(/[*#[\]`]/);
      expect(s.speech.length).toBeGreaterThan(0);
    }
  });

  it("anatomy is exact", () => {
    const text = allLines().join(" ").toLowerCase();
    expect(text).not.toMatch(/tendons? connects? bone to bone/);
    expect(text).not.toMatch(/ligaments? connects? muscle to bone/);
    expect(PARTS.hand.boneCount).toBe("27 bones per hand");
    expect(PARTS.foot.boneCount).toBe("26 bones per foot");
    expect(PARTS.spine.facts[0]).toMatch(/33 vertebral segments.*26 adult bones.*7 cervical, 12 thoracic, 5 lumbar/);
    expect(PARTS.knee_ligament.category).toBe("ligament");
    expect(PARTS.shoulder_ligament.category).toBe("ligament");
    expect(PARTS.patellar_tendon.category).toBe("tendon");
    expect(PARTS.achilles_tendon.category).toBe("tendon");
    for (const p of PART_IDS.filter((x) => PARTS[x].category === "tendon")) expect(PARTS[p].facts.join(" ")).toMatch(/muscle/i);
  });

  it("the quiz bank covers bones, joints, ligaments, and tendons with 15+ questions", () => {
    expect(QUIZ_BANK.length).toBeGreaterThanOrEqual(15);
    expect(new Set(QUIZ_BANK.map((q) => q.id)).size).toBe(QUIZ_BANK.length);
    const cats = new Set(QUIZ_BANK.map((q) => PARTS[q.expectedPart].category));
    expect([...cats].sort()).toEqual(["bone", "joint", "ligament", "tendon"]);
  });

  it("the anatomy knowledge for the AI names every part and fits the prompt budget with the persona", () => {
    const k = anatomyKnowledge(["knee_ligament", "patellar_tendon"]).join("\n");
    for (const id of PART_IDS) { expect(k).toContain(PARTS[id].label); expect(k).toContain(`[part:${id}]`); }
    expect(k).toContain("27 bones per hand");
    expect(k).toContain(PARTS.knee_ligament.facts[1]);
    expect(k).toContain(PARTS.patellar_tendon.facts[0]);
    expect(k.length + persona().length).toBeLessThan(SYSTEM_MAX_CHARS - 1200);   // room for menu, notes, history
  });

  it("has the 7 focus views, with knee callouts for ligament and tendon", () => {
    expect(Object.keys(FOCUS_VIEWS)).toHaveLength(7);
    expect(FOCUS_VIEWS.back.rotationY).toBeCloseTo(Math.PI);
    expect(FOCUS_VIEWS.knee.callouts).toMatchObject([
      { part: "knee_ligament", title: "Ligament", detail: "Bone to Bone" },
      { part: "patellar_tendon", title: "Tendon", detail: "Muscle to Bone" },
    ]);
  });
});
