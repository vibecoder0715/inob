import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { name: "dr-bonez", include: ["test/**/*.test.ts"], setupFiles: ["../skeleton/test/setup.ts"], testTimeout: 20000 },
});
