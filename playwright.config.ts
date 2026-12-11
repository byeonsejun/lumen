import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  // GitHub 의 기기는 GPU 가 없어 3D 를 CPU 로 그린다. 한 번에 하나씩 돌리고 화면을 더 기다린다.
  // 재시도는 켜지 않는다 — 가끔 실패하는 테스트를 가리지 않기 위해서다
  ...(process.env.CI && { workers: 1, expect: { timeout: 20_000 } }),
  // 실패한 테스트만 실행 기록을 남긴다 — CI 는 test-results 를 올려 둔다
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
