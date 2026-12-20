"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight, ImageIcon, Package, RefreshCw, ShieldCheck, ShoppingBag } from "lucide-react";
import { commerceRequest } from "../lib/commerce-client";
import { money } from "../lib/data";
import { isSellerProductsSnapshot } from "../lib/seller-products";
import type { SellerProductsSnapshot } from "../lib/seller-products";

const date = (value: string) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function ProductPreview({ product, demo }: { product: SellerProductsSnapshot["products"][number]; demo: boolean }) {
  // shortcut: demo designs share category artwork; replace it with each design's scanned upload when available.
  const [failed, setFailed] = useState(false);
  return <div className="seller-product-preview">
    {product.imageUrl && !failed ? <img src={product.imageUrl} alt={product.name} loading="lazy" onError={() => setFailed(true)} /> : demo ? <>
      <div className={`seller-design-swatch ${product.category.toLowerCase()}`} role="img" aria-label={`${product.name} demo design preview`} />
      <span className="seller-demo-preview-label">Demo preview</span>
    </> : <div className="seller-preview-empty"><ImageIcon size={32} aria-hidden="true" /><span>No preview image</span></div>}
  </div>;
}

export function SellerProductSummary({ data }: { data: SellerProductsSnapshot }) {
  return <div className="payment-stats" aria-label="Seller design and sales summary">{[
    { label: "Uploaded designs", value: data.products.length, Icon: Package, color: "blue" },
    { label: "Published designs", value: data.products.filter(product => product.status === "Published").length, Icon: ShieldCheck, color: "green" },
    { label: "Total sales", value: data.products.reduce((total, product) => total + product.sales, 0), Icon: ShoppingBag, color: "purple" },
    { label: "Designs with sales", value: data.products.filter(product => product.sales > 0).length, Icon: ImageIcon, color: "amber" },
  ].map(({ label, value, Icon, color }) => <section className="card payment-stat" key={label}><div><span className={`payment-stat-icon ${color}`}><Icon size={19} /></span><span>{label}</span></div><strong>{value.toLocaleString("en-IN")}</strong></section>)}</div>;
}

export function SellerProductGrid({ data }: { data: SellerProductsSnapshot }) {
  if (!data.products.length) return <div className="card empty-state"><Package size={32} /><h2>No uploaded designs yet</h2><p>This seller has no products in the catalogue.</p></div>;
  return <div className="seller-product-grid">{data.products.map(product => <article className="card seller-product-card" key={product.id}>
    <ProductPreview key={`${product.id}:${product.imageUrl}`} product={product} demo={data.seller.demo} />
    <div className="seller-product-card-body">
      <div className="seller-product-card-category"><span>{product.category}</span><span className={`status ${product.status.toLowerCase()}`}><i />{product.status}</span></div>
      <h2>{product.name}</h2>
      {product.description && <p className="muted seller-product-description">{product.description}</p>}
      <dl className="seller-product-numbers"><div><dt>Current price</dt><dd>{money(product.price)}</dd></div><div><dt>Sold</dt><dd>{product.sales.toLocaleString("en-IN")}</dd></div></dl>
      <div className="seller-product-meta"><span>Uploaded {date(product.createdAt)}</span><small>{product.id}</small></div>
    </div>
  </article>)}</div>;
}

export function SellerProductsContent({ data, onBack, onRefresh }: { data: SellerProductsSnapshot; onBack: () => void; onRefresh: () => void }) {
  const { seller } = data;
  return <div className="seller-products-page">
    <div className="page-heading"><div><div className="breadcrumb">Sellers <ChevronRight size={13} />All Sellers <ChevronRight size={13} />Products</div><h1>Seller products</h1><p>Design previews, current prices and sales for this seller.</p></div><div className="heading-actions"><button type="button" className="button" onClick={onBack}><ArrowLeft size={16} />All Sellers</button><button type="button" className="button" onClick={onRefresh}><RefreshCw size={16} />Refresh</button></div></div>
    <section className="card seller-products-profile"><span className="seller-profile-avatar" aria-hidden="true">{seller.name.split(" ").map(part => part[0]).slice(0, 2).join("")}</span><div><h2>{seller.storeName}</h2><p>{seller.name} · {seller.email}</p><span className={`kyc-badge ${seller.kycStatus ?? "submitted"}`}>{seller.kycStatus === "approved" ? "KYC completed" : seller.kycStatus?.replaceAll("_", " ") ?? "KYC not submitted"}</span></div><a className="button" href={`#sellers/${seller.id}/overview`}>Seller details<ChevronRight size={16} /></a></section>
    <SellerProductSummary data={data} />
    <div className="seller-products-heading"><h2>Uploaded designs</h2><span className="muted caption">{data.products.length} designs · Prices in INR</span></div>
    <SellerProductGrid data={data} />
  </div>;
}

export default function SellerProducts({ sellerId, onBack }: { sellerId: string; onBack: () => void }) {
  const [data, setData] = useState<SellerProductsSnapshot | null>(null), [error, setError] = useState(""), [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setData(null); setError("");
    commerceRequest<unknown>(`/api/admin/sellers/${encodeURIComponent(sellerId)}/products`).then(result => {
      if (!isSellerProductsSnapshot(result) || result.seller.id !== sellerId) throw new Error("Could not read this seller's products.");
      if (active) setData(result);
    }).catch(error => { if (active) setError(error instanceof Error ? error.message : "Could not load seller products."); });
    return () => { active = false; };
  }, [sellerId, reload]);
  if (data) return <SellerProductsContent data={data} onBack={onBack} onRefresh={() => setReload(value => value + 1)} />;
  return <div className="seller-products-page"><button type="button" className="button" onClick={onBack}><ArrowLeft size={16} />All Sellers</button>{error ? <div className="payment-error" role="alert"><span>{error}</span><button type="button" className="button" onClick={() => setReload(value => value + 1)}>Retry</button></div> : <p role="status">Loading seller products…</p>}</div>;
}
