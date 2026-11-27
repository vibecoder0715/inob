#!/usr/bin/env node
// inob-scan <root> [--check]: write manifest.json for every object folder (or only check them).
import path from "node:path";
import { scanTree } from "./scan-folder.js";

const args = process.argv.slice(2);
const root = args.find((a) => !a.startsWith("--")) ?? ".";
const check = args.includes("--check");

const { results, errors } = await scanTree(root, { check, log: (s) => console.log(s) });
const bad = results.filter((r) => r.status === "missing" || r.status === "stale");
console.log(`${results.length} object folder(s) under ${path.resolve(root)}; ${errors.length} error(s)${check ? `; ${bad.length} missing or stale` : ""}`);
process.exit(errors.length > 0 || (check && bad.length > 0) ? 1 : 0);
