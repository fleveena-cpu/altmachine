import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Smoke test: the app shell loads and the health check reports OK (backend mocked). Diagnostics
// (S-05) lives inside the Settings drawer (T-18), opened via the gear icon.
test("workspace loads and health check passes", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "AltMachine" })).toBeVisible();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByTestId("health-status")).toContainText("All checks passed");
  await page.screenshot({ path: testInfo.outputPath("s01-empty.png"), fullPage: true });
});

test("empty workspace has no accessibility violations (WCAG 2.2 AA)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByTestId("health-status")).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});
