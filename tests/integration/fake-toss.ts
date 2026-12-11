import { vi } from "vitest";

type Payment = { paymentKey: string; orderId: string; totalAmount: number; status: string; method: string; approvedAt: string | null };
type Reply = "ok" | "hang" | "hang-unprocessed" | { status: number; code: string };

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/**
 * 토스 서버 흉내 — src/payments/toss.ts 의 실제 코드가 그대로 돌게 fetch 만 바꾼다.
 * `hang` 은 토스가 승인을 끝냈는데 응답이 우리 제한 시간 안에 오지 않는 경우다(제한 시간은 50ms 로 줄인다)
 */
export function fakeToss() {
  const payments = new Map<string, Payment>();
  const state = { confirm: "ok" as Reply, lookup: "ok" as Reply };
  const realFetch = globalThis.fetch;
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  vi.stubEnv("TOSS_SECRET_KEY", "test_sk_fake");
  vi.spyOn(AbortSignal, "timeout").mockImplementation(() => realTimeout(50));

  const reply = (r: Reply, signal: AbortSignal | null | undefined, ok: () => Response) => {
    if (r === "ok") return ok();
    if (typeof r === "object") return json(r.status, { code: r.code, message: r.code });
    return new Promise<Response>((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason)));
  };

  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://api.tosspayments.com/")) return realFetch(input, init);
    if (url.endsWith("/v1/payments/confirm")) {
      const { paymentKey, orderId, amount } = JSON.parse(String(init?.body)) as { paymentKey: string; orderId: string; amount: number };
      const approve = state.confirm === "ok" || state.confirm === "hang";
      if (!payments.has(orderId))
        payments.set(orderId, { paymentKey, orderId, totalAmount: amount, status: approve ? "DONE" : "IN_PROGRESS", method: "카드", approvedAt: approve ? "2026-12-11T12:00:00+09:00" : null });
      else if (approve) Object.assign(payments.get(orderId)!, { status: "DONE", approvedAt: "2026-12-11T12:00:00+09:00" });
      return reply(state.confirm, init?.signal, () => json(200, payments.get(orderId)));
    }
    const p = payments.get(decodeURIComponent(url.split("/orders/")[1] ?? ""));
    return reply(state.lookup, init?.signal, () => (p ? json(200, p) : json(404, { code: "NOT_FOUND_PAYMENT", message: "존재하지 않는 결제 정보 입니다." })));
  });

  return {
    state,
    payments,
    /** 실제로 돈이 나간 결제 */
    charged: () => [...payments.values()].filter((p) => p.status === "DONE"),
    restore: () => {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    },
  };
}
