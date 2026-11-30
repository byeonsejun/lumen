/** Vercel 이 붙여 주는 헤더에서 손님 IP. x-forwarded-for 는 "손님, 프록시, …" 순이다 */
export function clientIp(headers: Headers): string | null {
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (first) return first;
  return headers.get("x-real-ip")?.trim() || null;
}

/**
 * 한도를 셀 때 같은 손님으로 볼 주소 묶음. IPv4 는 주소 그대로, IPv6 는 앞 64비트(/64) 대역.
 * 한 회선은 보통 /64 를 통째로 받아서, IPv6 주소마다 따로 세면 주소만 바꿔 한도를 계속 넘길 수 있다.
 */
export function ipGroup(ip: string): string {
  const raw = ip.trim().toLowerCase().split("%")[0];
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(raw);
  if (mapped) return mapped[1];
  if (!raw.includes(":")) return raw;

  const [head, tail = ""] = raw.split("::");
  const left = head ? head.split(":") : [];
  const right = raw.includes("::") && tail ? tail.split(":") : [];
  const fill = raw.includes("::") ? Array(Math.max(0, 8 - left.length - right.length)).fill("0") : [];
  const groups = [...left, ...fill, ...right].map((g) => g.replace(/^0+(?=.)/, ""));
  return `${groups.slice(0, 4).join(":")}::/64`;
}

/**
 * 데모 계정 한도를 걸 배포인가. 운영뿐 아니라 프리뷰도 건다 — 프리뷰가 운영 DB 를 같이 쓰면
 * 한도 없는 문이 되기 때문이다. 로컬 · e2e(VERCEL_ENV 없음)와 vercel dev 는 같은 주소로 여러 번 만든다
 */
export function demoLimitEnforced(vercelEnv: string | undefined): boolean {
  return vercelEnv === "production" || vercelEnv === "preview";
}
