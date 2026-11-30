import { describe, expect, it } from "vitest";
import { clientIp, ipGroup, demoLimitEnforced } from "@/server/client-ip";

describe("clientIp", () => {
  it("x-forwarded-for 의 첫 주소가 실제 손님", () =>
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7"));
  it("없으면 x-real-ip", () => expect(clientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2"));
  it("둘 다 없으면 null", () => expect(clientIp(new Headers())).toBeNull());
  it("빈 값은 null", () => expect(clientIp(new Headers({ "x-forwarded-for": " " }))).toBeNull());
});

// 데모 계정 한도는 IP 묶음별로 센다. IPv6 는 한 회선이 /64 대역을 통째로 받으므로, 주소마다 따로 세면
// 같은 사람이 주소만 바꿔 한도를 계속 넘길 수 있었다(보안 점검 run-2).
describe("ipGroup", () => {
  it("IPv4 는 그대로", () => expect(ipGroup("203.0.113.7")).toBe("203.0.113.7"));
  it("IPv6 는 같은 /64 를 한 묶음으로", () => {
    expect(ipGroup("2001:db8:1:2::1")).toBe("2001:db8:1:2::/64");
    expect(ipGroup("2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
  });
  it("::로 줄인 주소도 펼쳐서 묶는다", () => expect(ipGroup("2001:db8::5")).toBe("2001:db8:0:0::/64"));
  it("IPv4 를 담은 IPv6(::ffff:)는 IPv4 로", () => expect(ipGroup("::ffff:198.51.100.2")).toBe("198.51.100.2"));
  it("대소문자 · zone 표기는 무시", () => expect(ipGroup("2001:DB8:1:2::1%eth0")).toBe("2001:db8:1:2::/64"));
});

describe("demoLimitEnforced", () => {
  it("운영과 프리뷰 배포에서 건다", () => {
    expect(demoLimitEnforced("production")).toBe(true);
    // 프리뷰가 운영 DB 를 같이 쓰면 한도 없는 문이 된다 — 배포 설정과 상관없이 막는다
    expect(demoLimitEnforced("preview")).toBe(true);
  });
  it("로컬 · e2e(VERCEL_ENV 없음, vercel dev)는 걸지 않는다", () => {
    expect(demoLimitEnforced(undefined)).toBe(false);
    expect(demoLimitEnforced("development")).toBe(false);
  });
});
