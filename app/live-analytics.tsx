"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { ArrowDown, ArrowDownToLine, ArrowRight, ArrowUp, BarChart3, ChevronDown, CirclePercent, Pause, RefreshCw, ShoppingBag, UserRoundPlus, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import type { CustomerData } from "../lib/customers";
import type { Product } from "../lib/data";
import { campaignSeed, categoryArcPath, categoryColors, toCsv } from "../lib/data";
import { adminPreviewKey } from "../lib/admin-demo";
import { percentageChange } from "../lib/dashboard-ui";
import { dashboardAveragePoints, dashboardRangeLabel, dashboardRanges, resolveDashboardRange, validCustomRange } from "../lib/dashboard-range";
import type { DashboardRange, DateRange, RangedAnalytics } from "../lib/dashboard-range";
import { formatINR } from "../lib/format-inr";
import useDashboardAnalytics from "./use-dashboard-analytics";
import useReducedMotion from "./use-reduced-motion";

type Point = { date: string; value: number; previous?: number };
const dateLabel = (date: string) => new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }).format(new Date(date));
const chartAxis = { axisLine: false, tickLine: false, tickMargin: 8 };
const chartMargin = { left: 0, right: 20, top: 10, bottom: 10 };
const compactMoney = (value: number) => formatINR(value, { compact: true });

function SalesTooltip({ active, payload, label, currency = false }: TooltipContentProps & { currency?: boolean }) {
  if (!active || !payload?.length) return null;
  return <div className="sales-chart-tooltip"><strong>{label ? dateLabel(String(label)) : ""}</strong>{payload.map(item => <div key={String(item.dataKey)}><i style={{ background: item.color }} /><span>{item.name}</span><b>{currency ? formatINR(Number(item.dataKey === "gap" ? item.payload.previous : item.value)) : Number(item.value).toLocaleString("en-IN")}</b></div>)}</div>;
}
type TrendDirection = "higher-is-better" | "lower-is-better";
export function Change({ value, badge = false, trendDirection = "higher-is-better" }: { value: number | null; badge?: boolean; trendDirection?: TrendDirection }) {
  if (value === null || !Number.isFinite(value)) return null;
  const negative = trendDirection === "lower-is-better" ? value > 0 : value < 0;
  return <span className={`change ${negative ? "negative" : ""} ${value === 0 ? "neutral" : ""} ${badge ? "change-badge" : ""}`} aria-label={value === 0 ? "No change compared to the previous period" : `${value < 0 ? "Decreased" : "Increased"} by ${Math.abs(value).toFixed(1)}% compared to the previous period`}>
    {value === 0 ? <ArrowRight size={12} aria-hidden="true" /> : value < 0 ? <ArrowDown size={12} aria-hidden="true" /> : <ArrowUp size={12} aria-hidden="true" />}{Math.abs(value).toFixed(1)}%
  </span>;
}

export function KpiCard({ label, value, Icon, detail, change, comparison, loading = false, trendDirection = "higher-is-better" }: { label: string; value: string | null; Icon: LucideIcon; detail: string; change: number | null; comparison: boolean; loading?: boolean; trendDirection?: TrendDirection }) {
  return <article className="metric" aria-busy={loading}><div className="metric-content"><span className="metric-icon"><Icon size={21} strokeWidth={1.6} aria-hidden="true" /></span><p>{label}</p><h2>{loading ? <span className="ncrm-skeleton dashboard-value-skeleton" aria-label="Loading" /> : value ?? "—"}</h2></div><div className="metric-footer">{loading ? <span className="ncrm-skeleton dashboard-footer-skeleton" /> : comparison && value !== null && change !== null ? <><Change value={change} trendDirection={trendDirection} /><span>vs last period</span></> : <span>{detail}</span>}</div></article>;
}
function CardSkeleton({ chart = false }: { chart?: boolean }) {
  return <div className={`dashboard-card-skeleton${chart ? " dashboard-chart-skeleton" : ""}`} role="status" aria-label="Loading dashboard card"><span className="ncrm-skeleton" /><span className="ncrm-skeleton" /><span className="ncrm-skeleton" /></div>;
}
function EmptyChart() {
  return <div className="dashboard-empty-chart" role="status"><ShoppingBag size={36} strokeWidth={1.2} aria-hidden="true" /><p>No orders in this period yet</p></div>;
}
function CustomRange({ range, onApply }: { range: DateRange; onApply: (range: DateRange) => void }) {
  const [draft, setDraft] = useState(range), valid = validCustomRange(draft);
  return <form className="dashboard-custom-range" onSubmit={event => { event.preventDefault(); if (valid) onApply(draft); }}><label>From<input type="date" aria-label="Custom range start" required value={draft.from} onChange={event => setDraft({ ...draft, from: event.target.value })} /></label><label>To<input type="date" aria-label="Custom range end" required value={draft.to} onChange={event => setDraft({ ...draft, to: event.target.value })} /></label><button className="button" disabled={!valid}>Apply</button>{!valid && <span role="alert">Choose valid dates in order, within a ten-year range.</span>}</form>;
}

