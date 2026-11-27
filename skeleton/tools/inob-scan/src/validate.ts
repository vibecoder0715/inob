// Asset_Validator (Requirements 18, 19): schema, manifest staleness, cross references, security, sizes.
import { readFile, realpath } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { parseObjectYaml, locateYamlPath, parseManifest } from "@inob/core";
import { runChecks, scanSecretsText } from "./checks.js";
import { CODES, sortFindings, type Finding } from "./findings.js";
import { findObjectFolders, listFiles, scanFolder, toPosix, ScanError } from "./scan-folder.js";

export interface ValidateOptions { fix?: boolean; repoRoot?: string }

export async function validateFolder(folder: string, opts: ValidateOptions = {}): Promise<Finding[]> {
  const repoRoot = path.resolve(opts.repoRoot ?? folder);
  const rel = (p: string) => toPosix(path.relative(repoRoot, path.join(folder, p))) || p;
  const yamlFile = rel("object.yaml");
  const text = await readFile(path.join(folder, "object.yaml"), "utf8");
  const findings: Finding[] = [];
  const add = (f: Omit<Finding, "file"> & { file?: string }) => findings.push({ ...f, file: f.file ?? yamlFile });

  // 1. schema (line/column errors)
  const parsed = parseObjectYaml(text);
  if (!parsed.ok) {
    for (const e of parsed.errors) add({ severity: "error", line: e.line ?? 0, column: e.column ?? 0, path: e.path, code: e.code, message: e.message });
    for (const s of scanSecretsText(text)) add({ ...s, file: yamlFile });
    return findings;
  }
  const cfg = parsed.value;

  // 8. symlinks / path escapes (5.9, 61.4)
  const files = await listFiles(folder);
  const real = await realpath(folder);
  for (const f of files.filter((x) => x.symlink)) {
    let target = "";
    try { target = await realpath(path.join(folder, f.path)); } catch { /* dangling */ }
    if (!target || !target.startsWith(real + path.sep)) {
      add({ severity: "error", file: rel(f.path), line: 0, column: 0, path: "", code: CODES.OUTSIDE_FOLDER, message: `${f.path} is a symlink that resolves outside the object folder` });
    }
  }

  // 2. manifest: --fix-manifests regenerates, otherwise --check compares (16.4, 19.8)
  let manifestJson: string | null = null;
  try {
    const r = await scanFolder(folder, { check: !opts.fix });
    if (r.status === "missing") add({ severity: "error", file: rel("manifest.json"), line: 0, column: 0, path: "", code: CODES.MANIFEST, message: "manifest.json is missing: run npm run scan" });
    else if (r.status === "stale") add({ severity: "error", file: rel("manifest.json"), line: 0, column: 0, path: "", code: CODES.STALE, message: "manifest.json is stale: run npm run scan (or validate:assets -- --fix-manifests)" });
    manifestJson = r.json;
  } catch (e) {
    const se = e instanceof ScanError ? e : new ScanError(folder, "", String(e));
    const loc = locateYamlPath(text, "model");
    add({ severity: "error", line: loc?.line ?? 0, column: loc?.column ?? 0, path: "model", code: se.code, message: se.message });
  }
  // Cross-reference against the freshly scanned manifest (what the runtime will see after `npm run scan`).
  const man = manifestJson ? parseManifest(manifestJson) : null;
  if (man && man.ok) {
    for (const f of runChecks(cfg, man.value, files.map(({ path: p, size }) => ({ path: p, size })))) {
      const loc = f.path ? locateYamlPath(text, f.path) : undefined;
      add({ ...f, file: f.file === "object.yaml" ? yamlFile : f.file, line: loc?.line ?? 0, column: loc?.column ?? 0 });
    }
  }

  // 19.4: model and sound files listed in ASSETS-LICENSE.md
  const licensePath = path.join(repoRoot, "ASSETS-LICENSE.md");
  const license = existsSync(licensePath) ? (await readFile(licensePath, "utf8")).replace(/\\/g, "/") : null;
  const assets = [cfg.model, ...Object.values(cfg.sounds ?? {})];
  for (const a of assets) {
    const repoRel = rel(a);
    if (!license || !license.includes(repoRel)) {
      add({ severity: "warning", file: repoRel, line: 0, column: 0, path: "", code: CODES.UNLICENSED, message: `${repoRel} is not listed in ASSETS-LICENSE.md` });
    }
  }
  return findings;
}

export async function validateTree(root: string, opts: ValidateOptions = {}): Promise<{ findings: Finding[]; errors: number; warnings: number; folders: string[] }> {
  const repoRoot = path.resolve(opts.repoRoot ?? root);
  const folders = await findObjectFolders(root);
  const findings: Finding[] = [];
  for (const folder of folders) findings.push(...await validateFolder(folder, { ...opts, repoRoot }));
  const sorted = sortFindings(findings);
  return {
    findings: sorted,
    errors: sorted.filter((f) => f.severity === "error").length,
    warnings: sorted.filter((f) => f.severity === "warning").length,
    folders,
  };
}
