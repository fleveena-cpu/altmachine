import { expect, test } from "@playwright/test";

// T-17: every transition/animation is cut to effectively nothing when the OS asks for reduced
// motion (tokens.css's global @media (prefers-reduced-motion: reduce) rule), rather than relying
// on each component to opt in individually.

test("reduced motion: transitions are cut to near-zero duration", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/gallery");

  const fill = page.locator(".am-progress__fill").first();
  await expect(fill).toBeVisible();
  const duration = await fill.evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(duration).toBe("1e-05s"); // 0.01ms, normalised to seconds by the computed style
});

test("no preference: transitions keep their normal duration", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/gallery");

  const fill = page.locator(".am-progress__fill").first();
  await expect(fill).toBeVisible();
  const duration = await fill.evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(duration).toBe("0.2s");
});