function TrendChart({ rows, comparison = false, customers = false }: { rows: Point[]; comparison?: boolean; customers?: boolean }) {
  const reduced = useReducedMotion();
  return <div className={`sales-chart ${customers ? "sales-customer-chart" : "sales-revenue-chart"}`} role="group" aria-label={customers ? "New and returning customer activity" : "Revenue across the selected period"}>
    <ResponsiveContainer width="100%" height="100%" minHeight={20} initialDimension={{ width: customers ? 400 : 800, height: customers ? 250 : 315 }}>
      <LineChart data={rows} margin={chartMargin} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis {...chartAxis} dataKey="date" tickFormatter={dateLabel} minTickGap={24} />
        <YAxis {...chartAxis} width={customers ? 40 : 65} allowDecimals={!customers} tickFormatter={customers ? undefined : compactMoney} domain={[0, "auto"]} />
        <Tooltip content={props => <SalesTooltip {...props} currency={!customers} />} isAnimationActive={!reduced} />
        <Line type="linear" dataKey="value" name={customers ? "New Customers" : "This period"} stroke={customers ? "#05aed3" : "#286cf0"} strokeWidth={2} dot={rows.length === 1} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }} isAnimationActive={!reduced} animationDuration={1500} animationEasing="ease" />
        {comparison && <Line type="linear" dataKey="previous" name={customers ? "Returning Customers" : "Previous period"} stroke={customers ? "#00add147" : "#8c62ff"} strokeWidth={2} dot={rows.length === 1} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }} isAnimationActive={!reduced} animationDuration={1500} animationEasing="ease" />}
      </LineChart>
    </ResponsiveContainer>
  </div>;
}

function AverageChart({ rows, comparison, estimated }: { rows: Point[]; comparison: boolean; estimated: boolean }) {
  const reduced = useReducedMotion();
  return <div className="sales-chart sales-average-chart" role="group" aria-label="Daily average paid order value">
    <ResponsiveContainer width="100%" height="100%" minHeight={20} initialDimension={{ width: 400, height: 280 }}>
      <BarChart data={rows.map(row => ({ ...row, gap: Math.max(0, (row.previous ?? 0) - row.value) }))} margin={chartMargin} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis {...chartAxis} dataKey="date" tickFormatter={dateLabel} minTickGap={24} />
        <YAxis {...chartAxis} width={50} tickFormatter={compactMoney} domain={estimated ? [0, "dataMax + 800"] : [0, "auto"]} />
        <Tooltip content={props => <SalesTooltip {...props} currency />} isAnimationActive={!reduced} cursor={{ fill: "var(--soft)" }} />
        <Bar dataKey="value" name="Actual" stackId={estimated ? "aov" : undefined} fill="#286cf0" barSize={10} radius={estimated && comparison ? 0 : [4, 4, 0, 0]} isAnimationActive={!reduced} animationDuration={1500} animationEasing="ease" />
        {comparison && <Bar dataKey={estimated ? "gap" : "previous"} name={estimated ? "Estimated" : "Previous period"} stackId={estimated ? "aov" : undefined} fill="#05aed3" barSize={10} radius={[4, 4, 0, 0]} isAnimationActive={!reduced} animationDuration={1500} animationEasing="ease" />}
      </BarChart>
    </ResponsiveContainer>
  </div>;
}

