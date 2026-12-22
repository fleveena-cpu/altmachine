import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Core journey (R-01..R-09): open SVG -> view -> edit -> profile -> generate -> edit G-code -> send.
// T-18 moves navigation to a canvas-first layout: Profiles/Diagnostics live behind the gear icon
// (Settings drawer); G-code/Send live behind "Send to {profile}" (Send drawer, two steps).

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

async function openFile(page: Page) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Open SVG…" }).click(),
  ]);
  await chooser.setFiles(FIXTURE);
}

async function createProfile(page: Page, machineName: string, processName: string) {
  await page.getByRole("button", { name: "Create First Machine Profile" }).click();
  await page.getByLabel("Profile Name").fill(machineName);
  await page.getByRole("button", { name: "Save Profile" }).click();
  await page.getByRole("button", { name: "+ New Process" }).click();
  await page.getByLabel("Profile Name").fill(processName);
  await page.getByRole("button", { name: "Save Profile" }).click();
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
  await openFile(page);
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

  // No profile yet: the toolbar's action button opens Settings, never the Send drawer directly
  // (GcodePanel/SendPanel require a non-null machine/process profile).
  await expect(page.getByText("No profile yet")).toBeVisible();
  await page.getByRole("button", { name: "Set up profile" }).click();
  await expect(page.getByRole("heading", { name: "Create Your First Profile" })).toBeVisible();
  await checkAndShoot(page, testInfo, "settings-profiles-empty");

  // S-02 Profiles (inside the Settings drawer).
  await createProfile(page, "Journey Plotter", "Journey Pen");
  await expect(page.getByRole("heading", { name: "Journey Plotter" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Journey Pen" })).toBeVisible();
  await checkAndShoot(page, testInfo, "settings-profiles-list");

  await page.getByRole("button", { name: "Close settings" }).click();
  await expect(page.getByRole("button", { name: "Send to Journey Plotter" })).toBeVisible();

  // S-03 G-code (step 1 of the Send drawer): generate from the edited document, edit, re-check.
  await page.getByRole("button", { name: "Send to Journey Plotter" }).click();
  await page.getByRole("button", { name: "Generate G-code" }).click();
  await expect(page.getByText("Checks passed")).toBeVisible();
  await checkAndShoot(page, testInfo, "send-drawer-gcode-generated");

  // Append a harmless dwell after the program's pen-up end move: re-check must run and the
  // edit stays valid (no new travel, no new geometry).
  await page.getByLabel("G-code editor").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\nG04 P0.500");
  await expect(page.getByText("Checks passed")).toBeVisible();
  await checkAndShoot(page, testInfo, "send-drawer-gcode-edited");

  await page.getByRole("button", { name: "Send G-code" }).click();

  // S-04 Send (step 2 of the same drawer): connect to the mocked GRBL link and stream to
  // completion.
  await expect(page.getByRole("button", { name: "Connect" })).toBeVisible();
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected, idle")).toBeVisible();
  await checkAndShoot(page, testInfo, "send-drawer-connected");

  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Streaming")).toBeVisible();
  // Hold immediately, before any screenshot/axe call: this mock job is short (one rectangle),
  // and under full-suite CPU load the screenshot+axe pair between "Streaming" and clicking Hold
  // took long enough for the job to finish first, so the click landed on a "Done" page with no
  // Hold button — a real flake, not a one-off. Holding first pins the state deterministically.
  await page.getByRole("button", { name: "Hold" }).click();
  await expect(page.getByText("On hold")).toBeVisible();
  await checkAndShoot(page, testInfo, "send-drawer-held");

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText("Done")).toBeVisible({ timeout: 5000 });
  await expect(page.getByText(/lines sent/)).toBeVisible();
  await checkAndShoot(page, testInfo, "send-drawer-done");
});

// Guard-state coverage: the "Send to {profile}" entry point never opens the Send drawer against a
// null profile fresh (it redirects to Settings instead), so GcodePanel/SendPanel's internal "no
// profile yet" guard is unreachable that way. It's reachable one way: deleting the *process*
// profile only, since the toolbar button only gates on the machine profile (see the body below).
test("send drawer: the button avoids the no-profile guard, except when only the process profile is deleted", async ({
  page,
}) => {
  await page.goto("/");
  await openFile(page);

  // Fresh app: the toolbar button opens Settings, not a G-code/Send guard screen.
  await expect(page.getByText("No profile yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Set up profile" })).toBeVisible();
  await page.getByRole("button", { name: "Set up profile" }).click();
  await expect(page.getByRole("heading", { name: "Create Your First Profile" })).toBeVisible();

  // Create a profile, open Send (mounts GcodePanel/SendPanel), then delete only the *process*
  // profile via Settings. The toolbar's "Send to {profile}" button only gates on the machine
  // profile, so it still opens Send — this is the one way the internal guard is genuinely
  // reachable (deleting the machine profile instead makes the button redirect to Settings, same
  // as the fresh-app case above, never reaching this guard at all).
  await createProfile(page, "Guard Plotter", "Guard Pen");
  await page.getByRole("button", { name: "Close settings" }).click();
  await page.getByRole("button", { name: "Send to Guard Plotter" }).click();
  await expect(page.getByRole("button", { name: "Generate G-code" })).toBeVisible();

  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Delete plotter profile" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("No plotter profiles yet")).toBeVisible();

  await page.getByRole("button", { name: "Close settings" }).click();
  await page.getByRole("button", { name: "Send to Guard Plotter" }).click();
  await expect(page.getByRole("heading", { name: "No profile yet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Go to Settings" })).toBeVisible();
});

