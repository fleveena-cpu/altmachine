import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Core journey (R-01..R-09): open SVG -> view -> edit -> profile -> generate -> edit G-code -> send.
// T-14 completes it against the mocked GRBL link, exercising every M1 screen (S-01..S-05) in order.

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "..", "..", "fixtures", "svg", "mm-units.svg");

async function analyzeA11y(page: Page) {
  return new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
}

async function checkAndShoot(
  page: Page,
  testInfo: import("@playwright/test").TestInfo,
  name: string,
) {
  // Screenshot first: axe's DOM traversal takes long enough that a fast-moving mock state (e.g.
  // the streaming job) can finish between the two, so capture the pixels before analyzing.
  await page.screenshot({
    path: testInfo.outputPath(`journey-${name}-${testInfo.project.name}.png`),
    fullPage: true,
  });
  const results = await analyzeA11y(page);
  expect(results.violations).toEqual([]);
}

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
  await checkAndShoot(page, testInfo, "empty");
});

test("core journey: open, view, edit, profile, generate, edit gcode, send", async ({
  page,
}, testInfo) => {
  // S-01 Open + View: load a real SVG and confirm its mm bounds.
  await page.goto("/");
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Open SVG…", exact: true }).click(),
  ]);
  await chooser.setFiles(FIXTURE);
  await expect(page.getByText(/80\.0 × 40\.0 mm/)).toBeVisible();
  await checkAndShoot(page, testInfo, "view");

  // S-01 Edit: scale the geometry up and keep the change on the way back to View.
  await page.getByRole("radio", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("toolbar", { name: "Edit operations" })).toBeVisible();
  await page.getByRole("button", { name: "Scale up 10%" }).click();
  await expect(page.getByText(/edited/)).toBeVisible();
  await checkAndShoot(page, testInfo, "edit");

  await page.getByRole("radio", { name: "View", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Keep your edits?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep" }).click();
  await expect(page.getByText(/88\.0 × 44\.0 mm/)).toBeVisible();

  // S-03/S-04 before any profile exists: the G-code and Send tabs must guard, not crash
  // (GcodePanel/SendPanel require a non-null machine/process profile).
  await page.getByRole("tab", { name: "G-code", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No profile picked yet" })).toBeVisible();
  await checkAndShoot(page, testInfo, "gcode-no-profile");

  await page.getByRole("tab", { name: "Send", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No machine profile picked yet" })).toBeVisible();
  await checkAndShoot(page, testInfo, "send-no-profile");

  // S-02 Profiles: the guided first-profile flow, then a machine and a process profile.
  await page.getByRole("tab", { name: "Profiles" }).click();
  await expect(page.getByRole("heading", { name: "Create Your First Profile" })).toBeVisible();
  await checkAndShoot(page, testInfo, "profiles-empty");

  await page.getByRole("button", { name: "Create First Machine Profile" }).click();
  await page.getByLabel("Profile Name").fill("Journey Plotter");
  await page.getByRole("button", { name: "Save Profile" }).click();
  await expect(page.getByRole("heading", { name: "Journey Plotter" })).toBeVisible();

  await page.getByRole("button", { name: "+ New Process" }).click();
  await page.getByLabel("Profile Name").fill("Journey Pen");
  await page.getByRole("button", { name: "Save Profile" }).click();
  await expect(page.getByRole("heading", { name: "Journey Pen" })).toBeVisible();
  await checkAndShoot(page, testInfo, "profiles-list");

  // S-03 G-code: generate from the edited document, then edit the text and re-check.
  await page.getByRole("tab", { name: "G-code", exact: true }).click();
  await page.getByRole("button", { name: "Generate G-code" }).click();
  await expect(page.getByText("Checks passed")).toBeVisible();
  await checkAndShoot(page, testInfo, "gcode-generated");

  // Append a harmless dwell after the program's pen-up end move: re-check must run and the
  // edit stays valid (no new travel, no new geometry).
  await page.getByLabel("G-code editor").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\nG04 P0.500");
  await expect(page.getByText("Checks passed")).toBeVisible();
  await checkAndShoot(page, testInfo, "gcode-edited");

  await page.getByRole("button", { name: "Send G-code" }).click();

  // S-04 Send: connect to the mocked GRBL link and stream the edited G-code to completion.
  await expect(page.getByRole("tab", { name: "Send", selected: true })).toBeVisible();
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected, idle")).toBeVisible();
  await checkAndShoot(page, testInfo, "send-connected");

  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Streaming")).toBeVisible();
  // Hold immediately, before any screenshot/axe call: this mock job is short (one rectangle),
  // and under full-suite CPU load the screenshot+axe pair between "Streaming" and clicking Hold
  // took long enough for the job to finish first, so the click landed on a "Done" page with no
  // Hold button — a real flake, not a one-off. Holding first pins the state deterministically.
  await page.getByRole("button", { name: "Hold" }).click();
  await expect(page.getByText("On hold")).toBeVisible();
  await checkAndShoot(page, testInfo, "send-held");

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText("Done")).toBeVisible({ timeout: 5000 });
  await expect(page.getByText(/lines sent/)).toBeVisible();
  await checkAndShoot(page, testInfo, "send-done");
});

// Regression test for a real bug a code review found: Tabs.tsx's TabPanel lazily unmounts
// inactive tabs by default, so switching away from Send during a live job tore down useSendJob's
// state with no backend cleanup (disconnect/stopJob never called) — the connection and job kept
// running with no UI left to see or stop them. Fixed with Tabs' forceMount option on the G-code
// and Send tab items (App.tsx); this test guards against that fix regressing.
test("send: switching tabs mid-stream does not lose the job", async ({ page }) => {
  await page.goto("/");
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Open SVG…", exact: true }).click(),
  ]);
  await chooser.setFiles(FIXTURE);

  await page.getByRole("tab", { name: "Profiles" }).click();
  await page.getByRole("button", { name: "Create First Machine Profile" }).click();
  await page.getByLabel("Profile Name").fill("Temp");
  await page.getByRole("button", { name: "Save Profile" }).click();
  await page.getByRole("button", { name: "+ New Process" }).click();
  await page.getByLabel("Profile Name").fill("TempPen");
  await page.getByRole("button", { name: "Save Profile" }).click();

  await page.getByRole("tab", { name: "G-code", exact: true }).click();
  await page.getByRole("button", { name: "Generate G-code" }).click();
  await page.getByRole("button", { name: "Send G-code" }).click();

  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected, idle")).toBeVisible();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Streaming")).toBeVisible();

  // Switch away mid-stream, wait, switch back: the job must still be live, not reset to idle.
  await page.getByRole("tab", { name: "Diagnostics" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("tab", { name: "Send", exact: true }).click();
  await expect(page.getByRole("button", { name: "Hold" })).toBeVisible();
  await expect(page.getByText("Streaming")).toBeVisible();

  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByText(/Stopped at line/)).toBeVisible();
});
