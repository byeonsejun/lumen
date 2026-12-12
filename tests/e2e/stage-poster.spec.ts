import { expect, test } from "@playwright/test";
import { getProducts } from "../../src/catalog/query";

const p = getProducts()[0];

// 3D 는 load 뒤 유휴 시간에 시작하고, 모델(GLB)까지 받아야 보인다. 그동안 뷰어 자리가 비어 있었다
test("상세 3D 가 뜨기 전에는 제품 사진을 보여 주고, 모델이 보이면 사진을 걷는다", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/models/**", async (route) => {
    await held;
    await route.continue();
  });

  await page.goto(`/products/${p.slug}?renderer=webgl2`);
  const poster = page.getByTestId("stage-poster");
  await expect(poster).toBeVisible();
  await expect(poster).toHaveAttribute("alt", p.name);

  // 캔버스가 생겨도 모델이 없으면 사진은 그대로
  await expect(page.getByTestId("stage-canvas")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(poster).toBeVisible();

  release();
  await expect(poster).toBeHidden();
});

test("제품 사진은 서버 HTML 에 들어 있다(자바스크립트를 기다리지 않는다)", async ({ request }) => {
  const html = await (await request.get(`/products/${p.slug}`)).text();
  expect(html).toContain('data-testid="stage-poster"');
});

test("3D 를 못 쓰는 기기에서는 사진이 하나만 남는다", async ({ page }) => {
  await page.goto(`/products/${p.slug}?renderer=none`);
  await expect(page.getByTestId("stage-fallback")).toBeAttached(); // 3D 를 못 쓴다고 판정한 뒤에도
  await expect(page.getByTestId("stage-poster")).toBeVisible();
  // 대체 사진을 원본 주소로 또 받지 않는다(최적화한 사진 하나로 끝낸다)
  await expect(page.locator('main img[src^="https://cdn.polyhaven.com"]')).toHaveCount(0);
});
