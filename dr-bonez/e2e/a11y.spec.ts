import AxeBuilder from "@axe-core/playwright";
import { expect, openBonez, openControls, test } from "./fixtures.ts";

test("axe: no serious or critical violations (window closed and open)", async ({ app: page }) => {
  await openBonez(page);
  const check = async () => {
    const r = await new AxeBuilder({ page }).exclude("canvas").analyze();
    const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  };
  await check();
  await openControls(page, "Parts");
  await check();
});

test("keyboard: roving focus in the directory, Enter selects, D pops out, Escape clears", async ({ app: page }) => {
  await openBonez(page);
  await openControls(page, "Parts");
  const first = page.locator("[data-part=skull]");
  await first.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("[data-part=spine]")).toBeFocused();
  await expect(page.locator("[data-part=spine]")).toHaveAttribute("tabindex", "0");
  await expect(first).toHaveAttribute("tabindex", "-1");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-part=spine]")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("d");
  await expect(page.locator("[data-part=spine] .directory__out")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-part=spine]")).toHaveAttribute("aria-selected", "false");
  // shortcuts are ignored while typing
  await page.getByLabel("Message to Dr. Bonez").fill("d");
  await expect(page.getByLabel("Message to Dr. Bonez")).toHaveValue("d");
});

test("Controls window: hidden by default, opens, minimizes, drags, and closes", async ({ app: page }) => {
  await openBonez(page);
  const win = page.getByRole("dialog", { name: "Controls" });
  await expect(win).toBeHidden();
  await expect(page.locator("[data-part=skull]")).toBeHidden();
  await page.locator(".chip--controls").click();
  await expect(win).toBeVisible();
  await page.getByRole("button", { name: "Minimize Controls" }).click();
  await expect(page.getByRole("tablist")).toBeHidden();
  await page.getByRole("button", { name: "Restore Controls" }).click();
  await expect(page.getByRole("tablist")).toBeVisible();
  const bar = win.locator(".bz-window__bar");
  const before = (await win.boundingBox())!;
  const b = (await bar.boundingBox())!;
  await page.mouse.move(b.x + 40, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x - 260, b.y + 180, { steps: 8 });
  await page.mouse.up();
  const after = (await win.boundingBox())!;
  expect(after.x).toBeLessThan(before.x - 200);
  expect(after.y).toBeGreaterThan(before.y + 150);
  await page.getByRole("button", { name: "Close Controls" }).click();
  await expect(win).toBeHidden();
});