function TrafficChart({ rows }: { rows: Point[] }) {
  const reduced = useReducedMotion();
  return <div className="sales-chart sales-traffic-chart" role="group" aria-label="Daily demo website sessions">
    <ResponsiveContainer width="100%" height="100%" minHeight={20} initialDimension={{ width: 400, height: 150 }}>
      <BarChart data={rows} margin={chartMargin} accessibilityLayer>
        <XAxis dataKey="date" hide />
        <YAxis hide />
        <Tooltip content={SalesTooltip} isAnimationActive={!reduced} cursor={{ fill: "var(--soft)" }} />
        <Bar dataKey="value" name="Sessions" fill="var(--green)" radius={[4, 4, 0, 0]} maxBarSize={12} isAnimationActive={!reduced} animationDuration={1500} animationEasing="ease" />
      </BarChart>
    </ResponsiveContainer>
  </div>;
}

function CategoryChart({ data, onCategory }: { data: NonNullable<RangedAnalytics["categorySales"]>; onCategory?: (category: string) => void }) {
  const id = useId();
  const [active, setActive] = useState<string | null>(null);
  const total = data.reduce((sum, category) => sum + category.revenuePaise, 0);
  const selected = data.find(row => row.category === active);
  const animationKey = data.map(row => `${row.category}:${row.revenuePaise}`).join("|");
  let angle = 0;
  if (!total) return <div className="dashboard-empty-categories" role="status"><ShoppingBag size={36} strokeWidth={1.2} aria-hidden="true" /><p>No sales yet. Categories will appear after the first order.</p></div>;
  return <>
    <div className="donut-wrap"><div className="category-chart" onMouseLeave={() => setActive(null)}><svg className="donut" viewBox="0 0 200 200" role="img" aria-label={total ? `${formatINR(total / 100)} revenue by category` : "No category sales yet"}><defs><mask id={`${id}-reveal`} maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200"><path key={animationKey} className="category-reveal" d="M175,100 A75,75 0 1 0 25,100 A75,75 0 1 0 175,100" pathLength="1" fill="none" stroke="white" strokeWidth="34" strokeDasharray="1" /></mask></defs><circle cx="100" cy="100" r="75" fill="none" className="donut-track" strokeWidth="20" /><g mask={`url(#${id}-reveal)`}>{data.map((row, index) => {
      if (!row.revenuePaise) return null;
      const start = angle, end = start + row.revenuePaise / total * 360, gap = Math.min(1, (end - start) / 4); angle = end;
      return <path key={row.category} d={categoryArcPath(start + gap, end - gap)} fill={categoryColors[index % categoryColors.length]} fillRule="evenodd" className={`donut-slice${active === row.category ? " is-active" : ""}`} tabIndex={0} role="button" aria-label={`${row.category}: ${row.sales} sales`} aria-describedby={active === row.category ? `${id}-tooltip` : undefined} onMouseEnter={() => setActive(row.category)} onFocus={() => setActive(row.category)} onBlur={() => setActive(null)} onClick={() => onCategory?.(row.category)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onCategory?.(row.category); } }}><title>{`${row.category}: ${row.sales} sales`}</title></path>;
    })}</g><text x="100" y="91" textAnchor="middle" className="donut-center-label">Total</text><text x="100" y="116" textAnchor="middle" className="dashboard-donut-total">{formatINR(total / 100, { compact: true })}</text></svg>{selected && <div className="category-tooltip" role="tooltip" id={`${id}-tooltip`} style={{left:"50%",top:"20%"}}><div><span><i className="dot" style={{background:categoryColors[data.indexOf(selected)%categoryColors.length]}} />{selected.category}</span><strong>{selected.sales.toLocaleString("en-IN")} sales</strong></div><small>{(selected.revenuePaise/total*100).toFixed(1)}% · {formatINR(selected.revenuePaise/100)}</small></div>}</div></div>
    <div className="table-scroll dashboard-category-table"><table className="category-table"><thead><tr><th>Category</th><th>Sales</th><th>Revenue</th><th>% share</th></tr></thead><tbody>{data.map((row, index) => <tr key={row.category}><td><button onClick={() => onCategory?.(row.category)}><i className="dot" style={{ background: categoryColors[index % categoryColors.length] }} />{row.category}</button></td><td>{row.sales.toLocaleString("en-IN")}</td><td>{formatINR(row.revenuePaise / 100)}</td><td>{(row.revenuePaise / total * 100).toFixed(1)}%</td></tr>)}</tbody></table></div>
  </>;
}

