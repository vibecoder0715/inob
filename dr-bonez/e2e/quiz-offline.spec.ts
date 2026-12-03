import { QUIZ_BANK } from "../src/bone-catalog.ts";
import { expect, openBonez, openControls, test } from "./fixtures.ts";

type Quiz = { active: boolean; awaiting: boolean; index: number; score: number; order: string[] };
const quiz = (page: import("@playwright/test").Page) =>
  page.evaluate(() => (window as unknown as { __bonez: { state(): { quiz: Quiz } } }).__bonez.state().quiz);

test("turn AI off live and finish a seeded 5-question quiz by clicking the directory", async ({ app: page }) => {
  await openBonez(page, "?seed=1&tts=off");
  // AI off from Settings (live rt.setFeatures)
  await openControls(page, "Settings");
  const ai = page.locator("[data-setting=ai]");
  await ai.click();
  await expect(ai).toHaveAttribute("aria-pressed", "false");
  await openControls(page, "Quiz");
  await page.getByRole("button", { name: "Start Quiz" }).click();
  const order = (await quiz(page)).order;
  expect(order).toHaveLength(5);
  await expect(page.locator(".bz-quizbar")).toBeVisible();
  await openControls(page, "Parts");
  for (let i = 0; i < 5; i++) {
    await expect.poll(async () => { const q = await quiz(page); return q.awaiting && q.index === i; }, { timeout: 60_000 }).toBe(true);
    const question = QUIZ_BANK.find((q) => q.id === order[i])!;
    // the question is shown in the bubble and logged in the transcript
    await expect(page.locator(".transcript__log")).toContainText(question.prompt.slice(0, 30));
    await page.locator(`[data-part=${question.expectedPart}]`).click();
  }
  await expect.poll(async () => (await quiz(page)).active, { timeout: 60_000 }).toBe(false);
  const q = await quiz(page);
  expect(q.index).toBe(5);
  expect(q.score).toBe(5);
  await expect(page.locator(".transcript__log")).toContainText("Quiz over! You scored 5 out of 5.");
  await expect(page.locator(".bz-quizbar")).toBeHidden();
});

test("a typed keyword answers a quiz question", async ({ app: page }) => {
  await openBonez(page, "?seed=4&ai=off&tts=off");
  await page.getByLabel("Message to Dr. Bonez").fill("start quiz");
  await page.getByLabel("Message to Dr. Bonez").press("Enter");
  await expect.poll(async () => (await quiz(page)).awaiting, { timeout: 60_000 }).toBe(true);
  const firstId = (await quiz(page)).order[0];
  const first = QUIZ_BANK.find((q) => q.id === firstId)!;
  await page.getByLabel("Message to Dr. Bonez").fill(`it is the ${first.acceptedKeywords[0]}`);
  await page.getByLabel("Message to Dr. Bonez").press("Enter");
  await expect.poll(async () => (await quiz(page)).score).toBe(1);
});

test("the student can interrupt the quiz: Stop button, saying stop, or Esc", async ({ app: page }) => {
  await openBonez(page, "?seed=2&ai=off&tts=off");
  const input = page.getByLabel("Message to Dr. Bonez");
  const start = async () => {
    await input.fill("quiz me");
    await input.press("Enter");
    await expect.poll(async () => (await quiz(page)).active).toBe(true);
  };
  // 1. the Stop button on the stage, even while he is still asking
  await start();
  await page.locator(".bz-quizbar").getByRole("button", { name: /Stop Quiz/ }).click();
  await expect.poll(async () => (await quiz(page)).active).toBe(false);
  await expect(page.locator(".bonez-bubble__text")).toContainText("Quiz stopped");
  // 2. typing (or saying) "stop"
  await start();
  await input.fill("stop");
  await input.press("Enter");
  await expect.poll(async () => (await quiz(page)).active).toBe(false);
  // 3. Escape
  await start();
  await page.locator("body").click({ position: { x: 5, y: 300 } });
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await quiz(page)).active).toBe(false);
});