// Regression test for a real bug two review rounds found: making the Send drawer's subtree
// unmount (on close, or on switching to the Settings drawer) orphans a live backend connection or
// streaming job with no UI left to see or stop it. Fixed by mounting the Send drawer once (on
// first open) for the rest of the session and only ever toggling its `hidden` attribute. This test
// guards against that fix regressing, covering both ways the subtree could wrongly unmount.
test("send drawer: closing it or switching to Settings mid-stream does not lose the job", async ({
  page,
}) => {
  await page.goto("/");
  await openFile(page);
  await page.getByRole("button", { name: "Set up profile" }).click();
  await createProfile(page, "Mount Plotter", "Mount Pen");
  await page.getByRole("button", { name: "Close settings" }).click();

  await page.getByRole("button", { name: "Send to Mount Plotter" }).click();
  await page.getByRole("button", { name: "Generate G-code" }).click();
  await page.getByRole("button", { name: "Send G-code" }).click();
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected, idle")).toBeVisible();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Streaming")).toBeVisible();
  // Hold immediately, before any navigation: this mock job is short, and the close/reopen and
  // switch-to-Settings steps below take long enough that it would otherwise finish on its own,
  // making the test assert nothing about mid-stream state preservation.
  await page.getByRole("button", { name: "Hold" }).click();
  await expect(page.getByText("On hold")).toBeVisible();

  // Close the drawer outright: the canvas should go full-width again (sidebar collapsed), and
  // reopening must show the job still held, not reset to idle/disconnected.
  await page.getByRole("button", { name: "Close send" }).click();
  await expect(page.getByRole("button", { name: "Send to Mount Plotter" })).toBeVisible();
  await page.getByRole("button", { name: "Send to Mount Plotter" }).click();
  await expect(page.getByText("On hold")).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();

  // Switch to Settings instead of closing: same guarantee must hold.
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Machine Profiles" })).toBeVisible();
  await page.getByRole("button", { name: "Close settings" }).click();
  await page.getByRole("button", { name: "Send to Mount Plotter" }).click();
  await expect(page.getByText("On hold")).toBeVisible();

  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByText(/Stopped at line/)).toBeVisible();
});
