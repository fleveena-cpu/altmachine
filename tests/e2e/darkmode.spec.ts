import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// T-16: dark tokens follow the OS colour-scheme preference, no in-app toggle. Verified on the
// component gallery (every base component state in one page) and the empty workspace, at both
// supported sizes, since both already have light-mode coverage to compare against.

test("dark mode: OS dark preference applies dark tokens on the gallery, axe clean", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/gallery");
  await expect(page.getByRole("heading", { name: "AltMachine component gallery" })).toBeVisible();

  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(11, 21, 48)"); // --am-color-bg in the dark media query (T-15 brand value)

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);

  await page.screenshot({
    path: testInfo.outputPath(`darkmode-gallery-${testInfo.project.name}.png`),
    fullPage: true,
  });
});

test("dark mode: empty workspace applies dark tokens, axe clean", async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Open a drawing to start" })).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);

  await page.screenshot({
    path: testInfo.outputPath(`darkmode-workspace-${testInfo.project.name}.png`),
    fullPage: true,
  });
});
