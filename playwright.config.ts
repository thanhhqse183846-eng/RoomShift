import { defineConfig } from "@playwright/test";
import os from "node:os";
import path from "node:path";

const deployedUrl = process.env.ROOMSHIFT_E2E_BASE_URL;
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60_000,
  use: { baseURL: deployedUrl ?? "http://localhost:3100", viewport: { width: 1440, height: 1000 }, screenshot: "only-on-failure", trace: "retain-on-failure" },
  webServer: deployedUrl ? undefined : {
    command: process.env.ROOMSHIFT_E2E_SKIP_BUILD === "1" ? "npm run start -- --port 3100" : "npm run build && npm run start -- --port 3100",
    url: "http://localhost:3100",
    reuseExistingServer: false,
    env: { ROOMSHIFT_DB_PATH: path.join(os.tmpdir(), `roomshift-school-qa-${Date.now()}.db`) },
    timeout: 120_000,
  },
});
