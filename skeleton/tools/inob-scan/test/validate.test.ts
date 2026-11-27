import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { writeFile, mkdir, rm, symlink } from "node:fs/promises";
import { parseObjectYaml, parseManifest } from "@inob/core";
import { validateFolder, validateTree } from "../src/validate.js";
import { scanFolder } from "../src/scan-folder.js";
import { runChecks } from "../src/checks.js";
import { validateObject } from "../src/browser.js";
import { formatLine } from "../src/findings.js";
import { makeGlb, tempDir, writeFolder } from "./helpers.js";

const GOOD = `name: Grub
model: model.glb
persona: A goblin.
alias: { Greet: Taunt }
ai: { mode: off, actions: [Idle, Greet], expressions: [happy], parts: [Head] }
decide:
  intent: { choice: [greet, other] }
replies:
  - when: { intent: greet }
    say: [Oi!]
    action: Taunt
  - when: { default: true }
    say: [Bah.]
sounds: { hit: sounds/hit.ogg }
barks: { hurt: [Gah!] }
state:
  hp: { type: number, min: 0, max: 100, start: 100 }
  phase: { type: enum, values: [calm, dead], start: calm }
on:
  slash:
    do: [ { dec: hp, by: 10 } ]
    play: { action: Hit, sound: hit, bark: hurt, face: happy, part: Head }
  text:
    - if: decide.intent == greet
      claim: true
      play: { action: Greet }
when:
  - if: hp <= 0 and phase == calm
    do: [ { set: phase, to: dead } ]
`;

let root = "";
let cleanup: () => Promise<void>;
let glb: Uint8Array;

beforeAll(async () => {
  const t = await tempDir();
  root = t.dir; cleanup = t.cleanup;
  glb = await makeGlb({ clips: ["Idle", "Taunt", "Hit"].map((name) => ({ name, seconds: 1 })), meshes: [{ name: "HeadMesh", node: "Head", targets: ["happy"] }] });
  await writeFile(path.join(root, "ASSETS-LICENSE.md"), "| objs/x/model.glb | CC0 |\n| objs/x/sounds/hit.ogg | CC0 |\n");
});
afterAll(async () => cleanup());

async function folderWith(yaml: string, extra: Record<string, string | Uint8Array> = {}, scan = true) {
  const dir = path.join(root, "objs", "x");
  await rm(dir, { recursive: true, force: true });
  await writeFolder(dir, { "object.yaml": yaml, "model.glb": glb, "sounds/hit.ogg": "ogg", ...extra });
  if (scan) { try { await scanFolder(dir); } catch { /* schema errors are reported by validate */ } }
  return dir;
}
const codes = async (yaml: string, extra: Record<string, string | Uint8Array> = {}) =>
  (await validateFolder(await folderWith(yaml, extra), { repoRoot: root })).map((f) => f.code);

