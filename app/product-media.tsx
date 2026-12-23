"use client";

import { useEffect, useState } from "react";
import { Check, ImageIcon, Upload, X } from "lucide-react";
import { adminDemoMode } from "../lib/admin-demo";
import { commerceRequest } from "../lib/commerce-client";
import { productImageCountLimit, prepareProductImage, readDemoProductImages } from "../lib/product-files";
import { isProductImageMime, productImageAccept } from "../lib/product-image-format";

type Media = { name: string; url: string; pending?: boolean };

export default function ProductMedia({ productId, images, removedImageNames, disabled, preparing, onPreparingChange, onChange, onRemoveSaved, onError }: {
  productId?: string;
  images: File[];
  removedImageNames: string[];
  disabled: boolean;
  preparing: boolean;
  onPreparingChange: (preparing: boolean) => void;
  onChange: (images: File[]) => void;
  onRemoveSaved: (name: string) => void;
  onError: (message: string) => void;
}) {
  const [saved, setSaved] = useState<Media[]>([]);
  const [selected, setSelected] = useState<Media[]>([]);
  const [dragging, setDragging] = useState(false);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    const media = images.map(file => ({ name: file.name, url: URL.createObjectURL(file) }));
    setSelected(media);
    return () => media.forEach(image => URL.revokeObjectURL(image.url));
  }, [images]);
  useEffect(() => {
    if (!productId) return;
    let active = true;
    const urls: string[] = [];
    async function load() {
      let media: Media[];
      if (adminDemoMode) {
        const files = await readDemoProductImages(productId!);
        if (!active) return;
        media = files.map(file => { const url = URL.createObjectURL(file); urls.push(url); return { name: file.name, url }; });
      } else {
        const result = await commerceRequest<{ files: { id: string; name: string; mime: string; scan_status: string }[] }>(`/api/admin/products/${encodeURIComponent(productId!)}/uploads`);
        const names = new Set<string>();
        media = result.files.filter(file => {
          if (!/^[\w-]+$/.test(file.id) || !isProductImageMime(file.mime) || names.has(file.name.toLowerCase())) return false;
          names.add(file.name.toLowerCase()); return true;
        }).map(file => ({ name: file.name, url: file.scan_status === "clean" ? `/api/admin/uploads/${file.id}/preview` : "", pending: file.scan_status !== "clean" }));
      }
      if (active) setSaved(media);
    }
    void load().catch(cause => { if (active) setLoadError(cause instanceof Error ? cause.message : "Saved images could not be loaded."); });
    return () => { active = false; urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [productId]);

  async function choose(files: FileList | null) {
    if (!files?.length || disabled) return;
    onError("");
    const next = [...images, ...Array.from(files)];
    try {
      if (next.length > productImageCountLimit) throw new Error("Choose up to 10 new images at a time.");
      if (new Set(next.map(file => file.name.toLowerCase())).size !== next.length) throw new Error("Choose images with different filenames.");
      onPreparingChange(true);
      const prepared = [...images];
      for (const file of Array.from(files)) prepared.push(await prepareProductImage(file));
      if (new Set(prepared.map(file => file.name.toLowerCase())).size !== prepared.length) throw new Error("Choose images with different filenames after conversion.");
      onChange(prepared);
    } catch (cause) { onError(cause instanceof Error ? cause.message : "Choose valid images. AVIF is not allowed."); }
    finally { onPreparingChange(false); }
  }

  return <>
    <div className="product-media-content">
      <label className={`product-media-upload-tile ${dragging ? "dragging" : ""}`} onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); void choose(event.dataTransfer.files); }}>
        <Upload size={23} aria-hidden="true" /><strong>{preparing ? "Preparing images…" : "Add images"}</strong><span>Images · no AVIF<br />Up to 25 MB each</span>
        <input className="sr-only" type="file" accept={productImageAccept} multiple aria-label="Choose product preview images" disabled={disabled} onChange={event => { void choose(event.currentTarget.files); event.currentTarget.value = ""; }} />
      </label>
      {[...selected, ...saved.filter(image => !removedImageNames.includes(image.name) && !images.some(file => file.name.toLowerCase() === image.name.toLowerCase()))].map((image, index) => <div className="product-media-tile" key={`${index}:${image.name}`}>
        {image.url ? <img src={image.url} alt={image.name} loading="lazy" /> : <div className="product-media-pending"><ImageIcon size={28} aria-hidden="true" /><span>Awaiting scan</span></div>}
        {index === 0 && <span className="product-media-cover"><Check size={14} aria-hidden="true" />Thumbnail</span>}
        <button type="button" className="product-media-remove" disabled={disabled} aria-label={`Remove image ${image.name}`} title="Remove image" onClick={() => { if (index < selected.length) onChange(images.filter((_, imageIndex) => imageIndex !== index)); else onRemoveSaved(image.name); onError(""); }}><X size={14} aria-hidden="true" /></button>
      </div>)}
    </div>
    {loadError && <p className="bulk-error" role="alert">{loadError}</p>}
  </>;
}
