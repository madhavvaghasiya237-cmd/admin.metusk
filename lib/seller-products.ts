import type { CommerceFinance } from "./commerce-finance.ts";
import { kycStatuses } from "./seller-kyc.ts";

export type SellerProductsSnapshot = Omit<Awaited<ReturnType<CommerceFinance["products"]>>, "source"> & { source: "database" | "demo" };
export type SellerDetailsSnapshot = Omit<Awaited<ReturnType<CommerceFinance["detail"]>>, "source"> & { source: "database" | "demo" };
export const sellerTabs = ["overview", "products", "orders", "earnings", "payouts", "documents", "activity"] as const;
export type SellerTab = typeof sellerTabs[number];

export function parseSellerProductsLocation(hash: string) {
  return /^#seller-products\/([\w-]{1,100})$/.exec(hash)?.[1] ?? null;
}

export function parseSellerDetailsLocation(hash: string): { id: string; tab: SellerTab } | null {
  const match = /^#sellers\/([\w-]{1,100})\/(overview|products|orders|earnings|payouts|documents|activity)$/.exec(hash);
  return match ? { id: match[1], tab: match[2] as SellerTab } : null;
}

export function isSellerDetailsSnapshot(value: unknown): value is SellerDetailsSnapshot {
  if (!value || typeof value !== "object") return false;
  const data = value as SellerDetailsSnapshot, seller = data.seller;
  return ["database", "demo"].includes(data.source) && !!seller && typeof seller.id === "string" && typeof seller.name === "string" && typeof seller.email === "string" &&
    typeof seller.store_name === "string" && Array.isArray(seller.products) && Number.isSafeInteger(seller.grossPaise) && Number.isSafeInteger(seller.availablePaise) &&
    Array.isArray(data.orders) && data.orders.every(order => order && typeof order.id === "string" && typeof order.product === "string" && typeof order.customer === "string" && Number.isSafeInteger(order.amount_paise) && ["Paid", "Pending", "Refunded"].includes(order.status) && typeof order.created_at === "string" && Number.isFinite(Date.parse(order.created_at))) &&
    Array.isArray(data.activity) && data.activity.every(event => event && typeof event.id === "string" && typeof event.action === "string" && typeof event.detail === "string" && typeof event.actor === "string" && typeof event.created_at === "string" && Number.isFinite(Date.parse(event.created_at))) &&
    Array.isArray(data.ledger) && data.ledger.every(entry => entry && typeof entry.id === "string" && Number.isSafeInteger(entry.gross_paise) && (entry.commission_paise === null || Number.isSafeInteger(entry.commission_paise)) && (entry.net_paise === null || Number.isSafeInteger(entry.net_paise))) &&
    Array.isArray(data.payouts) && data.payouts.every(payout => payout && typeof payout.id === "string" && Number.isSafeInteger(payout.amount_paise) && typeof payout.state === "string");
}

export function isSellerProductsSnapshot(value: unknown): value is SellerProductsSnapshot {
  if (!value || typeof value !== "object") return false;
  const data = value as SellerProductsSnapshot, seller = data.seller;
  return ["database", "demo"].includes(data.source) && !!seller && typeof seller.id === "string" && /^[\w-]{1,100}$/.test(seller.id) &&
    typeof seller.name === "string" && typeof seller.storeName === "string" && typeof seller.email === "string" && typeof seller.demo === "boolean" &&
    (seller.kycStatus === null || kycStatuses.some(status => status === seller.kycStatus)) &&
    Array.isArray(data.products) && data.products.every(product => product && typeof product.id === "string" && /^[\w-]{1,100}$/.test(product.id) &&
      typeof product.name === "string" && typeof product.category === "string" && typeof product.description === "string" &&
      Number.isFinite(product.price) && product.price >= 0 && product.price <= 1000000 && Number.isSafeInteger(product.sales) && product.sales >= 0 &&
      ["Published", "Draft"].includes(product.status) && typeof product.createdAt === "string" && Number.isFinite(Date.parse(product.createdAt)) &&
      (product.imageUrl === null || typeof product.imageUrl === "string" && /^\/api\/admin\/uploads\/[\w-]+\/preview$/.test(product.imageUrl))) &&
    new Set(data.products.map(product => product.id)).size === data.products.length;
}
