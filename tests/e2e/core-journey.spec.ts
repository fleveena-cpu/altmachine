import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Core journey (R-01..R-09): open SVG -> view -> edit -> profile -> generate -> edit G-code -> send.
// The skeleton covers step 0 (empty workspace offers "Open"). Each task extends this test;
// T-14 completes it against the mocked GRBL link. Never skip steps here; add them when built.
test("core journey: empty workspace offers opening a drawing", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Open a drawing to start" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Open SVG or DXF/ })).toBeVisible();
});

// T-06: the workspace empty state must be accessible (WCAG 2.2 AA) and a screenshot is saved.
// This test runs under every Playwright project, i.e. at both desktop-1366 and desktop-1920.
test("core journey: workspace empty state is accessible, screenshot saved", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Open a drawing to start" })).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);

  await page.screenshot({
    path: testInfo.outputPath(`workspace-empty-${testInfo.project.name}.png`),
    fullPage: true,
  });
});
