import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// T-10: S-03 G-code panel — generate, edit, preview, re-check; a blocking error disables Send.

async function generate(page: Page) {
  await page.goto("/gcode");
  await expect(
    page.getByText("No G-code yet. Press Generate to create it from the drawing."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Generate G-code" }).click();
  await expect(page.getByText("Checks passed")).toBeVisible();
}

test("gcode: generate produces G-code, passing checks, with Send enabled", async ({
  page,
}, testInfo) => {
  await generate(page);
  // Editor shows the generated program and the preview canvas is present.
  await expect(page.getByLabel("G-code editor")).toBeVisible();
  await expect(page.getByLabel(/Toolpath preview/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Send G-code" })).toBeEnabled();

  await page.screenshot({
    path: testInfo.outputPath(`gcode-${testInfo.project.name}.png`),
    fullPage: true,
  });
});

test("gcode: editing to an out-of-bounds move blocks Send with a message", async ({ page }) => {
  await generate(page);

  // Replace the whole program with an out-of-bounds move (work area is 200x200mm).
  const content = page.locator(".cm-content");
  await content.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await page.keyboard.type("G21 G90\nG0 X999 Y999");

  // Re-check runs and reports a blocking error; Send is disabled with a reason.
  await expect(page.getByText("Blocking error")).toBeVisible();
  await expect(page.getByRole("alert")).toContainText(/work area/);
  await expect(
    page.getByRole("button", { name: "Send disabled: fix the blocking error first" }),
  ).toBeDisabled();
});

test("gcode panel has no accessibility violations (WCAG 2.2 AA)", async ({ page }) => {
  await generate(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});
