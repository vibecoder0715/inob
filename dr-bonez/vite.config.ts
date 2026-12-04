import { defineConfig, type Plugin } from "vite";
import { inobServerPlugin } from "@inob/proxy/vite";
import { WHISPER_PORT, localServices } from "./scripts/local-services.ts";

/**
 * objects/ lives inside the Vite root, so keep Vite's static server away from it: object files
 * (object.yaml may hold keys) are only ever served by the inob server under /api, folder-isolated.
 */
function keepObjectsPrivate(): Plugin {
  const deny = (url = "") => /^\/objects(\/|$)/.test(url.split("?")[0] ?? "");
  return {
    name: "dr-bonez:objects-private",
    configureServer(s) { s.middlewares.use((req, res, next) => (deny(req.url) ? (res.statusCode = 404, res.end()) : next())); },
    configurePreviewServer(s) { s.middlewares.use((req, res, next) => (deny(req.url) ? (res.statusCode = 404, res.end()) : next())); },
  };
}

// The browser reaches the local Whisper server same-origin (no CORS, and it works from a phone on the LAN).
const whisperProxy = { "/whisper": { target: `http://127.0.0.1:${WHISPER_PORT}`, changeOrigin: true, rewrite: (p: string) => p.replace(/^\/whisper/, "") } };

export default defineConfig({
  root: import.meta.dirname,
  base: process.env["VITE_BASE"] || "/",
  plugins: [keepObjectsPrivate(), inobServerPlugin({ objectsDir: "./objects" }), localServices(`${import.meta.dirname}/objects/dr-bonez`)],
  server: { port: 5181, proxy: whisperProxy },
  preview: { port: 4181, proxy: whisperProxy },
  build: { target: "es2022", outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  esbuild: { target: "es2022" },
  optimizeDeps: { esbuildOptions: { target: "es2022" } },
});
