// Node scanner: one object folder -> manifest.json, a tree -> every folder + objects-index.json.
import { readFile, writeFile, readdir, stat, lstat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { parseObjectYaml, objectId, type Manifest, type ModelType, type ObjectConfig, type ManifestAction } from "@inob/core";
import { sha256 } from "./hash.js";
import { scanGlb } from "./scan-glb.js";
import { scanVrm, scanVrma } from "./scan-vrm.js";
import { scanSpriteJson } from "./sprite-core.js";
import { buildManifest, serializeManifest, type ModelScan } from "./manifest-core.js";
import { serializeIndex, type IndexEntry } from "./index-write.js";
import type { FileEntry } from "./checks.js";

export const SKIP_DIRS = new Set(["node_modules", "dist", ".git", ".kiro", "coverage", ".vite", ".cache", "fixtures"]);

export const toPosix = (p: string) => p.split(path.sep).join("/");

export function modelTypeOf(model: string): ModelType | null {
  if (/\.glb$/i.test(model)) return "glb";
  if (/\.vrm$/i.test(model)) return "vrm";
  if (/\.json$/i.test(model)) return "sprite";
  return null;
}

/** Every file in a folder (recursive), as posix paths relative to it. Symlinks are listed, not followed. */
export async function listFiles(dir: string, rel = ""): Promise<(FileEntry & { symlink: boolean })[]> {
  const out: (FileEntry & { symlink: boolean })[] = [];
  for (const ent of await readdir(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${ent.name}` : ent.name;
    const full = path.join(dir, r);
    if (ent.isSymbolicLink()) { out.push({ path: r, size: 0, symlink: true }); continue; }
    if (ent.isDirectory()) { if (!SKIP_DIRS.has(ent.name)) out.push(...await listFiles(dir, r)); continue; }
    if (ent.isFile()) out.push({ path: r, size: (await stat(full)).size, symlink: false });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Every folder below `root` that holds an object.yaml (4.1, 16.6). Object folders are not searched further. */
export async function findObjectFolders(root: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string) => {
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
    if (entries.some((e) => e.isFile() && e.name === "object.yaml")) { out.push(dir); return; }
    for (const e of entries) if (e.isDirectory() && !SKIP_DIRS.has(e.name) && !e.name.startsWith(".")) await walk(path.join(dir, e.name));
  };
  await walk(path.resolve(root));
  return out.sort();
}

export interface ScanResult {
  folder: string;
  config: ObjectConfig;
  manifest: Manifest;
  json: string;
  status: "written" | "unchanged" | "stale" | "missing" | "ok";
}

export class ScanError extends Error {
  constructor(public folder: string, public file: string, message: string, public code = "E_SCAN") { super(message); }
}

/** Scan one object folder. With `check`, compare with the stored manifest and write nothing (16.4). */
export async function scanFolder(folder: string, opts: { check?: boolean } = {}): Promise<ScanResult> {
  const yamlPath = path.join(folder, "object.yaml");
  const parsed = parseObjectYaml(await readFile(yamlPath, "utf8"));
  if (!parsed.ok) throw new ScanError(folder, "object.yaml", parsed.errors.map((e) => `${e.path || "-"} ${e.message}`).join("; "));
  const cfg = parsed.value;
  const type = modelTypeOf(cfg.model);
  if (!type) throw new ScanError(folder, "object.yaml", `model must end in .glb, .vrm, or .json (got ${cfg.model})`, "E_MODEL_EXT");

  const modelRel = toPosix(path.normalize(cfg.model));
  const modelPath = path.join(folder, cfg.model);
  let bytes: Uint8Array;
  try { bytes = new Uint8Array(await readFile(modelPath)); } catch (e) {
    throw new ScanError(folder, modelRel, `cannot read model ${modelRel}: ${(e as Error).message}`, "E_FILE_MISSING");
  }
  const hashes: Record<string, string> = { [modelRel]: sha256(bytes) };
  let scan: ModelScan;
  try {
    if (type === "glb") scan = await scanGlb(bytes);
    else if (type === "vrm") {
      scan = await scanVrm(bytes);
      const vrmas = await listVrma(folder);
      const names = new Set(scan.actions.map((a) => a.name));
      const extra: ManifestAction[] = [];
      for (const v of vrmas) {
        const vb = new Uint8Array(await readFile(path.join(folder, v)));
        hashes[v] = sha256(vb);
        const act = scanVrma(path.basename(v), v, vb);
        if (names.has(act.name)) { (scan.warnings ??= []).push(`duplicate clip "${act.name}" ignored`); continue; }
        names.add(act.name);
        extra.push(act);
      }
      scan = { ...scan, actions: [...scan.actions, ...extra] };
    } else {
      const s = scanSpriteJson(JSON.parse(new TextDecoder().decode(bytes)));
      const imageRel = toPosix(path.normalize(path.join(path.dirname(cfg.model), s.image)));
      const imagePath = path.join(folder, imageRel);
      if (!existsSync(imagePath)) throw new ScanError(folder, imageRel, `sprite image ${imageRel} named in meta.image is missing`, "E_FILE_MISSING"); // 15.5
      hashes[imageRel] = sha256(new Uint8Array(await readFile(imagePath)));
      scan = { actions: s.actions, mouth: s.mouth, warnings: s.warnings };
    }
  } catch (e) {
    if (e instanceof ScanError) throw e;
    throw new ScanError(folder, modelRel, `cannot scan ${modelRel}: ${(e as Error).message}`);          // 13.6
  }

  const files = await listFiles(folder);
  const sounds = files.filter((f) => f.path.startsWith("sounds/") && /\.(ogg|mp3|wav)$/i.test(f.path)).map((f) => f.path);
  const has_voice_ref = files.some((f) => f.path === "voice/ref.wav") && files.some((f) => f.path === "voice/ref.txt");
  const manifest = buildManifest(objectId(cfg, path.basename(folder)), type, scan, hashes, cfg, { sounds, has_voice_ref });
  const json = serializeManifest(manifest);

  const target = path.join(folder, "manifest.json");
  const existing = existsSync(target) ? await readFile(target, "utf8") : null;
  if (opts.check) {
    const status = existing === null ? "missing" : existing.replace(/\r\n/g, "\n") === json ? "ok" : "stale";
    return { folder, config: cfg, manifest, json, status };
  }
  if (existing !== null && existing.replace(/\r\n/g, "\n") === json) return { folder, config: cfg, manifest, json, status: "unchanged" };
  await writeFile(target, json, "utf8");
  return { folder, config: cfg, manifest, json, status: "written" };
}

async function listVrma(folder: string): Promise<string[]> {
  const dir = path.join(folder, "animations");
  try {
    const st = await lstat(dir);
    if (!st.isDirectory()) return [];
  } catch { return []; }
  return (await readdir(dir)).filter((n) => /\.vrma$/i.test(n)).sort().map((n) => `animations/${n}`);
}

export interface TreeResult { results: ScanResult[]; errors: ScanError[]; indexes: string[] }

/** Scan every object folder below `root` and write objects-index.json next to them (73.1). */
export async function scanTree(root: string, opts: { check?: boolean; log?: (s: string) => void } = {}): Promise<TreeResult> {
  const log = opts.log ?? (() => {});
  const results: ScanResult[] = [];
  const errors: ScanError[] = [];
  for (const folder of await findObjectFolders(root)) {
    try {
      const r = await scanFolder(folder, opts);
      results.push(r);
      log(`${r.status.padEnd(9)} ${toPosix(path.relative(root, path.join(folder, "manifest.json")))}`);
    } catch (e) {
      const se = e instanceof ScanError ? e : new ScanError(folder, "", String(e));
      errors.push(se);
      log(`error     ${toPosix(path.relative(root, folder))}/${se.file}: ${se.message}`);
    }
  }
  const indexes: string[] = [];
  if (!opts.check) {
    const byParent = new Map<string, IndexEntry[]>();
    for (const r of results) {
      const parent = path.dirname(r.folder);
      const list = byParent.get(parent) ?? [];
      list.push({ id: r.manifest.object_id, folder: path.basename(r.folder), name: r.config.name, tags: r.config.tags ?? [], model_type: r.manifest.model_type });
      byParent.set(parent, list);
    }
    for (const [parent, entries] of byParent) {
      const file = path.join(parent, "objects-index.json");
      const text = serializeIndex(entries);
      const old = existsSync(file) ? await readFile(file, "utf8") : null;
      if (old?.replace(/\r\n/g, "\n") !== text) await writeFile(file, text, "utf8");
      indexes.push(file);
    }
  }
  return { results, errors, indexes };
}
