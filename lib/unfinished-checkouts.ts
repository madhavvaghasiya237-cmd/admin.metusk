import type { CommerceStore } from "./commerce-store.ts";
import { query } from "./commerce-db.ts";
import { CommerceError, identifier } from "./commerce.ts";
import type { CommerceActor } from "./commerce.ts";

export type UnfinishedCheckout = {
  id: string; customerId: string; customer: string; email: string; productId: string;
  product: string; amountPaise: number; createdAt: string; abandonedAt: string;
  status: "Abandoned" | "Suppressed" | "Expired" | "Recovered";
  recoveredAt: string | null; suppressed: boolean;
  timeline: { action: string; createdAt: string }[];
};
export type UnfinishedSnapshot = { source: "database"; asOf: string; records: UnfinishedCheckout[] };

export async function unfinishedCheckouts(store: CommerceStore, now = new Date()): Promise<UnfinishedSnapshot> {
  return store.db.run(async c => {
    // Only checkouts started by a buyer or handed to the payment provider qualify; admin drafts do not.
    // shortcut: detection runs on refresh; add a worker when unattended recovery messaging is connected.
    const orders = await query<{ id: string; customer_id: string; name: string; email: string; product_id: string; product_name: string; amount_paise: number; created_at: string; paid_at: string | null; status: string; activity_at: string }>(c, `SELECT o.*, c.name, c.email, COALESCE(p.updated_at,o.created_at) AS activity_at FROM metusk_order o JOIN metusk_customer c ON c.id=o.customer_id LEFT JOIN metusk_payment p ON p.order_id=o.id WHERE p.provider_order_id IS NOT NULL OR EXISTS(SELECT 1 FROM metusk_commerce_audit a WHERE a.target_id=o.id AND a.action IN('checkout.started','checkout.abandoned')) ORDER BY o.created_at DESC`);
    const events = await query<{ target_id: string; action: string; created_at: string; detail: string }>(c, "SELECT target_id,action,created_at,detail FROM metusk_commerce_audit WHERE action LIKE 'checkout.%' ORDER BY created_at,id");
    const activity = await query<{ order_id: string; at: string }>(c,"SELECT order_id,MAX(created_at) AS at FROM metusk_checkout_event WHERE order_id IS NOT NULL GROUP BY order_id");
    const latestActivity = new Map(activity.map(event=>[event.order_id,event.at]));
    const records: UnfinishedCheckout[] = [];
    for (const order of orders) {
      const timeline = events.filter(e => e.target_id === order.id).map(e => ({ action: e.action, createdAt: e.action === "checkout.abandoned" && e.detail ? e.detail : e.created_at }));
      let abandonedAt = timeline.find(e => e.action === "checkout.abandoned")?.createdAt;
      const activityAt = [order.activity_at, latestActivity.get(order.id) ?? order.activity_at].sort().at(-1)!;
      if (!abandonedAt && order.status === "Pending" && Date.parse(activityAt) <= +now - 30 * 60000) {
        abandonedAt = new Date(Date.parse(activityAt) + 30 * 60000).toISOString();
        await store.audit(c, "system", "checkout.abandoned", order.id, abandonedAt);
        // Detection time is distinct from the actual inactivity threshold.
        timeline.push({ action: "checkout.abandoned", createdAt: abandonedAt });
      }
      if (!abandonedAt) continue;
      const lastAction = events.filter(e => e.target_id === order.id && (e.action === "checkout.suppressed" || e.action === "checkout.resumed")).sort((a,b) => Number(a.detail) - Number(b.detail)).at(-1)?.action;
      const suppressed = lastAction === "checkout.suppressed", recovered = order.status !== "Pending";
      records.push({ id: order.id, customerId: order.customer_id, customer: order.name, email: order.email,
        productId: order.product_id, product: order.product_name, amountPaise: order.amount_paise, createdAt: order.created_at,
        abandonedAt, suppressed, status: recovered ? "Recovered" : suppressed ? "Suppressed" : +now - Date.parse(abandonedAt) >= 30 * 86400000 ? "Expired" : "Abandoned",
        recoveredAt: order.paid_at, timeline: [{ action: "checkout.created", createdAt: order.created_at }, ...timeline, ...(order.paid_at ? [{ action: "checkout.recovered", createdAt: order.paid_at }] : [])].sort((a,b) => b.createdAt.localeCompare(a.createdAt)) });
    }
    return { source: "database", asOf: now.toISOString(), records };
  }, true);
}

export async function suppressCheckout(store: CommerceStore, id: string, suppressed: unknown, actor: CommerceActor) {
  identifier(id, "checkout ID");
  if (typeof suppressed !== "boolean") throw new CommerceError("Choose whether recovery is suppressed.");
  return store.db.run(async c => {
    const [order] = await query<{ status: string }>(c, "SELECT status FROM metusk_order WHERE id=$1", [id]);
    const [tracked] = await query(c, "SELECT id FROM metusk_commerce_audit WHERE target_id=$1 AND action='checkout.abandoned'", [id]);
    if (!order || !tracked) throw new CommerceError("Unfinished checkout not found.", 404);
    if (order.status !== "Pending") throw new CommerceError("This checkout has already completed.", 409);
    const [revision] = await query<{ count: number }>(c, "SELECT COUNT(*) AS count FROM metusk_commerce_audit WHERE target_id=$1 AND action IN('checkout.suppressed','checkout.resumed')", [id]);
    await store.audit(c, actor.id, suppressed ? "checkout.suppressed" : "checkout.resumed", id, String(revision.count + 1));
    return { saved: true };
  }, true);
}
