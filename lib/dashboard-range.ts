import type { CustomerData } from "./customers.ts";
import type { Product } from "./data.ts";
import { categories } from "./data.ts";
import type { DashboardSnapshot } from "./demo-analytics.ts";
import type { Payment } from "./payments.ts";
import { paymentRefunds } from "./payments.ts";

export const dashboardRanges = { today: "Today", "last-7": "Last 7 days", "last-30": "Last 30 days", month: "This month", "last-month": "Last month", year: "This year", custom: "Custom range" } as const;
export type DashboardRange = keyof typeof dashboardRanges;
export type DateRange = { from: string; to: string };
export type DashboardMetrics = { conversion: number | null; acquisition: number | null; average: number | null; expense: number | null; sessions: number | null; returning: number; bounce: number | null; spend: number };
export type RangedSnapshot = DashboardSnapshot & { range: DateRange; metrics: DashboardMetrics; activity: { date: string; sessions: number; returning: number }[] };
export type RangedAnalytics = RangedSnapshot & { previous: RangedSnapshot };
const dayMs = 86400000;
export const indiaDate = (value: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);
const validDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export const rangeDays = (range: DateRange) => Math.round((Date.parse(range.to) - Date.parse(range.from)) / dayMs) + 1;
export function validCustomRange(range: DateRange) {
  // shortcut: cap custom charts at ten years; use server-side buckets for longer histories.
  return validDay(range.from) && validDay(range.to) && range.from <= range.to && rangeDays(range) <= 3660;
}
export function resolveDashboardRange(key: DashboardRange, now = new Date(), custom?: DateRange): DateRange {
  const today = indiaDate(now), first = `${today.slice(0, 7)}-01`;
  switch (key) {
    case "today": return { from: today, to: today };
    case "last-7": return { from: shift(today, -6), to: today };
    case "last-30": return { from: shift(today, -29), to: today };
    case "last-month": { const to = shift(first, -1); return { from: `${to.slice(0, 7)}-01`, to }; }
    case "year": return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case "custom": if (!custom || !validCustomRange(custom)) throw new Error("Choose valid dates in order, within a ten-year range."); return custom;
    default: return { from: first, to: today };
  }
}
export function previousDashboardRange(range: DateRange): DateRange { return { from: shift(range.from, -rangeDays(range)), to: shift(range.from, -1) }; }
export function dashboardRangeLabel(range: DateRange) {
  const label = (date: string, year: boolean) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) }).format(new Date(date));
  return range.from === range.to ? label(range.to, true) : `${label(range.from, range.from.slice(0, 4) !== range.to.slice(0, 4))} – ${label(range.to, true)}`;
}

function emptySnapshot(range: DateRange, asOf: string, source: DashboardSnapshot["source"]): RangedSnapshot {
  const timeline = Array.from({ length: rangeDays(range) }, (_, i) => ({ date: shift(range.from, i), capturedPaise: 0, refundedPaise: 0, orders: 0, customers: 0 }));
  return { source, asOf, range, start: new Date(`${range.from}T00:00:00+05:30`).toISOString(), summary: { capturedPaise: 0, refundedPaise: 0, netPaise: 0, paidOrders: 0, pendingOrders: 0, customers: 0, newCustomers: 0, activeCustomers: 0, products: 0 }, timeline, topProducts: [], categorySales: [], metrics: { conversion: null, acquisition: null, average: null, expense: null, sessions: null, returning: 0, bounce: null, spend: 0 }, activity: timeline.map(day => ({ date: day.date, sessions: 0, returning: 0 })) };
}
function finish(snapshot: RangedSnapshot) {
  for (const day of snapshot.timeline) {
    snapshot.summary.capturedPaise += day.capturedPaise; snapshot.summary.refundedPaise += day.refundedPaise;
    snapshot.summary.paidOrders += day.orders; snapshot.summary.newCustomers += day.customers;
  }
  snapshot.summary.netPaise = snapshot.summary.capturedPaise - snapshot.summary.refundedPaise;
  snapshot.metrics.average = snapshot.summary.paidOrders ? snapshot.summary.capturedPaise / 100 / snapshot.summary.paidOrders : null;
  return snapshot;
}
export function getRangedDemoAnalytics(range: DateRange, now = new Date()): RangedAnalytics {
  function snapshot(selected: DateRange) {
    const result = emptySnapshot(selected, now.toISOString(), "demo");
    let spend = 0, expense = 0, bounced = 0;
    const categoryRows = categories.map(category => ({ category, sales: 0, revenuePaise: 0 }));
    result.timeline.forEach((day, i) => {
      if (day.date < "2025-01-01" || day.date > indiaDate(now)) return;
      // Stable daily fixtures keep overlapping ranges consistent.
      const seed = Math.floor(Date.parse(day.date) / dayMs), orders = 7 + seed % 9;
      day.orders = orders; day.capturedPaise = orders * (65000 + seed % 13 * 1750); day.customers = 4 + seed % 7;
      result.activity[i].sessions = 70 + seed % 41; result.activity[i].returning = 3 + seed % 8;
      spend += 350 + seed % 11 * 23; expense += 600 + seed % 17 * 19;
      bounced += Math.round(result.activity[i].sessions * (0.35 + seed % 9 / 100));
      let remaining = day.capturedPaise, remainingSales = orders;
      categoryRows.forEach((row, index) => { const revenue = index === 3 ? remaining : Math.floor(day.capturedPaise * [0.4, 0.3, 0.2][index]); const sales = index === 3 ? remainingSales : Math.floor(orders * [0.4, 0.3, 0.2][index]); row.revenuePaise += revenue; row.sales += sales; remaining -= revenue; remainingSales -= sales; });
    });
    result.categorySales = categoryRows;
    finish(result);
    const sessions = result.activity.reduce((sum, day) => sum + day.sessions, 0);
    result.metrics = { ...result.metrics, sessions, conversion: sessions ? result.summary.paidOrders / sessions * 100 : null, acquisition: result.summary.newCustomers ? spend / result.summary.newCustomers : null, expense: result.summary.paidOrders ? expense : null, returning: result.activity.reduce((sum, day) => sum + day.returning, 0), bounce: sessions ? bounced / sessions * 100 : null, spend };
    return result;
  }
  return { ...snapshot(range), previous: snapshot(previousDashboardRange(range)) };
}

