#!/usr/bin/env node
// Unified single-process server for Render (and local production testing):
// - Shares one @inob/proxy registry (Dr. Bonez + Slash It Out objects), Gemini multi-key rotator,
//   and 100 req/user/day AI rate limiter under /api.
// - Serves landing portal at /, Dr. Bonez at /dr-bonez/, Slash It Out! at /slash-it-out/, and portal media.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createInobServer, isCloudMode, loadEnvFile, mimeOf } from "@inob/proxy";
import { resolveInside } from "@inob/scan";

const ROOT = path.resolve(import.meta.dirname, "..", "..");

const EXTRA_MIME = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  wasm: "application/wasm",
  woff: "font/woff",
  woff2: "font/woff2",
  map: "application/json",
};

function contentTypeOf(filePath) {
  const ext = filePath.split(".").pop()?.toLowerCase() ?? "";
  return EXTRA_MIME[ext] ?? mimeOf(filePath);
}

async function sendFile(res, filePath, cacheControl = "public, max-age=300") {
  const ctype = contentTypeOf(filePath);
  const headers = {
    "content-type": ctype,
    "cache-control": cacheControl,
    "x-content-type-options": "nosniff",
  };
  if (ctype.startsWith("text/html")) {
    headers["permissions-policy"] = "microphone=(self), camera=(self)";
  }
  if (ctype.startsWith("text/javascript") || ctype === "application/wasm") {
    headers["access-control-allow-origin"] = "*";
    headers["cross-origin-resource-policy"] = "cross-origin";
  }
  res.writeHead(200, headers);
  await new Promise((resolve, reject) => {
    const s = createReadStream(filePath);
    s.on("error", reject);
    s.on("end", resolve);
    s.pipe(res);
  });
}

async function serveSpaMount(req, res, mountDir, relPath) {
  if (!existsSync(mountDir)) {
    res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
    res.end(`App bundle not built at ${mountDir}. Run "npm run build:render" first.`);
    return;
  }
  const clean = relPath.replace(/^\/+/, "");
  let resolved = clean ? await resolveInside(mountDir, clean) : null;
  if (resolved && statSync(resolved).isDirectory()) resolved = null;
  const fallback = !clean || !clean.includes(".") ? await resolveInside(mountDir, "index.html") : null;
  const target = resolved ?? fallback;
  if (!target) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const cache = target.endsWith(".html") ? "no-cache" : "public, max-age=3600";
  await sendFile(res, target, cache);
}

export async function startPortalServer(opts = {}) {
  const root = opts.root ?? ROOT;
  loadEnvFile(root);

  const cloud = opts.hosted ?? isCloudMode();
  const port = Number(opts.port ?? process.env["PORT"] ?? 8787);
  const host = opts.host ?? process.env["HOST"] ?? "0.0.0.0";

  const bonezObjects = path.join(root, "dr-bonez", "objects");
  const slashObjects = path.join(root, "slash-it-out", "objects");
  const portalDist = path.join(root, "skeleton-tools", "portal", "dist");
  const bonezDist = path.join(root, "dr-bonez", "dist");
  const slashDist = path.join(root, "slash-it-out", "dist");
  const slashWasmDist = path.join(slashDist, "mediapipe", "wasm");
  const slashWasmNode = path.join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
  const docsMedia = path.join(root, "docs", "assets");

  const allowedOrigins = opts.allowedOrigins ?? [
    ...(process.env["RENDER_EXTERNAL_URL"] ? [process.env["RENDER_EXTERNAL_URL"]] : []),
    ...(process.env["ALLOWED_ORIGINS"] ? process.env["ALLOWED_ORIGINS"].split(",").map((s) => s.trim()).filter(Boolean) : []),
  ];

  const inob = await createInobServer({
    objectsDir: bonezObjects,
    objectsDirs: [bonezObjects, slashObjects],
    base: "/api",
    watch: false,
    warmup: !cloud,
    hosted: cloud,
    trustProxy: true,
    skipLocal: cloud,
    limits: opts.limits ?? { perMinute: 30, daily: 100, globalDaily: 20_000 },
    ...(allowedOrigins.length ? { allowedOrigins } : {}),
  });

  const server = createServer((req, res) => {
    inob.middleware(req, res, async () => {
      try {
        const rawUrl = req.url ?? "/";
        let pathname;
        try {
          pathname = decodeURIComponent((rawUrl.split("?")[0] ?? "/") || "/");
        } catch {
          res.writeHead(400);
          res.end("Bad request");
          return;
        }

        if (req.method !== "GET" && req.method !== "HEAD") {
          res.writeHead(404);
          res.end();
          return;
        }

        if (pathname === "/health") {
          res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
          res.end(JSON.stringify({ ok: true, objects: inob.registry.listPublicObjects().length, apps: ["dr-bonez", "slash-it-out"] }));
          return;
        }

        // Never fall back to index.html for missing local helper routes (/whisper/*) or unmatched /api/* routes.
        if (pathname === "/whisper" || pathname.startsWith("/whisper/") || pathname === "/api" || pathname.startsWith("/api/")) {
          res.writeHead(404, { "content-type": "application/json", "cache-control": "no-store" });
          res.end(JSON.stringify({ ok: false, error: "not_found" }));
          return;
        }

        if (pathname === "/dr-bonez") {
          res.writeHead(302, { location: "/dr-bonez/" });
          res.end();
          return;
        }
        if (pathname.startsWith("/dr-bonez/")) {
          await serveSpaMount(req, res, bonezDist, pathname.slice("/dr-bonez/".length));
          return;
        }

        // Serve MediaPipe WASM files at both /slash-it-out/mediapipe/wasm/* and /mediapipe/wasm/* without HTML fallback.
        const wasmMatch = /^(?:\/slash-it-out)?\/mediapipe\/wasm\/(.+)$/.exec(pathname);
        if (wasmMatch) {
          const relWasm = wasmMatch[1];
          const wasmFile =
            (existsSync(slashWasmDist) ? await resolveInside(slashWasmDist, relWasm) : null) ??
            (existsSync(slashWasmNode) ? await resolveInside(slashWasmNode, relWasm) : null);
          if (!wasmFile || statSync(wasmFile).isDirectory()) {
            res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
            res.end("Not found");
            return;
          }
          await sendFile(res, wasmFile, "public, max-age=3600");
          return;
        }

        if (pathname === "/slash-it-out") {
          res.writeHead(302, { location: "/slash-it-out/" });
          res.end();
          return;
        }
        if (pathname.startsWith("/slash-it-out/")) {
          await serveSpaMount(req, res, slashDist, pathname.slice("/slash-it-out/".length));
          return;
        }

        if (pathname.startsWith("/media/")) {
          const mediaFile = await resolveInside(docsMedia, pathname.slice("/media/".length));
          if (!mediaFile) { res.writeHead(404); res.end(); return; }
          await sendFile(res, mediaFile, "public, max-age=3600");
          return;
        }

        await serveSpaMount(req, res, portalDist, pathname === "/" ? "index.html" : pathname);
      } catch (err) {
        if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
        res.end("Internal server error");
        console.error("[inob-portal]", err);
      }
    });
  });

  await new Promise((resolve) => server.listen(port, host, resolve));
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  return {
    server,
    port: actualPort,
    inob,
    close: () => new Promise((res) => { inob.close(); server.close(() => res()); server.closeAllConnections?.(); }),
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const s = await startPortalServer();
  console.log(`[inob-portal] listening on http://localhost:${s.port} (apps: /dr-bonez/, /slash-it-out/, API: /api)`);
}
