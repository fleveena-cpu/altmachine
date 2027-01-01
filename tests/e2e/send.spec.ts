import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// T-13: S-04 Send panel — connect, stream with progress, hold/resume/stop (click + shortcut),
// alarms, connection-lost, and Save for SD. Every state gets an axe (WCAG 2.2 AA) scan.

async function analyzeA11y(page: Page) {
  return new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
}

async function screenshotAndAxe(
  page: Page,
  testInfo: import("@playwright/test").TestInfo,
  name: string,
) {
  const results = await analyzeA11y(page);
  expect(results.violations).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath(`send-${name}-${testInfo.project.name}.png`),
    fullPage: true,
  });
}

test("send: disconnected state", async ({ page }, testInfo) => {
  await page.goto("/send");
  await expect(page.getByText("Disconnected")).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect" })).toBeVisible();
  await screenshotAndAxe(page, testInfo, "disconnected");
});

test("send: no ports found state", async ({ page }, testInfo) => {
  await page.goto("/send?ports=none");
  await expect(page.getByText("No ports found")).toBeVisible();
  // Two <code> tags both contain "dialout"; this phrase is unique to the surrounding sentence.
  await expect(page.getByText(/add your user to the/)).toBeVisible();
  await screenshotAndAxe(page, testInfo, "no-ports");
});

test("send: connecting state is observable", async ({ page }, testInfo) => {
  await page.goto("/send");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connecting…")).toBeVisible();
  await screenshotAndAxe(page, testInfo, "connecting");
  // StatusBadge renders "{symbol} Connected", so an exact match on the label alone never
  // matches; the Disconnect button is an unambiguous signal of the connected state instead.
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeVisible();
});

test("send: connected idle state", async ({ page }, testInfo) => {
  await page.goto("/send");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected, idle")).toBeVisible();
  await screenshotAndAxe(page, testInfo, "connected-idle");
});

test("send: streaming shows progress, then completes", async ({ page }, testInfo) => {
  await page.goto("/send");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected, idle")).toBeVisible();
  await page.getByRole("button", { name: "Send", exact: true }).click();

  await expect(page.getByText("Streaming")).toBeVisible();
  await expect(page.getByRole("button", { name: "Hold" })).toBeVisible();
  await screenshotAndAxe(page, testInfo, "streaming");

  await expect(page.getByText("Done")).toBeVisible({ timeout: 5000 });
  await expect(page.getByText(/lines sent/)).toBeVisible();
  await screenshotAndAxe(page, testInfo, "done");
});

test("send: hold and resume by click", async ({ page }, testInfo) => {
  await page.goto("/send");
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Streaming")).toBeVisible();

  await page.getByRole("button", { name: "Hold" }).click();
  await expect(page.getByText("On hold")).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await screenshotAndAxe(page, testInfo, "held");

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText("Done")).toBeVisible({ timeout: 5000 });
});

test("send: hold and stop by keyboard shortcut", async ({ page }) => {
  await page.goto("/send");
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Streaming")).toBeVisible();

  // Space holds; the shortcut is always available while a job is active (SCREENS.md S-04).
  await page.keyboard.press(" ");
  await expect(page.getByText("On hold")).toBeVisible();

  // Escape stops immediately, from the held state too.
  await page.keyboard.press("Escape");
  // "Stopped" alone matches both the StatusBadge and this paragraph; match the full sentence.
  await expect(page.getByText(/Stopped at line/)).toBeVisible();
});

