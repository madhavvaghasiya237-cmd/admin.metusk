"use client";

import { useState } from "react";
import { ChevronRight, Eye, FolderOpen, Globe, Layers3, Package, Plus, Search } from "lucide-react";
import type { Product } from "../lib/data";
import type { CategorySeo } from "../lib/catalog";

export default function Categories({ categories, products, seo, saving, onAdd, onSeo, onProducts }: {
  categories: string[];
  products: Product[];
  seo: CategorySeo;
  saving: boolean;
  onAdd: () => void;
  onSeo: (category: string) => void;
  onProducts: (category: string) => void;
}) {
  const [query, setQuery] = useState("");
  const rows = categories.map(name => {
    const items = products.filter(product => product.category === name);
    return { name, total: items.length, published: items.filter(product => product.status === "Published").length, drafts: items.filter(product => product.status === "Draft").length };
  });
  const visible = rows.filter(row => row.name.toLowerCase().includes(query.trim().toLowerCase()));
  const empty = rows.filter(row => !row.total).length;
  return <div className="categories-page">
    <div className="page-heading">
      <div><div className="breadcrumb">Products <ChevronRight size={13} />All Categories</div><h1>All Categories</h1><p>Organize your designs and manage category SEO.</p></div>
      <button type="button" className="button primary" disabled={saving} onClick={onAdd}><Plus size={16} />Add category</button>
    </div>
    <section className="product-summary-row" aria-label="Category overview">
      {[
        { label: "Total categories", value: categories.length, Icon: Layers3 },
        { label: "With products", value: categories.length - empty, Icon: Package },
        { label: "Empty categories", value: empty, Icon: FolderOpen },
      ].map(({ label, value, Icon }) => <div className="customer-summary-item" key={label}><div className="customer-summary-label"><Icon size={18} aria-hidden="true" /><span>{label}</span></div><strong className="category-summary-value">{value.toLocaleString("en-IN")}</strong></div>)}
    </section>
    <section className="card list-card">
      <div className="list-toolbar"><h2>Categories <span className="muted caption">({visible.length})</span></h2><div className="search-field"><Search size={17} aria-hidden="true" /><input value={query} onChange={event => setQuery(event.target.value)} aria-label="Search categories" placeholder="Search categories…" /></div></div>
      <div className="table-scroll"><table className="data-table category-list-table">
        <thead><tr>{["Category", "Total products", "Published", "Drafts", "Action"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{visible.map(row => <tr key={row.name}>
          <td><div className="category-list-name"><span className="category-list-icon"><FolderOpen size={19} aria-hidden="true" /></span><div><button type="button" className="text-button semibold" onClick={() => onProducts(row.name)}>{row.name}</button><small>{seo[row.name]?.slug ? `/${seo[row.name].slug}` : "No SEO slug saved"}</small></div></div></td>
          <td className="semibold">{row.total}</td><td>{row.published}</td><td>{row.drafts}</td>
          <td><div className="product-row-actions"><button type="button" className="subtle-button" aria-label={`View products in ${row.name}`} onClick={() => onProducts(row.name)}><Eye size={16} aria-hidden="true" />View products</button><button type="button" className="subtle-button" disabled={saving} aria-label={`Edit SEO for ${row.name}`} onClick={() => onSeo(row.name)}><Globe size={16} aria-hidden="true" />SEO</button></div></td>
        </tr>)}</tbody>
      </table></div>
      {!visible.length && <div className="empty-state"><Search size={28} /><h3>No categories found</h3><p>{query ? "Try another category name." : "Add a category to organize your designs."}</p>{query && <button type="button" className="button" onClick={() => setQuery("")}>Clear search</button>}</div>}
    </section>
  </div>;
}
