import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/auth";
import { getMyOrder } from "@/orders/queries";

export const metadata: Metadata = { title: "결제 확인 중", robots: { index: false, follow: false } };

type Search = Promise<{ orderId?: string | string[] }>;

/** 승인 결과를 아직 모르는 주문. 다시 결제하지 않고 같은 주문을 다시 확인하게 한다. 로그인 확인은 src/proxy.ts */
export default function CheckoutPendingPage({ searchParams }: { searchParams: Search }) {
  return (
    <div className="mx-auto grid min-h-[70svh] max-w-md content-center px-5 pt-20 text-center">
      <h1 className="text-2xl font-light">결제 결과를 확인하고 있어요</h1>
      <p className="mt-3 text-muted">결제사의 응답이 늦어지고 있어요. 이미 결제됐을 수 있으니 새로 결제하지 말고 잠시 뒤 다시 확인해 주세요.</p>
      <p className="mt-2 text-sm text-muted">담아 둔 가구는 장바구니에 그대로 있어요.</p>
      <Suspense fallback={<div className="mt-8 h-10" />}>
        <CheckAgain searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CheckAgain({ searchParams }: { searchParams: Search }) {
  const { orderId } = await searchParams;
  const userId = (await auth())?.viewer?.id;
  const order = userId && typeof orderId === "string" ? await getMyOrder(userId, orderId) : null;
  if (order?.status === "PAID") redirect(`/orders/${order.id}/complete`);
  if (order?.status !== "PENDING" || !order.paymentKey) redirect(`/checkout/fail?reason=${order ? "pg-failed" : "not-found"}`);
  const q = new URLSearchParams({ paymentKey: order.paymentKey, orderId: order.id, amount: String(order.totalKRW) });
  // 같은 주문 번호(멱등 키)로 승인을 다시 부른다. Link 는 프리패치로 저절로 부를 수 있어 a 를 쓴다
  return (
    <>
      <a href={`/checkout/success?${q}`} className="mx-auto mt-8 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-bg hover:brightness-110">
        결제 결과 다시 확인
      </a>
      <p className="mt-6 font-mono text-xs text-muted">{order.id}</p>
    </>
  );
}
