import { Pool } from "@neondatabase/serverless";
import { expect, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { configureNeon } from "@/server/neon";

config({ path: ".env.local" }); // 로컬은 dev 브랜치에만 쓴다. CI 는 환경 변수의 빈 Postgres

/** 생성된 Prisma 클라이언트는 ESM 전용이라 Playwright(CJS 변환)에서 못 불러온다 — SQL 로 직접 넣는다 */
export async function sql(text: string, values: unknown[]) {
  configureNeon();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await pool.query(text, values);
  } finally {
    await pool.end();
  }
}

/** /login 의 데모 버튼으로 로그인한다. 브라우저 컨텍스트마다 새 임시 계정 */
export async function loginAsDemo(page: Page, callbackUrl?: string) {
  await page.goto(callbackUrl ? `/login?callbackUrl=${encodeURIComponent(callbackUrl)}` : "/login");
  await page.getByRole("button", { name: "데모 계정으로 체험하기" }).click();
  // "데모 계정" 표시는 휴대폰에서 숨기므로 로그아웃 버튼으로 로그인 완료를 확인한다
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible({ timeout: 15_000 });
}

/** 장바구니 저장이 서버까지 끝났는지(로그인 상태) — 바로 다른 페이지로 이동하면 진행 중인 요청이 끊긴다 */
export async function cartSettled(page: Page) {
  await expect(page.getByTestId("cart-link")).not.toHaveAttribute("data-sync", "syncing", { timeout: 15_000 });
}

/**
 * 3D 장면 위 이름표를 누른다. locator.click() 을 쓰지 않는다 — 이름표가 움직이는 중이면 Playwright 가 다시 시도하면서
 * 페이지를 일부러 스크롤하는데, 쇼룸은 스크롤로 장면을 정하므로 앞 장면으로 돌아가 이름표가 사라진다.
 * 멈출 때까지 기다렸다가 그 자리를 마우스로 누른다
 */
export async function clickLabel(label: Locator) {
  let last = { x: NaN, y: NaN };
  await expect(async () => {
    const b = (await label.boundingBox())!;
    const now = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    const moved = Math.hypot(now.x - last.x, now.y - last.y);
    last = now;
    expect(moved).toBeLessThan(0.5);
  }).toPass({ intervals: [300], timeout: 30_000 });
  await label.page().mouse.click(last.x, last.y);
}
