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

  // Regression check: the toolpath preview previously rendered fully blank (a paper.js
  // effect-cleanup race under React StrictMode cleared the second of two double-invoked mounts'
  // drawing) even though every DOM/role assertion around it passed — the toolpath simply wasn't
  // painted. Assert actual pixel content, not just that the <canvas> element exists.
  const colors = await page
    .locator('[aria-label*="Toolpath preview"]')
    .evaluate((el: HTMLCanvasElement) => {
      const ctx = el.getContext("2d")!;
      const data = ctx.getImageData(0, 0, el.width, el.height).data;
      const seen = new Set<string>();
      for (let i = 0; i < data.length; i += 4) seen.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
      return seen.size;
    });
  expect(colors).toBeGreaterThan(1);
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

  // The blocking-error state must also be accessible, not just the passing state.
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});

test("gcode: a non-fatal warning shows the warnings state but keeps Send enabled", async ({
  page,
}, testInfo) => {
  await generate(page);

  // A drawing move (G1) while the pen is up is an air move: a warning, not a blocking error.
  const content = page.locator(".cm-content");
  await content.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await page.keyboard.type("G21 G90\nG0 X10 Y10\nG1 X20 Y20");

  // Note: the brief "Re-checking…" state (120ms debounce) is intentionally not asserted here —
  // it is timing-dependent and would be flaky; we assert the settled result instead.
  await expect(page.getByText("Passed with warnings")).toBeVisible();
  await expect(page.getByText(/pen is up/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Send G-code" })).toBeEnabled();

  await page.screenshot({
    path: testInfo.outputPath(`gcode-warnings-${testInfo.project.name}.png`),
    fullPage: true,
  });
});

test("gcode panel has no accessibility violations (WCAG 2.2 AA)", async ({ page }) => {
  await generate(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});

// T-25: the toolpath playback scrubber defaults to the full path (matching the pre-T-25 always-
// fully-drawn behaviour), can be dragged to an earlier position, and Play advances it automatically.

test("gcode: toolpath scrubber defaults to the full path and can be dragged", async ({ page }) => {
  await generate(page);

  const slider = page.getByRole("slider", { name: "Playback position" });
  await expect(slider).toHaveValue("1");

  await slider.focus();
  await page.keyboard.press("Home"); // react-aria sliders jump to minValue on Home
  await expect(slider).toHaveValue("0");
});

test("gcode: Play advances the scrubber and toggles to Pause", async ({ page }) => {
  await generate(page);

  const slider = page.getByRole("slider", { name: "Playback position" });
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveValue("0");

  await page.getByRole("button", { name: "Play toolpath playback" }).click();
  await expect(page.getByRole("button", { name: "Pause toolpath playback" })).toBeVisible();
  await expect(slider).not.toHaveValue("0", { timeout: 2000 });

  await page.getByRole("button", { name: "Pause toolpath playback" }).click();
  await expect(page.getByRole("button", { name: "Play toolpath playback" })).toBeVisible();
});

test("gcode panel with the scrubber dragged mid-path has no accessibility violations", async ({
  page,
}) => {
  await generate(page);
  const slider = page.getByRole("slider", { name: "Playback position" });
  await slider.focus();
  await page.keyboard.press("ArrowLeft");
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});
