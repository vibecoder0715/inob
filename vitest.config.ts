import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Globs match only files that exist, so a project folder without a
    // vitest.config.ts is skipped and the remaining projects still run (Requirement 83.6, 83.7).
    projects: [
      "skeleton/packages/*/vitest.config.ts",
      "skeleton/tools/*/vitest.config.ts",
      "skeleton/test/vitest.config.ts",
      "project-*/vitest.config.ts",
    ],
  },
});
