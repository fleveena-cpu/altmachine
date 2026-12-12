import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against the web UI with the Tauri backend mocked (vite --mode e2e).
// Playwright cannot drive the Tauri window itself; see docs/ARCHITECTURE.md, risk 4.
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:1420",
    trace: "retain-on-failure",
    // Optional: point at an already-installed Chromium when browser downloads are blocked.
    launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
  },
  projects: [
    {
      name: "desktop-1366",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } },
    },
    {
      name: "desktop-1920",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1920, height: 1080 } },
    },
  ],
  webServer: {
    command: "pnpm --filter @altmachine/desktop dev --mode e2e",
    url: "http://localhost:1420",
    env: { VITE_MOCK_IPC: "true" },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
