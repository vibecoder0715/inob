#!/usr/bin/env node
// Scaffold a new object folder from skeleton/templates/object-template (Requirement 72).
//   npm run new:object -- <target-folder> <id> ["Display Name"]
// Refuses an existing target and an invalid id. Then run `npm run scan` and `npm run validate:assets`.
import { cpSync, existsSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";

const [target, id, name] = process.argv.slice(2);
if (!target || !id) {
  console.error('usage: npm run new:object -- <target-folder> <id> ["Display Name"]');
  process.exit(2);
}
if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) {
  console.error(`id "${id}" must match ^[a-z0-9][a-z0-9-]{0,63}$ (lowercase letters, digits, dashes)`);
  process.exit(2);
}
const dest = path.resolve(target);
if (existsSync(dest)) {
  console.error(`${dest} already exists; pick a new folder`);
  process.exit(2);
}
const src = path.resolve("skeleton/templates/object-template");
cpSync(src, dest, { recursive: true });
rmSync(path.join(dest, "manifest.json"), { force: true });
const yamlPath = path.join(dest, "object.yaml");
const display = name ?? id.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
const yaml = readFileSync(yamlPath, "utf8")
  .replace(/^name: .*$/m, `name: ${JSON.stringify(display)}`)
  .replace(/^id: .*$/m, `id: ${id}`);
writeFileSync(yamlPath, yaml);
console.log(`created ${dest}\nnext: replace model.glb, edit object.yaml, then run\n  npm run scan\n  npm run validate:assets`);
