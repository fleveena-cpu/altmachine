import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// T-07: Edit mode (screen S-01 Edit + Unsaved changes). Loads a real SVG, edits it, and checks
// undo/redo, the unsaved-changes prompt, and accessibility at both supported sizes.

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "..", "..", "fixtures", "svg", "mm-units.svg");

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

test("edit screen has no accessibility violations (WCAG 2.2 AA)", async ({ page }) => {
  await loadDrawing(page);
  await enterEdit(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});
