#!/usr/bin/env node
// Generates the sample models used by the template and the playground. No downloads.
// Output is original work of this repository (CC0). Re-run any time: output is deterministic.
//   node scripts/make-sample-assets.mjs
import { Document, NodeIO } from "@gltf-transform/core";
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");

// ---------- GLB: a blob creature with parts, morph targets, and clips ----------
function sphere(radius, seg = 16, ring = 12) {
  const pos = [], idx = [];
  for (let r = 0; r <= ring; r++) {
    const v = r / ring, phi = v * Math.PI;
    for (let s = 0; s <= seg; s++) {
      const u = s / seg, th = u * Math.PI * 2;
      pos.push(radius * Math.sin(phi) * Math.cos(th), radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(th));
    }
  }
  for (let r = 0; r < ring; r++) for (let s = 0; s < seg; s++) {
    const a = r * (seg + 1) + s, b = a + seg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return { pos: new Float32Array(pos), idx: new Uint16Array(idx) };
}

function makeBlob(file, { color, name }) {
  const doc = new Document();
  const buf = doc.createBuffer();
  const scene = doc.createScene("Scene");
  const mat = (c, rough = 0.6) => doc.createMaterial().setBaseColorFactor([...c, 1]).setRoughnessFactor(rough).setMetallicFactor(0);
  const meshOf = (meshName, geo, material, targets = {}) => {
    const prim = doc.createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(geo.pos).setBuffer(buf))
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(geo.idx).setBuffer(buf))
      .setMaterial(material);
    for (const [tName, delta] of Object.entries(targets)) {
      prim.addTarget(doc.createPrimitiveTarget(tName).setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(delta).setBuffer(buf)));
    }
    const mesh = doc.createMesh(meshName).addPrimitive(prim);
    if (Object.keys(targets).length) mesh.setExtras({ targetNames: Object.keys(targets) }).setWeights(Object.keys(targets).map(() => 0));
    return mesh;
  };

  // Body with morph targets: aa (mouth open = squash lower half), ih, ou, happy, angry.
  const body = sphere(0.5, 24, 16);
  const n = body.pos.length / 3;
  const delta = (fn) => { const d = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const [x, y, z] = [body.pos[i * 3], body.pos[i * 3 + 1], body.pos[i * 3 + 2]]; const [dx, dy, dz] = fn(x, y, z); d[i * 3] = dx; d[i * 3 + 1] = dy; d[i * 3 + 2] = dz; } return d; };
  const targets = {
    aa: delta((x, y, z) => (z > 0.2 && y < 0 ? [0, -0.12, 0.02] : [0, 0, 0])),
    ih: delta((x, y, z) => (z > 0.2 && y < 0 ? [x * 0.15, -0.04, 0] : [0, 0, 0])),
    ou: delta((x, y, z) => (z > 0.2 && y < 0 ? [-x * 0.2, -0.06, 0.04] : [0, 0, 0])),
    happy: delta((x, y) => [0, y > 0 ? 0.04 : -0.02, 0]),
    angry: delta((x, y) => [x * 0.06, y > 0.25 ? -0.05 : 0, 0]),
  };
  const bodyNode = doc.createNode("Body").setMesh(meshOf("Body", body, mat(color), targets)).setTranslation([0, 0.5, 0]);
  const eye = sphere(0.09, 10, 8);
  const eyeL = doc.createNode("EyeL").setMesh(meshOf("EyeL", eye, mat([1, 1, 0.9], 0.2))).setTranslation([-0.17, 0.66, 0.42]);
  const eyeR = doc.createNode("EyeR").setMesh(meshOf("EyeR", eye, mat([1, 1, 0.9], 0.2))).setTranslation([0.17, 0.66, 0.42]);
  const hornGeo = sphere(0.08, 8, 6);
  const horn = doc.createNode("Horn").setMesh(meshOf("Horn", hornGeo, mat([0.9, 0.85, 0.7]))).setTranslation([0, 1.02, 0]).setScale([1, 1.8, 1]);
  const rig = doc.createNode(name).addChild(bodyNode).addChild(eyeL).addChild(eyeR).addChild(horn);
  scene.addChild(rig);

  // Clips animate the rig node: Idle (bob, loop), Hit (knock back), Taunt (wiggle), Roar (swell), Death (fall).
  const clip = (clipName, times, path, values) => {
    const s = doc.createAnimationSampler()
      .setInput(doc.createAccessor().setType("SCALAR").setArray(new Float32Array(times)).setBuffer(buf))
      .setOutput(doc.createAccessor().setType(path === "rotation" ? "VEC4" : "VEC3").setArray(new Float32Array(values)).setBuffer(buf))
      .setInterpolation("LINEAR");
    const ch = doc.createAnimationChannel().setTargetNode(rig).setTargetPath(path).setSampler(s);
    doc.createAnimation(clipName).addSampler(s).addChannel(ch);
  };
  const q = (deg) => { const a = (deg * Math.PI) / 360; return [0, 0, Math.sin(a), Math.cos(a)]; };
  const qx = (deg) => { const a = (deg * Math.PI) / 360; return [Math.sin(a), 0, 0, Math.cos(a)]; };
  clip("Idle", [0, 1, 2], "translation", [0, 0, 0, 0, 0.05, 0, 0, 0, 0]);
  clip("Hit", [0, 0.1, 0.45], "translation", [0, 0, 0, 0, 0.05, -0.25, 0, 0, 0]);
  clip("Taunt", [0, 0.2, 0.4, 0.6, 0.8], "rotation", [...q(0), ...q(15), ...q(-15), ...q(15), ...q(0)]);
  clip("Roar", [0, 0.3, 0.9], "scale", [1, 1, 1, 1.25, 1.2, 1.25, 1, 1, 1]);
  clip("Death", [0, 0.8], "rotation", [...qx(0), ...qx(-85)]);

  mkdirSync(path.dirname(file), { recursive: true });
  return new NodeIO().writeBinary(doc).then((bytes) => { writeFileSync(file, bytes); console.log(`wrote ${path.relative(root, file)}`); });
}

