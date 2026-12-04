import { cpSync, existsSync, readFileSync } from "node:fs";
import { join, normalize } from "node:path";
import { createRequire } from "node:module";
import { defineConfig, type Plugin } from "vite";
import { inobServerPlugin } from "@inob/proxy/vite";
import { localServices } from "./scripts/local-services";

/**
 * objects/ lives inside the Vite root, so keep Vite's static server away from it: object files
 * (object.yaml may hold keys) are only ever served by the inob server under /api, folder-isolated.
 */
function keepObjectsPrivate(): Plugin {
  const deny = (url = "") => /^\/objects(\/|$)/.test(url.split("?")[0] ?? "");
  return {
    name: "slash-it-out:objects-private",
    configureServer(s) { s.middlewares.use((req, res, next) => (deny(req.url) ? (res.statusCode = 404, res.end()) : next())); },
    configurePreviewServer(s) { s.middlewares.use((req, res, next) => (deny(req.url) ? (res.statusCode = 404, res.end()) : next())); },
  };
}

/** Self-host the MediaPipe wasm runtime at /mediapipe/wasm (dev/preview: served from node_modules; build: copied). */
function mediapipeWasm(): Plugin {
  const dir = () => join(createRequire(import.meta.url).resolve("@mediapipe/tasks-vision"), "..", "wasm");
  const serve = (req: { url?: string | undefined }, res: { statusCode: number; setHeader(k: string, v: string): void; end(b?: unknown): void }, next: () => void) => {
    const url = (req.url ?? "").split("?")[0] ?? "";
    const match = /(?:^|\/)mediapipe\/wasm\/(.+)$/.exec(url);
    if (!match) return next();
    const name = normalize(match[1]!);
    if (!name || name.includes("..") || /[\\/]/.test(name)) { res.statusCode = 404; res.end(); return; }
    const file = join(dir(), name);
    if (!existsSync(file)) { res.statusCode = 404; res.end(); return; }
    res.setHeader("Content-Type", name.endsWith(".wasm") ? "application/wasm" : "text/javascript; charset=utf-8");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Cache-Control", "no-cache");
    res.end(readFileSync(file));
  };
  let outDir = "dist";
  return {
    name: "slash-it-out:mediapipe-wasm",
    configResolved(c) { outDir = c.build.outDir; },
    configureServer(s) { s.middlewares.use(serve); },
    configurePreviewServer(s) { s.middlewares.use(serve); },
    writeBundle() { cpSync(dir(), join(import.meta.dirname, outDir, "mediapipe", "wasm"), { recursive: true }); },
  };
}

export default defineConfig({
  root: import.meta.dirname,
  base: process.env["VITE_BASE"] || "/",
  plugins: [keepObjectsPrivate(), mediapipeWasm(), inobServerPlugin({ objectsDir: "./objects" }), localServices()],
  server: { port: 5182 },
  preview: { port: 4182 },
  build: { target: "es2022", outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  esbuild: { target: "es2022" },
  optimizeDeps: { esbuildOptions: { target: "es2022" }, exclude: ["@mediapipe/tasks-vision"] },
});
