import { categories, getPeriodSeries, initialProducts, periodScale, previousSeries, revenueSeries } from "./data.ts";
import type { Period } from "./data.ts";
import type { AnalyticsSnapshot } from "./commerce-analytics.ts";

export type DashboardSnapshot = Omit<AnalyticsSnapshot, "source"> & { source: "demo" | "database" };

export function demoPoints(values: number[], period: Period, now = new Date()) {
  const series = getPeriodSeries(values, period);
  return series.map((value, i) => ({ date: new Date(+now - (series.length - 1 - i) * (period === "year" ? 30 : period === "quarter" ? 7 : 1) * 86400000).toISOString().slice(0, 10), value }));
}

export function getDemoAnalytics(period: Period, now = new Date()): DashboardSnapshot & { previous: DashboardSnapshot } {
  const scale = periodScale[period];
  function snapshot(values: number[], comparison: boolean): DashboardSnapshot {
    const timeline = demoPoints(values, period, now).map(point => ({ date: point.date, capturedPaise: Math.round(point.value * 100), refundedPaise: 0, orders: Math.round(point.value / 882), customers: 0 }));
    const capturedPaise = Math.round(125318 * scale / (comparison ? 1.383 : 1)) * 100;
    const weights = [392000, 96500, 53950, 79800], weightTotal = weights.reduce((sum, value) => sum + value, 0);
    let remaining = capturedPaise;
    const categorySales = categories.map((category, i) => { const revenuePaise = i === categories.length - 1 ? remaining : Math.round(capturedPaise * weights[i] / weightTotal); remaining -= revenuePaise; return { category, sales: Math.round([1225, 965, 830, 532][i] * scale), revenuePaise }; });
    return { source: "demo", asOf: now.toISOString(), start: `${timeline[0].date}T00:00:00.000Z`, summary: { capturedPaise, refundedPaise: 0, netPaise: capturedPaise, paidOrders: Math.round(1760 * scale / (comparison ? 1.387 : 1)), pendingOrders: 2, customers: 16, newCustomers: Math.round(1740 * scale), activeCustomers: 3, products: initialProducts.length }, timeline, topProducts: [], categorySales };
  }
  return { ...snapshot(revenueSeries, false), previous: snapshot(previousSeries, true) };
}
