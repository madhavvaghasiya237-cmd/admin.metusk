import { randomUUID } from "node:crypto";
import { CommerceError, identifier, object } from "./commerce.ts";
import type { CommerceStore } from "./commerce-store.ts";
import { query } from "./commerce-db.ts";
import { unfinishedCheckouts } from "./unfinished-checkouts.ts";

export type CheckoutEvent = { id: string; kind: string; product: string | null; productId: string | null; at: string; source: string };
const eventKinds = ["visit", "cart_added", "cart_removed", "checkout_contact", "checkout_payment"];
export async function recordCheckoutEvent(store: CommerceStore, customerId: string, value: unknown) {
  const input = object(value), kind = String(input.kind), cartId = identifier(input.cartId, "cart ID"), requestId = identifier(input.requestId, "event request ID");
  if (!eventKinds.includes(kind)) throw new CommerceError("Choose a valid checkout event.");
  const productId = input.productId === undefined ? null : identifier(input.productId, "design ID");
  const orderId = input.orderId === undefined ? null : identifier(input.orderId, "order ID");
  if ((kind === "cart_added" || kind === "cart_removed") && !productId) throw new CommerceError("Choose a design for this cart event.");
  if (kind.startsWith("checkout_") && !orderId) throw new CommerceError("Choose a checkout order.");
  return store.db.run(async c => {
    const [existing] = await query<{ id: string; kind: string; cart_id: string; product_id: string | null; order_id: string | null }>(c,"SELECT id,kind,cart_id,product_id,order_id FROM metusk_checkout_event WHERE customer_id=$1 AND request_id=$2",[customerId,requestId]);
    if (existing) {
      if (existing.kind !== kind || existing.cart_id !== cartId || existing.product_id !== productId || existing.order_id !== orderId) throw new CommerceError("This event ID belongs to different activity.",409);
      return { id: existing.id };
    }
    let productName: string | null = null;
    if (productId) {
      const [product] = await query<{ name: string }>(c,"SELECT name FROM metusk_catalog_product WHERE id=$1",[productId]);
      if (!product) throw new CommerceError("Design not found.",404);
      productName = product.name;
    }
    if (orderId) {
      const [order] = await query<{ product_id: string }>(c,"SELECT product_id FROM metusk_order WHERE id=$1 AND customer_id=$2",[orderId,customerId]);
      const [linked] = await query(c,"SELECT id FROM metusk_checkout_event WHERE order_id=$1 AND customer_id=$2 AND cart_id=$3 AND kind='checkout_started'",[orderId,customerId,cartId]);
      if (!order || !linked || productId && productId !== order.product_id) throw new CommerceError("Checkout not found in this cart.",404);
    }
    const [count] = await query<{ n: number }>(c,"SELECT COUNT(*) n FROM metusk_checkout_event WHERE customer_id=$1 AND created_at>$2",[customerId,new Date(Date.now()-86400000).toISOString()]);
    if (count.n >= 500) throw new CommerceError("Activity limit reached. Try again tomorrow.",429);
    const id = randomUUID(), at = new Date().toISOString();
    await query(c,"INSERT INTO metusk_checkout_event(id,customer_id,cart_id,order_id,product_id,product_name,kind,created_at,request_id,source) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'storefront')",[id,customerId,cartId,orderId,productId,productName,kind,at,requestId]);
    return { id, at };
  },true);
}
export async function checkoutDetail(store: CommerceStore, id: string) {
  identifier(id,"checkout ID");
  const snapshot = await unfinishedCheckouts(store);
  const record = snapshot.records.find(r=>r.id===id);
  if (!record) throw new CommerceError("Unfinished checkout not found.",404);
  return store.db.run(async c => {
    const [link] = await query<{ cart_id: string }>(c,"SELECT cart_id FROM metusk_checkout_event WHERE order_id=$1 AND customer_id=$2 AND kind='checkout_started' ORDER BY created_at DESC LIMIT 1",[id,record.customerId]);
    const events = await query<{ id: string; kind: string; product: string | null; productId: string | null; at: string; source: string }>(c,`SELECT id,kind,product_name AS product,product_id AS "productId",created_at AS at,source FROM metusk_checkout_event WHERE customer_id=$1 AND ${link ? "cart_id=$2" : "order_id=$2"} ORDER BY created_at,id`,[record.customerId,link?.cart_id ?? id]);
    const [customer] = await query<{ lastLoginAt: string | null; lastSeenAt: string | null; previousOrders: number; lifetimePaise: number }>(c,`SELECT last_login_at AS "lastLoginAt",last_seen_at AS "lastSeenAt",(SELECT COUNT(*) FROM metusk_order WHERE customer_id=$1 AND paid_at IS NOT NULL) AS "previousOrders",(SELECT COALESCE(SUM(amount_paise),0) FROM metusk_order WHERE customer_id=$1 AND status='Paid') AS "lifetimePaise" FROM metusk_customer WHERE id=$1`,[record.customerId]);
    const [product] = await query<{ status: string; pricePaise: number }>(c,`SELECT status,price_paise AS "pricePaise" FROM metusk_catalog_product WHERE id=$1`,[record.productId]);
    return { source: "database" as const, asOf: snapshot.asOf, record, events, customer, product };
  });
}
export type CheckoutDetail = Awaited<ReturnType<typeof checkoutDetail>>;