// ---------- PNG sprite sheet: a ghost with idle / talk / mouth_open / hit tags ----------
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function png(w, h, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

function makeGhost(dir) {
  const F = 64, frames = 8, W = F * frames, H = F;
  const img = Buffer.alloc(W * H * 4);
  const put = (x, y, r, g, b, a = 255) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; img[i] = r; img[i + 1] = g; img[i + 2] = b; img[i + 3] = a; };
  // frame specs: [bobY, mouthOpen 0..1, tint]
  const spec = [[0, 0, 0], [-2, 0, 0], [-3, 0, 0], [-2, 0, 0], [0, 0.6, 0], [0, 1, 0], [0, 1, 0], [2, 0.3, 1]];
  spec.forEach(([bob, mouth, hit], f) => {
    const ox = f * F, cx = 32, cy = 28 + bob;
    for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) {
      const dx = x - cx, dy = y - cy;
      const head = dx * dx + dy * dy < 20 * 20 && dy < 6;
      const skirt = Math.abs(dx) < 20 && dy >= 0 && dy < 24 - 4 * Math.abs(Math.sin((dx + f * 3) / 3));
      if (head || skirt) put(ox + x, y, hit ? 255 : 235, hit ? 170 : 240, hit ? 170 : 255, 235);
    }
    for (const ex of [-7, 7]) for (let y = -3; y <= 3; y++) for (let x = -2; x <= 2; x++) if (x * x / 4 + y * y / 9 <= 1) put(ox + cx + ex + x, cy - 4 + y, 30, 20, 50);
    const mh = Math.round(1 + mouth * 6);
    for (let y = 0; y < mh; y++) for (let x = -4; x <= 4; x++) if (x * x / 16 + (y - mh / 2) ** 2 / ((mh / 2 + 0.5) ** 2) <= 1) put(ox + cx + x, cy + 6 + y, 60, 20, 60);
  });
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "sprite.png"), png(W, H, img));
  const json = {
    frames: spec.map((_, i) => ({ filename: `ghost ${i}.aseprite`, frame: { x: i * F, y: 0, w: F, h: F }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: F, h: F }, sourceSize: { w: F, h: F }, duration: i < 4 ? 180 : 120 })),
    meta: {
      app: "inob make-sample-assets", version: "1", image: "sprite.png", format: "RGBA8888", size: { w: W, h: H }, scale: "1",
      frameTags: [
        { name: "idle", from: 0, to: 3, direction: "pingpong" },
        { name: "talk", from: 4, to: 6, direction: "forward" },
        { name: "mouth_open", from: 5, to: 5, direction: "forward" },
        { name: "hit", from: 7, to: 7, direction: "forward" },
      ],
    },
  };
  writeFileSync(path.join(dir, "sprite.json"), JSON.stringify(json, null, 2) + "\n");
  console.log(`wrote ${path.relative(root, path.join(dir, "sprite.png"))} + sprite.json`);
}

// A tiny "hit" sound: 120 ms decaying noise burst, 8-bit WAV.
function makeHitWav(file) {
  const rate = 22050, n = Math.round(rate * 0.12);
  const data = Buffer.alloc(n);
  let seed = 7;
  for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; const env = Math.exp(-i / (n / 5)); data[i] = 128 + Math.round(((seed / 0x7fffffff) * 2 - 1) * 110 * env); }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + n, 4); h.write("WAVE", 8); h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate, 28); h.writeUInt16LE(1, 32); h.writeUInt16LE(8, 34); h.write("data", 36); h.writeUInt32LE(n, 40);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, Buffer.concat([h, data]));
  console.log(`wrote ${path.relative(root, file)}`);
}

const tpl = path.join(root, "skeleton/templates/object-template");
await makeBlob(path.join(tpl, "model.glb"), { color: [0.35, 0.75, 0.3], name: "Blob" });
makeHitWav(path.join(tpl, "sounds/hit.wav"));
const play = path.join(root, "skeleton/examples/playground/public/objects");
await makeBlob(path.join(play, "grub/model.glb"), { color: [0.45, 0.7, 0.25], name: "Grub" });
makeHitWav(path.join(play, "grub/sounds/hit.wav"));
makeGhost(path.join(play, "boo"));
