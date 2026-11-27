#!/usr/bin/env node
// inob-validate <root> [--json] [--fix-manifests]: the validate:assets CLI (Requirements 18, 19).
import { validateTree } from "./validate.js";
import { formatLine } from "./findings.js";

const args = process.argv.slice(2);
const root = args.find((a) => !a.startsWith("--")) ?? ".";
const json = args.includes("--json");
const fix = args.includes("--fix-manifests");

const { findings, errors, warnings, folders } = await validateTree(root, { fix, repoRoot: root });
if (json) console.log(JSON.stringify(findings, null, 2));
else {
  for (const f of findings) console.log(formatLine(f));
  console.log(`${folders.length} object folder(s): ${errors} error(s), ${warnings} warning(s)`);
}
process.exit(errors > 0 ? 1 : 0);