export function getRangedLiveAnalytics(range: DateRange, asOf: string, payments: Payment[], customers: CustomerData, products: Pick<Product, "id" | "name" | "category">[]): RangedAnalytics {
  const orderProducts = new Map(customers.orders.map(order => [order.id, order.productId]));
  const productCategories = new Map(products.map(product => [product.id, product.category]));
  function snapshot(selected: DateRange) {
    const result = emptySnapshot(selected, asOf, "database"), days = new Map(result.timeline.map(day => [day.date, day]));
    const categoryRows = new Map<string, { category: string; sales: number; revenuePaise: number }>();
    const inPeriod = (at: string) => Date.parse(at) <= Date.parse(asOf) ? days.get(indiaDate(at)) : undefined;
    for (const payment of payments) {
      const day = payment.paidAt ? inPeriod(payment.paidAt) : undefined;
      if (day) {
        day.capturedPaise += payment.amountPaise; day.orders++;
        const category = productCategories.get(orderProducts.get(payment.orderId) ?? "") ?? "Uncategorized";
        const row = categoryRows.get(category) ?? { category, sales: 0, revenuePaise: 0 };
        row.sales++; row.revenuePaise += payment.amountPaise; categoryRows.set(category, row);
      }
      for (const refund of paymentRefunds(payment)) { const day = inPeriod(refund.at); if (day) day.refundedPaise += refund.amountPaise; }
      if (payment.status === "pending" && inPeriod(payment.createdAt)) result.summary.pendingOrders++;
    }
    for (const customer of customers.customers) { const day = inPeriod(customer.createdAt); if (day) day.customers++; }
    const prior = new Set(customers.customers.filter(customer => Date.parse(customer.createdAt) < Date.parse(result.start)).map(customer => customer.id));
    const returning = new Set<string>(), dailyReturning = new Map<string, Set<string>>();
    for (const login of customers.logins) if (prior.has(login.customerId) && inPeriod(login.at)) { returning.add(login.customerId); const date = indiaDate(login.at), daily = dailyReturning.get(date) ?? new Set(); daily.add(login.customerId); dailyReturning.set(date, daily); }
    result.activity.forEach(day => { day.returning = dailyReturning.get(day.date)?.size ?? 0; });
    result.categorySales = [...categoryRows.values()].sort((a, b) => b.revenuePaise - a.revenuePaise);
    result.summary.customers = customers.customers.length; result.summary.products = products.length; result.metrics.returning = returning.size;
    return finish(result);
  }
  return { ...snapshot(range), previous: snapshot(previousDashboardRange(range)) };
}

export function dashboardAveragePoints(data: RangedSnapshot, previous: RangedSnapshot) {
  const size = Math.max(1, Math.ceil(data.timeline.length / 12));
  return data.timeline.filter((_, i) => i % size === 0).map((day, index) => {
    const value = (snapshot: RangedSnapshot) => { const group = snapshot.timeline.slice(index * size, (index + 1) * size), orders = group.reduce((sum, row) => sum + row.orders, 0); return orders ? group.reduce((sum, row) => sum + row.capturedPaise, 0) / 100 / orders : 0; };
    return { date: day.date, value: value(data), previous: value(previous) };
  });
}
