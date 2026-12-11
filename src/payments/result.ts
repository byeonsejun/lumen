export type Approval = { method: string; approvedAt: string };

/** 결제사가 확실히 거절했다 — 돈이 나가지 않았다. 이 밖의 오류는 전부 "승인됐는지 모른다"로 다룬다 */
export class PaymentRejected extends Error {
  override name = "PaymentRejected";
}

export type PaymentConfirm = (args: { paymentKey: string; orderId: string; amount: number }) => Promise<Approval>;

/** none = 결제 기록이 없다 · unknown = 처리 중이거나 조회가 안 됐다 */
export type PaymentLookup = (args: { orderId: string; amount: number }) => Promise<({ state: "approved" } & Approval) | { state: "rejected" | "none" | "unknown" }>;
