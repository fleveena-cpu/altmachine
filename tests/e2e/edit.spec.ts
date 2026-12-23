import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// T-07: Edit mode (screen S-01 Edit + Unsaved changes). Loads a real SVG, edits it, and checks
// undo/redo, the unsaved-changes prompt, and accessibility at both supported sizes.

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "..", "..", "fixtures", "svg", "mm-units.svg");

const EDIT_CANVAS_SELECTOR =
  '[aria-label="Edit canvas — click a path to select (Shift-click to add), arrow keys move the selection, Delete removes it"]';

/** Count of distinct RGB colours in a canvas's rendered pixels — a real paint happened, not just
 * that the element exists with the right accessible name. */
async function canvasColorCount(page: Page, selector: string): Promise<number> {
  return page.locator(selector).evaluate((el: HTMLCanvasElement) => {
    const ctx = el.getContext("2d")!;
    const data = ctx.getImageData(0, 0, el.width, el.height).data;
    const seen = new Set<string>();
    for (let i = 0; i < data.length; i += 4) seen.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
    return seen.size;
  });
}

async function loadDrawing(page: Page) {
  await page.goto("/");
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Open SVG…", exact: true }).click(),
  ]);
  await chooser.setFiles(FIXTURE);
  // mm-units.svg is a 80x40 mm rectangle; the status bar shows its bounds.
  await expect(page.getByText(/80\.0 × 40\.0 mm/)).toBeVisible();
}

async function enterEdit(page: Page) {
  // View/Edit is a single-select ToggleGroup, rendered as a radiogroup.
  await page.getByRole("radio", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("toolbar", { name: "Edit operations" })).toBeVisible();

  // Regression check: the edit canvas previously rendered fully blank in every browser (a paper.js
  // effect-cleanup race under React StrictMode cleared the second of two double-invoked mounts'
  // drawing) even though every DOM/role assertion around it passed — the paths simply weren't
  // painted. Assert actual pixel content, not just that the <canvas> element exists.
  expect(await canvasColorCount(page, EDIT_CANVAS_SELECTOR)).toBeGreaterThan(1);
}

test("edit: transform, then undo/redo restores each step", async ({ page }, testInfo) => {
  await loadDrawing(page);
  await enterEdit(page);

  // The single rectangle path is selected on entry.
  await expect(page.getByText("1 of 1 selected")).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();

  // Scale up: bounds grow and the status bar marks the document edited.
  await page.getByRole("button", { name: "Scale up 10%" }).click();
  await expect(page.getByText(/edited/)).toBeVisible();
  await expect(page.getByText(/88\.0 × 44\.0 mm/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();

  // Undo restores the original bounds and clears the edited marker.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText(/80\.0 × 40\.0 mm/)).toBeVisible();
  await expect(page.getByText(/edited/)).toHaveCount(0);

  // Redo re-applies it.
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(page.getByText(/88\.0 × 44\.0 mm/)).toBeVisible();

  await page.screenshot({
    path: testInfo.outputPath(`edit-${testInfo.project.name}.png`),
    fullPage: true,
  });
});

test("edit: delete removes the selection and undo brings it back", async ({ page }) => {
  await loadDrawing(page);
  await enterEdit(page);

  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("0 of 0 selected")).toBeVisible();
  await expect(page.getByText(/No paths/)).toBeVisible();

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("1 of 1 selected")).toBeVisible();
});

test("edit: leaving with unsaved edits prompts to keep or discard", async ({ page }) => {
  await loadDrawing(page);
  await enterEdit(page);
  await page.getByRole("button", { name: "Scale up 10%" }).click();
  await expect(page.getByText(/edited/)).toBeVisible();

  // Switching back to View asks first.
  await page.getByRole("radio", { name: "View", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Keep your edits?" })).toBeVisible();

  // Discard reverts to the imported drawing.
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByText(/80\.0 × 40\.0 mm/)).toBeVisible();
  await expect(page.getByText(/edited/)).toHaveCount(0);
});

test("edit: repeated edits keep rendering correctly (no leaked Paper.js scopes)", async ({
  page,
}) => {
  await loadDrawing(page);
  await enterEdit(page);

  // Every edit commit remounts EditCanvas's Paper.js scope on the same <canvas> element. A prior
  // version disposed the stale scope with `scope.remove()`, which internally triggers Paper.js's
  // change-notification path and can schedule a deferred repaint that fires after a later remount
  // has already drawn — silently blanking the canvas again after a few rapid edits, even though
  // the very first edit renders fine. Move (not scale: growing the shape past a fixed, preserved
  // viewport is a separate, legitimate reason content can leave the visible canvas, unrelated to
  // this check) repeatedly and confirm every remount still paints.
  for (let i = 0; i < 6; i++) {
    await page.getByRole("button", { name: "Move right 1 mm" }).click();
    expect(await canvasColorCount(page, EDIT_CANVAS_SELECTOR)).toBeGreaterThan(1);
  }
});

test("edit screen has no accessibility violations (WCAG 2.2 AA)", async ({ page }) => {
  await loadDrawing(page);
  await enterEdit(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});
