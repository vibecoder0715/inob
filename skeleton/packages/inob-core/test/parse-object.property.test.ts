// Feature: inob-skeleton, Property 1: object.yaml round trip | Validates: Requirements 12.5, 12.6
// Feature: inob-skeleton, Property 2: parser robustness | Validates: Requirements 12.1, 12.2, 84.10
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { parseObjectYaml } from "../src/parse/parse-object.js";
import { serializeObjectConfig } from "../src/parse/serialize-object.js";
import { arbObjectConfig } from "./arbitraries.js";

describe("Property 1: object.yaml round trip", () => {
  it("parse(serialize(c)) deep-equals c", () => {
    fc.assert(
      fc.property(arbObjectConfig, (c) => {
        const r = parseObjectYaml(serializeObjectConfig(c));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.value).toEqual(c);
      }),
    );
  });
});

describe("Property 2: parser robustness", () => {
  const yamlish = fc.array(
    fc.constantFrom("name: x\n", "model: m.glb\n", "persona: |\n  hi\n", "  - ", ": ", "{", "}", "[", "]", "&a ", "*a", "!tag ", "\n", "  ", "on:\n", "state:\n", "#c\n", "'", '"', "---\n"),
    { maxLength: 30 },
  ).map((a) => a.join(""));

  it("never throws and returns ok or errors with a path", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.fullUnicodeString(), yamlish), (text) => {
        const r = parseObjectYaml(text);
        if (!r.ok) {
          expect(r.errors.length).toBeGreaterThan(0);
          for (const e of r.errors) expect(typeof e.path).toBe("string");
        }
      }),
    );
  });
});
