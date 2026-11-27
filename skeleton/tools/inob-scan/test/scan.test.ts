import { describe, it, expect, afterEach } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { scanGlb } from "../src/scan-glb.js";
import { scanVrm, scanVrma } from "../src/scan-vrm.js";
import { scanSpriteJson, UNSUPPORTED_SPRITE } from "../src/sprite-core.js";
import { addProcedural, PROCEDURAL_ACTIONS } from "../src/procedural.js";
import { scanFolder, scanTree, findObjectFolders } from "../src/scan-folder.js";
import { asepriteJson, makeGlb, makeVrm, makeVrma, PNG_1PX, tempDir, texturePackerJson, writeFolder } from "./helpers.js";

let cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups) await c(); cleanups = []; });
const tmp = async () => { const t = await tempDir(); cleanups.push(t.cleanup); return t.dir; };

describe("scanGlb", () => {
  it("lists clips with durations, parts, morph targets, and mouth shapes", async () => {
    const glb = await makeGlb({
      clips: [{ name: "Idle", seconds: 2 }, { name: "Hit", seconds: 0.5 }, { name: "Hit", seconds: 1 }],
      meshes: [
        { name: "HeadMesh", node: "Head", targets: ["aa", "ou", "happy"] },
        { name: "Heart", node: "HeartNode" },
        { name: "Heart", node: "" },
      ],
    });
    const s = await scanGlb(glb);
    expect(s.actions).toEqual([
      { name: "Idle", source: "clip", duration_ms: 2000 },
      { name: "Hit", source: "clip", duration_ms: 500 },
    ]);
    expect(s.warnings).toEqual(expect.arrayContaining(['duplicate clip "Hit" ignored', 'duplicate part "Heart" ignored']));
    expect(s.parts).toEqual([
      { name: "HeadMesh", kind: "mesh" }, { name: "Heart", kind: "mesh" },
      { name: "Head", kind: "node" }, { name: "HeartNode", kind: "node" },
    ]);
    expect(s.expressions).toEqual(["aa", "ou", "happy"]);
    expect(s.mouth).toEqual([{ shape: "aa", meshes: ["Head"] }, { shape: "ou", meshes: ["Head"] }]);
  });

  it("rejects unreadable bytes", async () => {
    await expect(scanGlb(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow();
  });
});

describe("scanVrm", () => {
  it("VRM 1.0: expressions, bones, mouth", async () => {
    const s = await scanVrm(await makeVrm("1.0"));
    expect(s.expressions).toEqual(["happy", "angry", "aa", "ih", "ou", "blink", "smug"]);
    expect(s.bones).toEqual(["hips", "head", "spine"]);
    expect(s.mouth).toEqual([{ shape: "aa", meshes: [] }, { shape: "ih", meshes: [] }, { shape: "ou", meshes: [] }]);
    expect(s.parts?.map((p) => p.name)).toEqual(["Face"]);
  });
  it("VRM 0.x preset names map to 1.0 names", async () => {
    const s = await scanVrm(await makeVrm("0.x"));
    expect(s.expressions).toEqual(["happy", "aa", "Wink"]);
    expect(s.bones).toEqual(["hips", "head"]);
    expect(s.mouth).toEqual([{ shape: "aa", meshes: [] }]);
  });
  it("no VRM extension: scanned as GLB with a warning", async () => {
    const s = await scanVrm(await makeVrm("none"));
    expect(s.warnings?.some((w) => w.includes("VRM features missing"))).toBe(true);
  });
  it(".vrma clips use the file name", async () => {
    expect(scanVrma("Wave.vrma", "animations/Wave.vrma", await makeVrma(1.25))).toEqual({ name: "Wave", source: "vrma", duration_ms: 1250, file: "animations/Wave.vrma" });
  });
});

describe("sprite scanning", () => {
  it("Aseprite frame tags", () => {
    const s = scanSpriteJson(asepriteJson([{ name: "idle", from: 0, to: 1 }, { name: "talk", from: 2, to: 3, direction: "pingpong" }]));
    expect(s.actions).toEqual([
      { name: "idle", source: "sprite-tag", from: 0, to: 1, direction: "forward", duration_ms: 201 },
      { name: "talk", source: "sprite-tag", from: 2, to: 3, direction: "pingpong", duration_ms: 205 },
    ]);
    expect(s.mouth).toEqual([{ shape: "open", meshes: [], action: "talk" }]);
  });
  it("TexturePacker frame grouping, sorted by number", () => {
    const s = scanSpriteJson(texturePackerJson(["walk_02.png", "walk_01.png", "idle-1.png", "mouth_open_1.png"]));
    expect(s.actions.map((a) => [a.name, a.from, a.to])).toEqual([["walk", 1, 0], ["idle", 2, 2], ["mouth_open", 3, 3]]);
    expect(s.mouth[0]?.action).toBe("mouth_open");
  });
  it("other formats are rejected with the documented message", () => {
    expect(() => scanSpriteJson({ foo: 1 })).toThrow(UNSUPPORTED_SPRITE);
    expect(() => scanSpriteJson({ frames: { "nonumber": {} }, meta: { image: "x.png" } })).toThrow(UNSUPPORTED_SPRITE);
  });
});

describe("procedural actions", () => {
  it("added with no clips, or always with procedural: true; clip wins on a clash", () => {
    expect(addProcedural([], false).map((a) => a.name)).toEqual(PROCEDURAL_ACTIONS.map((a) => a.name));
    expect(addProcedural([{ name: "Idle", source: "clip", duration_ms: 1 }], false)).toHaveLength(1);
    const forced = addProcedural([{ name: "hop", source: "clip", duration_ms: 1 }], true);
    expect(forced.filter((a) => a.name === "hop")).toEqual([{ name: "hop", source: "clip", duration_ms: 1 }]);
    expect(forced.find((a) => a.name === "idle-bob")).toMatchObject({ duration_ms: 2000, loop: true });
  });
});

describe("scanFolder / scanTree", () => {
  const YAML = (model: string, extra = "") => `name: Thing\nmodel: ${model}\npersona: A thing.\ntags: [prop]\n${extra}`;

  it("writes a manifest with hashes, sounds, and voice ref; --check detects staleness", async () => {
    const root = await tmp();
    const dir = path.join(root, "objects", "thing");
    await writeFolder(dir, {
      "object.yaml": YAML("model.glb"),
      "model.glb": await makeGlb({ clips: [{ name: "Idle", seconds: 1 }] }),
      "sounds/hit.ogg": "x",
      "voice/ref.wav": "w",
      "voice/ref.txt": "t",
    });
    const r = await scanFolder(dir);
    expect(r.status).toBe("written");
    const m = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8"));
    expect(m.object_id).toBe("thing");
    expect(Object.keys(m.source_hashes)).toEqual(["model.glb"]);
    expect(m.sounds).toEqual(["sounds/hit.ogg"]);
    expect(m.has_voice_ref).toBe(true);
    expect((await scanFolder(dir, { check: true })).status).toBe("ok");
    await writeFolder(dir, { "model.glb": await makeGlb({ clips: [{ name: "Idle", seconds: 3 }] }) });
    expect((await scanFolder(dir, { check: true })).status).toBe("stale");
  });

  it("VRM folders include .vrma clips", async () => {
    const dir = await tmp();
    await writeFolder(dir, { "object.yaml": YAML("model.vrm"), "model.vrm": await makeVrm("1.0"), "animations/Wave.vrma": await makeVrma(2) });
    const r = await scanFolder(dir);
    expect(r.manifest.actions.map((a) => a.name)).toContain("Wave");
    expect(Object.keys(r.manifest.source_hashes).sort()).toEqual(["animations/Wave.vrma", "model.vrm"]);
  });

  it("sprite folders hash the image and fail when it is missing", async () => {
    const dir = await tmp();
    await writeFolder(dir, { "object.yaml": YAML("sprite.json"), "sprite.json": JSON.stringify(asepriteJson([{ name: "idle", from: 0, to: 1 }])) });
    await expect(scanFolder(dir)).rejects.toThrow(/sprite\.png/);
    await writeFolder(dir, { "sprite.png": PNG_1PX });
    expect(Object.keys((await scanFolder(dir)).manifest.source_hashes).sort()).toEqual(["sprite.json", "sprite.png"]);
  });

  it("an unreadable model leaves the existing manifest unchanged", async () => {
    const dir = await tmp();
    await writeFolder(dir, { "object.yaml": YAML("model.glb"), "model.glb": new Uint8Array([9, 9, 9]), "manifest.json": "OLD" });
    await expect(scanFolder(dir)).rejects.toThrow(/model\.glb/);
    expect(await readFile(path.join(dir, "manifest.json"), "utf8")).toBe("OLD");
  });

  it("scanTree finds every folder and writes objects-index.json", async () => {
    const root = await tmp();
    await writeFolder(root, {
      "objs/a/object.yaml": YAML("model.glb"), "objs/a/model.glb": await makeGlb({}),
      "objs/b/object.yaml": YAML("model.glb", "id: bee\n"), "objs/b/model.glb": await makeGlb({}),
      "node_modules/x/object.yaml": YAML("model.glb"),
    });
    expect((await findObjectFolders(root)).map((f) => path.basename(f))).toEqual(["a", "b"]);
    const t = await scanTree(root);
    expect(t.errors).toEqual([]);
    const idx = JSON.parse(await readFile(path.join(root, "objs", "objects-index.json"), "utf8"));
    expect(idx).toEqual([
      { folder: "a", id: "a", model_type: "glb", name: "Thing", tags: ["prop"] },
      { folder: "b", id: "bee", model_type: "glb", name: "Thing", tags: ["prop"] },
    ]);
  });
});
