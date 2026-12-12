import { expect, test } from "@playwright/test";

// 모델 · 환경광 파일은 수백 KB 이고 거의 바뀌지 않는다. max-age=0 이면 다시 올 때마다 서버에 물어본 뒤에야 3D 를 그린다
for (const path of ["/models/sofa_02/1k.glb", "/hdri/studio_1k.hdr"]) {
  test(`${path} 는 브라우저가 하루 이상 캐시한다`, async ({ request }) => {
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    const maxAge = Number(/max-age=(\d+)/.exec(res.headers()["cache-control"] ?? "")?.[1] ?? 0);
    expect(maxAge).toBeGreaterThanOrEqual(86_400);
  });
}
