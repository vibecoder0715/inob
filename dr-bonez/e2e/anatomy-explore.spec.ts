import { bubbleText, expect, openBonez, openControls, test } from "./fixtures.ts";

type Bonez = { state(): { detached: string[]; focusView: string; layerMode: string; rotationY: number; selectedPart: string | null } };
const state = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as { __bonez: Bonez }).__bonez.state());

test("selecting the knee ligament and the patellar tendon pops out exact facts", async ({ app: page }) => {
  await openBonez(page);
  await openControls(page, "Parts");
  await page.locator("[data-part=knee_ligament]").click();
  await expect(page.locator(".bonez-bubble")).toBeVisible();
  await expect(bubbleText(page)).toContainText(/bone to bone/i);
  await expect(page.locator(".bonez-bubble__source")).toHaveText("Fact");
  await page.locator("[data-part=patellar_tendon]").click();
  await expect(bubbleText(page)).toContainText(/muscle to bone/i);
  expect((await state(page)).selectedPart).toBe("patellar_tendon");
});

test("clicking a bone on the 3D model selects it", async ({ app: page }) => {
  await openBonez(page);
  const r = await page.evaluate(() => (window as unknown as { __bonez: { bounds(p: string): { x: number; y: number; w: number; h: number } | null } }).__bonez.bounds("skull"));
  expect(r).not.toBeNull();
  const stage = await page.locator("#stage").boundingBox();
  await page.mouse.click(stage!.x + r!.x + r!.w / 2, stage!.y + r!.y + r!.h * 0.3);
  await expect.poll(async () => (await state(page)).selectedPart).toBe("skull");
  await expect(bubbleText(page)).toContainText(/skull|cranial|mandible|fontanelle/i);
});

test("Back View turns the skeleton; the Knee view shows the Ligament and Tendon callouts", async ({ app: page }) => {
  await openBonez(page);
  await openControls(page, "Views");
  await page.getByRole("button", { name: "Back View" }).click();
  await expect.poll(async () => (await state(page)).rotationY).toBeCloseTo(Math.PI);
  await page.locator("button[data-view=knee]").click();
  expect((await state(page)).focusView).toBe("knee");
  const cards = page.locator(".bonez-callout");
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText("Ligament");
  await expect(cards.nth(0)).toHaveAttribute("aria-label", "Ligament: Bone to Bone");
  await expect(cards.nth(1)).toContainText("Tendon");
  await expect(cards.nth(1)).toHaveAttribute("aria-label", "Tendon: Muscle to Bone");
  await expect(bubbleText(page)).toContainText(/Tendon connects muscle to bone, while ligament connects bone to bone/);
  await page.locator("button[data-view=front]").click();
  await expect(cards).toHaveCount(0);
});

test("detach with D, put all back, and switch the layer mode", async ({ app: page }) => {
  await openBonez(page);
  await openControls(page, "Parts");
  await page.locator("[data-part=femur]").click();
  await page.locator("[data-part=femur]").press("d");
  await expect.poll(async () => (await state(page)).detached).toEqual(["femur"]);
  await expect(page.locator("[data-part=femur] .directory__out")).toBeVisible();
  await expect(bubbleText(page)).toContainText(/femur back/i);
  await page.getByRole("button", { name: "Put All Back" }).click();
  await expect.poll(async () => (await state(page)).detached).toEqual([]);
  await openControls(page, "Views");
  await page.getByRole("radio", { name: "Highlight Tendons & Ligaments" }).click();
  expect((await state(page)).layerMode).toBe("soft_focus");
  await expect(page.getByRole("radio", { name: "Highlight Tendons & Ligaments" })).toHaveAttribute("aria-checked", "true");
});

