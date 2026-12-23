"use client";

import { useEffect, useState } from "react";
import { ImageIcon } from "lucide-react";
import { adminDemoMode } from "../lib/admin-demo";
import { readDemoProductFile } from "../lib/product-files";
import { commerceRequest } from "../lib/commerce-client";
import type { CatalogProduct } from "../lib/catalog";
import { isProductImageMime } from "../lib/product-image-format";

type UploadRecord = { id: string; mime: string; scan_status: string };

export default function ProductImage({ product }: {
  product: CatalogProduct;
}) {
  const [source, setSource] = useState("");
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true, objectUrl = "";
    setSource(""); setFailed(false); setError("");
    async function load() {
      if (adminDemoMode) {
        const image = await readDemoProductFile(product.id, "image");
        if (active && image) { objectUrl = URL.createObjectURL(image); setSource(objectUrl); }
      } else {
        const result = await commerceRequest<{ files: UploadRecord[] }>(`/api/admin/products/${encodeURIComponent(product.id)}/uploads`);
        const image = result.files.find(file => file.scan_status === "clean" && isProductImageMime(file.mime));
        if (active && image && /^[\w-]+$/.test(image.id)) setSource(`/api/admin/uploads/${image.id}/preview`);
      }
    }
    void load().catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Could not load the product image."); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [product.id]);

  return <div className="product-image">
    <div className="product-image-frame">
      {source && !failed ? <img src={source} alt={product.seo?.imageAlt || product.name} loading="lazy" onError={() => setFailed(true)} /> : <div className="product-image-empty">
        <ImageIcon size={21} aria-hidden="true" />
        <span className="sr-only">{failed || error ? "Image unavailable" : "No preview image"}</span>
      </div>}
    </div>
  </div>;
}
