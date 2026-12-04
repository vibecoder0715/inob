#!/usr/bin/env node
// Builds the workspace packages, portal landing page, Dr. Bonez (/dr-bonez/), and Slash It Out! (/slash-it-out/).
import { spawnSync } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..");

function run(cmd, args, cwd, env = {}) {
  const isWin = process.platform === "win32";
  const bin = isWin ? (process.env["ComSpec"] || "cmd.exe") : cmd;
  const finalArgs = isWin ? ["/d", "/c", cmd, ...args] : args;
  const res = spawnSync(bin, finalArgs, {
    cwd,
    env: { ...process.env, ...env },
    stdio: "inherit",
  });
  if (res.error) { console.error(res.error); process.exit(1); }
  if (res.status !== 0) process.exit(res.status ?? 1);
}

console.log("[portal-build] 1/4 Building TypeScript skeleton & tool packages...");
run("npm", ["run", "build"], root);

console.log("[portal-build] 2/4 Building landing portal (/)...");
run("npx", ["vite", "build", "--config", path.join("skeleton-tools", "portal", "vite.config.ts")], root);

console.log("[portal-build] 3/4 Building Dr. Bonez (/dr-bonez/)...");
run("npm", ["run", "build", "--workspace", "dr-bonez"], root, { VITE_BASE: "/dr-bonez/" });

console.log("[portal-build] 4/4 Building Slash It Out! (/slash-it-out/)...");
run("npm", ["run", "build", "--workspace", "slash-it-out"], root, { VITE_BASE: "/slash-it-out/" });

console.log("[portal-build] Done!");
