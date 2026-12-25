import { adminPreviewKey, demoSellers, restoreAdminDemo } from "./admin-demo.ts";
import type { KycList, KycRecord, KycStatus } from "./seller-kyc.ts";
import type { CommerceFinance } from "./commerce-finance.ts";
import type { CheckoutDetail } from "./checkout-journey.ts";
import type { UnfinishedCheckout, UnfinishedSnapshot } from "./unfinished-checkouts.ts";

export type DemoFinanceSnapshot = Omit<Awaited<ReturnType<CommerceFinance["snapshot"]>>, "source"> & { source: "demo" };
export type DemoCheckoutSnapshot = Omit<UnfinishedSnapshot, "source"> & { source: "demo" };
export type DemoCheckoutDetail = Omit<CheckoutDetail, "source"> & { source: "demo" };

export function demoWorkspaceResponse(path: string, saved: Record<string, unknown> = {}, now = new Date()) {
  const demo = restoreAdminDemo(saved, now), asOf = now.toISOString();
  const sellers = demoSellers.map((seller, index) => ({
    id: seller.id, name: seller.name, email: `seller${index + 1}@demo.metusk.test`, store_name: seller.storeName,
    account_id: null, product_config_id: null, verified_kyc_version: null, provider_status: "not_connected", gateway_key: null,
    hold_reason: "", kyc_status: ["approved", "submitted", "changes_requested"][index], kyc_version: 1, updated_at: demo.seededAt,
    financial_hold: false, ready: false, products: demo.products.filter(product => product.sellerId === seller.id).map(product => product.id),
    grossPaise: 0, availablePaise: 0, unconfiguredSales: 0,
  }));
  const ledger: DemoFinanceSnapshot["ledger"] = [];
  for (const order of demo.customers.orders.filter(order => order.status !== "Pending")) {
    const seller = sellers.find(seller => seller.products.includes(order.productId));
    if (!seller) continue;
    const sale = Math.round(order.amount * 100), refund = Math.round((order.refundedAmount ?? (order.status === "Refunded" ? order.amount : 0)) * 100);
    for (const [kind, gross] of [["sale", sale], ["refund", -refund]] as const) {
      if (!gross) continue;
      const commission = Math.sign(gross) * Math.round(Math.abs(gross) * 0.2);
      ledger.push({ id: `DEMO-${order.id}-${kind}`, order_id: order.id, seller_id: seller.id, kind, gross_paise: gross, commission_paise: commission, net_paise: gross - commission, created_at: order.date, payout_id: null });
    }
    seller.grossPaise += sale - refund;
    seller.availablePaise += sale - refund - Math.round(sale * 0.2) + Math.round(refund * 0.2);
  }
  const payouts: DemoFinanceSnapshot["payouts"] = [];
  const allocated = ledger.find(entry => entry.kind === "sale" && !ledger.some(refund => refund.order_id === entry.order_id && refund.kind === "refund"));
  if (allocated && allocated.net_paise && allocated.net_paise > 0) {
    allocated.payout_id = "DEMO-PAYOUT-1";
    sellers.find(seller => seller.id === allocated.seller_id)!.availablePaise -= allocated.net_paise;
    payouts.push({ id: allocated.payout_id, policy_id: "DEMO-POLICY", cycle_at: allocated.created_at, seller_id: allocated.seller_id, amount_paise: allocated.net_paise, account_id: "DEMO-ACCOUNT", product_config_id: "DEMO-ROUTE", kyc_version: 1, gateway_key: "demo", state: "settled", provider_id: "DEMO-TRANSFER", settlement_id: "DEMO-SETTLEMENT", reason: "Sample settlement; no funds transferred", created_at: allocated.created_at, updated_at: allocated.created_at });
  }
  const finance: DemoFinanceSnapshot = { source: "demo", asOf, sellers, ledger, payouts, nextCycle: new Date(+now + 15 * 86400000).toISOString(), operational: false, gatewayMode: "unconfigured", policy: { id: "DEMO-POLICY", commissionBps: 2000, anchorLocal: `${asOf.slice(0, 7)}-01T09:00`, timezone: "Asia/Kolkata", enabled: false, createdAt: demo.seededAt } };
  const kyc: KycRecord[] = sellers.map((seller, index) => ({
    id: `DEMO-KYC-${index + 1}`, version: 1, status: seller.kyc_status as KycStatus, submittedAt: demo.seededAt, updatedAt: demo.seededAt,
    storeName: seller.store_name, legalName: seller.name, email: seller.email, maskedPan: "DE••••••00", maskedAccountNumber: `•••• 100${index}`,
    bankName: "Demo Bank", providerStatus: "not_connected", folderStatus: "synced", reviewedAt: index === 0 ? demo.seededAt : null,
    reviewNote: index === 2 ? "Upload a clearer bank proof for this demo review." : "", documents: [],
    details: { storeName: seller.store_name, legalName: seller.name, businessType: "individual", email: seller.email, phone: "9000000000", address: "Demo Design Street", city: "Surat", state: "Gujarat", postalCode: "395001", bankName: "Demo Bank", accountHolder: seller.name, ifsc: "DEMO0000001", maskedPan: "DE••••••00", maskedAccountNumber: `•••• 100${index}`, consentVersion: "seller-kyc-v1", consentAt: demo.seededAt },
    history: [{ action: "submitted", actorName: seller.name, at: demo.seededAt, note: "Sample KYC submission for local preview." }],
  }));
  const url = new URL(path, "http://localhost"), route = url.pathname;
  if (route === "/api/admin/seller-finance") return finance;
  if (route === "/api/admin/seller-kyc") {
    const owner = url.searchParams.get("ownerId");
    if (owner) return kyc[sellers.findIndex(seller => seller.id === owner)] ?? null;
    const status = url.searchParams.get("status") ?? "all", records = kyc.filter(record => status === "all" || record.status === status);
    const counts: KycList["counts"] = { submitted: 0, changes_requested: 0, approved: 0, rejected: 0 };
    for (const record of kyc) counts[record.status]++;
    return { records, page: 1, pages: 1, total: records.length, counts } satisfies KycList;
  }
  if (route.startsWith("/api/admin/seller-kyc/")) {
    const record = kyc.find(record => record.id === route.split("/").at(-1));
    if (!record) throw new Error("Demo KYC record not found.");
    return record;
  }
  const match = /^\/api\/admin\/sellers\/([\w-]+)(\/products)?$/.exec(route);
  if (match) {
    const seller = sellers.find(seller => seller.id === match[1]);
    if (!seller) throw new Error("Demo seller not found.");
    if (match[2]) return { source: "demo", seller: { id: seller.id, name: seller.name, email: seller.email, storeName: seller.store_name, kycStatus: seller.kyc_status, demo: true }, products: demo.products.filter(product => seller.products.includes(product.id)).map(product => ({ id: product.id, name: product.name, category: product.category, price: product.price, status: product.status, sales: product.sales, description: product.details?.shortDescription || product.seo?.description || "Editable digital design", createdAt: product.createdAt!, imageUrl: null })) };
    return { ...finance, seller, ledger: ledger.filter(entry => entry.seller_id === seller.id), payouts: payouts.filter(payout => payout.seller_id === seller.id), orders: demo.customers.orders.filter(order => seller.products.includes(order.productId)).map(order => ({ id: order.id, product: order.product, customer: order.customer, email: order.email, amount_paise: Math.round(order.amount * 100), status: order.status, created_at: order.date })), activity: [{ id: `DEMO-ACTIVITY-${seller.id}`, action: "seller.profile_saved", detail: "Demo seller profile created", actor: seller.name, created_at: demo.seededAt }] };
  }
  const records: UnfinishedCheckout[] = [...demo.customers.orders.filter(order => order.status === "Pending"), ...demo.customers.orders.filter(order => order.status === "Paid").slice(0, 3)].slice(0, 12).map((order, index) => {
    const createdAt = new Date(Date.parse(order.date) - 3600000).toISOString(), abandonedAt = new Date(Date.parse(order.date) - 1800000).toISOString();
    return { id: order.id, customerId: order.customerId, customer: order.customer, email: order.email, productId: order.productId, product: order.product, amountPaise: Math.round(order.amount * 100), createdAt, abandonedAt, status: order.status === "Paid" ? "Recovered" : index % 3 === 0 ? "Suppressed" : "Abandoned", recoveredAt: order.status === "Paid" ? order.date : null, suppressed: order.status === "Pending" && index % 3 === 0, timeline: [{ action: "checkout.abandoned", createdAt: abandonedAt }] };
  });
  if (route === "/api/admin/unfinished-checkouts") return { source: "demo", asOf, records } satisfies DemoCheckoutSnapshot;
  if (route.startsWith("/api/admin/unfinished-checkouts/")) {
    const record = records.find(record => record.id === decodeURIComponent(route.split("/").at(-1)!));
    if (!record) throw new Error("Demo checkout not found.");
    const customer = demo.customers.customers.find(customer => customer.id === record.customerId)!, product = demo.products.find(product => product.id === record.productId);
    return { source: "demo", asOf, record, events: ["visit", "cart_added", "checkout_started", "checkout_contact", "checkout_payment"].map((kind, index) => ({ id: `DEMO-${record.id}-${index}`, kind, product: record.product, productId: record.productId, at: new Date(Date.parse(record.createdAt) - (5 - index) * 60000).toISOString(), source: "preview" })), customer: { lastLoginAt: customer.lastLoginAt, lastSeenAt: customer.lastSeenAt, previousOrders: demo.customers.orders.filter(order => order.customerId === customer.id && order.status === "Paid").length, lifetimePaise: demo.customers.orders.filter(order => order.customerId === customer.id && order.status === "Paid").reduce((sum, order) => sum + Math.round(order.amount * 100), 0) }, product: { status: product?.status ?? "Published", pricePaise: Math.round((product?.price ?? record.amountPaise / 100) * 100) } } satisfies DemoCheckoutDetail;
  }
  throw new Error("This action is unavailable in the local demo preview.");
}

export function readDemoWorkspace(path: string) {
  const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(adminPreviewKey);
  return demoWorkspaceResponse(path, saved ? JSON.parse(saved) : {});
}
