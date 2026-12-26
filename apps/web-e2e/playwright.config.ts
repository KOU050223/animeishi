import { defineConfig, devices } from "@playwright/test";
import { API_URL, WEB_PORT, WEB_URL } from "./support/env";

const isCI = Boolean(process.env.CI);

// ゴールデンルートの Web E2E（docs/development/golden-routes.md）。
// ローカル API（wrangler dev + ローカル D1）と、web エクスポートを本番と同じ Worker で
// 配信したものに対して回す。起動済みなら使い回す（API は iOS E2E と共有のポート）。
export default defineConfig({
  testDir: "./tests",
  globalSetup: "./support/global-setup.ts",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: isCI ? 1 : 0,
  forbidOnly: isCI,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: WEB_URL,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    // 名刺を受け取る相手の多くはスマホのブラウザで開くので、モバイル幅を既定にする
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: "pnpm -C ../api run dev",
      url: `${API_URL}/health`,
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
    {
      command: `pnpm -C ../mobile run build:web && pnpm -C ../mobile exec wrangler dev --port ${WEB_PORT} --inspector-port 9330 --var API_ORIGIN:${API_URL}`,
      url: WEB_URL,
      reuseExistingServer: !isCI,
      timeout: 600_000,
      env: { EXPO_PUBLIC_API_URL: API_URL },
    },
  ],
});
