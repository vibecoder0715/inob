import { defineConfig, devices } from "@playwright/test";

const PORT = 5191;
export default defineConfig({
  testDir: "e2e",
  timeout: 180_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1400, height: 860 },
    launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1400, height: 860 } } }],
  webServer: { command: `npx vite --port ${PORT} --strictPort`, cwd: import.meta.dirname, url: `http://localhost:${PORT}`, reuseExistingServer: true, timeout: 120_000, env: { BONEZ_SERVICES: "off" } },
});
