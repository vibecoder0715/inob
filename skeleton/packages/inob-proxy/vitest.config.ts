import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { name: "inob-proxy", include: ["test/**/*.test.ts"], setupFiles: ["../../test/setup.ts"] },
});
