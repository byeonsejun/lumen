import { describe, expect, it } from "vitest";
import { planLabel, planOrder } from "@/room/floor-plan";

describe("평면도", () => {
  it("위에 있는 것일수록 나중에 그린다 — 큰 가구, 작은 가구, 탁자 위 소품, 천장 조명 순", () => {
    const it_ = (slug: string, level: "floor" | "ceiling" | "surface") => ({ slug, level });
    const order = planOrder([it_("dusk-pendant", "ceiling"), it_("pearl-vase", "surface"), it_("pebble-ottoman", "floor"), it_("cathedral-bed", "floor")]);
    expect(order.map((p) => p.slug)).toEqual(["cathedral-bed", "pebble-ottoman", "pearl-vase", "dusk-pendant"]);
  });

  it("이름이 가구 폭에 안 들어가면 첫 낱말만, 그것도 안 들어가면 쓰지 않는다", () => {
    expect(planLabel("Ember 3인 소파", 1.8, 0.15)).toBe("Ember 3인 소파");
    expect(planLabel("Ember 3인 소파", 0.6, 0.15)).toBe("Ember");
    expect(planLabel("Pearl 세라믹 화병", 0.2, 0.15)).toBe("");
  });
});
