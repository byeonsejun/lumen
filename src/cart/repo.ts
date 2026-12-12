import { getProduct, normalizeColor } from "@/catalog/query";
import { clampQuantity, MAX_QUANTITY } from "@/commerce/pricing";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { lineKey, mergeLines, type CartLine } from "./lines";

/** 서버 장바구니 — userId 를 인자로 받아 세션과 떼어 둔다(테스트 가능). 한 줄 = (상품, 색) */
export async function readCart(userId: string, tx: Prisma.TransactionClient = db()): Promise<CartLine[]> {
  const rows = await tx.cartItem.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { productSlug: "asc" }, { color: "asc" }] });
  return rows
    .filter((r) => getProduct(r.productSlug))
    .map((r) => (r.color ? { slug: r.productSlug, quantity: r.quantity, color: r.color } : { slug: r.productSlug, quantity: r.quantity }));
}

/**
 * 줄 하나를 qty 로 맞춘다. qty 0 이하면 삭제, 1~9 clamp, 모르는 상품은 무시.
 * 모르는 색도 무시한다 — 원래 색으로 바꿔 읽으면 "없는 색 빼기"가 원래 색 줄을 지웠다
 */
export async function writeLine(userId: string, slug: string, qty: number, color = ""): Promise<void> {
  if (!getProduct(slug)) return;
  if (normalizeColor(slug, color) !== color) return;
  if (qty <= 0) {
    await db().cartItem.deleteMany({ where: { userId, productSlug: slug, color } });
    return;
  }
  const quantity = clampQuantity(qty);
  await db().cartItem.upsert({
    where: { userId_productSlug_color: { userId, productSlug: slug, color } },
    create: { userId, productSlug: slug, color, quantity },
    update: { quantity },
  });
}

/**
 * 담기는 모르는 색을 원래 색으로 담는다(옛 링크의 ?color= 가 사라진 색이어도 담기는 된다).
 * 읽고 → 더해서 → 쓰면 동시에 온 담기가 같은 값을 읽어 하나가 사라진다(5번 담아 2개).
 * 더하기를 DB 한 문장(INSERT … ON CONFLICT)에 맡겨 줄 잠금 안에서 일어나게 한다
 */
export async function addToLine(userId: string, slug: string, qty: number, color = ""): Promise<void> {
  if (!getProduct(slug)) return;
  const c = normalizeColor(slug, color);
  const q = clampQuantity(qty);
  await db().$executeRaw`
    INSERT INTO "CartItem" ("userId", "productSlug", "color", "quantity", "updatedAt")
    VALUES (${userId}::uuid, ${slug}, ${c}, ${q}, now())
    ON CONFLICT ("userId", "productSlug", "color")
    DO UPDATE SET "quantity" = LEAST("CartItem"."quantity" + EXCLUDED."quantity", ${MAX_QUANTITY}), "updatedAt" = now()`;
}

/**
 * 로그인 순간 브라우저 장바구니를 서버로 합친다. mergeId 는 브라우저가 장바구니 내용마다 만드는 번호다.
 * 응답이 끊기면 브라우저는 다음에 같은 번호로 다시 보내는데, 이미 받은 번호면 더하지 않는다.
 * 번호 기록과 더하기를 한 트랜잭션에 넣어, 같은 번호가 동시에 와도(탭 두 개) 뒤에 온 쪽은 앞의 커밋을 기다렸다 건너뛴다
 */
export async function mergeIntoCart(userId: string, local: CartLine[], mergeId: string): Promise<CartLine[]> {
  await db().$transaction(async (tx) => {
    const first = await tx.cartMerge.createMany({ data: [{ userId, id: mergeId }], skipDuplicates: true });
    if (first.count === 0) return;
    for (const l of mergeLines(await readCart(userId, tx), local)) {
      await tx.cartItem.upsert({
        where: { userId_productSlug_color: { userId, productSlug: l.slug, color: l.color ?? "" } },
        create: { userId, productSlug: l.slug, color: l.color ?? "", quantity: l.quantity },
        update: { quantity: l.quantity },
      });
    }
  });
  return readCart(userId);
}

/** 결제가 끝나면 주문한 (상품, 색)의 수량만큼만 뺀다 — 결제 중 다른 탭에서 담은 가구는 남긴다 */
export async function subtractOrdered(userId: string, ordered: CartLine[]): Promise<void> {
  const current = await readCart(userId);
  for (const o of ordered) {
    const left = (current.find((l) => lineKey(l) === lineKey(o))?.quantity ?? 0) - o.quantity;
    await writeLine(userId, o.slug, left, o.color ?? "");
  }
}
