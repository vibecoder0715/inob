import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { name: "inob-adapters", include: ["test/**/*.test.ts"], setupFiles: ["../../test/setup.ts"] },
});
