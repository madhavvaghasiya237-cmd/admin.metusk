"use client";

import { useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import Modal from "./modal";
import { commerceRequest } from "../lib/commerce-client";
import CrmIcon from "./crm-icon";
import { money } from "../lib/data";
import type { CustomerData, CustomerRow } from "../lib/customers";
import { createCustomerProfileState, customerProfileDemo, customerTabs, getCustomerBusiness, isCustomerProfileState } from "../lib/customer-profile";
import type { CustomerProfileState, CustomerTab } from "../lib/customer-profile";

const date = (value: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(value));
const titles = { overview: "Overview", documents: "Documents" };

function ProfileSidebar({ customer, hasDemo }: { customer: CustomerRow; hasDemo: boolean }) {
  const business = hasDemo ? getCustomerBusiness(customer.id) : null;
  return <aside className="card ncustomer-sidebar" aria-label="Customer information">
    <div className="ncustomer-person">{business ? <img src={`/team/${business.id}.jpg`} width="60" height="60" alt="" /> : <span className="avatar">{customer.name.split(" ").map(part => part[0]).slice(0, 2).join("")}</span>}<h1>{customer.name}</h1></div>
    <div className="ncustomer-information"><section><h2><CrmIcon name="contact" size={16} />Customer information</h2><dl>{[["Email", customer.email], ["Location", customer.country], ["Joined", date(customer.createdAt)]].map(([label, value]) => <div key={label}><dt>{label}:</dt><dd>{value}</dd></div>)}</dl></section></div>
  </aside>;
}

function ProfileTabs({ tab, onChange }: { tab: CustomerTab; onChange: (tab: CustomerTab) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState({ left: 0, width: 0 });
  useEffect(() => {
    const update = () => {
      const button = ref.current?.querySelector<HTMLButtonElement>(`[data-value="${tab}"]`);
      if (button) setIndicator({ left: button.offsetLeft, width: button.offsetWidth });
    };
    update();
    const observer = new ResizeObserver(update);
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [tab]);
  return <div ref={ref} className="ncustomer-tabs" role="tablist" aria-label="Customer details">{customerTabs.map((value, index) => <button key={value} id={`customer-tab-${value}`} type="button" role="tab" data-value={value} aria-selected={tab === value} aria-controls="customer-tab-panel" tabIndex={tab === value ? 0 : -1} onClick={() => onChange(value)} onKeyDown={(event) => {
    const next = event.key === "ArrowRight" ? (index + 1) % customerTabs.length : event.key === "ArrowLeft" ? (index + customerTabs.length - 1) % customerTabs.length : event.key === "Home" ? 0 : event.key === "End" ? customerTabs.length - 1 : -1;
    if (next >= 0) { event.preventDefault(); onChange(customerTabs[next]); ref.current?.querySelector<HTMLButtonElement>(`[data-value="${customerTabs[next]}"]`)?.focus(); }
  }}>{titles[value]}</button>)}<i className="ncustomer-tab-indicator" style={{ width: indicator.width, transform: `translateX(${indicator.left}px)` }} /></div>;
}

function Documents({ removed, onDelete, hasDemo }: { removed: string[]; onDelete: (id: string) => void; hasDemo: boolean }) {
  const [deleting, setDeleting] = useState<string | null>(null);
  return <div className="ncustomer-documents">{Object.entries(customerProfileDemo.documents).map(([group, documents]) => <section key={group}><h2>{group}</h2><div className="card">{(hasDemo ? documents : []).filter((doc) => !removed.includes(doc.id)).map((doc) => <div className="ncustomer-document" key={doc.id}><span className={`ncustomer-file-icon ${doc.type}`}><FileText size={26} /><small>{doc.type}</small></span><div><a href="/customer-sample.pdf" target="_blank" rel="noreferrer">{doc.name}</a><p>{doc.relativeTime}<span>•</span>{doc.size}</p></div><a className="ncustomer-icon-button" href="/customer-sample.pdf" download={doc.name.replace(/\.[^.]+$/, ".pdf")} title="Download demo document" aria-label={`Download ${doc.name}`}><CrmIcon name="download" size={18} /></a><button className="ncustomer-icon-button ncustomer-delete" title="Delete" aria-label={`Delete ${doc.name}`} onClick={() => setDeleting(doc.id)}><CrmIcon name="trash" size={18} /></button></div>)}{(!hasDemo || documents.every((doc) => removed.includes(doc.id))) && <p className="ncustomer-empty">No {group}.</p>}</div></section>)}{deleting && <Modal title="Delete document?" onClose={() => setDeleting(null)} className="ncustomer-dialog"><p>This removes the document from this demo customer.</p><div className="modal-actions"><button className="button" data-close-dialog>Cancel</button><button className="button ncustomer-danger" onClick={() => { onDelete(deleting); setDeleting(null); }}>Delete</button></div></Modal>}</div>;
}

export default function CustomerDetails({ customer, data, tab, onTabChange, onOrder }: { customer: CustomerRow; data: CustomerData; tab: CustomerTab; onTabChange: (tab: CustomerTab) => void; onOrder: (id: string) => void }) {
  const hasDemo = data.source === "demo" && !!getCustomerBusiness(customer.id);
  const [state, setState] = useState<CustomerProfileState>(() => hasDemo ? createCustomerProfileState(customer.id, new Date(data.asOf)) : { notes: [], deletedDocumentIds: [], dealStages: {}, renewalDate: null });
  const [loaded, setLoaded] = useState(false);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (tab !== "documents") return;
    if (data.source === "demo") {
      try {
        const saved = localStorage.getItem(`metusk-customer-profile-v1:${customer.id}`);
        if (saved) { const profile = JSON.parse(saved); if (!isCustomerProfileState(profile)) throw new Error("Saved customer data is invalid."); setState(profile); }
      } catch { setNotice("Saved customer data could not be loaded. Existing browser data has been preserved."); }
      setLoaded(true); return;
    }
    let active = true;
    commerceRequest<{state:CustomerProfileState;version:number}>(`/api/admin/customers/${customer.id}`).then(result => {
      if (!isCustomerProfileState(result.state) || !Number.isInteger(result.version)) throw new Error("Invalid customer profile response.");
      if (active) { setState(result.state); setVersion(result.version); setLoaded(true); }
    }).catch(error => { if (active) { setNotice(error instanceof Error ? error.message : "Could not load customer documents."); setLoaded(true); } });
    return () => { active = false; };
  }, [customer.id, data.source, tab]);
  async function removeDocument(id: string) {
    try {
      const next = { ...state, deletedDocumentIds: [...state.deletedDocumentIds, id] };
      if (data.source === "demo") {
        if (!isCustomerProfileState(next)) throw new Error("Invalid customer changes.");
        localStorage.setItem(`metusk-customer-profile-v1:${customer.id}`, JSON.stringify(next));
        setState(next); setNotice("Customer changes saved in your preview."); return;
      }
      if (!version) throw new Error("Reload the customer profile before saving.");
      const result = await commerceRequest<{state:CustomerProfileState;version:number}>(`/api/admin/customers/${customer.id}`, { state: next, version }, "PATCH");
      if (!isCustomerProfileState(result.state)) throw new Error("Invalid saved customer profile.");
      setState(result.state); setVersion(result.version); setNotice("Customer changes saved to the database.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save changes."); }
  }
  return <div className="ncustomer-layout"><ProfileSidebar customer={customer} hasDemo={hasDemo} /><div className="ncustomer-main"><ProfileTabs tab={tab} onChange={onTabChange} />{notice && <p className="ncustomer-notice" role="status">{notice}</p>}<div id="customer-tab-panel" role="tabpanel" aria-labelledby={`customer-tab-${tab}`} className="ncustomer-tab-panel" key={tab}>
    {tab === "overview" && <section className="card ncustomer-purchases"><h2>Purchase History</h2><div className="table-scroll"><table><thead><tr>{["Order ID", "Date", "Product", "Qty", "Amount", "Payment"].map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>{customer.orders.map((order) => <tr key={order.id}><td><button onClick={() => onOrder(order.id)}>{order.id}</button></td><td>{date(order.date)}</td><td>{order.product}</td><td>1</td><td>{money(order.amount)}</td><td>{order.status}</td></tr>)}</tbody></table>{!customer.orders.length && <p className="ncustomer-empty">No purchases yet.</p>}</div></section>}
    {tab === "documents" && (loaded ? <Documents removed={state.deletedDocumentIds} onDelete={id => { void removeDocument(id); }} hasDemo={hasDemo} /> : <p role="status">Loading customer documents…</p>)}
  </div></div></div>;
}
