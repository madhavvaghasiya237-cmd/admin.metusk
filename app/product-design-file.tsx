"use client";

import { useEffect, useState } from "react";
import { ArrowDownToLine, FileArchive } from "lucide-react";
import { adminDemoMode } from "../lib/admin-demo";
import { commerceRequest } from "../lib/commerce-client";
import { readDemoProductFile } from "../lib/product-files";

export default function ProductDesignFile({ productId }: { productId: string }) {
  const [file, setFile] = useState<{ name: string; size: number; url: string; status: string } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true, objectUrl = "";
    async function load() {
      if (adminDemoMode) {
        const saved = await readDemoProductFile(productId, "design");
        if (active && saved) { objectUrl = URL.createObjectURL(saved); setFile({ name: saved.name, size: saved.size, url: objectUrl, status: "Saved on this device" }); }
      } else {
        const result = await commerceRequest<{ files: { id: string; name: string; size: number; mime: string; scan_status: string }[] }>(`/api/admin/products/${encodeURIComponent(productId)}/uploads`);
        const saved = result.files.find(file => file.mime === "application/zip");
        if (active && saved && /^[\w-]+$/.test(saved.id)) setFile({ name: saved.name, size: saved.size, url: `/api/admin/uploads/${saved.id}`, status: saved.scan_status === "clean" ? "Scanned" : "Awaiting malware scan" });
      }
    }
    void load().catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Could not load the design file."); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [productId]);
  if (error) return <p className="bulk-error" role="alert">{error}</p>;
  return file ? <div className="product-file-record"><FileArchive size={22} aria-hidden="true" /><div><strong>{file.name}</strong><small>{(file.size / 1024 / 1024).toFixed(2)} MB · {file.status}</small></div><a className="button" href={file.url} download={file.name}><ArrowDownToLine size={16} aria-hidden="true" />Download</a></div>
    : <p className="muted caption">No design ZIP attached yet.</p>;
}
