import test from "node:test";
import assert from "node:assert/strict";
import { dashboardAveragePoints, dashboardRangeLabel, getRangedDemoAnalytics, getRangedLiveAnalytics, previousDashboardRange, rangeDays, resolveDashboardRange, validCustomRange } from "../lib/dashboard-range.ts";
import { formatINR } from "../lib/format-inr.ts";
import { getDemoAnalytics } from "../lib/demo-analytics.ts";
import { getDemoPaymentSnapshot } from "../lib/payments.ts";
import type { CustomerData } from "../lib/customers.ts";

const now = new Date("2026-12-18T12:00:00Z");
test("dashboard presets distinguish calendar months from rolling days and compare equal lengths", () => {
  const expected = { today: ["2026-12-18", "2026-12-18"], "last-7": ["2026-12-12", "2026-12-18"], "last-30": ["2026-11-19", "2026-12-18"], month: ["2026-12-01", "2026-12-18"], "last-month": ["2026-11-01", "2026-11-30"], year: ["2026-01-01", "2026-12-18"] } as const;
  for (const [key, [from, to]] of Object.entries(expected)) {
    const range = resolveDashboardRange(key as keyof typeof expected, now);
    assert.deepEqual(range, { from, to }); assert.equal(rangeDays(range), rangeDays(previousDashboardRange(range)));
    assert.ok(previousDashboardRange(range).to < range.from);
  }
  assert.equal(dashboardRangeLabel(resolveDashboardRange("month", now)), "1 Dec – 18 Dec 2026");
  assert.deepEqual(previousDashboardRange(resolveDashboardRange("month", now)), { from: "2026-11-13", to: "2026-11-30" });
  assert.deepEqual(resolveDashboardRange("last-month", new Date("2024-03-01T00:00:00Z")), { from: "2024-02-01", to: "2024-02-29" });
  assert.deepEqual(resolveDashboardRange("today", new Date("2026-12-31T18:30:00Z")), { from: "2027-01-01", to: "2027-01-01" });
  assert.equal(dashboardRangeLabel({ from: "2025-12-31", to: "2026-01-02" }), "31 Dec 2025 – 2 Jan 2026");
});
test("custom dates reject invalid, reversed and unbounded chart ranges", () => {
  for (const range of [{ from: "", to: "2026-12-18" }, { from: "2026-02-30", to: "2026-03-01" }, { from: "2026-12-19", to: "2026-12-18" }, { from: "1900-01-01", to: "2026-12-18" }]) {
    assert.equal(validCustomRange(range), false); assert.throws(() => resolveDashboardRange("custom", now, range));
  }
  const range = { from: "2026-12-04", to: "2026-12-06" }; assert.deepEqual(resolveDashboardRange("custom", now, range), range);
});
test("INR formatting uses Indian grouping and common K/L/Cr axis units", () => {
  assert.equal(formatINR(125318), "₹1,25,318"); assert.equal(formatINR(125318, { compact: true }), "₹1.25L");
  for (const [value, expected] of [[0, "₹0"], [1000, "₹1K"], [10000, "₹10K"], [100000, "₹1L"], [1000000, "₹10L"], [10000000, "₹1Cr"]] as const) assert.equal(formatINR(value, { compact: true }), expected);
  assert.equal(formatINR(1234.5), "₹1,234.5"); assert.equal(formatINR(NaN), "—");
});
test("demo dates, category revenue and order averages reconcile across overlapping selections", () => {
  const month = getRangedDemoAnalytics(resolveDashboardRange("month", now), now), rolling = getRangedDemoAnalytics(resolveDashboardRange("last-30", now), now);
  for (const snapshot of [month, month.previous, rolling, rolling.previous]) {
    assert.equal(snapshot.categorySales!.reduce((sum, row) => sum + row.revenuePaise, 0), snapshot.summary.capturedPaise);
    assert.equal(snapshot.timeline.reduce((sum, day) => sum + day.capturedPaise, 0), snapshot.summary.capturedPaise);
    assert.equal(snapshot.categorySales!.reduce((sum, row) => sum + row.sales, 0), snapshot.summary.paidOrders);
    assert.equal(snapshot.metrics.average, snapshot.summary.capturedPaise / 100 / snapshot.summary.paidOrders);
  }
  assert.deepEqual(month.timeline, rolling.timeline.filter(day => day.date >= month.range.from));
  assert.ok(dashboardAveragePoints(rolling, rolling.previous).length <= 12);
  const empty = getRangedDemoAnalytics({ from: "2024-01-01", to: "2024-01-31" }, now);
  assert.equal(empty.summary.paidOrders, 0); assert.equal(empty.metrics.average, null); assert.equal(empty.metrics.conversion, null);
  for (const period of ["week", "month", "quarter", "year"] as const) { const old = getDemoAnalytics(period, now); for (const snapshot of [old, old.previous]) assert.equal(snapshot.categorySales!.reduce((sum, row) => sum + row.revenuePaise, 0), snapshot.summary.capturedPaise); }
});
test("live ranges use capture/refund dates in India, retain unknown categories and exclude future records", () => {
  const customerData: CustomerData = { source: "demo", asOf: now.toISOString(), customers: [{ id: "c1", name: "Buyer", email: "buyer@example.test", country: "India", createdAt: "2026-12-01T00:00:00Z", lastLoginAt: null, lastSeenAt: null, referrerId: null }], orders: [
    { id: "o1", productId: "p1", product: "Design", customerId: "c1", customer: "Buyer", email: "buyer@example.test", date: "2026-12-17T18:30:00Z", status: "Paid", amount: 120 },
    { id: "o2", productId: "deleted", product: "Removed design", customerId: "c1", customer: "Buyer", email: "buyer@example.test", date: "2026-12-17T18:29:59Z", status: "Refunded", amount: 80 },
  ], logins: [{ id: "l1", customerId: "c1", at: "2026-12-18T06:00:00Z" }, { id: "l2", customerId: "c1", at: "2026-12-18T07:00:00Z" }] };
  const payments = getDemoPaymentSnapshot(customerData, []).records;
  payments[1].refundedAt = "2026-12-18T00:00:00Z";
  payments[1].refunds = [{ id: "refund", amountPaise: 4000, at: "2026-12-18T00:00:00Z", reason: "Partial refund" }];
  const today = getRangedLiveAnalytics(resolveDashboardRange("today", now), now.toISOString(), payments, customerData, [{ id: "p1", name: "Design", category: "Embroidery" }]);
  assert.equal(today.summary.capturedPaise, 12000); assert.equal(today.summary.refundedPaise, 4000); assert.equal(today.summary.paidOrders, 1); assert.equal(today.summary.netPaise, 8000);
  assert.equal(today.previous.summary.capturedPaise, 8000); assert.equal(today.previous.categorySales![0].category, "Uncategorized");
  assert.equal(today.metrics.returning, 1); assert.equal(today.metrics.conversion, null); assert.equal(today.metrics.expense, null);
  assert.equal(today.categorySales!.reduce((sum, row) => sum + row.revenuePaise, 0), today.summary.capturedPaise);
  payments[0].paidAt = "2026-12-18T17:00:00+05:30";
  assert.equal(getRangedLiveAnalytics(today.range, now.toISOString(), payments, customerData, []).summary.paidOrders, 1);
  payments[0].paidAt = "2026-12-18T23:00:00Z";
  assert.equal(getRangedLiveAnalytics(today.range, now.toISOString(), payments, customerData, []).summary.paidOrders, 0);
});
