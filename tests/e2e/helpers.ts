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
 * 3D 장면 위 이름표를 누른다. 장면이 바뀌는 동안 이름표는 화면 밖에 있을 수 있는데, 그때 click() 하면 Playwright 가
 * 이름표를 보이게 하려고 페이지를 스크롤하고, 쇼룸은 스크롤로 장면을 정하므로 앞 장면으로 돌아가 이름표가 사라진다
 */
export async function clickLabel(label: Locator) {
  await expect(label).toBeInViewport({ ratio: 1 });
  await label.click();
}
