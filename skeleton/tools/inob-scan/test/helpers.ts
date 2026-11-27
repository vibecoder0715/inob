// Test fixtures generated in code (no downloaded assets, no network).
import { Document, WebIO, Logger } from "@gltf-transform/core";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readGlbJson } from "../src/glb-json.js";

export interface GlbSpec {
  clips?: { name: string; seconds: number }[];
  meshes?: { name: string; node?: string; targets?: string[] }[];
}

export async function makeGlb(spec: GlbSpec): Promise<Uint8Array> {
  const doc = new Document();
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  const buffer = doc.createBuffer();
  const scene = doc.createScene("Scene");
  const nodes = [];
  for (const m of spec.meshes ?? [{ name: "Body", node: "Body" }]) {
    const pos = doc.createAccessor().setType("VEC3").setBuffer(buffer)
      .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]));
    const prim = doc.createPrimitive().setAttribute("POSITION", pos);
    for (const t of m.targets ?? []) {
      const d = doc.createAccessor().setType("VEC3").setBuffer(buffer).setArray(new Float32Array([0, 0.1, 0, 0, 0.1, 0, 0, 0.1, 0]));
      prim.addTarget(doc.createPrimitiveTarget(t).setAttribute("POSITION", d));
    }
    const mesh = doc.createMesh(m.name).addPrimitive(prim);
    if (m.targets?.length) mesh.setExtras({ targetNames: m.targets });
    const node = doc.createNode(m.node ?? "").setMesh(mesh);
    scene.addChild(node);
    nodes.push(node);
  }
  for (const c of spec.clips ?? []) {
    const times = doc.createAccessor().setType("SCALAR").setBuffer(buffer).setArray(new Float32Array([0, c.seconds]));
    const vals = doc.createAccessor().setType("VEC3").setBuffer(buffer).setArray(new Float32Array([0, 0, 0, 0, 1, 0]));
    const sampler = doc.createAnimationSampler().setInput(times).setOutput(vals).setInterpolation("LINEAR");
    const channel = doc.createAnimationChannel().setTargetNode(nodes[0]!).setTargetPath("translation").setSampler(sampler);
    doc.createAnimation(c.name).addSampler(sampler).addChannel(channel);
  }
  return new WebIO().setLogger(new Logger(Logger.Verbosity.ERROR)).writeBinary(doc);
}

/** Rewrite the JSON chunk of a GLB (used to add VRM extensions). */
export function patchGlbJson(glb: Uint8Array, patch: (json: Record<string, unknown>) => void): Uint8Array {
  const json = readGlbJson(glb) as Record<string, unknown>;
  patch(json);
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLen = view.getUint32(12, true);
  const rest = glb.subarray(20 + jsonLen); // BIN chunk (header included), if any
  let text = JSON.stringify(json);
  while (new TextEncoder().encode(text).length % 4 !== 0) text += " ";
  const jsonBytes = new TextEncoder().encode(text);
  const total = 12 + 8 + jsonBytes.length + rest.length;
  const out = new Uint8Array(total);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, 0x46546c67, true);
  ov.setUint32(4, 2, true);
  ov.setUint32(8, total, true);
  ov.setUint32(12, jsonBytes.length, true);
  ov.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  out.set(rest, 20 + jsonBytes.length);
  return out;
}

export async function makeVrm(version: "1.0" | "0.x" | "none", spec: GlbSpec = {}): Promise<Uint8Array> {
  const glb = await makeGlb({ meshes: [{ name: "Face", node: "Face", targets: ["Fcl_A", "Fcl_I"] }], ...spec });
  if (version === "none") return glb;
  return patchGlbJson(glb, (j) => {
    const used = (j["extensionsUsed"] as string[] | undefined) ?? [];
    if (version === "1.0") {
      j["extensionsUsed"] = [...used, "VRMC_vrm"];
      j["extensions"] = {
        VRMC_vrm: {
          specVersion: "1.0",
          expressions: { preset: { happy: {}, angry: {}, aa: {}, ih: {}, ou: {}, blink: {} }, custom: { smug: {} } },
          humanoid: { humanBones: { hips: { node: 0 }, head: { node: 0 }, spine: { node: 0 } } },
        },
      };
    } else {
      j["extensionsUsed"] = [...used, "VRM"];
      j["extensions"] = {
        VRM: {
          blendShapeMaster: { blendShapeGroups: [{ name: "Joy", presetName: "joy" }, { name: "A", presetName: "a" }, { name: "Wink", presetName: "unknown" }] },
          humanoid: { humanBones: [{ bone: "hips", node: 0 }, { bone: "head", node: 0 }] },
        },
      };
    }
  });
}

export async function makeVrma(seconds: number): Promise<Uint8Array> {
  const glb = await makeGlb({ clips: [{ name: "clip", seconds }] });
  return patchGlbJson(glb, (j) => {
    j["extensionsUsed"] = ["VRMC_vrm_animation"];
    j["extensions"] = { VRMC_vrm_animation: { specVersion: "1.0", humanoid: { humanBones: {} } } };
  });
}

export const PNG_1PX = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4,
  0x89, 0, 0, 0, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0, 1, 0, 0, 5, 0, 1, 0x0d, 0x0a, 0x2d, 0xb4, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

export function asepriteJson(tags: { name: string; from: number; to: number; direction?: string }[], frames = 6, image = "sprite.png") {
  return {
    frames: Array.from({ length: frames }, (_, i) => ({ filename: `s ${i}.aseprite`, frame: { x: i * 32, y: 0, w: 32, h: 32 }, duration: 100 + i })),
    meta: { app: "https://www.aseprite.org/", image, size: { w: 32 * frames, h: 32 }, frameTags: tags },
  };
}

export function texturePackerJson(names: string[], image = "sprite.png") {
  return {
    frames: Object.fromEntries(names.map((n, i) => [n, { frame: { x: i * 32, y: 0, w: 32, h: 32 } }])),
    meta: { app: "https://www.codeandweb.com/texturepacker", image },
  };
}

export async function tempDir(): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "inob-scan-"));
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

export async function writeFolder(dir: string, files: Record<string, string | Uint8Array>): Promise<void> {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content);
  }
}
