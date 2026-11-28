#!/usr/bin/env node
// Browser smoke test over the Chrome DevTools Protocol (no puppeteer). Opens a URL in headless Chrome,
// waits for an expression to be truthy, runs optional steps, prints console errors, saves a screenshot.
//   node scripts/browser-smoke.mjs http://localhost:4173/ [--chrome <path>] [--shot out.png]
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const url = args.find((a) => !a.startsWith("--")) ?? "http://localhost:4173/";
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const chromePath = opt("--chrome", [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((p) => p && existsSync(p)));
const shot = opt("--shot", path.join(os.tmpdir(), "inob-smoke.png"));
if (!chromePath) { console.error("no Chrome/Edge found; pass --chrome <path>"); process.exit(2); }

const profile = mkdtempSync(path.join(os.tmpdir(), "inob-chrome-"));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(chromePath, [
  "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run",
  "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--window-size=1100,700", "--autoplay-policy=no-user-gesture-required", "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch { /* starting */ }
}
if (!target) { console.error("chrome did not start"); chrome.kill(); process.exit(2); }

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map();
const problems = [];
const logs = [];
ws.addEventListener("message", (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === "Runtime.exceptionThrown") problems.push(`exception: ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
  if (msg.method === "Runtime.consoleAPICalled") {
    const text = msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ");
    logs.push(`${msg.params.type}: ${text}`);
    if (msg.params.type === "error") problems.push(`console.error: ${text}`);
  }
  if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") problems.push(`log: ${msg.params.entry.text} ${msg.params.entry.url ?? ""}`);
});
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;

await send("Runtime.enable");
await send("Log.enable");
await send("Page.enable");
await send("Page.navigate", { url });

let ready = false;
for (let i = 0; i < 60 && !ready; i++) { await sleep(250); ready = !!(await evaluate("document.getElementById('status')?.textContent?.includes('loaded')")); }
const status = await evaluate("document.getElementById('status')?.textContent");
console.log(`status: ${status}`);
const report = {};
if (ready) {
  report.objects = await evaluate("JSON.stringify(globalThis.inob.listObjects())");
  // Drive both objects: click Grub (rules + others.* chain), type to Boo (tier 1 reply).
  await evaluate("globalThis.inob.publish({ name: 'click', target: 'grub', payload: {} })");
  await evaluate("globalThis.inob.say('hello', 'boo')");
  await sleep(1500);
  report.grub = await evaluate("JSON.stringify(globalThis.inob.getObject('grub').state.vars)");
  report.boo = await evaluate("JSON.stringify(globalThis.inob.getObject('boo').state.vars)");
  report.subtitles = await evaluate("[...document.querySelectorAll('#subs .sub')].map(d => d.textContent).join(' | ')");
  report.bounds = await evaluate("JSON.stringify(['grub','boo'].map(id => globalThis.inob.getObject(id).render.getScreenBounds()))");
}
const png = await send("Page.captureScreenshot", { format: "png" });
if (png.result?.data) writeFileSync(shot, Buffer.from(png.result.data, "base64"));
for (const [k, v] of Object.entries(report)) console.log(`${k}: ${v}`);
for (const l of logs.slice(-10)) console.log(`  ${l.slice(0, 200)}`);
for (const p of problems) console.log(`PROBLEM ${p.slice(0, 400)}`);
console.log(`screenshot: ${shot}`);
ws.close();
chrome.kill();
await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* chrome may still hold files */ }
process.exit(ready && problems.length === 0 ? 0 : 1);
