import { describe, it, expect } from "vitest";
// @ts-expect-error plain .mjs script without types
import { checkFiles, importsOf } from "../../scripts/check-boundaries.mjs";

const run = (file: string, text: string): string[] => checkFiles([{ file, text }]);

describe("check-boundaries", () => {
  it("extracts static, re-export, side-effect, and dynamic imports with line numbers", () => {
    expect(importsOf('import { a } from "x";\nexport * from "./y.js";\nimport "z";\nconst m = await import("w");\n// import "nope"')).toEqual([
      { spec: "x", line: 1 }, { spec: "./y.js", line: 2 }, { spec: "z", line: 3 }, { spec: "w", line: 4 },
    ]);
  });
  it("a clean core file passes", () => {
    expect(run("skeleton/packages/inob-core/src/a.ts", 'import { z } from "zod";\nexport const x = 1; // Date.now() in a comment is fine')).toEqual([]);
  });
  it.each([
    ["skeleton/packages/inob-core/src/a.ts", 'import * as T from "three";', "2.3"],
    ["skeleton/packages/inob-core/src/a.ts", "const t = Date.now();", "98.14"],
    ["skeleton/packages/inob-core/src/a.ts", "setTimeout(() => {}, 1);", "98.14"],
    ["skeleton/packages/inob-core/src/a.ts", "const w = window.innerWidth;", "2.3"],
    ["skeleton/packages/inob-core/src/a.ts", 'import fs from "node:fs";', "2.3"],
    ["skeleton/packages/inob-adapters/src/a.ts", 'import { createRuntime } from "@inob/runtime";', "2.7"],
    ["skeleton/packages/inob-proxy/src/client.ts", 'import fs from "node:fs";', "2.8"],
    ["skeleton/packages/inob-proxy/src/client.ts", "const k = process.env.X;", "2.8"],
    ["skeleton/tools/inob-scan/src/browser.ts", 'import { readFile } from "node:fs/promises";', "2.11"],
    ["skeleton/packages/inob-runtime/src/a.ts", 'import { x } from "../../../../project-1/src/x.js";', "2.1"],
    ["project-1/src/main.ts", 'import { step } from "../../skeleton/packages/inob-core/src/rules/engine.js";', "2.2"],
    ["project-1/src/main.ts", 'import { step } from "@inob/core/src/rules/engine.js";', "2.2"],
  ])("%s: %s -> %s", (file, text, req) => {
    const v = run(file, text);
    expect(v).toHaveLength(1);
    expect(v[0]).toContain(`${file}:1`);
    expect(v[0]).toContain(`(${req})`);
  });
  it("allowed edges pass", () => {
    expect(run("skeleton/packages/inob-runtime/src/a.ts", 'import { streamLlm } from "@inob/proxy/client";\nimport { step } from "@inob/core";')).toEqual([]);
    expect(run("skeleton/packages/inob-proxy/src/a.ts", 'import { PRESETS } from "@inob/adapters/llm";')).toEqual([]);
    expect(run("skeleton/packages/inob-proxy/src/a.ts", 'import { x } from "@inob/adapters/render";')).toHaveLength(1);
  });
});
