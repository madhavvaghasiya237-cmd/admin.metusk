import type { UnfinishedCheckout } from "./unfinished-checkouts.ts";

export function checkoutTrends(records: UnfinishedCheckout[], asOf: string) {
  const indiaDay = (value: string) => new Date(Date.parse(value) + 330 * 60000).toISOString().slice(0, 10);
  const today = indiaDay(asOf);
  return Array.from({ length: 14 }, (_, index) => {
    const day = new Date(Date.parse(`${today}T00:00:00Z`) - (13 - index) * 86400000).toISOString().slice(0, 10);
    const outstanding = records.filter(r => r.status !== "Recovered" && indiaDay(r.abandonedAt) === day);
    const recovered = records.filter(r => r.status === "Recovered" && r.recoveredAt && indiaDay(r.recoveredAt) === day);
    return { day, abandoned: outstanding.length, potential: outstanding.reduce((sum,r) => sum + r.amountPaise, 0) / 100,
      recovered: recovered.length, revenue: recovered.reduce((sum,r) => sum + r.amountPaise, 0) / 100 };
  });
}
