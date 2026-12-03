// Shared e2e setup: no network beyond localhost, a mocked /api/llm, a silent speechSynthesis stub,
// and a helper that waits until Dr. Bonez has loaded.
import { test as base, expect, type Page } from "@playwright/test";

export const test = base.extend<{ app: Page }>({
  app: async ({ page }, use) => {
    await page.addInitScript(() => {
      // speechSynthesis stub: every utterance "finishes" after a short pause
      const synth = {
        speaking: false, pending: false, paused: false,
        getVoices: () => [], cancel() {}, pause() {}, resume() {},
        addEventListener() {}, removeEventListener() {},
        speak(u: { onstart?: () => void; onend?: () => void }) { setTimeout(() => u.onstart?.(), 5); setTimeout(() => u.onend?.(), 120); },
      };
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") return route.abort();
      if (url.pathname === "/api/llm") {
        return route.fulfill({ status: 200, contentType: "text/event-stream", body: 'data: {"kind":"error","code":"connection_refused","message":"mocked offline","retryable":true,"attempts":[]}\n\n' });
      }
      return route.continue();
    });
    await use(page);
  },
});
export { expect };

export async function openBonez(page: Page, query = "?ai=off&tts=off"): Promise<void> {
  // he stays put in tests (wandering would move him between measuring and clicking)
  await page.goto(`/${query}${query.includes("wander=") ? "" : `${query ? "&" : "?"}wander=off`}`);
  await page.waitForFunction(() => !!(window as unknown as { __bonez?: unknown }).__bonez, undefined, { timeout: 90_000 });
}
/** Open the Controls window (if needed) on one tab. */
export async function openControls(page: Page, tab: "Quiz" | "Views" | "Parts" | "Moves" | "Log" | "Settings"): Promise<void> {
  const btn = page.locator(".chip--controls");
  if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
  await page.getByRole("tab", { name: tab, exact: true }).click();
}

/** Text of the floating comic bubble. */
export const bubbleText = (page: Page) => page.locator(".bonez-bubble__text");
