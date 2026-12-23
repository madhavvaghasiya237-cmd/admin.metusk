"use client";

import type { Product } from "../lib/data";

export default function ProductStatus({ product, disabled = false, onToggle }: {
  product: Pick<Product, "name" | "status">;
  disabled?: boolean;
  onToggle: () => void;
}) {
  const published = product.status === "Published";
  return <div className={`product-status-toggle ${published ? "is-published" : ""}`}>
    <button type="button" role="switch" className={`switch ${published ? "on" : ""}`} aria-checked={published}
      aria-label={`Publish ${product.name}`} disabled={disabled} onClick={onToggle}><span /></button>
    <span>{product.status}</span>
  </div>;
}
