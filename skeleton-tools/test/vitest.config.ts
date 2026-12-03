import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { name: "skeleton-tools", include: ["*.test.ts"], setupFiles: ["../skeleton/test/setup.ts"] },
});
