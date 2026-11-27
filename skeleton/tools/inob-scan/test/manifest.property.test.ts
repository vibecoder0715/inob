// Feature: inob-skeleton, Property 24: manifest determinism | Validates: Requirements 16.2
// Feature: inob-skeleton, Property 40: browser and Node sprite scans are byte-identical | Validates: Requirements 96.1, 96.3, 84.14
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ManifestAction } from "@inob/core";
import { buildManifest, serializeManifest } from "../src/manifest-core.js";
import { scanSpriteSheet } from "../src/browser.js";
import { scanFolder } from "../src/scan-folder.js";
import { asepriteJson, PNG_1PX, tempDir, writeFolder } from "./helpers.js";

const arbAction: fc.Arbitrary<ManifestAction> = fc.record({
  name: fc.stringMatching(/^[A-Za-z][A-Za-z0-9_-]{0,8}$/),
  source: fc.constantFrom("clip" as const, "vrma" as const, "sprite-tag" as const),
  duration_ms: fc.nat({ max: 10000 }),
});

describe("Property 24: manifest determinism", () => {
  it("any order of the same inputs serializes to identical bytes", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(arbAction, { selector: (a) => a.name, minLength: 1, maxLength: 8 }),
        fc.uniqueArray(fc.string({ maxLength: 6 }), { maxLength: 6 }),
        fc.uniqueArray(fc.stringMatching(/^[a-z]{1,6}$/), { maxLength: 5 }),
        fc.dictionary(fc.stringMatching(/^[a-z]{1,6}\.glb$/), fc.hexaString({ minLength: 8, maxLength: 8 })),
        (actions, expressions, bones, hashes) => {
          const a = buildManifest("obj", "glb", { actions, expressions, bones, parts: [] }, hashes);
          const b = buildManifest("obj", "glb", { actions: [...actions].reverse(), expressions: [...expressions].reverse(), bones: [...bones].reverse(), parts: [] },
            Object.fromEntries(Object.entries(hashes).reverse()));
          const sa = serializeManifest(a);
          expect(sa).toBe(serializeManifest(b));
          expect(sa.endsWith("\n")).toBe(true);
          expect(sa).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
          expect(JSON.parse(sa)).toEqual(JSON.parse(serializeManifest(JSON.parse(sa))));
        },
      ),
    );
  });
});

describe("Property 40: browser and Node sprite scans are byte-identical", () => {
  it("scanSpriteSheet equals the Node scanner output", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.stringMatching(/^[a-z][a-z_]{0,7}$/), { minLength: 1, maxLength: 4 }),
        fc.uint8Array({ minLength: 1, maxLength: 64 }),
        async (tags, image) => {
          const t = await tempDir();
          try {
            const json = JSON.stringify(asepriteJson(tags.map((name, i) => ({ name, from: i, to: i })), Math.max(tags.length, 1)));
            await writeFolder(t.dir, { "object.yaml": "name: S\nmodel: sprite.json\npersona: p\n", "sprite.json": json, "sprite.png": image });
            const node = await scanFolder(t.dir);
            const browser = await scanSpriteSheet(json, image, { objectId: node.manifest.object_id, config: node.config, jsonPath: "sprite.json" });
            expect(serializeManifest(browser)).toBe(await readFile(path.join(t.dir, "manifest.json"), "utf8"));
          } finally { await t.cleanup(); }
        },
      ),
    );
  });
});
