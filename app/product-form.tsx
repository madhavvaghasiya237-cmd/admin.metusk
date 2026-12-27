"use client";

import { useState } from "react";
import { ArrowLeft, Check, ChevronRight, FileArchive, ImageIcon, IndianRupee, Package, RefreshCw, ShieldCheck, Upload } from "lucide-react";
import { productCommissionPercent } from "../lib/catalog";
import type { CatalogProduct, CatalogSeller } from "../lib/catalog";
import { productZipMime } from "../lib/product-files";
import type { ProductFiles } from "../lib/product-files";
import ProductMedia from "./product-media";
import ProductDesignFile from "./product-design-file";
import ProductStatus from "./product-status";
import SeoFields from "./seo-fields";

export default function ProductForm({ product, categories, sellers = [], sellerError = "", ready, saving, error, onBack, onSave }: {
  product: CatalogProduct | null;
  categories: string[];
  sellers?: CatalogSeller[];
  sellerError?: string;
  ready: boolean;
  saving: boolean;
  error: string;
  onBack: () => void;
  onSave: (form: HTMLFormElement, files: ProductFiles) => Promise<void>;
}) {
  const [name, setName] = useState(product?.name ?? "");
  const [status, setStatus] = useState<"Draft" | "Published">(product?.status ?? "Draft");
  const [images, setImages] = useState<File[]>([]);
  const [removedImageNames, setRemovedImageNames] = useState<string[]>([]);
  const [mediaPreparing, setMediaPreparing] = useState(false);
  const [design, setDesign] = useState<File>();
  const [fileError, setFileError] = useState("");

  async function chooseDesign(file: File) {
    setFileError("");
    try {
      await productZipMime(file); setDesign(file);
    } catch (cause) { setFileError(cause instanceof Error ? cause.message : "This file could not be read."); }
  }

  return <div className="product-editor">
    <div className="page-heading">
      <div>
        <div className="breadcrumb">Products <ChevronRight size={13} />{product ? "Product details" : "Add product"}</div>
        <button type="button" className="back-button" disabled={saving || mediaPreparing} onClick={onBack}><ArrowLeft size={15} />Products</button>
        <h1>{product ? "Product Details" : "Add Product"}</h1>
        <p>{product ? "Keep your design, files and listing up to date." : "Bring your next design to the catalogue."}</p>
      </div>
      <div className="heading-actions"><button type="button" className="button" disabled={saving || mediaPreparing} onClick={onBack}>Cancel</button><button type="submit" form="product-editor-form" className="button primary" aria-busy={saving} disabled={!ready || !categories.length || saving || mediaPreparing || !!fileError}>{saving ? <RefreshCw size={16} className="product-save-spinner" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}{saving ? product ? "Updating product…" : "Creating product…" : product ? "Save changes" : "Create product"}</button></div>
    </div>
    {(error || fileError) && <p className="bulk-error" role="alert">{error || fileError}</p>}
    <form id="product-editor-form" className="product-form product-editor-form" aria-busy={saving} onSubmit={event => { event.preventDefault(); if (!saving && !mediaPreparing && !fileError) void onSave(event.currentTarget, { images, design, removedImageNames }); }}>
      <div className="product-form-top">
        <section className="card product-editor-card">
          <div className="product-section-heading"><h2><ImageIcon size={18} aria-hidden="true" />Media</h2><span className="caption">Shown in Product List</span></div>
          <ProductMedia productId={product?.id} images={images} removedImageNames={removedImageNames} disabled={saving || mediaPreparing} preparing={mediaPreparing} onPreparingChange={setMediaPreparing} onChange={setImages} onRemoveSaved={name => setRemovedImageNames(names => [...names, name])} onError={setFileError} />
          {!!removedImageNames.length && <p className="muted caption">Image removals will be applied when you save changes.</p>}
        </section>
        <section className="card product-editor-card">
          <div className="product-section-heading"><h2><FileArchive size={18} aria-hidden="true" />Import Design File</h2><span className="caption">Private ZIP archive</span></div>
          {product && <ProductDesignFile productId={product.id} />}
          <label className="product-design-upload"><FileArchive size={26} aria-hidden="true" /><strong>{design?.name ?? "Upload your product ZIP"}</strong><span className="muted caption">{design ? `${(design.size / 1024 / 1024).toFixed(2)} MB · Saves with the product` : "Include the design files and any instructions · up to 25 MB"}</span><span className="button"><Upload size={15} />{design ? "Replace ZIP file" : "Choose ZIP file"}</span><input className="sr-only" type="file" accept=".zip,application/zip" aria-label="Choose product ZIP file" disabled={saving} onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void chooseDesign(file); }} /></label>
          <p className="muted caption">Preview images are separate from the files your customer downloads.</p>
        </section>
      </div>
      <div className="product-form-main">
        <section className="card product-editor-card">
          <div className="product-section-heading"><h2><Package size={18} aria-hidden="true" />Design information</h2></div>
          <label>Design name <input name="name" value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Royal Floral Hotfix" required maxLength={100} disabled={saving} /></label>
          <label>Short description <textarea name="shortDescription" defaultValue={product?.details?.shortDescription} rows={2} maxLength={500} placeholder="A brief summary of this design" disabled={saving} /></label>
          <label>Description <textarea name="description" defaultValue={product?.details?.description} rows={5} maxLength={5000} placeholder="Describe the design, its style, intended use and what is included." disabled={saving} /></label>
          <div className="form-columns"><label>Design number <input name="designNumber" value={product?.details?.designNumber ?? ""} placeholder={product ? "Legacy design — no number assigned" : "Generated from seller account after saving"} readOnly aria-readonly="true" /></label><label>Design SKU <input name="sku" value={product?.details?.sku || product?.id || ""} placeholder="Generated from seller account after saving" readOnly aria-readonly="true" /></label></div>
          <p className="muted caption">New codes use the seller account ID and a unique design sequence. Saved codes stay with the design.</p>
        </section>

        <section className="card product-editor-card">
          <div className="product-section-heading"><h2>Design specifications</h2><span className="caption">Help buyers choose the right file</span></div>
          <div className="form-columns"><label>Included file formats <input name="fileFormats" defaultValue={product?.details?.fileFormats} placeholder="e.g. DST, EMB, PDF" maxLength={200} disabled={saving} /></label><label>Compatible software <input name="software" defaultValue={product?.details?.software} placeholder="e.g. Wilcom, CorelDRAW" maxLength={200} disabled={saving} /></label></div>
          <label>Design dimensions <input name="dimensions" defaultValue={product?.details?.dimensions} placeholder="e.g. 200 × 280 mm or 2400 × 3200 px" maxLength={100} disabled={saving} /></label>
          <div className="form-columns"><label>Style code <input name="styleCode" defaultValue={product?.details?.styleCode} maxLength={100} disabled={saving} /></label><label>Lead time <input name="leadTime" defaultValue={product?.details?.leadTime} placeholder="e.g. Instant download or 2 days" maxLength={100} disabled={saving} /></label></div>
          <label>Parent SKU <input name="parentSku" defaultValue={product?.details?.parentSku} placeholder="Optional — leave blank for a standalone design" maxLength={100} disabled={saving} /></label>
        </section>

        <section className="card product-editor-card"><div className="product-section-heading"><h2>SEO</h2><span className="caption">Search appearance</span></div><SeoFields name={name} seo={product?.seo} kind="products" disabled={saving} /><label>Keywords <textarea name="keywords" defaultValue={product?.details?.keywords} placeholder="Separate keywords with commas" rows={2} maxLength={1000} disabled={saving} /></label></section>
      </div>

      <aside className="product-form-side">
        <section className="card product-editor-card"><div className="product-section-heading"><h2>Seller account</h2></div><label>Design owner <select name="sellerId" defaultValue={product?.sellerId ?? ""} disabled={saving || !!product}><option value="">Platform / admin</option>{product?.sellerId && !sellers.some(seller => seller.id === product.sellerId) && <option value={product.sellerId}>{product.sellerId}</option>}{sellers.map(seller => <option key={seller.id} value={seller.id}>{seller.storeName} · {seller.id}</option>)}</select></label>{sellerError && <p className="bulk-error" role="alert">{sellerError}</p>}<p className="muted caption">Select the seller before creating the design. Platform designs use the PLATFORM prefix.</p></section>
        <section className="card product-editor-card"><div className="product-section-heading"><h2>Publishing</h2></div><p className="muted caption">Product status</p><div className="product-publishing-row"><ProductStatus product={{ name: name || "new product", status }} disabled={saving} onToggle={() => setStatus(value => value === "Published" ? "Draft" : "Published")} /><p className="muted caption">{status === "Published" ? "Ready in the catalogue after saving." : "Keep this design in Draft while you prepare it."}</p></div><input type="hidden" name="status" value={status} /></section>
        <section className="card product-editor-card"><div className="product-section-heading"><h2><IndianRupee size={18} aria-hidden="true" />Pricing</h2><span className="product-currency-label">INR</span></div><label>Selling price <span className="product-price-input"><span aria-hidden="true">₹</span><input name="price" type="number" inputMode="decimal" defaultValue={product?.price ?? ""} min="0" max="1000000" step="0.01" placeholder="0.00" required disabled={saving} aria-label="Selling price in Indian rupees" /></span></label><label>Margin price <span className="product-price-input"><span aria-hidden="true">₹</span><input name="marginPrice" type="number" inputMode="decimal" defaultValue={product?.details?.marginPrice ?? ""} min="0" max="1000000" step="0.01" placeholder="Optional" disabled={saving} aria-label="Margin price in Indian rupees" /></span></label><p className="muted caption">All prices are in Indian rupees (INR). Margin price is saved as entered.</p><label>Commission <input value={`${productCommissionPercent}%`} readOnly aria-label="Fixed commission" aria-readonly="true" /><span className="muted caption">Fixed platform commission.</span></label></section>
        <section className="card product-editor-card"><div className="product-section-heading"><h2>Category</h2></div><label>Design category <select name="category" defaultValue={product?.category ?? categories[0]} required disabled={!ready || saving}>{categories.map(category => <option key={category}>{category}</option>)}</select></label><p className="muted caption">{categories.length ? "Choose the category that best fits this design." : "Create a category in Products → All Categories before adding a design."}</p></section>
        <section className="card product-delivery-note"><ShieldCheck size={21} aria-hidden="true" /><div><strong>Digital delivery</strong><p className="muted caption">Live downloads use private storage, malware scanning and purchase/licence checks. Website publishing is connected separately.</p></div></section>
      </aside>
    </form>
  </div>;
}
