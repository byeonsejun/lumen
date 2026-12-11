import { PaymentRejected, type PaymentConfirm, type PaymentLookup } from "./result";

const API = "https://api.tosspayments.com/v1/payments";
type TossBody = { status?: string; orderId?: string; paymentKey?: string; totalAmount?: number; method?: string; approvedAt?: string; code?: string; message?: string } | null;

async function call(path: string, timeoutMs: number, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  const secret = process.env.TOSS_SECRET_KEY;
  if (!secret) throw new Error("TOSS_SECRET_KEY 가 없다");
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Basic ${Buffer.from(`${secret}:`).toString("base64")}` },
    signal: AbortSignal.timeout(timeoutMs),
  });
  return { res, body: (await res.json().catch(() => null)) as TossBody };
}

/** 4xx 지만 "거절"이 아닌 코드 — 이미 승인됐거나, 아직 처리 중이거나, 토스가 일시 오류라고 한 경우 */
const UNDECIDED = new Set(["ALREADY_PROCESSED_PAYMENT", "ALREADY_PROCESSING_REQUEST", "IDEMPOTENT_REQUEST_PROCESSING", "PROVIDER_ERROR"]);
const isRejection = (status: number, code = "") => status >= 400 && status < 500 && status !== 408 && status !== 429 && !UNDECIDED.has(code);

/**
 * 토스페이먼츠 결제 승인. 테스트 키(test_sk_…)만 쓴다.
 * Idempotency-Key 를 orderId 로 줘 같은 주문을 두 번 승인하지 않는다.
 * 시간 초과 · 연결 끊김 · 5xx 는 승인됐는지 알 수 없으므로 결제를 조회해 정한다.
 * 거절이 확실하면 PaymentRejected, 조회로도 모르면 그 밖의 오류를 던진다
 */
export const tossConfirm: PaymentConfirm = async ({ paymentKey, orderId, amount }) => {
  if (!Number.isInteger(amount)) throw new Error("amount 는 정수여야 한다");
  let reason: string;
  try {
    const { res, body } = await call("/confirm", 8_000, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": orderId },
      body: JSON.stringify({ paymentKey, orderId, amount }),
    });
    if (res.ok && body?.approvedAt) return { method: body.method ?? "카드", approvedAt: body.approvedAt };
    reason = `${res.status} ${body?.code ?? ""} ${body?.message ?? ""}`;
    if (isRejection(res.status, body?.code)) throw new PaymentRejected(`토스 승인 거절 ${reason}`);
  } catch (e) {
    if (e instanceof PaymentRejected) throw e;
    reason = String(e);
  }
  const found = await tossLookup({ orderId, amount });
  if (found.state === "approved") return found;
  if (found.state === "rejected") throw new PaymentRejected(`토스 승인 실패 ${reason}`);
  throw new Error(`토스 승인 결과를 모른다 ${reason}`);
};

/** 주문 번호로 결제 조회. 던지지 않는다 — 조회가 안 되면 unknown */
export const tossLookup: PaymentLookup = async ({ orderId, amount }) => {
  try {
    const { res, body } = await call(`/orders/${encodeURIComponent(orderId)}`, 5_000);
    if (res.status === 404 && body?.code === "NOT_FOUND_PAYMENT") return { state: "none" };
    if (!res.ok || !body) throw new Error(`${res.status} ${body?.code ?? ""}`);
    if (body.status === "ABORTED" || body.status === "EXPIRED" || body.status === "CANCELED") return { state: "rejected" };
    if (body.status !== "DONE" || !body.approvedAt) return { state: "unknown" };
    if (body.orderId !== orderId || body.totalAmount !== amount) throw new Error(`주문과 다른 결제 ${body.orderId} ${body.totalAmount}`);
    return { state: "approved", method: body.method ?? "카드", approvedAt: body.approvedAt };
  } catch (e) {
    console.warn("[tossLookup] 결제 조회 실패", orderId, e);
    return { state: "unknown" };
  }
};

/** PAYMENT_SIMULATION=true(로컬 · e2e)일 때 — 결제창 없이 승인된 것으로 */
export const simulatedConfirm: PaymentConfirm = async () => ({ method: "카드(시뮬레이션)", approvedAt: new Date().toISOString() });

/** 시뮬레이션에는 물어볼 토스가 없다 — 확인 전 주문은 `다시 확인` 을 눌러 끝낸다 */
export const simulatedLookup: PaymentLookup = async () => ({ state: "unknown" });

export const paymentSimulation = () => process.env.PAYMENT_SIMULATION === "true" && process.env.VERCEL_ENV !== "production";
