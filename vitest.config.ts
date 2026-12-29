import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const browser = {
  enabled: true,
  headless: true,
  screenshotFailures: false,
  // BROWSER_CHANNEL=chrome uses the installed Chrome instead of Playwright's own Chromium
  provider: playwright({
    launchOptions: {
      channel: process.env.BROWSER_CHANNEL,
      args: ["--ignore-certificate-errors"],
    },
  }),
  instances: [{ browser: "chromium" as const }],
};

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["test/*.test.ts"] } },
      { test: { name: "browser", include: ["test/browser/*.test.ts"], browser } },
      {
        test: {
          name: "together",
          include: ["test/together/*.test.ts"],
          globalSetup: "test/support/together_setup.ts",
          testTimeout: 50_000,
          browser,
        },
      },
    ],
  },
});
