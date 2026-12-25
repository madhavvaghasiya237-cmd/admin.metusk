"use client";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Ban, Copy, Package, RefreshCw, RotateCcw, Clock3 } from "lucide-react";
import type { CheckoutDetail } from "../lib/checkout-journey";
import type { DemoCheckoutDetail } from "../lib/workspace-demo";
import { adminDemoMode } from "../lib/admin-demo";
import { commerceRequest } from "../lib/commerce-client";
import { money } from "../lib/data";
import Modal from "./modal";

const date = (value: string | null | undefined) => value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "Not recorded";
const labels: Record<string,string> = { visit:"Visited website", cart_added:"Design added to cart", cart_removed:"Design removed from cart", checkout_started:"Entered checkout", checkout_contact:"Reached contact details", checkout_payment:"Reached prepaid payment", "checkout.created":"Order created", "checkout.started":"Checkout started", "checkout.abandoned":"Checkout became inactive", "checkout.suppressed":"Recovery suppressed", "checkout.resumed":"Recovery resumed", "checkout.recovered":"Payment confirmed" };
function duration(from: string | undefined, to: string) {
  if (!from) return "Not recorded";
  const minutes = Math.max(0,Math.floor((Date.parse(to)-Date.parse(from))/60000));
  return minutes >= 1440 ? `${Math.floor(minutes/1440)} days, ${Math.floor(minutes%1440/60)} hours` : minutes >= 60 ? `${Math.floor(minutes/60)} hours, ${minutes%60} minutes` : `${minutes} minutes`;
}
export default function UnfinishedCheckoutDetails({ id, csrfToken, onBack, onCustomer, onOrder, onProduct }: {
  id: string; csrfToken: string; onBack: () => void; onCustomer: (id:string) => void; onOrder: (id:string) => void; onProduct: (id:string) => void;
}) {
  const [data,setData]=useState<CheckoutDetail|DemoCheckoutDetail|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[reload,setReload]=useState(0),[confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){setLoading(true);try{
      const result=await commerceRequest<CheckoutDetail|DemoCheckoutDetail>(`/api/admin/unfinished-checkouts/${encodeURIComponent(id)}`,undefined,"GET",controller.signal);
      if(result.source!==(adminDemoMode?"demo":"database")||result.record?.id!==id||!Array.isArray(result.events))throw new Error("Invalid checkout details.");
      if(!controller.signal.aborted){setData(result);setError("");}
    }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Could not load checkout.");}finally{if(!controller.signal.aborted)setLoading(false);}}
    void load();const timer=setInterval(load,30000);return()=>{controller.abort();clearInterval(timer);};
  },[id,reload]);
  async function copy(value:string){try{await navigator.clipboard.writeText(value);setNotice("Copied to clipboard.");}catch{setNotice("Could not copy. Select and copy the text manually.");}}
  async function save(){if(!data)return;if(adminDemoMode){setError("Demo checkouts are read-only.");return;}setBusy(true);try{
    const response=await fetch(`/api/admin/unfinished-checkouts/${id}/suppression`,{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":csrfToken},body:JSON.stringify({suppressed:!data.record.suppressed})}),result=await response.json();
    if(!response.ok)throw new Error(result.error??"Could not update recovery.");setConfirm(false);setReload(n=>n+1);setNotice(data.record.suppressed?"Recovery resumed.":"Recovery suppressed.");
  }catch(e){setError(e instanceof Error?e.message:"Could not update recovery.");}finally{setBusy(false);}}
  if(!data)return <><button className="button" onClick={onBack}><ArrowLeft size={16}/>Back to unfinished checkouts</button><section className="card checkout-loading" role={error?"alert":"status"}><h1>{error?"Checkout unavailable":"Loading checkout…"}</h1>{error&&<><p>{error}</p><button className="button" onClick={()=>setReload(n=>n+1)}>Retry</button></>}</section></>;
  const r=data.record,visit=data.events.find(e=>e.kind==="visit"),lastVisit=data.events.filter(e=>e.kind==="visit").at(-1);
  const added=data.events.filter(e=>e.kind==="cart_added"&&e.productId===r.productId&&e.at<=r.createdAt).at(-1);
  const lastCheckout=data.events.filter(e=>e.kind.startsWith("checkout_")).at(-1);
  const cartRemoved=data.events.some(e=>e.kind==="cart_removed"&&e.productId===r.productId&&(!added||e.at>=added.at));
  const end=r.recoveredAt??data.asOf;
  const events=[...data.events.map(e=>({id:e.id,action:e.kind,at:e.at,product:e.product,source:e.source})),...r.timeline.filter(e=>e.action!=="checkout.created"&&!(e.action==="checkout.started"&&data.events.some(event=>event.kind==="checkout_started"))).map((e,i)=>({id:`audit-${i}`,action:e.action,at:e.createdAt,product:null,source:"system"}))].sort((a,b)=>b.at.localeCompare(a.at));
  return <>
    <div className="page-heading"><div><button className="text-button order-reference" onClick={onBack}><ArrowLeft size={15}/>Unfinished Checkouts</button><h1>{r.customer}’s checkout</h1><p>{r.id} · India time (IST)</p></div><div className="heading-actions"><button className="button" onClick={()=>setReload(n=>n+1)} disabled={loading}><RefreshCw size={16} className={loading?"product-save-spinner":""}/>Refresh</button><button className="button" onClick={()=>void copy(r.id)}><Copy size={16}/>Copy ID</button>{r.status!=="Recovered"&&<button className="button" disabled={!csrfToken} onClick={()=>{setError("");setConfirm(true);}}>{r.suppressed?<RotateCcw size={16}/>:<Ban size={16}/>}{r.suppressed?"Resume recovery":"Suppress recovery"}</button>}</div></div>
    {error&&<p role="alert" className="payment-range-error">{error}</p>}{notice&&<p role="status" className="payment-action-note">{notice}</p>}
    {data.events.some(e=>e.source==="preview")&&<p className="checkout-notice">Preview journey for testing · These timestamps illustrate the flow and are not real customer visits.</p>}
    <div className="checkout-journey-stats">{[
      ["Website arrival",date(visit?.at)], ["Added design to cart",date(added?.at)], ["Entered checkout",date(data.events.find(e=>e.kind==="checkout_started")?.at)], ["Time in cart",cartRemoved?"Design removed":r.status==="Recovered"?`Purchased after ${duration(added?.at,end)}`:duration(added?.at,end)],
    ].map(([label,value])=><section className="card checkout-journey-stat" key={label}><span>{label}</span><strong>{value}</strong></section>)}</div>
    <div className="checkout-detail-layout"><div className="checkout-detail-main">
      <section className="card checkout-detail-card"><header><h2>Design in checkout</h2><span className={`payment-badge ${r.status==="Recovered"?"paid":r.status==="Expired"?"failed":"pending"}`}>{r.status}</span></header><div className="checkout-design"><span className="checkout-design-icon"><Package size={28}/></span><div><button className="text-button order-reference semibold" onClick={()=>onProduct(r.productId)}>{r.product}<ArrowUpRight size={14}/></button><p>Digital design · Quantity 1</p><p>Added {date(added?.at)}</p></div><strong>{money(r.amountPaise/100)}</strong></div><dl className="checkout-facts"><div><dt>Current availability</dt><dd>{data.product?.status??"Unavailable"}</dd></div><div><dt>Price at checkout</dt><dd>{money(r.amountPaise/100)}</dd></div><div><dt>Current price</dt><dd>{data.product?money(data.product.pricePaise/100):"Unavailable"}</dd></div><div><dt>Cart status</dt><dd>{cartRemoved?"Removed from cart":r.status==="Recovered"?"Purchased":added?"Awaiting completion":"Cart activity not recorded"}</dd></div></dl></section>
      <section className="card checkout-detail-card"><header><h2>Customer journey</h2><Clock3 size={18}/></header><p className="muted caption">Recorded activity, newest first. Times are recorded by the server.</p><ol className="checkout-journey-timeline">{events.map(e=><li key={e.id}><i/><div><strong>{labels[e.action]??e.action}</strong>{e.product&&<p>{e.product}</p>}<time dateTime={e.at}>{date(e.at)}</time><small>{e.source==="preview"?"Preview activity":e.source==="storefront"?"Customer activity":"Workspace activity"}</small></div></li>)}</ol>{!visit&&<p className="checkout-notice">Website arrival and add-to-cart activity have not been recorded for this checkout. Sign-in time is shown separately.</p>}</section>
    </div><aside className="checkout-detail-side">
      <section className="card checkout-detail-card"><h2>Customer</h2><button className="text-button order-reference semibold" onClick={()=>onCustomer(r.customerId)}>{r.customer}<ArrowUpRight size={14}/></button><p>{r.email}</p><button className="text-button" onClick={()=>void copy(r.email)}>Copy email</button><dl className="checkout-facts"><div><dt>First visit in this cart session</dt><dd>{date(visit?.at)}</dd></div><div><dt>Latest recorded visit</dt><dd>{date(lastVisit?.at)}</dd></div><div><dt>Last sign-in</dt><dd>{date(data.customer?.lastLoginAt)}</dd></div><div><dt>Completed orders</dt><dd>{data.customer?.previousOrders??0}</dd></div><div><dt>Paid order value</dt><dd>{money((data.customer?.lifetimePaise??0)/100)}</dd></div></dl></section>
      <section className="card checkout-detail-card"><h2>Checkout progress</h2><dl className="checkout-facts"><div><dt>Last recorded step</dt><dd>{lastCheckout?labels[lastCheckout.kind]:"Order created"}</dd></div><div><dt>Last step at</dt><dd>{date(lastCheckout?.at??r.createdAt)}</dd></div><div><dt>Abandoned at</dt><dd>{date(r.abandonedAt)}</dd></div><div><dt>Time since abandonment</dt><dd>{duration(r.abandonedAt,end)}</dd></div><div><dt>Recovered at</dt><dd>{date(r.recoveredAt)}</dd></div><div><dt>Payment mode</dt><dd>Prepaid</dd></div></dl><button className="button" onClick={()=>onOrder(r.id)}>Open order<ArrowUpRight size={14}/></button></section>
      <section className="card checkout-detail-card"><h2>Recovery & cart retention</h2><p>{r.suppressed?"Recovery is suppressed for this checkout.":"No recovery message delivery is configured."}</p><dl className="checkout-facts"><div><dt>Messages sent</dt><dd>Not connected</dd></div><div><dt>Recovery link</dt><dd>Storefront connection required</dd></div><div><dt>Automatic cart removal</dt><dd>No retention policy configured</dd></div></dl></section>
    </aside></div>
    {confirm&&<Modal title={r.suppressed?"Resume recovery?":"Suppress recovery?"} onClose={()=>setConfirm(false)} preventClose={busy}><p>{r.suppressed?"Allow recovery for this checkout again.":"Exclude this checkout from future recovery messaging. Order and activity history remain saved."}</p>{error&&<p role="alert">{error}</p>}<div className="modal-actions"><button className="button" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</button><button className="button primary" disabled={busy||!csrfToken} onClick={()=>void save()}>{busy?"Saving…":"Confirm"}</button></div></Modal>}
  </>;
}
