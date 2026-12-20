const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function formatINR(value: number, { compact = false }: { compact?: boolean } = {}) {
  if (!Number.isFinite(value)) return "—";
  const unit = compact ? ([[1e7, "Cr"], [1e5, "L"], [1e3, "K"]] as const).find(([size]) => Math.abs(value) >= size) : undefined;
  return unit ? `${inr.format(value / unit[0])}${unit[1]}` : inr.format(value);
}
