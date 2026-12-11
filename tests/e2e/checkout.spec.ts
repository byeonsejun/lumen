import { expect, test, type Page } from "@playwright/test";
import { cartSettled, loginAsDemo, sql } from "./helpers";

async function add(page: Page, slug: string) {
  await page.goto(`/products/${slug}`);
  await page.getByTestId("add-to-cart").click();
  await expect(page.getByRole("status")).toContainText("담았어요");
  await cartSettled(page);
}

export async function fillAndPay(page: Page) {
  await page.getByLabel("받는 분").fill("변세준");
  await page.getByLabel("연락처").fill("010-0000-0000");
  await page.getByLabel("주소").fill("서울시 어딘가 1");
  await page.getByRole("button", { name: /결제하기/ }).click();
}

test("데모로 담기 → 장바구니 → 주문서 → 결제 → 완료 화면", async ({ page }) => {
  await loginAsDemo(page);
  await add(page, "ember-sofa");
  await add(page, "orbit-coffee-table");
  await page.goto("/cart");
  await page.getByRole("button", { name: "주문하기" }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByText("테스트 결제입니다. 실제 배송되지 않아요")).toBeVisible();
  await expect(page.getByTestId("checkout-total")).toHaveText("2,430,000원");
  await fillAndPay(page);
  await expect(page).toHaveURL(/\/orders\/LM[0-9A-Za-z]{20}\/complete$/, { timeout: 20_000 });
  await expect(page.getByTestId("cart-count")).toHaveCount(0);
});

test("비로그인으로 주문서에 오면 로그인으로", async ({ page }) => {
  await page.goto("/checkout");
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fcheckout$/);
});

test("결제 실패 화면에서 장바구니는 그대로", async ({ page }) => {
  await loginAsDemo(page);
  await add(page, "ember-sofa");
  await page.goto("/checkout/fail?code=PAY_PROCESS_CANCELED&message=%EC%82%AC%EC%9A%A9%EC%9E%90%EA%B0%80%20%EA%B2%B0%EC%A0%9C%EB%A5%BC%20%EC%B7%A8%EC%86%8C%ED%96%88%EC%8A%B5%EB%8B%88%EB%8B%A4");
  await expect(page.getByRole("main").getByText("사용자가 결제를 취소했습니다")).toBeVisible();
  await page.getByRole("link", { name: "장바구니로 돌아가기" }).click();
  await expect(page.getByTestId("cart-line-ember-sofa")).toBeVisible();
});

test("금액을 바꾼 success 주소는 승인하지 않는다", async ({ page }) => {
  await loginAsDemo(page);
  await add(page, "ember-sofa");
  await page.goto("/checkout");
  // 결제창으로 가는 대신 주문만 만들고 금액을 1원으로 바꿔 돌아온다
  await page.getByLabel("받는 분").fill("변세준");
  await page.getByLabel("연락처").fill("010-0000-0000");
  await page.getByLabel("주소").fill("서울시 어딘가 1");
  await page.route("**/checkout/success?**", async (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set("amount", "1");
    await route.continue({ url: url.toString() });
  });
  await page.getByRole("button", { name: /결제하기/ }).click();
  await expect(page).toHaveURL(/\/checkout\/fail\?reason=amount-mismatch/, { timeout: 20_000 });
  await expect(page.getByRole("main").getByText("결제 금액이 주문과 달라")).toBeVisible();
});

test("주문서에는 3D 가 없다", async ({ page }) => {
  await loginAsDemo(page);
  await add(page, "ember-sofa");
  await page.goto("/checkout");
  await expect(page.getByTestId("checkout-total")).toBeVisible();
  await expect(page.getByTestId("stage-canvas")).toHaveCount(0);
});

async function buyOne(page: Page) {
  await loginAsDemo(page);
  await add(page, "ember-sofa");
  await add(page, "dusk-pendant");
  await page.goto("/checkout");
  await fillAndPay(page);
  await expect(page).toHaveURL(/\/orders\/(LM[0-9A-Za-z]{20})\/complete$/, { timeout: 20_000 });
  return page.url().match(/orders\/(LM[0-9A-Za-z]{20})/)![1];
}

// 완료 화면은 main 안에서만 찾는다 — 스트리밍된 내용이 자리를 바꾸기 직전엔 숨은 사본이 잠깐 같이 있다(느린 CI 에서 걸린다)
test("완료 화면 — 주문 번호 · 합계 · 3D 방", async ({ page }) => {
  const orderId = await buyOne(page);
  await expect(page.getByRole("main").getByText("주문이 완료됐어요")).toBeVisible();
  await expect(page.getByRole("main").getByText(orderId)).toBeVisible();
  await expect(page.getByRole("main").getByTestId("complete-total")).toHaveText("2,210,000원");
  await expect(page.getByRole("main").getByText("테스트 결제입니다. 실제 배송되지 않아요")).toBeVisible();
  await page.goto(`/orders/${orderId}/complete?renderer=webgl2`);
  await expect(page.getByRole("main").getByTestId("stage-canvas")).toBeVisible();
  await expect(page.getByRole("main").getByTestId("complete-room")).toHaveAttribute("data-lights", "sequence");
});

test("완료 화면을 새로고침해도 결제는 그대로 한 번", async ({ page }) => {
  await buyOne(page);
  const paidAt = await page.getByRole("main").getByTestId("complete-room").getAttribute("data-paid-at");
  expect(paidAt).toBeTruthy();
  await page.reload();
  await expect(page.getByRole("main").getByTestId("complete-room")).toHaveAttribute("data-paid-at", paidAt!);
});

test("동작 줄이기면 처음부터 불이 다 켜져 있다", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await buyOne(page);
  await expect(page.getByRole("main").getByTestId("complete-room")).toHaveAttribute("data-lights", "on");
  // 서버가 그린 화면을 이어받을 때도 같아야 한다 — 스크립트를 늦춰 HTML 이 먼저 다 그려지게 한다
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await new Promise((r) => setTimeout(r, 1_000));
    await route.continue();
  });
  await page.reload();
  await expect(page.getByRole("main").getByTestId("complete-room")).toHaveAttribute("data-lights", "on");
  await ctx.close();
});

test("승인 결과를 모르는 주문이 있으면 새로 결제하지 않고 그 주문을 다시 확인한다", async ({ page }) => {
  await loginAsDemo(page);
  await add(page, "ember-sofa");
  await page.goto("/checkout");
  // 승인 응답이 끊긴 상태를 만든다 — 승인을 부르기 직전(paymentKey 만 남은 PENDING)에서 멈춘 주문
  let orderId = "";
  await page.route("**/checkout/success?**", async (route) => {
    orderId = new URL(route.request().url()).searchParams.get("orderId")!;
    await route.fulfill({ contentType: "text/html; charset=utf-8", body: "끊김" });
  });
  await fillAndPay(page);
  await expect(page.getByText("끊김")).toBeVisible({ timeout: 20_000 });
  await page.unroute("**/checkout/success?**");
  await sql(`UPDATE "Order" SET "paymentKey" = 'sim_lost' WHERE id = $1`, [orderId]);

  await page.goto("/checkout");
  await fillAndPay(page);
  await expect(page).toHaveURL(new RegExp(`/checkout/pending\\?orderId=${orderId}$`), { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "결제 결과를 확인하고 있어요" })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "결제 결과 다시 확인" }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${orderId}/complete$`), { timeout: 20_000 });
  await expect(page.getByTestId("cart-count")).toHaveCount(0);
});
