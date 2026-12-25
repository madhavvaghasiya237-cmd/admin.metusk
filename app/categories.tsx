"use client";

import { useEffect, useId, useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft, Check, ChevronRight, Eye, FolderOpen, ImageIcon, Layers3, Package, Plus, RefreshCw, Save, Search, Star, Trash2, Upload, X } from "lucide-react";
import type { Product } from "../lib/data";
import { categoryDetails, categoryImageDataLimit, categoryTree, seoSlug } from "../lib/catalog";
import type { CategorySeo } from "../lib/catalog";
import { productImageLimit, productImageType } from "../lib/product-image-format";
import SeoFields, { seoFromForm } from "./seo-fields";
import CategoryDescription from "./category-description";
import Modal from "./modal";

export default function Categories({ categories, products, seo, saving, onSave, onDelete, onRefresh, onProducts, creating = false, onAdd, onCancel }: {
  categories: string[]; products: Product[]; seo: CategorySeo; saving: boolean; creating?: boolean;
  onAdd: () => void; onCancel: () => void;
  onSave: (input: unknown, editing: boolean) => Promise<unknown>;
  onDelete: (name: string, version: number) => Promise<unknown>;
  onRefresh: () => void; onProducts: (category: string) => void;
}) {
  const tree = categoryTree(categories, seo);
  const [selected, setSelected] = useState<string | null>(tree[0]?.name ?? null), [query, setQuery] = useState("");
  const [dirty, setDirty] = useState(false), [pending, setPending] = useState<{ name: string | null; refresh?: boolean; products?: boolean; create?: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false), [confirmation, setConfirmation] = useState(""), [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const empty = categories.filter(name => !products.some(product => product.category === name)).length;
  const visible = tree.filter(row => row.name.toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(() => { setDirty(false); setPending(null); }, [creating]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function choose(name: string | null, refresh = false) {
    if (saving) return;
    if (dirty) { setPending({ name, refresh }); return; }
    setSelected(name); setError(""); setRevision(value => value + 1); if (refresh) onRefresh();
  }
  if (creating) return <CategoryCreate saving={saving} onDirty={() => setDirty(true)} onCancel={() => { setDirty(false); onCancel(); }} onSave={async input => {
    await onSave(input, false); setSelected(input.name); setQuery(""); setDirty(false); setRevision(value => value + 1); onCancel();
  }} />;
  const currentProducts = products.filter(product => product.category === selected);
  const childCount = categories.filter(name => seo[name]?.details?.parent === selected).length;
  const deleteReason = currentProducts.length ? "Move this category's products to another category before deleting." : childCount ? "Move its subcategories to another parent before deleting." : categories.length <= 1 ? "Keep at least one category in your catalogue." : "";
  return <div className="categories-page">
    <div className="page-heading">
      <div><div className="breadcrumb">Products <ChevronRight size={13} />All Categories</div><h1>All Categories</h1><p>Organize designs, build your category tree and manage search appearance.</p></div>
      <div className="category-heading-actions"><button type="button" className="button" aria-label="Refresh categories" disabled={saving} onClick={() => choose(selected, true)}><RefreshCw size={16} /></button><button type="button" className="button primary" disabled={saving} onClick={() => { if (dirty) setPending({ name: selected, create: true }); else onAdd(); }}><Plus size={16} />Add category</button></div>
    </div>
    <section className="product-summary-row" aria-label="Category overview">
      {[
        { label: "Total categories", value: categories.length, Icon: Layers3 },
        { label: "With products", value: categories.length - empty, Icon: Package },
        { label: "Empty categories", value: empty, Icon: FolderOpen },
      ].map(({ label, value, Icon }) => <div className="customer-summary-item" key={label}><div className="customer-summary-label"><Icon size={18} aria-hidden="true" /><span>{label}</span></div><strong className="category-summary-value">{value.toLocaleString("en-IN")}</strong></div>)}
    </section>
    <div className="category-workspace">
      <aside className="card category-tree-card">
        <div className="category-tree-heading"><h2><Layers3 size={18} />Category tree</h2><span className="caption muted">{categories.length} categories</span></div>
        <div className="category-tree-search search-field"><Search size={16} aria-hidden="true" /><input value={query} onChange={event => setQuery(event.target.value)} aria-label="Search categories" placeholder="Search categories…" /></div>
        <nav aria-label="Category tree" className="category-tree-list">{visible.map(({ name, depth }) => {
          const details = categoryDetails(seo[name]?.details), total = products.filter(product => product.category === name).length;
          return <button type="button" key={name} className={`category-tree-item ${selected === name ? "selected" : ""}`} aria-current={selected === name ? "page" : undefined} disabled={saving} onClick={() => { if (name !== selected) choose(name); }} style={{ paddingLeft: 12 + Math.min(depth, 6) * 16 }}>
            {details.image ? <img src={details.image} alt="" /> : <span className="category-tree-folder"><FolderOpen size={17} /></span>}
            <span className="category-tree-item-text"><strong>{name}</strong><small>{total} {total === 1 ? "product" : "products"}{depth ? ` · Level ${depth + 1}` : ""}</small></span>
            {details.featured && <Star size={13} className="category-featured-icon" aria-label="Featured" />}
            <span className={`category-status-dot ${details.active ? "active" : ""}`} title={details.active ? "Active" : "Inactive"} aria-label={details.active ? "Active" : "Inactive"} />
          </button>;
        })}</nav>
        {!visible.length && <div className="category-tree-empty"><Search size={23} /><p>No categories found.</p><button type="button" className="text-button" onClick={() => setQuery("")}>Clear search</button></div>}
        <div className="category-tree-legend"><span><i className="category-status-dot active" />Active</span><span><i className="category-status-dot" />Inactive</span><span><Star size={12} />Featured</span></div>
      </aside>
      <CategoryEditor key={`${selected}:${selected ? seo[selected]?.version : "new"}:${revision}`} selected={selected} categories={categories} seo={seo} products={currentProducts} saving={saving} onDirty={() => setDirty(true)} onSave={async input => { await onSave(input, selected !== null); setDirty(false); setSelected(String((input as { name: string }).name).trim()); setRevision(value => value + 1); }} onProducts={() => { if (dirty) setPending({ name: selected, products: true }); else if (selected) onProducts(selected); }} onDelete={() => { setError(""); setConfirmation(""); setDeleting(true); }} deleteReason={deleteReason} />
    </div>
    {pending && <Modal title="Unsaved category changes" onClose={() => setPending(null)}><p>You have unsaved changes. Save this category or discard them before continuing.</p><div className="modal-actions"><button className="button" type="button" onClick={() => setPending(null)}>Keep editing</button><button className="button danger" type="button" onClick={() => { setDirty(false); setSelected(pending.name); setRevision(value => value + 1); if (pending.refresh) onRefresh(); if (pending.create) onAdd(); if (pending.products && pending.name) onProducts(pending.name); setPending(null); }}>Discard changes</button></div></Modal>}
    {deleting && selected && <Modal title="Delete category" onClose={() => setDeleting(false)} preventClose={saving}><p>Delete <strong>{selected}</strong>? This permanently removes this category and its saved settings.</p><div className="customer-create-form"><label>Type the category name to confirm<input value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={saving} autoComplete="off" /></label>{error && <p role="alert" className="bulk-error">{error}</p>}<div className="modal-actions"><button type="button" className="button" disabled={saving} onClick={() => setDeleting(false)}>Cancel</button><button type="button" className="button danger" disabled={saving || confirmation !== selected || !!deleteReason} onClick={async () => { try { await onDelete(selected, seo[selected].version); setDeleting(false); setDirty(false); setSelected(tree.find(row => row.name !== selected)?.name ?? null); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete this category."); } }}>{saving ? "Deleting…" : "Delete category"}</button></div></div></Modal>}
  </div>;
}

function CategoryEditor({ selected, categories, seo, products, saving, onDirty, onSave, onProducts, onDelete, deleteReason }: {
  selected: string | null; categories: string[]; seo: CategorySeo; products: Product[]; saving: boolean;
  onDirty: () => void; onSave: (input: unknown) => Promise<void>; onProducts: () => void; onDelete: () => void; deleteReason: string;
}) {
  const entry = selected ? seo[selected] : undefined, initial = categoryDetails(entry?.details);
  const [name, setName] = useState(selected ?? ""), [image, setImage] = useState(initial.image);
  const [flags, setFlags] = useState({ active: initial.active, featured: initial.featured, megaMenu: initial.megaMenu });
  const [error, setError] = useState(""), [preparing, setPreparing] = useState(false);
  const id = useId(), disabled = saving || preparing;
  const descendants = new Set<string>();
  for (const category of categories) {
    let parent = seo[category]?.details?.parent;
    while (parent) { if (parent === selected) { descendants.add(category); break; } parent = seo[parent]?.details?.parent; }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (disabled) return;
    const form = new FormData(event.currentTarget);
    try {
      setError("");
      const details = categoryDetails({ ...flags, image, parent: form.get("parent"), rank: Number(form.get("rank")), link: form.get("link"), description: form.get("description"), keywords: form.get("keywords") });
      await onSave({ name: name.trim(), seo: seoFromForm(form), details, ...(selected ? { previousName: selected, version: entry?.version } : {}) });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this category. Try again."); }
  }
  return <form id={id} className="product-form product-editor-form category-editor-form" onSubmit={submit} onChange={onDirty} aria-busy={disabled}>
    <div className="card category-editor-heading"><div><span className="caption muted">{selected ? "CATEGORY DETAILS" : "NEW CATEGORY"}</span><h2>{selected ?? "Add category"}</h2><span className="caption muted">{selected ? `${products.filter(product => product.status === "Published").length} published · ${products.filter(product => product.status === "Draft").length} drafts` : "Create a place for your designs."}</span></div><div className="category-heading-actions">{selected && <button type="button" className="button" disabled={disabled} onClick={onProducts}><Eye size={15} />View products</button>}<button type="submit" className="button primary" disabled={disabled}><Save size={15} />{saving ? "Saving…" : preparing ? "Preparing image…" : selected ? "Save changes" : "Create category"}</button></div></div>
    {error && <p className="bulk-error category-editor-alert" role="alert">{error}</p>}
    <div className="product-form-main">
      <section className="card product-editor-card"><div className="product-section-heading"><h2><FolderOpen size={18} />Category information</h2></div>
        <label>Category name<input name="categoryName" value={name} onChange={event => setName(event.target.value)} maxLength={80} required disabled={disabled} placeholder="e.g. Digital prints" /></label>
        <CategoryImage image={image} alt={entry?.imageAlt || name || "Category preview"} disabled={disabled} preparing={preparing} onPreparing={value => { setPreparing(value); if (value) onDirty(); }} onImage={value => { setImage(value); onDirty(); }} onError={setError} />
        <label>Link<input name="link" defaultValue={initial.link} maxLength={2000} disabled={disabled} placeholder="/collections/digital-prints or https://…" /></label><p className="seo-hint">Optional destination for this category.</p>
        <label>Rank<input name="rank" type="number" defaultValue={initial.rank} min="0" max="999999" step="1" required disabled={disabled} /></label><p className="seo-hint">Lower numbers appear first among categories with the same parent.</p>
      </section>
      <section className="card product-editor-card"><div className="product-section-heading"><h2>Description</h2></div><CategoryDescription initial={initial.description} disabled={disabled} onChange={onDirty} /></section>
    </div>
    <aside className="product-form-side">
      <section className="card product-editor-card"><div className="product-section-heading"><h2>Visibility</h2></div><div className="category-switches">{([
        ["active", "Active", "Make this category available in the catalogue."], ["featured", "Featured", "Highlight this category in featured selections."], ["megaMenu", "Megamenu", "Include this category in the main navigation."],
      ] as const).map(([key, label, hint]) => <div className="category-switch-row" key={key}><div><strong>{label}</strong><p>{hint}</p></div><button type="button" role="switch" aria-checked={flags[key]} aria-label={label} className={`switch ${flags[key] ? "on" : ""} category-switch-${key}`} disabled={disabled} onClick={() => { setFlags(current => ({ ...current, [key]: !current[key] })); onDirty(); }}><span /></button><span className="category-switch-label">{flags[key] ? "Enabled" : "Disabled"}</span></div>)}</div></section>
      <section className="card product-editor-card"><div className="product-section-heading"><h2>Parent category</h2></div><label>Choose parent<select name="parent" defaultValue={initial.parent} disabled={disabled}><option value="">None — top-level category</option>{categoryTree(categories, seo).filter(row => row.name !== selected && !descendants.has(row.name)).map(row => <option key={row.name} value={row.name}>{"— ".repeat(Math.min(row.depth, 6))}{row.name}</option>)}</select></label><p className="seo-hint">Nest related categories under one parent.</p></section>
      <section className="card product-editor-card category-seo-card"><div className="product-section-heading"><h2>SEO</h2><span className="caption">Search appearance</span></div><SeoFields name={name} seo={entry} kind="categories" disabled={disabled} /><label className="category-seo-keywords">Meta keywords<textarea name="keywords" defaultValue={initial.keywords} rows={1} maxLength={1000} disabled={disabled} placeholder="Separate keywords with commas" /></label></section>
      {selected && <section className="card product-editor-card category-delete-card"><h2>Delete category</h2><p className="seo-hint">{deleteReason || "Permanently remove this empty category and its settings."}</p><button type="button" className="button danger" disabled={disabled || !!deleteReason} onClick={onDelete}><Trash2 size={15} />Delete category</button></section>}
    </aside>
    <div className="category-form-footer"><span className="muted caption"><Check size={14} />Changes apply after saving.</span><button type="submit" className="button primary" disabled={disabled}><Save size={15} />{saving ? "Saving…" : selected ? "Save changes" : "Create category"}</button></div>
  </form>;
}

function CategoryImage({ image, alt, disabled, preparing, onPreparing, onImage, onError }: {
  image: string; alt: string; disabled: boolean; preparing: boolean;
  onPreparing: (value: boolean) => void; onImage: (value: string) => void; onError: (message: string) => void;
}) {
  const [dragging, setDragging] = useState(false);
  async function chooseImage(file?: File) {
    if (!file || disabled) return;
    onError(""); onPreparing(true);
    try {
      if (file.size > productImageLimit) throw new Error("Choose an image up to 25 MB.");
      const type = productImageType(new Uint8Array(await file.arrayBuffer()), file.name, file.type);
      if (!["image/png", "image/jpeg", "image/webp"].includes(type ?? "")) throw new Error("Choose a PNG, JPG or WebP image.");
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d"); if (!context) throw new Error("Image preview is unavailable. Try again.");
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL("image/webp", .82);
        if (data.length > categoryImageDataLimit) throw new Error("Choose a smaller image for this category.");
        categoryDetails({ image: data }); onImage(data);
      } finally { bitmap.close(); }
    } catch (cause) { onError(cause instanceof Error ? cause.message : "Could not read this image. Choose another file."); }
    finally { onPreparing(false); }
  }
  return <>
        <div className="category-field-label">Category image</div><div className="category-image-row">
          {image ? <div className="product-media-tile category-image-preview"><img src={image} alt={alt} /><button type="button" className="product-media-remove" aria-label="Remove category image" disabled={disabled} onClick={() => onImage("")}><X size={14} /></button></div> : <div className="category-image-placeholder"><ImageIcon size={30} /><span>No image yet</span></div>}
          <label className={`category-image-upload ${dragging ? "dragging" : ""}`} onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); void chooseImage(event.dataTransfer.files[0]); }}><Upload size={21} /><strong>{preparing ? "Preparing…" : image ? "Replace image" : "Upload image"}</strong><span>Click or drag an image here</span><input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" aria-label="Choose category image" disabled={disabled} onChange={event => { void chooseImage(event.target.files?.[0]); event.target.value = ""; }} /></label>
        </div><p className="seo-hint">PNG, JPG or WebP, up to 25 MB. Square images work best.</p>
  </>;
}

function CategoryCreate({ saving, onDirty, onSave, onCancel }: {
  saving: boolean; onDirty: () => void; onSave: (input: { name: string; seo: { slug: string }; details: ReturnType<typeof categoryDetails> }) => Promise<void>; onCancel: () => void;
}) {
  const [name, setName] = useState(""), [image, setImage] = useState(""), [preparing, setPreparing] = useState(false), [error, setError] = useState("");
  const id = useId(), disabled = saving || preparing;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (disabled) return;
    const form = new FormData(event.currentTarget);
    try {
      setError("");
      await onSave({ name: name.trim(), seo: { slug: String(form.get("seoSlug") ?? "").trim() }, details: categoryDetails({ image, link: form.get("link"), rank: Number(form.get("rank")) }) });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create this category. Try again."); }
  }
  return <div className="category-create-page">
    <div className="page-heading">
      <div><div className="breadcrumb">Products <ChevronRight size={13} /><button type="button" className="text-button" onClick={onCancel} disabled={disabled}>All Categories</button><ChevronRight size={13} />Add category</div><h1>Add category</h1><p>Create a category to organize your designs.</p></div>
      <div className="category-heading-actions"><button type="button" className="button" onClick={onCancel} disabled={disabled}><ArrowLeft size={16} />All Categories</button><button type="button" className="button" onClick={onCancel} disabled={disabled}>Cancel</button><button type="submit" form={id} className="button primary" disabled={disabled}><Save size={16} />{saving ? "Saving…" : preparing ? "Preparing image…" : "Save category"}</button></div>
    </div>
    <form id={id} className="product-form product-editor-form category-create-form" onSubmit={submit} onChange={onDirty} aria-busy={disabled}>
      <section className="card product-editor-card">
        {error && <p className="bulk-error" role="alert">{error}</p>}
        <label>Category name<input name="categoryName" value={name} onChange={event => setName(event.target.value)} maxLength={80} placeholder="e.g. Digital prints" required autoFocus disabled={disabled} /></label>
        <div className="category-create-layout">
          <div className="category-create-media"><CategoryImage image={image} alt={name || "Category preview"} disabled={disabled} preparing={preparing} onPreparing={value => { setPreparing(value); if (value) onDirty(); }} onImage={value => { setImage(value); onDirty(); }} onError={setError} /></div>
          <div className="category-create-fields">
            <div><label>Slug<input name="seoSlug" placeholder={name ? seoSlug(name) : "e.g. digital-prints"} maxLength={120} autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={disabled} aria-describedby={`${id}-slug-hint`} /></label><p className="seo-hint" id={`${id}-slug-hint`}>Leave blank to generate from the category name.</p></div>
            <label>Link<input name="link" maxLength={2000} placeholder="/collections/digital-prints or https://…" disabled={disabled} /></label>
            <label>Rank<input name="rank" type="number" defaultValue={0} min="0" max="999999" step="1" required disabled={disabled} /></label>
          </div>
        </div>
      </section>
    </form>
  </div>;
}
