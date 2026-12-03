import { defineConfig, type Plugin } from "vite";
import { inobServerPlugin } from "@inob/proxy/vite";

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

export default defineConfig({
  root: import.meta.dirname,
  plugins: [keepObjectsPrivate(), inobServerPlugin({ objectsDir: "./objects" })],
  server: { port: 5181 },
  preview: { port: 4181 },
  build: { target: "es2022", outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  esbuild: { target: "es2022" },
  optimizeDeps: { esbuildOptions: { target: "es2022" } },
});
