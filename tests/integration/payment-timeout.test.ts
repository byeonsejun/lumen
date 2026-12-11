import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readCart, writeLine } from "@/cart/repo";
import { confirmOrder } from "@/orders/confirm";
import { startOrder } from "@/orders/start";
import { tossConfirm, tossLookup } from "@/payments/toss";
import { db } from "@/server/db";
import { createDemoUser } from "@/server/users";
import { fakeToss } from "./fake-toss";
import { track } from "./helpers";

const who = { name: "변세준", phone: "010-0000-0000", address: "서울시 어딘가 1" };
let u: string;
let toss: ReturnType<typeof fakeToss>;
beforeEach(async () => {
  u = track(await createDemoUser()).id;
  toss = fakeToss();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await writeLine(u, "ember-sofa", 1);
});
afterEach(() => toss.restore());

/** 결제하기 버튼 → 새 주문. 막히면 테스트 실패 */
async function start() {
  const r = await startOrder(u, who, tossLookup);
  if ("error" in r) throw new Error(r.error);
  return r;
}
const confirm = (o: { orderId: string; amount: number }, paymentKey = "k1") => confirmOrder(u, { paymentKey, orderId: o.orderId, amount: String(o.amount) }, tossConfirm);
const orderOf = async (id: string) => (await db().order.findUnique({ where: { id } }))!;

describe("토스는 승인했는데 응답이 늦을 때", () => {
  it("토스에 조회해서 승인된 걸 확인하면 그대로 결제 완료", async () => {
    const o = await start();
    toss.state.confirm = "hang";
    expect(await confirm(o)).toEqual({ result: "paid", orderId: o.orderId });
    expect(await orderOf(o.orderId)).toMatchObject({ status: "PAID", paymentKey: "k1", method: "카드" });
    expect(await readCart(u)).toEqual([]);
  });

  it("조회도 안 되면 실패로 바꾸지 않고, 다시 결제해도 돈은 한 번만 나간다", async () => {
    const o = await start();
    toss.state.confirm = "hang";
    toss.state.lookup = "hang";
    expect(await confirm(o)).toEqual({ result: "unconfirmed", orderId: o.orderId });
    expect((await orderOf(o.orderId)).status).toBe("PENDING");
    expect(await readCart(u)).toHaveLength(1);

    // 장바구니로 돌아가 다시 결제하기 — 아직 모르면 새 주문을 만들지 않는다
    expect(await startOrder(u, who, tossLookup)).toEqual({ error: "unconfirmed", orderId: o.orderId });
    expect(await db().order.count({ where: { userId: u } })).toBe(1);

    // 토스가 돌아오면 새로 결제하는 대신 앞 주문을 완료로 바꾼다
    toss.state.lookup = "ok";
    expect(await startOrder(u, who, tossLookup)).toEqual({ error: "already-paid", orderId: o.orderId });
    expect((await orderOf(o.orderId)).status).toBe("PAID");
    expect(await readCart(u)).toEqual([]);
    expect(toss.charged()).toHaveLength(1);
  });
});

describe("결과를 모르는 다른 경우", () => {
  it("승인 처리 중이면 막아 두고, 같은 주문으로 다시 확인하면 완료된다", async () => {
    const o = await start();
    toss.state.confirm = "hang-unprocessed";
    expect(await confirm(o)).toMatchObject({ result: "unconfirmed" });
    expect(await startOrder(u, who, tossLookup)).toMatchObject({ error: "unconfirmed" });
    toss.state.confirm = "ok";
    expect(await confirm(o)).toEqual({ result: "paid", orderId: o.orderId });
    expect(toss.charged()).toHaveLength(1);
  });

  it.each([
    [500, "FAILED_INTERNAL_SYSTEM_PROCESSING"],
    [409, "IDEMPOTENT_REQUEST_PROCESSING"],
    [400, "ALREADY_PROCESSING_REQUEST"],
    [400, "ALREADY_PROCESSED_PAYMENT"],
    [400, "PROVIDER_ERROR"],
    [429, "TOO_MANY_REQUESTS"],
  ])("%i %s 는 거절이 아니다 — 조회 결과를 따른다", async (status, code) => {
    const o = await start();
    toss.state.confirm = { status, code };
    expect(await confirm(o)).toMatchObject({ result: "unconfirmed" });
    toss.payments.get(o.orderId)!.status = "ABORTED";
    expect(await confirm(o)).toEqual({ result: "rejected", reason: "pg-failed" });
    Object.assign(toss.payments.get(o.orderId)!, { status: "DONE", approvedAt: "2026-12-11T12:00:00+09:00" });
    expect(await confirm(o)).toMatchObject({ result: "paid" });
  });

  it("조회한 결제의 금액이 주문과 다르면 완료로 바꾸지 않는다", async () => {
    const o = await start();
    toss.state.confirm = { status: 500, code: "UNKNOWN_PAYMENT_ERROR" };
    await confirm(o);
    Object.assign(toss.payments.get(o.orderId)!, { status: "DONE", approvedAt: "2026-12-11T12:00:00+09:00", totalAmount: 1 });
    expect(await startOrder(u, who, tossLookup)).toMatchObject({ error: "unconfirmed" });
    expect((await orderOf(o.orderId)).status).toBe("PENDING");
  });

  it("확인 전 주문은 주소의 금액을 바꿔도 실패로 바뀌지 않는다", async () => {
    const o = await start();
    toss.state.confirm = toss.state.lookup = "hang";
    await confirm(o);
    expect(await confirm({ ...o, amount: 1 })).toEqual({ result: "rejected", reason: "amount-mismatch" });
    expect((await orderOf(o.orderId)).status).toBe("PENDING");
  });

  it("승인을 부르기 전에 paymentKey 를 남긴다 — 서버가 도중에 죽어도 확인할 주문을 안다", async () => {
    const o = await start();
    let saved: string | null = null;
    await confirmOrder(u, { paymentKey: "k1", orderId: o.orderId, amount: String(o.amount) }, async (args) => {
      saved = (await orderOf(o.orderId)).paymentKey;
      return tossConfirm(args);
    });
    expect(saved).toBe("k1");
  });
});

describe("새 결제를 막지 않는 경우", () => {
  it("카드사가 거절했으면 실패로 끝내고 바로 다시 결제할 수 있다", async () => {
    const o = await start();
    toss.state.confirm = { status: 403, code: "REJECT_CARD_COMPANY" };
    expect(await confirm(o)).toEqual({ result: "rejected", reason: "pg-failed" });
    expect((await orderOf(o.orderId)).status).toBe("FAILED");
    toss.state.confirm = "ok";
    expect(await confirm(await start(), "k2")).toMatchObject({ result: "paid" });
  });

  it("결제창만 닫은 주문은 승인을 부른 적이 없으니 상관없다", async () => {
    const closed = await start();
    expect((await start()).orderId).not.toBe(closed.orderId);
  });

  it("토스에 결제 기록이 없으면 결제 유효 시간이 한참 지난 뒤에야 풀어 준다", async () => {
    const o = await start();
    toss.state.confirm = "hang-unprocessed";
    await confirm(o);
    toss.payments.clear();
    expect(await startOrder(u, who, tossLookup)).toMatchObject({ error: "unconfirmed" });
    await db().order.update({ where: { id: o.orderId }, data: { createdAt: new Date(Date.now() - 61 * 60_000) } });
    expect((await start()).orderId).not.toBe(o.orderId);
    expect((await orderOf(o.orderId)).status).toBe("FAILED");
  });
});