function DemoCampaigns({ spend }: { spend: number }) {
  const [campaigns, setCampaigns] = useState(campaignSeed), [error, setError] = useState("");
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(adminPreviewKey) || "{}").campaigns;
      if (Array.isArray(saved) && saved.length === campaignSeed.length && saved.every((row, i) => row.name === campaignSeed[i].name && row.channel === campaignSeed[i].channel && row.spend === campaignSeed[i].spend && row.roas === campaignSeed[i].roas && ["Active", "Paused"].includes(row.status))) setCampaigns(saved);
    } catch { setError("Saved demo campaigns could not be loaded."); }
  }, []);
  const scale = spend / campaignSeed.reduce((sum, row) => sum + row.spend, 0);
  return <section className="card campaign-card"><div className="card-title"><div><h2>Top Performing Campaigns</h2><p className="muted caption">A little insight. A bigger impact.</p></div><button className="button" onClick={() => {
    const csv = toCsv([["Campaign", "Channel", "Spend (INR)", "ROAS", "Status", "Source"], ...campaigns.map(row => [row.name, row.channel, Math.round(row.spend * scale), row.roas, row.status, "Demo"])]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })), link = document.createElement("a"); link.href = url; link.download = "metusk-demo-campaigns.csv"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }}><ArrowDownToLine size={16} />Export</button></div>{error && <p role="alert">{error}</p>}<div className="table-scroll"><table className="data-table campaign-table"><thead><tr><th>Campaign name</th><th>Channel</th><th>Spend</th><th>ROAS</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{campaigns.map((row, i) => <tr key={row.name}><td className="semibold">{row.name}</td><td><span className="campaign-channel"><img src={`/brands/${row.channel.toLowerCase()}.png`} alt="" width="20" height="20" />{row.channel}</span></td><td>{formatINR(Math.round(row.spend * scale))}</td><td><span className="campaign-roas"><ArrowUp size={14} />{row.roas}<span className="muted">x</span></span></td><td><span className={`status ${row.status.toLowerCase()}`}><i />{row.status}</span></td><td><button className={`subtle-button campaign-action ${row.status === "Active" ? "is-pause" : "is-start"}`} aria-label={`${row.status === "Active" ? "Pause" : "Start"} ${row.name}`} onClick={() => {
    const next = campaigns.map((campaign, index) => index === i ? { ...campaign, status: campaign.status === "Active" ? "Paused" : "Active" } : campaign);
    try { const saved = JSON.parse(localStorage.getItem(adminPreviewKey) || "{}"); localStorage.setItem(adminPreviewKey, JSON.stringify({ ...saved, campaigns: next })); setCampaigns(next); setError(""); } catch { setError("Campaign changes could not be saved on this device."); }
  }}>{row.status === "Active" ? <><Pause size={16} aria-hidden="true" /><span>Pause</span></> : <><ArrowRight size={16} aria-hidden="true" /><span>Start</span></>}</button></td></tr>)}</tbody></table></div></section>;
}

