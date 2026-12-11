import { getProduct } from "@/catalog/query";
import type { Placement } from "./arrange";

/** 평면도(FloorPlan.tsx)에서 화면과 떼어 둔 계산 */

const LAYER = { floor: 0, surface: 1, ceiling: 2 } as const;
const area = (slug: string) => {
  const [w, , d] = getProduct(slug)?.dimensionsMm ?? [0, 0, 0];
  return w * d;
};

/** 그리는 순서. 높이 있는 것과 작은 것을 나중에 그려 큰 가구 밑에 깔려 못 누르는 일이 없게 한다 */
export function planOrder<T extends Pick<Placement, "slug" | "level">>(items: T[]): T[] {
  return [...items].sort((a, b) => LAYER[a.level] - LAYER[b.level] || area(b.slug) - area(a.slug));
}

/** 한글은 글자 크기만큼, 영문 · 숫자 · 공백은 그 절반쯤 차지한다 */
const textWidth = (s: string, font: number) => [...s].reduce((sum, c) => sum + (c.charCodeAt(0) > 0x7f ? 1 : 0.58), 0) * font;

/** 가구 폭(m)에 들어가는 이름. 다 안 들어가면 첫 낱말, 그것도 안 되면 빈 문자열 */
export function planLabel(name: string, width: number, font: number): string {
  return [name, name.split(" ")[0]].find((s) => textWidth(s, font) <= width) ?? "";
}
