import type { PaymentLookup } from "@/payments/result";
import { db } from "@/server/db";
import { markFailed, markPaid } from "./confirm";
import { createOrder, type CreateOrderResult, type Recipient } from "./create";

export type StartOrderResult = CreateOrderResult | { error: "already-paid" | "unconfirmed"; orderId: string };

/** 토스 결제는 30분이면 만료된다. 그보다 넉넉히 지났는데 기록도 없으면 승인된 적이 없는 주문이다 */
const NO_RECORD_GRACE_MS = 60 * 60_000;

/**
 * 새 주문을 만들기 전에, 승인 결과를 모르는 앞선 주문부터 정리한다.
 * - 승인돼 있었으면 그 주문을 완료로 바꾸고 새로 결제하지 않는다
 * - 아직 모르면 새 결제를 막는다 — 둘 다 승인되면 돈이 두 번 나간다
 */
export async function startOrder(userId: string, recipient: Recipient, lookup: PaymentLookup): Promise<StartOrderResult> {
  const undecided = await db().order.findMany({
    where: { userId, status: "PENDING", paymentKey: { not: null } },
    include: { items: true },
    orderBy: { createdAt: "asc" },
  });
  for (const order of undecided) {
    const found = await lookup({ orderId: order.id, amount: order.totalKRW });
    if (found.state === "approved") {
      await markPaid(userId, order, found);
      return { error: "already-paid", orderId: order.id };
    }
    const neverPaid = found.state === "none" && Date.now() - order.createdAt.getTime() > NO_RECORD_GRACE_MS;
    if (found.state !== "rejected" && !neverPaid) return { error: "unconfirmed", orderId: order.id };
    await markFailed(order.id);
  }
  return createOrder(userId, recipient);
}
