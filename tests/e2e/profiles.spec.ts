import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// T-08: the S-02 Profiles panel (docs/ux/SCREENS.md) across its states — the
// guided first-profile flow, the machine form, and the populated list — must be
// keyboard operable and accessible (WCAG 2.2 AA) at both supported sizes.

async function analyzeA11y(page: import("@playwright/test").Page) {
  return new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
}

test("profiles: guided empty state, create flow and list, axe clean", async ({
  page,
}, testInfo) => {
  await page.goto("/profiles");

  // Empty state: guided first-profile flow.
  await expect(page.getByRole("heading", { name: "Create Your First Profile" })).toBeVisible();
  let results = await analyzeA11y(page);
  expect(results.violations).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath(`profiles-empty-${testInfo.project.name}.png`),
    fullPage: true,
  });

  // Open the machine form.
  await page.getByRole("button", { name: "Create First Machine Profile" }).click();
  await expect(page.getByLabel("Profile Name")).toBeVisible();
  results = await analyzeA11y(page);
  expect(results.violations).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath(`profiles-machine-form-${testInfo.project.name}.png`),
    fullPage: true,
  });

  // Fill the required fields and save.
  await page.getByLabel("Profile Name").fill("My Plotter");
  await page.getByRole("button", { name: "Save Profile" }).click();

  // Back in the list, the saved profile is shown.
  await expect(page.getByRole("heading", { name: "Machine Profiles" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "My Plotter" })).toBeVisible();
  results = await analyzeA11y(page);
  expect(results.violations).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath(`profiles-list-${testInfo.project.name}.png`),
    fullPage: true,
  });
});

test("profiles: delete confirmation dialog opens and cancels with the keyboard", async ({
  page,
}) => {
  await page.goto("/profiles");
  await page.getByRole("button", { name: "Create First Machine Profile" }).click();
  await page.getByLabel("Profile Name").fill("Scratch");
  await page.getByRole("button", { name: "Save Profile" }).click();
  await expect(page.getByRole("heading", { name: "Scratch" })).toBeVisible();

  await page.getByRole("button", { name: "Delete machine profile" }).click();
  await expect(page.getByRole("heading", { name: "Delete profile?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Delete profile?" })).toBeHidden();
  // Cancelling leaves the profile in place.
  await expect(page.getByRole("heading", { name: "Scratch" })).toBeVisible();
});

// R-11: a laser machine profile gets its own process-profile section (cut power/feed, not pen
// control), proving the dialect dispatch is wired end to end from the profile UI. Checked with
// axe and screenshots like the plotter path, since this is the first exercise of the Machine Type
// Select in its enabled state.
test("profiles: a laser machine profile shows laser process profiles, not plotter ones", async ({
  page,
}, testInfo) => {
  await page.goto("/profiles");
  await page.getByRole("button", { name: "Create First Machine Profile" }).click();
  await page.getByLabel("Profile Name").fill("My Laser");

  await page.getByRole("button", { name: "Machine Type" }).click();
  await page.getByRole("option", { name: "Laser" }).click();
  let results = await analyzeA11y(page);
  expect(results.violations).toEqual([]);
  await page.getByRole("button", { name: "Save Profile" }).click();

  await expect(page.getByRole("heading", { name: "My Laser" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Laser Profiles" })).toBeVisible();
  results = await analyzeA11y(page);
  expect(results.violations).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath(`profiles-laser-list-${testInfo.project.name}.png`),
    fullPage: true,
  });

  await page.getByRole("button", { name: "+ New Process" }).click();
  await expect(page.getByLabel("Cut Power (%)")).toBeVisible();
  results = await analyzeA11y(page);
  expect(results.violations).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath(`profiles-laser-form-${testInfo.project.name}.png`),
    fullPage: true,
  });

  await page.getByLabel("Profile Name").fill("50% cut");
  await page.getByRole("button", { name: "Save Profile" }).click();

  await expect(page.getByRole("heading", { name: "50% cut" })).toBeVisible();
});

// R-11: a CNC machine profile gets its own process-profile section (spindle speed, retract/cut
// depth, not pen control or cut power), proving the dialect dispatch covers all three types.
test("profiles: a CNC machine profile shows CNC process profiles, not plotter ones", async ({
  page,
}, testInfo) => {
  await page.goto("/profiles");
  await page.getByRole("button", { name: "Create First Machine Profile" }).click();
  await page.getByLabel("Profile Name").fill("My CNC");

  await page.getByRole("button", { name: "Machine Type" }).click();
  await page.getByRole("option", { name: "CNC" }).click();
  let results = await analyzeA11y(page);
  expect(results.violations).toEqual([]);
  await page.getByRole("button", { name: "Save Profile" }).click();

  await expect(page.getByRole("heading", { name: "My CNC" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "CNC Profiles" })).toBeVisible();
  results = await analyzeA11y(page);
  expect(results.violations).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath(`profiles-cnc-list-${testInfo.project.name}.png`),
    fullPage: true,
  });

  await page.getByRole("button", { name: "+ New Process" }).click();
  await expect(page.getByLabel("Spindle Speed (RPM)")).toBeVisible();
  results = await analyzeA11y(page);
  expect(results.violations).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath(`profiles-cnc-form-${testInfo.project.name}.png`),
    fullPage: true,
  });

  await page.getByLabel("Profile Name").fill("10k RPM roughing");
  await page.getByRole("button", { name: "Save Profile" }).click();

  await expect(page.getByRole("heading", { name: "10k RPM roughing" })).toBeVisible();
});
