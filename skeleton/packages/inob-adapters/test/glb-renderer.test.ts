// Renderer logic in Node: a hand-built three.js scene, no WebGL. Covers play fallback, parts,
// highlight/opacity restore, mouth morphs, pick, and detach/attach.
import { describe, it, expect, vi } from "vitest";
import * as THREE from "three";
import type { Manifest } from "@inob/core";
import { GlbRenderer } from "../src/render/glb-renderer.js";
import type { StageContext } from "../src/render/render-adapter.js";

class TestGlb extends GlbRenderer {
  build(stage: StageContext, manifest: Manifest) {
    this.stage = stage;
    this.manifest = manifest;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.morphAttributes["position"] = [geo.getAttribute("position").clone() as THREE.BufferAttribute];
    const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x888888 }));
    body.name = "Body";
    body.morphTargetDictionary = { aa: 0 };
    body.morphTargetInfluences = [0];
    const heart = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: 0xff0000 }));
    heart.name = "Heart";
    heart.position.set(0, 0.2, 0.6);
    const root = new THREE.Group();
    root.add(body, heart);
    const clip = new THREE.AnimationClip("Wave", 1, [new THREE.NumberKeyframeTrack("Body.position[x]", [0, 1], [0, 0.1])]);
    this.setup(root, [clip], manifest);
    return { body, heart };
  }
  get modelRoot() { return this.root; }
}

const manifest: Manifest = {
  manifest_version: 1, scanner_version: "t", object_id: "m", model_type: "glb", source_hashes: { "model.glb": "x" },
  actions: [{ name: "Wave", source: "clip", duration_ms: 1000 }, { name: "hop", source: "procedural", duration_ms: 450 }, { name: "idle-bob", source: "procedural", duration_ms: 2000, loop: true }],
  expressions: ["aa"], parts: [{ name: "Heart", kind: "mesh" }, { name: "Body", kind: "mesh" }], bones: [],
  mouth: [{ shape: "aa", meshes: ["Body"] }], sounds: [], has_voice_ref: false, warnings: [],
};

function stage(): StageContext {
  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
  camera.position.set(0, 1, 5);
  camera.lookAt(0, 0.8, 0);
  camera.updateMatrixWorld();
  return { scene: new THREE.Scene(), camera, layer2d: null, size: () => ({ w: 800, h: 800 }), reducedMotion: () => false };
}

describe("GlbRenderer (Node, no WebGL)", () => {
  it("adds itself to the scene, lists parts, and falls back on unknown actions", () => {
    const st = stage();
    const r = new TestGlb();
    r.build(st, manifest);
    expect(st.scene.children).toContain(r.modelRoot);
    expect(r.getParts().sort()).toEqual(["Body", "Heart"]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    r.play("Dance");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"Dance" is not a manifest action'));
    warn.mockRestore();
    r.play("Wave");
    r.play("hop");
    r.update(0.2);
    r.update(1);
  });

  it("highlight and opacity clone materials, and restore the exact original objects", () => {
    const r = new TestGlb();
    const { heart } = r.build(stage(), manifest);
    const original = heart.material;
    r.highlight("Heart", true);
    expect(heart.material).not.toBe(original);
    expect((heart.material as THREE.MeshStandardMaterial).emissive.getHex()).toBe(0xff7518);
    r.setOpacity(0.5);
    expect((heart.material as THREE.Material).opacity).toBeCloseTo(0.5);
    r.clearHighlights();
    expect(heart.material).not.toBe(original);            // still transparent
    r.setOpacity(1);
    expect(heart.material).toBe(original);                // exact restore (40.12)
  });

  it("unknown part names leave the model unchanged", () => {
    const r = new TestGlb();
    const { heart } = r.build(stage(), manifest);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    r.highlight("Liver", true);
    r.detach("Liver");
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
    expect(r.isDetached("Heart")).toBe(false);
    expect(heart.material).toBeInstanceOf(THREE.MeshStandardMaterial);
  });

  it("mouth morphs, detach/attach, and pick", () => {
    const st = stage();
    const r = new TestGlb();
    const { body, heart } = r.build(st, manifest);
    r.setMouth("aa", 0.7);
    expect(body.morphTargetInfluences![0]).toBeCloseTo(0.7);
    const home = heart.position.clone();
    r.detach("Heart", { instant: true });
    expect(r.isDetached("Heart")).toBe(true);
    expect(heart.position.equals(home)).toBe(false);
    r.attach("Heart");
    expect(heart.position.equals(home)).toBe(true);
    r.modelRoot.updateMatrixWorld(true);
    const b = r.getScreenBounds();
    expect(b).not.toBeNull();
    const hit = r.pick(b!.x + b!.w / 2, b!.y + b!.h / 2);
    expect(hit.hit).toBe(true);
    expect(["Body", "Heart"]).toContain(hit.part);
    expect(r.pick(2, 2)).toEqual({ hit: false, part: null });
  });
});
