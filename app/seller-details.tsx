"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, ChevronRight, Download, RefreshCw } from "lucide-react";
import { commerceRequest } from "../lib/commerce-client";
import { money } from "../lib/data";
import { kycDocumentLabels } from "../lib/seller-kyc";
import type { KycRecord } from "../lib/seller-kyc";
import { isSellerDetailsSnapshot, isSellerProductsSnapshot, sellerTabs } from "../lib/seller-products";
import type { SellerDetailsSnapshot, SellerProductsSnapshot, SellerTab } from "../lib/seller-products";
import { SellerProductGrid, SellerProductSummary } from "./seller-products";

const date = (value: string | null | undefined) => value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "Not available";
const titles = { overview: "Overview", products: "Products", orders: "Orders", earnings: "Earnings", payouts: "Payouts", documents: "Documents", activity: "Activity" };
type Profile = { data: SellerDetailsSnapshot; products: SellerProductsSnapshot; kyc: KycRecord | null };

function Fields({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="seller-detail-fields">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "Not provided"}</dd></div>)}</dl>;
}

export function SellerDetailsContent({ data, products, kyc, tab, onTabChange, onBack, onRefresh }: Profile & { tab: SellerTab; onTabChange: (tab: SellerTab) => void; onBack: () => void; onRefresh: () => void }) {
  const seller = data.seller, details = kyc?.details;
  const activity = [...data.activity.map(event => ({ id: event.id, at: event.created_at, title: event.action.replace(/[_.]/g, " "), note: event.detail, actor: event.actor })), ...(kyc?.history ?? []).map((event, index) => ({ id: `kyc-${index}`, at: event.at, title: `KYC ${event.action.replaceAll("_", " ")}`, note: event.note, actor: event.actorName }))].sort((a, b) => b.at.localeCompare(a.at));
  return <div className="seller-details-page">
    <div className="page-heading"><div><div className="breadcrumb">Sellers <ChevronRight size={13} />All Sellers <ChevronRight size={13} />Seller details</div><h1>Seller details</h1></div><div className="heading-actions"><button type="button" className="button" onClick={onBack}><ArrowLeft size={16} />All Sellers</button><button type="button" className="button" onClick={onRefresh}><RefreshCw size={16} />Refresh</button></div></div>
    <div className="ncustomer-layout seller-profile-layout">
      <aside className="card ncustomer-sidebar seller-profile-sidebar" aria-label="Seller information">
        <div className="ncustomer-person"><span className="seller-profile-avatar" aria-hidden="true">{seller.name.split(" ").map(part => part[0]).slice(0, 2).join("")}</span><h2>{seller.store_name}</h2></div>
        <div className="seller-profile-badges"><span className={`kyc-badge ${seller.kyc_status ?? "submitted"}`}>{seller.kyc_status === "approved" ? "KYC completed" : seller.kyc_status?.replaceAll("_", " ") ?? "KYC not submitted"}</span>{products.seller.demo && <span className="ncustomer-tag">Demo seller</span>}</div>
        <section><h3>Contact information</h3><Fields rows={[["Seller name", seller.name], ["Email", seller.email], ["Phone", details?.phone]]} /></section>
        <section><h3>Business information</h3><Fields rows={[["Seller type", details ? details.businessType === "individual" ? "Individual" : "Sole proprietor" : null], ["Address", details?.address], ["City", details?.city], ["State", details?.state], ["PIN code", details?.postalCode]]} /></section>
        <section><h3>Timeline</h3><Fields rows={[["Profile updated", date(seller.updated_at)], ["KYC submitted", date(kyc?.submittedAt)], ["KYC reviewed", date(kyc?.reviewedAt)]]} /></section>
      </aside>
      <div className="ncustomer-main">
        <div className="ncustomer-tabs seller-profile-tabs" role="tablist" aria-label="Seller details">{sellerTabs.map((value, index) => <button key={value} type="button" role="tab" id={`seller-tab-${value}`} aria-controls="seller-tab-panel" aria-selected={tab === value} tabIndex={tab === value ? 0 : -1} onClick={() => onTabChange(value)} onKeyDown={event => {
          const next = event.key === "ArrowRight" ? (index + 1) % sellerTabs.length : event.key === "ArrowLeft" ? (index + sellerTabs.length - 1) % sellerTabs.length : event.key === "Home" ? 0 : event.key === "End" ? sellerTabs.length - 1 : -1;
          if (next >= 0) { event.preventDefault(); onTabChange(sellerTabs[next]); event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#seller-tab-${sellerTabs[next]}`)?.focus(); }
        }}>{titles[value]}</button>)}</div>
        <div id="seller-tab-panel" role="tabpanel" aria-labelledby={`seller-tab-${tab}`} className="ncustomer-tab-panel" key={tab}>
          {tab === "overview" && <div className="seller-overview">
            <SellerProductSummary data={products} />
            <div className="seller-finance-summary">{[["Gross after refunds", money(seller.grossPaise / 100)], ["Unallocated earnings", seller.unconfiguredSales ? "Commission review required" : money(seller.availablePaise / 100)], ["Settled payouts", money(data.payouts.filter(payout => payout.state === "settled").reduce((sum, payout) => sum + payout.amount_paise, 0) / 100)]].map(([label, value]) => <section className="card" key={label}><span className="muted">{label}</span><strong>{value}</strong></section>)}</div>
            <div className="seller-information-grid">
              <section className="card"><h2>Identity & KYC</h2><Fields rows={[["Legal name", details?.legalName], ["PAN", details?.maskedPan], ["KYC status", seller.kyc_status === "approved" ? "KYC completed" : seller.kyc_status?.replaceAll("_", " ") ?? "Not submitted"], ["Review version", kyc?.version], ["Private proofs", kyc?.folderStatus === "synced" ? "Saved" : kyc ? "Sync pending" : "Not submitted"], ["Consent recorded", date(details?.consentAt)], ["Consent version", details?.consentVersion]]} />{kyc?.reviewNote && <div className="seller-review-note"><h3>Review note</h3><p>{kyc.reviewNote}</p></div>}</section>
              <section className="card"><h2>Bank & settlements</h2><Fields rows={[["Account holder", details?.accountHolder], ["Bank", details?.bankName], ["Account number", details?.maskedAccountNumber], ["IFSC", details?.ifsc], ["Payout setup", seller.ready ? "Ready for payouts" : seller.provider_status.replaceAll("_", " ")], ["Linked account", seller.account_id], ["Commission", data.policy ? `${data.policy.commissionBps / 100}%` : "Not configured"], ["Payout scheduling", data.policy?.enabled ? "Every 15 days" : "Paused"], ["Next common cycle", date(data.nextCycle)], ["Timezone", data.policy?.timezone], ["Payout hold", seller.hold_reason || (seller.financial_hold ? "Refund review" : "None")]]} /><p className="muted caption">Admin KYC approval and provider bank verification are tracked separately.</p></section>
            </div>
          </div>}
          {tab === "products" && <div className="seller-overview"><SellerProductSummary data={products} /><SellerProductGrid data={products} /></div>}
          {tab === "orders" && <section className="card list-card"><div className="list-toolbar"><h2>Seller orders</h2><span className="muted caption">{data.orders.length} orders</span></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Order</th><th>Product</th><th>Customer</th><th>Amount</th><th>Payment</th><th>Date</th></tr></thead><tbody>{data.orders.map(order => <tr key={order.id}><td>{order.id}</td><td>{order.product}</td><td>{order.customer}<small className="payment-order-id">{order.email}</small></td><td>{money(order.amount_paise / 100)}</td><td><span className={`status ${order.status.toLowerCase()}`}>{order.status}</span></td><td>{date(order.created_at)}</td></tr>)}</tbody></table></div>{!data.orders.length && <p className="ncustomer-empty">No orders for this seller yet.</p>}</section>}
          {tab === "earnings" && <section className="card list-card"><div className="list-toolbar"><h2>Earnings ledger</h2></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Order</th><th>Entry</th><th>Gross</th><th>Commission</th><th>Seller amount</th><th>Allocation</th></tr></thead><tbody>{data.ledger.map(entry => <tr key={entry.id}><td>{entry.order_id}</td><td>{entry.kind}</td><td>{money(entry.gross_paise / 100)}</td><td>{entry.commission_paise === null ? "Not configured" : money(entry.commission_paise / 100)}</td><td>{entry.net_paise === null ? "Held" : money(entry.net_paise / 100)}</td><td>{entry.payout_id ?? "Unallocated"}</td></tr>)}</tbody></table></div>{!data.ledger.length && <p className="ncustomer-empty">No confirmed seller earnings yet.</p>}</section>}
          {tab === "payouts" && <section className="card list-card"><div className="list-toolbar"><h2>Payout history</h2></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Cycle</th><th>Amount</th><th>Status</th><th>Transfer / settlement</th><th>Hold reason</th></tr></thead><tbody>{data.payouts.map(payout => <tr key={payout.id}><td>{date(payout.cycle_at)}</td><td>{money(payout.amount_paise / 100)}</td><td>{payout.state.replaceAll("_", " ")}</td><td>{payout.provider_id ?? "Awaiting provider"}<small className="payment-order-id">{payout.settlement_id ?? "Bank settlement pending"}</small></td><td>{payout.reason || "None"}</td></tr>)}</tbody></table></div>{!data.payouts.length && <p className="ncustomer-empty">No payout allocations yet.</p>}</section>}
          {tab === "documents" && <section className="card"><h2>Seller KYC documents</h2><p className="muted caption">Private proof downloads are recorded in the review history.</p><div className="seller-proof-list">{kyc?.documents.map(document => <a className="button" key={document.id} href={`/api/admin/seller-kyc/${kyc.id}/documents/${document.id}`}><Download size={16} />{kycDocumentLabels[document.kind]}<small>{Math.ceil(document.size / 1024)} KB</small></a>)}</div>{!kyc?.documents.length && <p className="ncustomer-empty">No identity or bank proofs submitted.</p>}</section>}
          {tab === "activity" && <section className="card"><h2>Recent seller activity</h2><ol className="payment-history seller-activity">{activity.map(event => <li key={event.id}><i /><div><strong>{event.title}</strong>{event.note && <p>{event.note}</p>}<small>{event.actor} · {date(event.at)}</small></div></li>)}</ol>{!activity.length && <p className="ncustomer-empty">No seller activity recorded yet.</p>}</section>}
        </div>
      </div>
    </div>
  </div>;
}

export default function SellerDetails({ sellerId, tab, onTabChange, onBack }: { sellerId: string; tab: SellerTab; onTabChange: (tab: SellerTab) => void; onBack: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null), [error, setError] = useState(""), [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setProfile(null); setError("");
    const id = encodeURIComponent(sellerId);
    Promise.all([commerceRequest<unknown>(`/api/admin/sellers/${id}`), commerceRequest<unknown>(`/api/admin/sellers/${id}/products`), commerceRequest<KycRecord | null>(`/api/admin/seller-kyc?ownerId=${id}`)]).then(([data, products, kyc]) => {
      if (!isSellerDetailsSnapshot(data) || !isSellerProductsSnapshot(products) || data.seller.id !== sellerId || products.seller.id !== sellerId || kyc && (kyc.email !== data.seller.email || !kyc.details || !Array.isArray(kyc.documents) || !Array.isArray(kyc.history))) throw new Error("Could not read this seller's details.");
      if (active) setProfile({ data, products, kyc });
    }).catch(error => { if (active) setError(error instanceof Error ? error.message : "Could not load seller details."); });
    return () => { active = false; };
  }, [sellerId, reload]);
  if (profile) return <SellerDetailsContent {...profile} tab={tab} onTabChange={onTabChange} onBack={onBack} onRefresh={() => setReload(value => value + 1)} />;
  return <div className="seller-details-page"><button type="button" className="button" onClick={onBack}><ArrowLeft size={16} />All Sellers</button>{error ? <div className="payment-error" role="alert"><span>{error}</span><button type="button" className="button" onClick={() => setReload(value => value + 1)}>Retry</button></div> : <p role="status">Loading seller details…</p>}</div>;
}
