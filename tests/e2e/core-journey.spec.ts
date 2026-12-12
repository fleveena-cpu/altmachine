import { expect, test } from "@playwright/test";

// Core journey (R-01..R-09): open SVG -> view -> edit -> profile -> generate -> edit G-code -> send.
// The skeleton covers step 0 (empty workspace offers "Open"). Each task extends this test;
// T-14 completes it against the mocked GRBL link. Never skip steps here; add them when built.
test("core journey: empty workspace offers opening a drawing", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Open a drawing to start" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Open SVG or DXF/ })).toBeVisible();
});
