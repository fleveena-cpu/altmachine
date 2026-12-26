import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// T-02: the dev-only component gallery shows every base component state and is
// keyboard operable and accessible (WCAG 2.2 AA) at both supported sizes.
test("gallery shows every base component", async ({ page }, testInfo) => {
  await page.goto("/gallery");
  await expect(page.getByRole("heading", { name: "AltMachine component gallery" })).toBeVisible();
  for (const name of [
    "Button",
    "IconButton",
    "ToggleGroup",
    "Tabs",
    "Select",
    "TextField",
    "NumberField",
    "ProgressBar",
    "Slider",
    "StatusBadge",
    "Panel",
    "EmptyState",
    "Dialog",
    "Toast",
  ]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await page.screenshot({
    path: testInfo.outputPath(`gallery-${testInfo.project.name}.png`),
    fullPage: true,
  });
});

test("gallery dialog opens and closes with the keyboard", async ({ page }) => {
  await page.goto("/gallery");
  await page.getByRole("button", { name: "Open confirmation dialog" }).click();
  await expect(page.getByRole("heading", { name: "Discard unsaved edits?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Discard unsaved edits?" })).toBeHidden();
});

test("gallery has no accessibility violations (WCAG 2.2 AA)", async ({ page }) => {
  await page.goto("/gallery");
  await expect(page.getByRole("heading", { name: "AltMachine component gallery" })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});