test("typed questions get offline facts when AI is off, and commands run directly", async ({ app: page }) => {
  await openBonez(page);
  const input = page.getByLabel("Message to Dr. Bonez");
  await input.fill("What is the difference between a tendon and a ligament?");
  await input.press("Enter");
  await expect(bubbleText(page)).toContainText(/Tendon connects muscle to bone/);
  await expect(page.locator(".bonez-bubble__source")).toHaveText("Offline Fact");
  await input.fill("show back view");
  await input.press("Enter");
  await expect.poll(async () => (await state(page)).focusView).toBe("back");
});

test("AI on but the brain is unreachable: seamless offline fallback", async ({ app: page }) => {
  await openBonez(page, "?tts=off");
  const input = page.getByLabel("Message to Dr. Bonez");
  await input.fill("how many bones are in the foot?");
  await input.press("Enter");
  await expect(bubbleText(page)).toContainText("26 bones");
  await expect(page.locator(".bonez-bubble__source")).toHaveText("Offline Fact");
});

type Handle = { bounds(p: string): { x: number; y: number; w: number; h: number } | null; zoom(): number; offsetX(): number; pick(x: number, y: number): string | null };
const handle = <T>(page: import("@playwright/test").Page, fn: (b: Handle) => T) => page.evaluate(fn as never) as Promise<T>;

test("hold a bone, drag it away, drop: it tears out; a plain drag turns him", async ({ app: page }) => {
  await openBonez(page);
  const stage = (await page.locator("#stage").boundingBox())!;
  // a point where the femur itself (not a muscle strand over it) is the visible surface
  const hit = (await page.evaluate(() => {
    const b = (window as unknown as { __bonez: Handle }).__bonez;
    const r = b.bounds("femur")!;
    for (let j = 2; j < 10; j++) for (let i = 1; i < 6; i++) {
      const x = r.x + (r.w * i) / 6, y = r.y + (r.h * j) / 12;
      if (b.pick(x, y) === "femur") return { x, y };
    }
    return null;
  }))!;
  expect(hit).not.toBeNull();
  const x = stage.x + hit.x, y = stage.y + hit.y;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(650);                                   // long press grabs it
  await expect(page.locator(".bonez-ghost")).toContainText("Femur");
  await page.mouse.move(x + 160, y - 40, { steps: 10 });
  await expect(page.locator(".bonez-ghost.is-ready")).toBeVisible();
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).detached).toEqual(["femur"]);
  // a quick drag turns him instead
  const before = (await state(page)).rotationY;
  await page.mouse.move(stage.x + stage.width * 0.5, stage.y + stage.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width * 0.5 + 120, stage.y + stage.height * 0.5, { steps: 6 });
  await page.mouse.up();
  expect((await state(page)).rotationY).not.toBeCloseTo(before);
  expect((await state(page)).detached).toEqual(["femur"]);
});

test("scrolling makes him bigger and smaller; sideways scroll turns him", async ({ app: page }) => {
  await openBonez(page);
  const stage = (await page.locator("#stage").boundingBox())!;
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height * 0.4);
  const zoom = () => handle(page, () => (window as unknown as { __bonez: Handle }).__bonez.zoom());
  await page.mouse.wheel(0, -300);
  await expect.poll(zoom).toBeGreaterThan(1.2);
  await page.mouse.wheel(0, 600);
  await expect.poll(zoom).toBeLessThan(1);
  const before = (await state(page)).rotationY;
  await page.mouse.wheel(200, 0);
  await expect.poll(async () => (await state(page)).rotationY).not.toBeCloseTo(before);
});

test("Moves: he walks across the stage and comes back", async ({ app: page }) => {
  await openBonez(page);
  await openControls(page, "Moves");
  const offset = () => handle(page, () => (window as unknown as { __bonez: Handle }).__bonez.offsetX());
  await page.getByRole("button", { name: "Walk", exact: true }).click();
  await expect.poll(async () => Math.abs(await offset()), { timeout: 10_000 }).toBeGreaterThan(0.1);
  await page.getByRole("button", { name: "Come Back" }).click();
  await expect.poll(async () => Math.abs(await offset()), { timeout: 10_000 }).toBeLessThan(0.01);
});