describe("validateFolder", () => {
  it("a valid folder has zero findings", async () => {
    expect(await validateFolder(await folderWith(GOOD), { repoRoot: root })).toEqual([]);
  });

  it("schema errors keep line and column", async () => {
    const f = await validateFolder(await folderWith(GOOD.replace("start: 100", "start: 999")), { repoRoot: root });
    expect(f[0]).toMatchObject({ code: "E_SCHEMA", line: 17 });
    expect(formatLine(f[0]!)).toMatch(/^error objs\/x\/object\.yaml:17:\d+ state\.hp\.start /);
  });

  it("reports missing and stale manifests", async () => {
    const dir = await folderWith(GOOD, {}, false);
    expect((await validateFolder(dir, { repoRoot: root })).map((f) => f.code)).toContain("E_MANIFEST");
    await writeFile(path.join(dir, "manifest.json"), "{}\n");
    expect((await validateFolder(dir, { repoRoot: root })).map((f) => f.code)).toContain("W_MANIFEST_STALE");
    expect(await validateFolder(dir, { repoRoot: root, fix: true })).toEqual([]);
  });

  it("cross-reference errors are placed on their YAML line", async () => {
    const f = await validateFolder(await folderWith(GOOD.replace("action: Hit,", "action: Dance,")), { repoRoot: root });
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ code: "E_ACTION_REF", path: "on.slash.play.action", line: 22 });
  });

  it.each([
    ["alias value", GOOD.replace("Greet: Taunt", "Greet: Nope"), "E_ALIAS_REF"],
    ["face", GOOD.replace("face: happy", "face: sad"), "E_FACE_REF"],
    ["part", GOOD.replace("part: Head", "part: Tail"), "E_PART_REF"],
    ["bark", GOOD.replace("bark: hurt", "bark: mock"), "E_BARK_REF"],
    ["sound", GOOD.replace("sound: hit", "sound: boom"), "E_SOUND_REF"],
    ["guard syntax", GOOD.replace("hp <= 0 and", "hp <= and"), "E_GUARD"],
    ["decide ref", GOOD.replace("decide.intent == greet", "decide.mood == greet"), "E_DECIDE_REF"],
    ["bare literal vs number", GOOD.replace("hp <= 0 and", "hp <= zero and"), "E_GUARD_LITERAL"],
    ["enum literal", GOOD.replace("phase == calm", "phase == calmm"), "W_ENUM_LITERAL"],
    ["op type", GOOD.replace("{ dec: hp, by: 10 }", "{ dec: phase }"), "E_OP_TYPE"],
    ["enum set value", GOOD.replace("to: dead", "to: gone"), "E_OP_TYPE"],
    ["unknown state", GOOD.replace("{ dec: hp, by: 10 }", "{ dec: mana }"), "E_STATE_REF"],
    ["claim outside text", GOOD.replace("do: [ { dec: hp, by: 10 } ]", "claim: true\n    do: [ { dec: hp, by: 10 } ]"), "W_CLAIM_EVENT"],
    ["reserved after", GOOD.replace("when:\n", "  after: { do: [ { dec: hp } ] }\nwhen:\n"), "E_RESERVED_AFTER"],
    ["no default", GOOD.replace("  - when: { default: true }\n    say: [Bah.]\n", ""), "W_NO_DEFAULT"],
    ["model ext", GOOD.replace("model: model.glb", "model: model.fbx"), "E_MODEL_EXT"],
    ["path escape", GOOD.replace("hit: sounds/hit.ogg", "hit: ../hit.ogg"), "E_PATH_ESCAPE"],
    ["missing file", GOOD.replace("hit: sounds/hit.ogg", "hit: sounds/nope.ogg"), "E_FILE_MISSING"],
    ["key leak in text", GOOD.replace("A goblin.", "A goblin. sk-abcdefghijklmnopqrstuvwx"), "E_KEY_LEAK"],
    ["key value in key field", GOOD + "brain: [{ provider: gemini, model: g, key: AIzaSyA1234567890abcdefghijklmn }]\n", "E_KEY_LEAK"],
  ])("reports %s", async (_name, yaml, code) => {
    expect(await codes(yaml)).toContain(code);
  });

  it("voice/ needs ref.wav and ref.txt together", async () => {
    expect(await codes(GOOD, { "voice/ref.wav": "w" })).toContain("E_VOICE_REF");
  });

  it("warns for assets missing from ASSETS-LICENSE.md", async () => {
    const dir = await folderWith(GOOD);
    const f = await validateFolder(dir, { repoRoot: dir });
    expect(f.filter((x) => x.code === "W_UNLICENSED").map((x) => x.file).sort()).toEqual(["model.glb", "sounds/hit.ogg"]);
  });

  it("reports a symlink that escapes the folder", async () => {
    const dir = await folderWith(GOOD);
    await mkdir(path.join(root, "outside"), { recursive: true });
    await writeFile(path.join(root, "outside", "secret.txt"), "s");
    try { await symlink(path.join(root, "outside", "secret.txt"), path.join(dir, "link.txt")); } catch { return; } // no symlink permission on this OS
    expect((await validateFolder(dir, { repoRoot: root })).map((f) => f.code)).toContain("E_PATH_ESCAPE");
  });

  it("validateTree counts errors across folders", async () => {
    await folderWith(GOOD.replace("action: Hit,", "action: Dance,"));
    const t = await validateTree(root, { repoRoot: root });
    expect(t.errors).toBeGreaterThan(0);
  });
});

describe("size checks and browser parity", () => {
  it("files over 25 MB warn and over 95 MB error", async () => {
    const cfg = parseObjectYaml(GOOD);
    const dir = await folderWith(GOOD);
    const man = parseManifest((await scanFolder(dir, { check: true })).json);
    if (!cfg.ok || !man.ok) throw new Error("setup");
    const f = runChecks(cfg.value, man.value, [{ path: "model.glb", size: 10 }, { path: "sounds/hit.ogg", size: 1 }, { path: "big.bin", size: 30 * 1024 * 1024 }, { path: "huge.bin", size: 96 * 1024 * 1024 }]);
    expect(f.map((x) => x.code).sort()).toEqual(["E_FILE_TOO_BIG", "W_FILE_BIG"]);
  });

  it("validateObject (browser) equals runChecks for the same inputs", async () => {
    const dir = await folderWith(GOOD.replace("face: happy", "face: sad"));
    const man = parseManifest((await scanFolder(dir, { check: true })).json);
    const cfg = parseObjectYaml(GOOD.replace("face: happy", "face: sad"));
    if (!cfg.ok || !man.ok) throw new Error("setup");
    const files = [{ path: "model.glb", size: 10 }, { path: "sounds/hit.ogg", size: 1 }];
    expect(validateObject(GOOD.replace("face: happy", "face: sad"), man.value, files)).toEqual(runChecks(cfg.value, man.value, files));
    expect(validateObject("name: [", man.value, files)[0]?.severity).toBe("error");
  });
});