test("send: a device alarm ends the job — no resume, reconnect to retry", async ({
  page,
}, testInfo) => {
  // A device-originated ALARM ends stream() immediately (T-12 protocol.rs), just like error —
  // the backend job is already gone, so Resume/Stop would fail against it.
  await page.goto("/send?scenario=alarm");
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();

  // getByText is case-insensitive, so "Alarm" would also match "ALARM" inside the alert text
  // below (strict-mode violation); the alert assertion alone is sufficient proof of this state.
  await expect(page.getByRole("alert")).toContainText(/Line \d+.*ALARM/);
  await expect(page.getByRole("alert")).toContainText(/reconnect/);
  await expect(page.getByRole("button", { name: "Resume" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0);
  await screenshotAndAxe(page, testInfo, "alarm");
});

test("send: a timeout alarm holds the job and resume continues it", async ({ page }, testInfo) => {
  // The no-ok-for-30s timeout only holds (T-12 protocol.rs): the job stays alive and Resume
  // genuinely continues it, unlike the device-alarm case above.
  await page.goto("/send?scenario=timeoutAlarm");
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();

  await expect(page.getByRole("alert")).toContainText(/Line \d+/);
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await screenshotAndAxe(page, testInfo, "timeout-alarm");

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText("Done")).toBeVisible({ timeout: 5000 });
});

test("send: error state reports the line and stops the job", async ({ page }, testInfo) => {
  await page.goto("/send?scenario=error");
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();

  // getByText is case-insensitive, so "Error" would also match "error:20" inside the alert
  // text below (strict-mode violation); the alert assertion alone is sufficient proof of this.
  await expect(page.getByRole("alert")).toContainText(/Line \d+.*error/);
  // Terminal state: no Resume/Stop controls remain (the backend job has already ended).
  await expect(page.getByRole("button", { name: "Resume" })).toHaveCount(0);
  await screenshotAndAxe(page, testInfo, "error");
});

test("send: connection-lost mid-job shows the line reached", async ({ page }, testInfo) => {
  await page.goto("/send?scenario=connectionLost");
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();

  await expect(page.getByText("Connection lost")).toBeVisible();
  await expect(page.getByRole("alert")).toContainText(/lost at line \d+/);
  await screenshotAndAxe(page, testInfo, "connection-lost");
});

test("send: save for SD writes the file and confirms with a toast", async ({ page }) => {
  await page.goto("/send");
  await page.getByRole("button", { name: "Save for SD…" }).click();
  // StatusBadge renders "{symbol} Saved: ...", so an anchored regex never matches the start.
  await expect(page.getByText(/Saved: /)).toBeVisible();
});

test("send: disconnect stops a running job and returns to disconnected", async ({ page }) => {
  await page.goto("/send");
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Streaming")).toBeVisible();

  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByText("Disconnected")).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect" })).toBeVisible();
});

// T-24: manual jog pad, work-position readout (DRO), MDI console — only shown when connected and
// idle (not during a job), since manual control only makes sense when nothing else is streaming.

test("send: jog pad moves the work position readout", async ({ page }) => {
  await page.goto("/send");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected, idle")).toBeVisible();

  // The DRO's first poll already shows 0.000 for all three axes.
  await expect(page.getByText("0.000").first()).toBeVisible();

  await page.getByRole("button", { name: "Jog X+ 1 mm" }).click();
  // Jog step defaults to 1 mm; the DRO polls on an interval, so wait for it to catch up.
  await expect(page.getByText("1.000")).toBeVisible();

  await page.getByRole("radio", { name: "10", exact: true }).click();
  await page.getByRole("button", { name: "Jog Y+ 10 mm" }).click();
  await expect(page.getByText("10.000")).toBeVisible();
});

test("send: MDI console sends a command and shows the response", async ({ page }) => {
  await page.goto("/send");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected, idle")).toBeVisible();

  await page.getByLabel("MDI command", { exact: true }).fill("$H");
  await page.getByRole("button", { name: "Send command" }).click();

  await expect(page.getByText("> $H")).toBeVisible();
  await expect(page.getByText("< ok")).toBeVisible();
});

// T-26: Frame Box traces the job's bounding box with the tool up so the operator can check it fits
// the material. Shown in the same connected-idle block as jog/DRO/MDI.
test("send: Frame box traces the job outline and moves the work position", async ({ page }) => {
  await page.goto("/send");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected, idle")).toBeVisible();

  // Sample G-code geometry spans X10..60, Y10..40; the frame returns to the min corner (10,10),
  // so the DRO ends at 10.000 on X and Y — proving the absolute jog moves actually ran.
  await expect(page.getByText("0.000").first()).toBeVisible();
  await page.getByRole("button", { name: "Frame box" }).click();

  await expect(page.getByText("Framed the job outline.")).toBeVisible();
  await expect(page.getByText("10.000").first()).toBeVisible();
});

test("send: Frame box is disabled with a hint until G-code exists", async ({ page }) => {
  await page.goto("/send?scenario=emptyGcode");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected, idle")).toBeVisible();

  await expect(page.getByRole("button", { name: "Frame box" })).toBeDisabled();
  await expect(page.getByText("Generate G-code first to frame its outline.")).toBeVisible();
});

test("send: Frame box shows an alert when the machine rejects a move", async ({ page }) => {
  await page.goto("/send?frameError=1");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected, idle")).toBeVisible();

  await page.getByRole("button", { name: "Frame box" }).click();
  await expect(page.getByRole("alert")).toContainText(/error/i);
  await expect(page.getByText("Framed the job outline.")).toBeHidden();
});

test("send: jog pad, DRO, Frame box and MDI console are hidden while streaming", async ({
  page,
}) => {
  await page.goto("/send");
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Streaming")).toBeVisible();

  await expect(page.getByRole("button", { name: "Jog X+ 1 mm" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Frame box" })).toBeHidden();
  await expect(page.getByLabel("MDI command", { exact: true })).toBeHidden();
});

test("send panel with jog/DRO/MDI has no accessibility violations (WCAG 2.2 AA)", async ({
  page,
}) => {
  await page.goto("/send");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Connected, idle")).toBeVisible();
  const results = await analyzeA11y(page);
  expect(results.violations).toEqual([]);
});
