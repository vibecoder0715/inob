import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    name: "workspace",
    include: ["*.test.ts"],
    setupFiles: ["./setup.ts"],
    testTimeout: 120_000,
  },
});
