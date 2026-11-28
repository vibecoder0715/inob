import { defineConfig } from "vite";

// /api/* goes to the local dev proxy (npm run dev:proxy), which holds the keys.
export default defineConfig({
  root: __dirname,
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://127.0.0.1:8787", changeOrigin: false, rewrite: (p) => p.replace(/^\/api/, "") } },
  },
  build: { target: "es2022", outDir: "dist", emptyOutDir: true },
  esbuild: { target: "es2022" },
  optimizeDeps: { esbuildOptions: { target: "es2022" } },
});
