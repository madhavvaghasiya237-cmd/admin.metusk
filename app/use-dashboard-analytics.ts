"use client";

import { useEffect, useMemo, useState } from "react";
import { adminDemoMode } from "../lib/admin-demo";
import type { CustomerData } from "../lib/customers";
import type { Product } from "../lib/data";
import { getRangedDemoAnalytics, getRangedLiveAnalytics, resolveDashboardRange } from "../lib/dashboard-range";
import type { DashboardRange, DateRange } from "../lib/dashboard-range";
import { isPaymentSnapshot } from "../lib/payments";
import type { PaymentSnapshot } from "../lib/payments";

export default function useDashboardAnalytics(period: DashboardRange, custom: DateRange, customers: CustomerData | null, products: Product[]) {
  const [payments, setPayments] = useState<PaymentSnapshot | null>(null), [asOf, setAsOf] = useState<string | null>(null);
  const [error, setError] = useState(""), [loading, setLoading] = useState(true), [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setAsOf(null);
    async function load() {
      try {
        if (adminDemoMode) { setAsOf(new Date().toISOString()); setError(""); return; }
        // The existing summary request is retained; payment history supplies exact custom/India date boundaries.
        const responses = await Promise.all([fetch("/api/admin/analytics?period=year&comparison=1", { cache: "no-store", signal: controller.signal }), fetch("/api/admin/payments", { cache: "no-store", signal: controller.signal })]);
        const [analytics, history] = await Promise.all(responses.map(response => response.json()));
        if (!responses[0].ok || !responses[1].ok) throw new Error(analytics.error ?? history.error ?? "Could not load dashboard data.");
        if (analytics.source !== "database" || !analytics.summary || !Array.isArray(analytics.timeline) || !isPaymentSnapshot(history) || history.source !== "live") throw new Error("The dashboard response is invalid.");
        if (process.env.NODE_ENV === "development" && Array.isArray(analytics.categorySales) && analytics.categorySales.reduce((sum: number, row: { revenuePaise: number }) => sum + row.revenuePaise, 0) !== analytics.summary.capturedPaise) console.warn("Dashboard category revenue does not match Total Revenue.");
        if (!controller.signal.aborted) { setPayments(history); setAsOf(history.asOf); setError(""); }
      } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not load dashboard data."); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load(); const timer = setInterval(load, 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [period, custom.from, custom.to, version]);
  const data = useMemo(() => {
    if (!asOf) return null;
    const range = resolveDashboardRange(period, new Date(asOf), custom);
    return adminDemoMode ? getRangedDemoAnalytics(range, new Date(asOf)) : payments && customers ? getRangedLiveAnalytics(range, asOf, payments.records, customers, products) : null;
  }, [asOf, period, custom.from, custom.to, payments, customers, products]);
  return { data, error, loading: loading || (!error && !data), reload: () => setVersion(value => value + 1) };
}