export function SalesDashboardContent({ title, name, data, categories, period, custom, comparison, onPeriod, onCustom, onComparison, onExport, onCategory, loading = false, error = "", onReload }: {
  title?: string; name: string; data: RangedAnalytics | null; categories: string[]; period: DashboardRange; custom: DateRange; comparison: boolean;
  onPeriod: (period: DashboardRange) => void; onCustom: (range: DateRange) => void; onComparison: () => void; onExport: () => void; onCategory?: (category: string) => void; loading?: boolean; error?: string; onReload: () => void;
}) {
  const rows = data?.timeline ?? [], previous = data?.previous, demo = data?.source === "demo", hasOrders = !!data?.summary.paidOrders;
  const range = data?.range ?? resolveDashboardRange(period, new Date(), custom);
  const revenue = rows.map((day, i) => ({ date: day.date, value: day.capturedPaise / 100, previous: (previous?.timeline[i]?.capturedPaise ?? 0) / 100 }));
  const averages = data ? dashboardAveragePoints(data, data.previous) : [];
  const categoryRows = (data?.categorySales ?? []).concat(categories.filter(category => !data?.categorySales?.some(row => row.category === category)).map(category => ({ category, sales: 0, revenuePaise: 0 })));
  const averageChange = data?.metrics.average != null && previous?.metrics.average != null ? percentageChange(data.metrics.average, previous.metrics.average) : null;
  const segments = rows.map((day, i) => ({ date: day.date, value: day.customers, previous: data?.activity[i]?.returning ?? 0 }));
  const metricChange = (key: "conversion" | "acquisition" | "average" | "expense" | "sessions" | "bounce") => data?.metrics[key] != null && previous?.metrics[key] != null ? percentageChange(data.metrics[key], previous.metrics[key]) : null;
  const metricMoney = (key: "acquisition" | "average" | "expense") => hasOrders && data?.metrics[key] != null ? formatINR(data.metrics[key]) : null;
  return <div className="sales-dashboard" aria-busy={loading}>
    <div className="page-heading dashboard-heading"><div><h1>{title ?? `Hey, ${name}`}</h1><p>{dashboardRangeLabel(range)}</p>{comparison && data && <p className="caption">Compared with {dashboardRangeLabel(data.previous.range)}</p>}</div><div className="dashboard-controls"><label className="comparison-label">Comparison: <button role="switch" aria-checked={comparison} aria-label="Compare with previous period" className={`switch ${comparison ? "on" : ""}`} onClick={onComparison}><span /></button></label><label className="period-label">Time Range: <span className="select-wrap"><select aria-label="Time range" value={period} onChange={event => onPeriod(event.target.value as DashboardRange)}>{Object.entries(dashboardRanges).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select><ChevronDown size={14} /></span></label><button className="icon-button" disabled={loading} onClick={onReload} aria-label="Refresh dashboard"><RefreshCw size={17} /></button></div></div>
    {period === "custom" && <CustomRange range={custom} onApply={onCustom} />}
    {error && <div className="payment-error" role="alert"><span>{error}</span><button className="button" onClick={onReload}>Retry</button></div>}
    <div className="metrics-grid">
      <KpiCard label="Conversion Rate" value={hasOrders && data?.metrics.conversion != null ? `${data.metrics.conversion.toFixed(2)}%` : null} Icon={CirclePercent} detail={demo ? "Current period" : "Website traffic not connected"} change={metricChange("conversion")} comparison={comparison} loading={loading} />
      <KpiCard label="Acquisition Cost" value={metricMoney("acquisition")} Icon={UserRoundPlus} detail={demo ? "Current period" : "Campaign data not connected"} change={metricChange("acquisition")} comparison={comparison} loading={loading} trendDirection="lower-is-better" />
      <KpiCard label="Average Revenue" value={metricMoney("average")} Icon={BarChart3} detail="Per paid order" change={averageChange} comparison={comparison} loading={loading} />
      <KpiCard label="Expense Total" value={metricMoney("expense")} Icon={Wallet} detail={demo ? "Current period" : "Expense data not connected"} change={metricChange("expense")} comparison={comparison} loading={loading} trendDirection="lower-is-better" />
    </div>
    <div className="dashboard-grid">
      <section className="card revenue-card"><div className="card-title"><h2>Revenue &amp; Orders</h2><button className="subtle-button" onClick={onExport} disabled={!data || loading} aria-label="Export revenue report"><ArrowDownToLine size={17} /></button></div>{loading ? <CardSkeleton chart /> : <><div className="chart-totals"><div><p>Total Revenue</p><div><strong>{data ? formatINR(data.summary.capturedPaise / 100) : "—"}</strong>{comparison && hasOrders && previous && <Change value={percentageChange(data!.summary.capturedPaise, previous.summary.capturedPaise)} badge />}</div></div><div><p>Total Orders</p><div><strong>{data?.summary.paidOrders.toLocaleString("en-IN") ?? "—"}</strong>{comparison && hasOrders && previous && <Change value={percentageChange(data!.summary.paidOrders, previous.summary.paidOrders)} badge />}</div></div></div>{hasOrders ? <TrendChart rows={revenue} comparison={comparison} /> : <EmptyChart />}<div className="chart-legend"><span><i className="dot" />This period</span>{comparison && <span><i className="dot purple-dot" />Previous period</span>}</div></>}</section>
      <section className="card categories-card"><div className="card-title"><h2>Top Selling Categories</h2></div>{loading ? <CardSkeleton chart /> : <CategoryChart data={categoryRows} onCategory={onCategory} />}</section>
      <section className="card average-card"><h2>Average Order Value</h2>{loading ? <CardSkeleton chart /> : <><div className="single-total"><strong>{metricMoney("average") ?? "—"}</strong>{comparison && hasOrders && <Change value={averageChange} badge />}</div><p className="muted caption">Average value of confirmed paid orders</p>{hasOrders ? <AverageChart rows={averages} comparison={comparison} estimated={false} /> : <EmptyChart />}</>}</section>
      <section className="card segmentation-card"><h2>Customer Segmentation</h2>{loading ? <CardSkeleton chart /> : <><div className="segment-totals"><div><p>New Customers</p><strong>{data?.summary.newCustomers.toLocaleString("en-IN") ?? "—"}</strong></div><div><p>Returning Customers</p><strong>{data?.metrics.returning.toLocaleString("en-IN") ?? "—"}</strong></div></div><TrendChart rows={segments} comparison customers /><div className="chart-legend"><span><i className="dot" />New Customers</span><span><i className="dot purple-dot" />Returning Customers</span></div></>}</section>
      <section className="card traffic-card"><h2>Traffic Analysis</h2>{loading ? <CardSkeleton chart /> : <><div className="segment-totals"><div><p>Sessions</p><strong>{data?.metrics.sessions?.toLocaleString("en-IN") ?? "—"}</strong>{demo && comparison && <Change value={metricChange("sessions")} badge />}</div><div><p>Bounce Rate</p><strong>{data?.metrics.bounce != null ? `${data.metrics.bounce.toFixed(1)}%` : "—"}</strong>{demo && comparison && <Change value={metricChange("bounce")} badge trendDirection="lower-is-better" />}</div></div>{demo ? <TrafficChart rows={data.activity.map(day => ({ date: day.date, value: day.sessions }))} /> : <div className="traffic-chart sales-unconnected-chart"><p className="muted caption">Website traffic not connected</p></div>}<div className="traffic-list">{["Direct", "Search", "Social", "Referral"].map((source, i) => <div key={source}><span><i className="dot" style={{ background: categoryColors[i] }} />{source}</span><strong>{demo ? Math.floor((data.metrics.sessions ?? 0) * [0.35, 0.28, 0.22, 0.15][i]).toLocaleString("en-IN") : "—"}</strong></div>)}</div></>}</section>
      {loading ? <section className="card campaign-card"><h2>Top Performing Campaigns</h2><CardSkeleton /></section> : demo ? <DemoCampaigns spend={data.metrics.spend} /> : <section className="card campaign-card"><div className="card-title"><div><h2>Top Performing Campaigns</h2><p className="muted caption">A little insight. A bigger impact.</p></div><button className="subtle-button campaign-export" disabled aria-label="Export campaigns unavailable"><ArrowDownToLine size={17} /></button></div><div className="table-scroll"><table className="data-table campaign-table"><thead><tr><th>Campaign name</th><th>Channel</th><th>Spend</th><th>ROAS</th><th>Status</th></tr></thead><tbody><tr><td colSpan={5}><div className="sales-empty-campaigns"><strong>No campaign data yet</strong><p>Campaign performance will appear here when connected.</p></div></td></tr></tbody></table></div></section>}
    </div>
  </div>;
}

const noProducts: Product[] = [];
export default function LiveAnalytics({ title, name = "Admin", customers = null, categories = [], products = noProducts, onCategory }: { title?: string; name?: string; customers?: CustomerData | null; categories?: string[]; products?: Product[]; onCategory?: (category: string) => void }) {
  const [period, setPeriod] = useState<DashboardRange>("month"), [custom, setCustom] = useState(() => resolveDashboardRange("month")), [comparison, setComparison] = useState(true);
  const { data, error, loading, reload } = useDashboardAnalytics(period, custom, customers, products);
  const filename = useMemo(() => `metusk-${period}-report.csv`, [period]);
  function download() {
    if (!data) return;
    const csv = toCsv([["Date (Asia/Kolkata)", "Captured (INR)", "Refunded (INR)", "Paid orders", "New customers", "Source"], ...data.timeline.map(day => [day.date, day.capturedPaise / 100, day.refundedPaise / 100, day.orders, day.customers, data.source])]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })), link = document.createElement("a"); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <SalesDashboardContent title={title} name={name} data={data} categories={categories} period={period} custom={custom} comparison={comparison} onPeriod={setPeriod} onCustom={setCustom} onComparison={() => setComparison(value => !value)} onExport={download} onCategory={onCategory} loading={loading} error={error} onReload={reload} />;
}
