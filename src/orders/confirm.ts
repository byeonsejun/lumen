import { subtractOrdered } from "@/cart/repo";
import { amountMatches } from "@/commerce/pricing";
import { PaymentRejected, type Approval, type PaymentConfirm } from "@/payments/result";
import { db } from "@/server/db";

export type ConfirmResult =
  | { result: "paid" | "already-paid" | "unconfirmed"; orderId: string }
  | { result: "rejected"; reason: "not-found" | "amount-mismatch" | "pg-failed" };

/**
 * 토스 successUrl 로 돌아왔을 때 서버가 승인한다.
 * - 내 주문이 아니거나 파라미터가 없으면 not-found
 * - 금액이 저장된 합계와 다르면 승인하지 않고 FAILED (브라우저에서 금액을 바꾼 경우)
 * - 이미 PAID 면 승인을 다시 부르지 않는다 (새로고침 · 뒤로 가기)
 * - 토스가 거절하면 FAILED. 승인됐는지 모르면 PENDING 그대로 두고 unconfirmed — 실패로 바꾸면 다시 결제해 두 번 나갈 수 있다
 * - 성공하면 PAID 로 바꾸고 주문한 수량만큼만 장바구니에서 뺀다
 */
export async function confirmOrder(
  userId: string,
  params: { paymentKey: string | null; orderId: string | null; amount: string | null },
  toss: PaymentConfirm,
): Promise<ConfirmResult> {
  const { paymentKey, orderId, amount } = params;
  if (!paymentKey || !orderId) return { result: "rejected", reason: "not-found" };
  const order = await db().order.findFirst({ where: { id: orderId, userId }, include: { items: true } });
  if (!order) return { result: "rejected", reason: "not-found" };
  if (order.status === "PAID") return { result: "already-paid", orderId };
  if (!amountMatches(order.totalKRW, amount)) {
    await db().order.updateMany({ where: { id: orderId, status: "PENDING", paymentKey: null }, data: { status: "FAILED" } });
    return { result: "rejected", reason: "amount-mismatch" };
  }
  // 승인을 부르기 전에 남긴다. PENDING + paymentKey = "승인을 시도했고 결과를 아직 모르는 주문"(서버가 도중에 죽어도 남는다)
  await db().order.updateMany({ where: { id: orderId, status: { not: "PAID" } }, data: { status: "PENDING", paymentKey } });
  let approved: Approval;
  try {
    approved = await toss({ paymentKey, orderId, amount: order.totalKRW });
  } catch (e) {
    console.warn("[confirmOrder] 토스 승인 실패", orderId, e);
    if (!(e instanceof PaymentRejected)) return { result: "unconfirmed", orderId };
    await markFailed(orderId);
    return { result: "rejected", reason: "pg-failed" };
  }
  return { result: (await markPaid(userId, order, approved)) ? "paid" : "already-paid", orderId };
}

export async function markFailed(orderId: string): Promise<void> {
  await db().order.updateMany({ where: { id: orderId, status: { not: "PAID" } }, data: { status: "FAILED" } });
}

/** PAID 로 바꾸고 주문한 수량만큼 장바구니에서 뺀다. 동시에 들어온 다른 쪽이 먼저 했으면 false */
export async function markPaid(
  userId: string,
  order: { id: string; items: { productSlug: string; quantity: number; color: string }[] },
  approved: Approval,
): Promise<boolean> {
  const { count } = await db().order.updateMany({
    where: { id: order.id, status: { not: "PAID" } },
    data: { status: "PAID", method: approved.method, paidAt: new Date(approved.approvedAt) },
  });
  if (count === 0) return false;
  await subtractOrdered(userId, order.items.map((i) => ({ slug: i.productSlug, quantity: i.quantity, ...(i.color ? { color: i.color } : {}) })));
  return true;
}
