// Feature: inob-skeleton, Property 23: line pick avoids repeats | Validates: Requirements 9.7
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { makeRng, pickIndex } from "../src/random/rng.js";

describe("rng", () => {
  it("same seed, same sequence; length 1 gives 0", () => {
    const a = makeRng(42); const b = makeRng(42);
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
    expect(pickIndex(makeRng(1), 1, 0)).toBe(0);
  });
});

describe("Property 23: line pick avoids repeats", () => {
  it("result is in range and differs from prev; equal seeds give equal picks", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 50 }).chain((len) => fc.tuple(fc.constant(len), fc.integer({ min: 0, max: len - 1 }))), fc.integer(), ([len, prev], seed) => {
        const i = pickIndex(makeRng(seed), len, prev);
        expect(i).toBeGreaterThanOrEqual(0);
        expect(i).toBeLessThan(len);
        expect(i).not.toBe(prev);
        expect(pickIndex(makeRng(seed), len, prev)).toBe(i);
      }),
    );
  });
});
