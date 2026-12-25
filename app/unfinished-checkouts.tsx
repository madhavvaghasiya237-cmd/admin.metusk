"use client";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { Area, AreaChart, Bar, BarChart, ResponsiveContainer, Tooltip } from "recharts";
import { checkoutTrends } from "../lib/checkout-trends";
import useReducedMotion from "./use-reduced-motion";
import { ChevronRight, RefreshCw, Download, Search, ShoppingBag, Eye, Ban, RotateCcw, BarChart3, ArrowUpRight } from "lucide-react";
import type { UnfinishedCheckout, UnfinishedSnapshot } from "../lib/unfinished-checkouts";
import { adminDemoMode } from "../lib/admin-demo";
import { commerceRequest } from "../lib/commerce-client";
import type { DemoCheckoutSnapshot } from "../lib/workspace-demo";
import { money } from "../lib/data";
import Modal from "./modal";
import UnfinishedCheckoutDetails from "./unfinished-checkout-details";

const date = (value: string) => new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

export default function UnfinishedCheckouts({ csrfToken, onCustomer, onOrder, onExport, checkoutId, onOpen, onProduct }: {
  checkoutId: string | null; onOpen: (id: string | null) => void; onProduct: (id: string) => void;
  csrfToken: string; onCustomer: (id: string) => void; onOrder: (id: string) => void;
  onExport: (name: string, rows: (string | number)[][]) => void;
}) {
  const [data, setData] = useState<UnfinishedSnapshot | DemoCheckoutSnapshot | null>(null), [error, setError] = useState(""), [loading, setLoading] = useState(true), [reload, setReload] = useState(0);
  const [search, setSearch] = useState(""), [status, setStatus] = useState("All"), [type, setType] = useState("All"), [channel, setChannel] = useState("All"), [value, setValue] = useState("All"), [from, setFrom] = useState(""), [to, setTo] = useState(""), [sort, setSort] = useState("newest"), [page, setPage] = useState(1);
  const [confirmId, setConfirmId] = useState<string | null>(null), [busy, setBusy] = useState(false), [report, setReport] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      try {
        const result = await commerceRequest<UnfinishedSnapshot | DemoCheckoutSnapshot>("/api/admin/unfinished-checkouts", undefined, "GET", controller.signal);
        if (result.source !== (adminDemoMode ? "demo" : "database") || !Array.isArray(result.records)) throw new Error("Invalid checkout response.");
        if (!controller.signal.aborted) { setData(result); setError(""); }
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load checkouts."); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load(); const timer = setInterval(load, 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [reload]);
  const reducedMotion = useReducedMotion();
  const trends = data ? checkoutTrends(data.records, data.asOf) : [];
  const records = data?.records ?? [], confirming = records.find(r => r.id === confirmId);
  const invalidDates = !!from && !!to && from > to;
  const filtered = records.filter(r => {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(r.abandonedAt));
    return !invalidDates && `${r.customer} ${r.email} ${r.id}`.toLowerCase().includes(search.trim().toLowerCase()) && (status === "All" || r.status === status) && type !== "Carts" && (channel === "All" || (channel === "Email" ? !!r.email : !r.email)) && (value === "All" || (value === "under" ? r.amountPaise < 100000 : r.amountPaise >= 100000)) && (!from || day >= from) && (!to || day <= to);
  }).sort((a,b) => sort === "value-high" ? b.amountPaise - a.amountPaise || b.abandonedAt.localeCompare(a.abandonedAt) : sort === "value-low" ? a.amountPaise - b.amountPaise || b.abandonedAt.localeCompare(a.abandonedAt) : sort === "oldest" ? a.abandonedAt.localeCompare(b.abandonedAt) : b.abandonedAt.localeCompare(a.abandonedAt));
  const pages = Math.max(1, Math.ceil(filtered.length / 10)), currentPage = Math.min(page, pages), visible = filtered.slice((currentPage - 1) * 10, currentPage * 10);
  const recovered = records.filter(r => r.status === "Recovered"), outstanding = records.filter(r => r.status !== "Recovered");
  const total = (rows: UnfinishedCheckout[]) => rows.reduce((sum,r) => sum + r.amountPaise, 0);
  const rate = records.length ? `${(100 * recovered.length / records.length).toFixed(1)}%` : "0%";
  function reset() { setSearch(""); setStatus("All"); setType("All"); setChannel("All"); setValue("All"); setFrom(""); setTo(""); setSort("newest"); setPage(1); }
  function exportRows() { onExport("metusk-unfinished-checkouts", [["Checkout", "Customer", "Email", "Product", "Type", "Value (INR)", "Abandoned (UTC)", "Status", "Recovered (UTC)"], ...filtered.map(r => [r.id, r.customer, r.email, r.product, "Checkout", r.amountPaise / 100, r.abandonedAt, r.status, r.recoveredAt ?? ""])]); }
  async function suppress() {
    if (!confirming || busy) return;
    if (adminDemoMode) { setError("Demo checkouts are read-only."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/admin/unfinished-checkouts/${confirming.id}/suppression`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken }, body: JSON.stringify({ suppressed: !confirming.suppressed }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error ?? "Could not update checkout.");
      setMessage(confirming.suppressed ? "Recovery resumed." : "Recovery suppressed. The checkout has been preserved."); setConfirmId(null); setReload(n => n + 1);
    } catch(e) { setError(e instanceof Error ? e.message : "Could not update checkout."); }
    finally { setBusy(false); }
  }
  if (checkoutId) return <UnfinishedCheckoutDetails key={checkoutId} id={checkoutId} csrfToken={csrfToken} onBack={() => onOpen(null)} onCustomer={onCustomer} onOrder={onOrder} onProduct={onProduct} />;
  return <>
    <div className="page-heading"><div><div className="breadcrumb">Orders <ChevronRight size={13} />Unfinished Checkouts</div><h1>Unfinished Checkouts</h1><p>Understand where customers stop, and track the checkouts that return.</p></div><div className="heading-actions"><button className="button" onClick={() => setReload(n => n + 1)} disabled={loading}><RefreshCw size={16} className={loading ? "product-save-spinner" : ""} />Refresh</button><button className="button" onClick={() => setReport(true)} disabled={!data}><BarChart3 size={16} />Report</button><button className="button" onClick={exportRows} disabled={!filtered.length}><Download size={16} />Export CSV</button></div></div>
    {error && <div className="payment-error" role="alert"><span>{error}</span><button className="button" onClick={() => setReload(n=>n+1)}>Retry</button></div>}
    {message && <p className="payment-action-note" role="status">{message}</p>}
    <div className="payment-stats unfinished-stats">{[
      { label: "Abandoned", amount: outstanding.length, detail: `${outstanding.filter(r=>r.email && !r.suppressed && r.status !== "Expired").length} reachable`, key: "abandoned", color: "#d97706", fill: "#fffbf5", chart: "bar" },
      { label: "Potential revenue", amount: money(total(outstanding) / 100), detail: "Value of incomplete checkouts", key: "potential", color: "#286cf0", fill: "#f7faff", chart: "area" },
      { label: "Contacted", amount: "—", detail: "Recovery delivery not connected", key: "contacted", color: "#8b5cf6", fill: "#faf8ff", chart: "unavailable" },
      { label: "Recovered", amount: recovered.length, detail: "Confirmed payments after abandonment", key: "recovered", color: "#059669", fill: "#f4fcf8", chart: "bar" },
      { label: "Revenue recovered", amount: money(total(recovered) / 100), detail: "Gross checkout value before refunds", key: "revenue", color: "#0891b2", fill: "#f3fbfd", chart: "area" },
      { label: "Recovery rate", amount: rate, detail: "Recovered ÷ all tracked checkouts", key: "rate", color: "#6366f1", fill: "#f8f8ff", chart: "ring" },
    ].map(card => <section className="card payment-stat unfinished-stat" key={card.key} style={{ "--checkout-accent": card.color, "--checkout-fill": card.fill } as CSSProperties}>
      <div className="unfinished-stat-copy"><span>{card.label}</span><strong>{data ? card.amount : "—"}</strong><small>{card.detail}</small></div>
      <figure className="unfinished-stat-chart" aria-label={card.chart === "unavailable" ? "Contact history unavailable until recovery delivery is connected" : card.chart === "ring" ? `Recovery rate: ${rate}` : `${card.label} per day over the last 14 days in India time`}>
        {card.chart === "ring" ? <><svg viewBox="0 0 100 100" aria-hidden="true"><circle className="unfinished-ring-track" cx="50" cy="50" r="36" /><circle className="unfinished-ring-progress" cx="50" cy="50" r="36" pathLength="100" strokeDasharray={`${records.length ? 100 * recovered.length / records.length : 0} 100`} /><text x="50" y="55" textAnchor="middle">{rate}</text></svg><figcaption>All time</figcaption></> : card.chart === "unavailable" ? <><svg viewBox="0 0 160 72" aria-hidden="true"><path d="M8 60H152" className="unfinished-chart-baseline" /><rect x="54" y="16" width="52" height="34" rx="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m56 19 24 18 24-18" fill="none" stroke="currentColor" strokeWidth="2" /></svg><figcaption>Not connected</figcaption></> : <>
          <ResponsiveContainer width="100%" height={76} minWidth={0}>
            {card.chart === "bar" ? <BarChart data={trends} margin={{ top: 6, right: 2, bottom: 2, left: 2 }} accessibilityLayer>
              <Tooltip labelFormatter={(_,payload)=>payload[0]?.payload?.day ?? ""} formatter={value=>[Number(value).toLocaleString("en-IN"), card.label]} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} cursor={{ fill: "var(--hover)" }} />
              <Bar dataKey={card.key} fill={card.color} radius={[3,3,0,0]} isAnimationActive={!reducedMotion} animationDuration={1100} />
            </BarChart> : <AreaChart data={trends} margin={{ top: 6, right: 2, bottom: 2, left: 2 }} accessibilityLayer>
              <Tooltip labelFormatter={(_,payload)=>payload[0]?.payload?.day ?? ""} formatter={value=>[money(Number(value)), card.label]} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
              <Area dataKey={card.key} type="monotone" stroke={card.color} fill={card.color} fillOpacity={0.14} strokeWidth={2} isAnimationActive={!reducedMotion} animationDuration={1300} />
            </AreaChart>}
          </ResponsiveContainer><figcaption>Last 14 days{trends.every(point=>point[card.key as "abandoned" | "potential" | "recovered" | "revenue"] === 0) ? " · No activity" : ""}</figcaption>
        </>}
      </figure>
    </section>)}</div>
    <p className="payment-action-note">Buyer-started checkouts appear after 30 minutes without activity. Storefront cart tracking and email/SMS recovery are not connected yet; recovery links and message delivery require that integration. Dates use India time.</p>
    <section className="card list-card payment-table-card" aria-busy={loading}>
      <div className="payment-status-tabs" aria-label="Checkout type">{["All", "Checkouts", "Carts"].map(t=><button key={t} className={type===t?"selected":""} aria-pressed={type===t} onClick={()=>{setType(t);setPage(1);}}>{t}<span>{t === "Carts" ? 0 : records.length}</span></button>)}</div>
      <div className="payment-filter-toolbar">
        <label className="search-field"><Search size={17} aria-hidden="true" /><input aria-label="Search customers or checkouts" placeholder="Search name, email or checkout…" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} /></label>
        <label><span>Status</span><select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}>{["All","Abandoned","Suppressed","Expired","Recovered"].map(s=><option key={s}>{s}</option>)}</select></label>
        <label><span>Contact channel</span><select value={channel} onChange={e=>{setChannel(e.target.value);setPage(1);}}>{["All","Email","No contact"].map(s=><option key={s}>{s}</option>)}</select></label>
        <label><span>Cart value</span><select value={value} onChange={e=>{setValue(e.target.value);setPage(1);}}><option value="All">Any value</option><option value="under">Below ₹1,000</option><option value="over">₹1,000 and above</option></select></label>
        <label><span>From</span><input type="date" value={from} max={to || undefined} onChange={e=>{setFrom(e.target.value);setPage(1);}} /></label>
        <label><span>To</span><input type="date" value={to} min={from || undefined} onChange={e=>{setTo(e.target.value);setPage(1);}} /></label>
        <label><span>Sort by</span><select value={sort} onChange={e=>{setSort(e.target.value);setPage(1);}}><option value="newest">Newest abandoned</option><option value="oldest">Oldest abandoned</option><option value="value-high">Highest value</option><option value="value-low">Lowest value</option></select></label>
        <button className="button" onClick={reset}>Reset</button>
      </div>
      {invalidDates && <p className="payment-range-error" role="alert">Choose an end date on or after the start date.</p>}
      <div className="list-toolbar"><span className="muted caption">{filtered.length} records · {adminDemoMode ? "Demo" : "Database"} · INR</span>{data && <span className="muted caption">Updated {date(data.asOf)}</span>}</div>
      <div className="table-scroll"><table className="data-table"><thead><tr>{["Customer","Items","Type","Cart value","Abandoned","Recovery","Status","Recovered order","Actions"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{visible.map(r=><tr key={r.id}>
        <td><button className="text-button payment-customer" onClick={()=>onCustomer(r.customerId)}><strong>{r.customer}</strong><small>{r.email}</small></button></td><td><span title={r.product}>1</span></td><td>Checkout</td><td>{money(r.amountPaise/100)}</td><td>{date(r.abandonedAt)}</td><td>{r.suppressed ? "Suppressed" : "Not contacted"}</td><td><span className={`payment-badge ${r.status === "Recovered" ? "paid" : r.status === "Expired" ? "failed" : "pending"}`}>{r.status}</span></td><td>{r.status === "Recovered" ? <button className="text-button" onClick={()=>onOrder(r.id)}>View order<ArrowUpRight size={13} /></button> : "—"}</td><td><div className="payment-row-actions"><button className="button" aria-label={`View checkout for ${r.customer}`} onClick={()=>onOpen(r.id)}><Eye size={15} />Details</button>{r.status !== "Recovered" && <button className="button" disabled={!csrfToken} aria-label={`${r.suppressed ? "Resume" : "Suppress"} recovery for ${r.customer}`} onClick={()=>{setConfirmId(r.id);setError("");}}>{r.suppressed ? <RotateCcw size={15} /> : <Ban size={15} />}{r.suppressed ? "Resume" : "Suppress"}</button>}</div></td>
      </tr>)}</tbody></table></div>
      {!visible.length && <div className="empty-state"><ShoppingBag size={32} aria-hidden="true" /><h3>{loading && !data ? "Loading unfinished checkouts…" : error && !data ? "Checkouts could not be loaded" : type === "Carts" ? "Cart tracking is not connected" : records.length ? "No matching checkouts" : "No unfinished checkouts yet"}</h3><p>{type === "Carts" ? "Connect the storefront cart flow to collect abandoned cart activity." : "Buyer checkouts will appear here after 30 minutes of inactivity."}</p></div>}
      <div className="pagination"><span>{filtered.length ? `${(currentPage-1)*10+1}–${Math.min(currentPage*10,filtered.length)} of ${filtered.length}` : "0 records"}</span><div><button className="button" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>Previous</button><span>Page {currentPage} of {pages}</span><button className="button" disabled={currentPage===pages} onClick={()=>setPage(currentPage+1)}>Next</button></div></div>
    </section>
    {confirming && <Modal title={confirming.suppressed ? "Resume recovery?" : "Suppress recovery?"} onClose={()=>setConfirmId(null)} preventClose={busy}><p>{confirming.suppressed ? "Allow this checkout to be eligible for recovery again." : "Exclude this checkout from future recovery messaging. Its order and history will be preserved."}</p><p><strong>{confirming.customer}</strong> · {money(confirming.amountPaise/100)}</p>{error && <p role="alert" className="payment-range-error">{error}</p>}<div className="modal-actions"><button className="button" disabled={busy} onClick={()=>setConfirmId(null)}>Cancel</button><button className="button primary" disabled={busy || !csrfToken} onClick={()=>void suppress()}>{busy ? "Saving…" : confirming.suppressed ? "Resume recovery" : "Suppress recovery"}</button></div></Modal>}
    {report && <Modal title="Checkout abandonment report" onClose={()=>setReport(false)}><p>{records.length} tracked checkouts · All time</p><dl className="unfinished-report"><dt>Outstanding checkouts</dt><dd>{outstanding.length}</dd><dt>Suppressed</dt><dd>{records.filter(r=>r.status==="Suppressed").length}</dd><dt>Expired (30 days)</dt><dd>{records.filter(r=>r.status==="Expired").length}</dd><dt>Recovered</dt><dd>{recovered.length}</dd><dt>Recovery rate</dt><dd>{rate}</dd><dt>Revenue recovered (before refunds)</dt><dd>{money(total(recovered)/100)}</dd></dl><p className="muted caption">Recovery means an observed abandoned checkout was subsequently paid. This report does not attribute payments to recovery messages.</p><div className="modal-actions"><button className="button" onClick={()=>setReport(false)}>Close</button></div></Modal>}
  </>;
}
