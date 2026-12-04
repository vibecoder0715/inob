import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { startPortalServer } from "../portal/server.mjs";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const HAS_APPS = existsSync(path.join(ROOT, "dr-bonez", "objects")) && existsSync(path.join(ROOT, "slash-it-out", "objects"));
const BUILT = existsSync(path.join(ROOT, "skeleton-tools", "portal", "dist", "index.html"))
  && existsSync(path.join(ROOT, "dr-bonez", "dist", "index.html"))
  && existsSync(path.join(ROOT, "slash-it-out", "dist", "index.html"));

describe("combined portal server", () => {
  it.skipIf(!HAS_APPS)("loads shared objects, routes / /dr-bonez /slash-it-out, and serves media", async () => {
    const srv = await startPortalServer({
      root: ROOT,
      host: "127.0.0.1",
      port: 0,
      hosted: true,
    });
    const base = `http://127.0.0.1:${srv.port}`;
    try {
      const h = await fetch(`${base}/health`).then((r) => r.json() as Promise<{ ok: boolean; objects: number; apps: string[] }>);
      expect(h.ok).toBe(true);
      expect(h.objects).toBe(6);
      expect(h.apps).toEqual(["dr-bonez", "slash-it-out"]);

      const objs = await fetch(`${base}/api/objects`).then((r) => r.json() as Promise<{ objects: { id: string }[] }>);
      const ids = objs.objects.map((o) => o.id).sort();
      expect(ids).toEqual(["aegis-normal", "aegis-weaponized", "dr-bonez", "lavars-normal", "lavars-rage", "viper"]);

      const media = await fetch(`${base}/media/inob-logo.png`);
      expect(media.status).toBe(200);
      expect(media.headers.get("content-type")).toContain("image/png");

      const redirBonez = await fetch(`${base}/dr-bonez`, { redirect: "manual" });
      expect(redirBonez.status).toBe(302);
      expect(redirBonez.headers.get("location")).toBe("/dr-bonez/");

      const redirSlash = await fetch(`${base}/slash-it-out`, { redirect: "manual" });
      expect(redirSlash.status).toBe(302);
      expect(redirSlash.headers.get("location")).toBe("/slash-it-out/");

      // Missing local helper endpoints must return 404 JSON, never 200 index.html
      const whisper = await fetch(`${base}/whisper/health`);
      expect(whisper.status).toBe(404);
      expect(whisper.headers.get("content-type")).toContain("application/json");

      if (BUILT) {
        const homeRes = await fetch(`${base}/`);
        expect(homeRes.headers.get("permissions-policy")).toContain("microphone=(self)");
        const home = await homeRes.text();
        expect(home).toContain("View GitHub");
        expect(home).toContain("https://github.com/vibecoder0715/inob");
        expect(home).toContain("I made these two apps:");
        expect(home).toContain("Note: The voice used is Browser Voices, customized voices requires dedicated GPU, so run it locally using the project in my Github!");
        expect(home).toContain("/dr-bonez/");
        expect(home).toContain("/slash-it-out/");

        const bonezHtml = await fetch(`${base}/dr-bonez/`).then((r) => r.text());
        expect(bonezHtml).toContain("/dr-bonez/assets/");

        const slashHtml = await fetch(`${base}/slash-it-out/`).then((r) => r.text());
        expect(slashHtml).toContain("/slash-it-out/assets/");

        for (const prefix of ["/slash-it-out/mediapipe/wasm", "/mediapipe/wasm"]) {
          const jsRes = await fetch(`${base}${prefix}/vision_wasm_internal.js`);
          expect(jsRes.status).toBe(200);
          expect(jsRes.headers.get("content-type")).toContain("text/javascript");
          expect(jsRes.headers.get("access-control-allow-origin")).toBe("*");

          const wasmRes = await fetch(`${base}${prefix}/vision_wasm_internal.wasm`, { method: "HEAD" });
          expect(wasmRes.status).toBe(200);
          expect(wasmRes.headers.get("content-type")).toBe("application/wasm");
          expect(wasmRes.headers.get("access-control-allow-origin")).toBe("*");
        }

        const missingWasm = await fetch(`${base}/mediapipe/wasm/does-not-exist.js`);
        expect(missingWasm.status).toBe(404);
      }
    } finally {
      await srv.close();
    }
  });
});
