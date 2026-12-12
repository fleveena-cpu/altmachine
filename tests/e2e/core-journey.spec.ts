import { expect, test } from "@playwright/test";
import { injectAxe, checkA11y } from "axe-playwright";

// Core journey (R-01..R-09): open SVG -> view -> edit -> profile -> generate -> edit G-code -> send.
// The skeleton covers step 0 (empty workspace offers "Open"). Each task extends this test;
// T-14 completes it against the mocked GRBL link. Never skip steps here; add them when built.
test("core journey: empty workspace offers opening a drawing", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Open a drawing to start" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Open SVG or DXF/ })).toBeVisible();
});

test("core journey: T-06 view mode with empty workspace - axe check at desktop-1366", async ({
  page,
}) => {
  await page.goto("/");
  await injectAxe(page);
  await checkA11y(page, null, {
    detailedReport: true,
    detailedReportOptions: { html: true },
  });
  await page.screenshot({ path: "test-results/t06-empty-workspace-1366.png", fullPage: true });
});

test("core journey: T-06 view mode with empty workspace - axe check at desktop-1920", async ({
  page,
}) => {
  page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/");
  await injectAxe(page);
  await checkA11y(page, null, {
    detailedReport: true,
    detailedReportOptions: { html: true },
  });
  await page.screenshot({ path: "test-results/t06-empty-workspace-1920.png", fullPage: true });
});
