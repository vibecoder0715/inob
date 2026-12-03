import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { name: "slash-it-out", include: ["test/**/*.test.ts"], setupFiles: ["../skeleton/test/setup.ts"], testTimeout: 20000 },
});
