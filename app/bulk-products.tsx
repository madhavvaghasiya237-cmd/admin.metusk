"use client";
import { adminDemoMode } from "../lib/admin-demo";
import { useRef, useState } from "react";
import { ArrowDownToLine, ArrowLeft, Check, CircleAlert, FileArchive, FileSpreadsheet, Info, RefreshCw, Upload } from "lucide-react";
import { money, toCsv } from "../lib/data";
import type { Product } from "../lib/data";
import type { CatalogProduct, CatalogSeller } from "../lib/catalog";
import { completeProductImport, createProductCsvTemplate, previewProductImport, productCsvHeaders, productImportByteLimit, productImportRowLimit } from "../lib/product-import";
import type { ProductImportProgress, ProductImportRow } from "../lib/product-import";
import { addProductImportFiles, matchProductImportFiles, prepareProductImage, saveProductFiles, validateProductFiles } from "../lib/product-files";
import type { ProductFiles } from "../lib/product-files";
import { productImageAccept } from "../lib/product-image-format";
import Modal from "./modal";

export default function BulkProducts({ products, categories, sellers = [], sellerError = "", onBack, onImport, onPublish }: {
  products: Product[];
  categories: string[];
  sellers?: CatalogSeller[];
  sellerError?: string;
  onBack: () => void;
  onImport: (rows: ProductImportRow[]) => Promise<CatalogProduct[]>;
  onPublish: (product: CatalogProduct) => Promise<void>;
}) {
  const [step, setStep] = useState(0), [rows, setRows] = useState<ProductImportRow[]>([]);
  const [fileName, setFileName] = useState(""), [error, setError] = useState("");
  const [reading, setReading] = useState(false), [dragging, setDragging] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [confirm, setConfirm] = useState(false), [saving, setSaving] = useState(false), [imported, setImported] = useState(0);
  const [sellerId, setSellerId] = useState("");
  const [assets, setAssets] = useState<File[]>([]), [assetErrors, setAssetErrors] = useState<Record<number, string[]>>({});
  const fileInput = useRef<HTMLInputElement>(null), assetInput = useRef<HTMLInputElement>(null), folderInput = useRef<HTMLInputElement>(null);
  const readingFile = useRef(false), importing = useRef(false), heading = useRef<HTMLHeadingElement>(null);
  const progress = useRef<ProductImportProgress>({ uploaded: new Set(), published: new Set() });
  const preparedFiles = useRef<ProductFiles[]>([]);
  const matched = matchProductImportFiles(rows, assets);
  const imageReferences = rows.filter(row => row.thumbnail).length, zipReferences = rows.filter(row => row.zipFile).length;
  const matchedImages = matched.filter(match => match.files.images?.length).length, matchedZips = matched.filter(match => match.files.design).length;
  const reviewed = rows.map((row, index) => ({ ...row, errors: [...row.errors, ...matched[index].errors, ...(assetErrors[row.line] ?? [])] }));
  const invalid = reviewed.filter(row => row.errors.length);
  const published = rows.filter(row => row.product?.status === "Published").length;
  const started = !!progress.current.created;

  function moveTo(next: number) {
    setStep(next); heading.current?.focus(); window.scrollTo({ top: 0, behavior: "instant" });
  }
  function reset() {
    setRows([]); setFileName(""); setError(""); setAssets([]); setAssetErrors({}); setImported(0);
    progress.current = { uploaded: new Set(), published: new Set() }; preparedFiles.current = []; moveTo(0);
  }
  async function downloadTemplate(kind: "csv" | "excel" | "errors") {
    if (downloading) return;
    setDownloading(true); setError("");
    try {
      let file: Blob;
      if (kind === "excel") {
        const excel = await import("../lib/product-workbook");
        file = new Blob([await excel.createProductTemplate(categories)], { type: excel.productWorkbookMime });
      } else {
        const text = kind === "csv" ? createProductCsvTemplate(categories) : "\uFEFFsep=,\r\n" + toCsv([["file_row", ...productCsvHeaders, "errors"], ...invalid.map(row => [row.line, ...row.values, row.errors.join(" ")])]);
        file = new Blob([text], { type: "text/csv;charset=utf-8" });
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement("a"); link.href = url; link.download = `metusk-product-import-${kind === "errors" ? "errors" : "template"}.${kind === "excel" ? "xlsx" : "csv"}`; document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The product file could not be downloaded."); }
    finally { setDownloading(false); }
  }
  async function readFile(files: FileList | null) {
    if (readingFile.current || downloading || !files?.length) return;
    setError(""); setRows([]);
    const file = files[0];
    if (files.length !== 1 || !/\.(csv|xlsx)$/i.test(file.name)) { setError("Choose one Excel (.xlsx) or CSV file."); return; }
    if (file.size > productImportByteLimit) { setError("Choose a product file no larger than 1 MB."); return; }
    readingFile.current = true; setReading(true);
    try {
      const preview = /\.xlsx$/i.test(file.name)
        ? await (await import("../lib/product-workbook")).previewProductWorkbook(new Uint8Array(await file.arrayBuffer()), products, categories)
        : previewProductImport(await file.text(), products, categories);
      setRows(preview); setFileName(file.name); setAssets([]); setAssetErrors({}); moveTo(1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "This file could not be read. Choose it again."); }
    finally { readingFile.current = false; setReading(false); }
  }
  async function importProducts() {
    if (importing.current || invalid.length) return;
    importing.current = true; setSaving(true); setError("");
    try {
      if (!started) {
        const prepared: ProductFiles[] = [], failures: Record<number, string[]> = {};
        for (const [index, match] of matched.entries()) {
          try {
            const files = { images: await Promise.all((match.files.images ?? []).map(prepareProductImage)), design: match.files.design };
            await validateProductFiles(files); prepared.push(files);
          } catch (cause) { failures[rows[index].line] = [cause instanceof Error ? cause.message : "Check this product's files."]; }
        }
        if (Object.keys(failures).length) { setAssetErrors(failures); throw new Error("Some images or ZIP files could not be opened. Fix the marked rows and select the files again. No products were added."); }
        preparedFiles.current = prepared;
      }
      const count = await completeProductImport(rows.map(row => ({ ...row, product: { ...row.product!, sellerId } })), preparedFiles.current, progress.current, {
        create: onImport, upload: saveProductFiles, publish: onPublish, changed: setImported,
      });
      setImported(count); setConfirm(false); moveTo(2);
    } catch (cause) { setConfirm(false); setError(cause instanceof Error ? cause.message : "Products could not be saved. Please try again."); }
    finally { importing.current = false; setSaving(false); }
  }
  function chooseAssets(files: FileList | null) {
    if (!files?.length || started) return;
    const selected = Array.from(files);
    setAssets(current => addProductImportFiles(current, selected)); setAssetErrors({}); setError("");
  }

  return <div className="bulk-products" aria-busy={saving}>
    <div className="page-heading"><div>
      <button className="back-button" disabled={saving} onClick={onBack}><ArrowLeft size={15} />Products</button>
      <h1 ref={heading} tabIndex={-1}>Bulk products</h1><p>Add your design details, thumbnails and ZIP files together.</p>
    </div>{step < 2 && <div className="heading-actions"><button className="button" disabled={reading || saving || downloading} onClick={() => void downloadTemplate("csv")}><ArrowDownToLine size={16} />Download CSV template</button><button className="button primary" disabled={reading || saving || downloading} aria-busy={downloading} onClick={() => void downloadTemplate("excel")}><FileSpreadsheet size={16} />{downloading ? "Preparing template…" : "Download Excel template"}</button></div>}</div>
    <ol className="bulk-steps" aria-label="Import progress">{["Upload file", "Files & review", "Complete"].map((label, index) => <li key={label} aria-current={step === index ? "step" : undefined} className={index <= step ? "active" : ""}><span aria-hidden="true">{index < step ? <Check size={15} /> : index + 1}</span>{label}</li>)}</ol>
    {error && <p className="bulk-error" role="alert"><CircleAlert size={18} />{error}</p>}
    {step === 0 && <div className="bulk-upload-grid">
      <section className="card bulk-upload-card" aria-labelledby="bulk-upload-title">
        <h2 id="bulk-upload-title">Upload your product file</h2><p className="muted">Use the Excel template for separate columns, formatted headers and category dropdowns. Replace the example rows, save as .xlsx, then upload it directly. CSV UTF-8 is also supported.</p>
        <div className={`bulk-dropzone ${dragging ? "dragging" : ""}`} onDragOver={event => { event.preventDefault(); if (!reading) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); void readFile(event.dataTransfer.files); }} aria-busy={reading}>
          <span className="bulk-upload-icon"><Upload size={24} /></span><h3>{reading ? "Checking your file…" : "Drag and drop your Excel or CSV file here"}</h3><p>Excel (.xlsx) or CSV UTF-8 · Up to {productImportRowLimit} products · Maximum 1 MB</p>
          <input ref={fileInput} className="sr-only" type="file" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Upload product Excel or CSV file" disabled={reading || downloading} onChange={event => { void readFile(event.currentTarget.files); event.currentTarget.value = ""; }} />
          <button className="button primary" disabled={reading || downloading} onClick={() => fileInput.current?.click()}><FileSpreadsheet size={16} />{reading ? "Checking file…" : "Choose Excel or CSV file"}</button>
        </div><div className="form-info"><Info size={18} /><p>Nothing is added until you review and confirm. Existing products are kept.</p></div>
      </section>
      <aside className="card bulk-guide"><h2>Fill only your product details</h2><dl>
        <div><dt>Design & category <span>Required</span></dt><dd>design_name, category. Available categories: {categories.join(", ")}.</dd></div>
        <div><dt>Pricing · INR</dt><dd>sell_price is required; margin_price is optional. Enter numbers without ₹ or commas, with up to 2 decimal places. Margin is stored as entered.</dd></div>
        <div><dt>Description & search</dt><dd>short_description, description, keywords, style_code, lead_time, parent_sku. Leave optional fields blank when they do not apply.</dd></div>
        <div><dt>Thumbnail & ZIP</dt><dd>thumbnail: one image filename, e.g. design-001.jpg. zip_file: e.g. design-001.zip. Put CDR/source files inside each product's ZIP. Select the actual files in the next step; up to 25 MB per file.</dd></div>
        <div><dt>Design number & SKU <span>Automatic</span></dt><dd>Leave design_number and sku blank. Select one seller for this batch in the next step; both codes use that seller's account ID and a unique sequence.</dd></div>
        <div><dt>Status <span>Optional</span></dt><dd>Draft or Published. Blank means Draft. Excel includes dropdowns and table formatting; CSV is plain text.</dd></div>
      </dl><p className="bulk-guide-note">Matching name and category means duplicate. Replace the example row; keep the column headers.</p><p className="bulk-guide-note">{adminDemoMode ? "Demo details and files stay in this browser on this device." : "Files use private storage and malware scanning before customer delivery."}</p></aside>
    </div>}
    {step === 1 && <>
      <section className="card bulk-upload-card bulk-assets" aria-labelledby="bulk-assets-title"><h2 id="bulk-assets-title">Seller & product files</h2>
        <label>Seller account for this batch <select value={sellerId} disabled={saving || started} onChange={event => setSellerId(event.target.value)}><option value="">Platform / admin</option>{sellers.map(seller => <option key={seller.id} value={seller.id}>{seller.storeName} · {seller.id}</option>)}</select></label>
        {sellerError && <p className="bulk-error" role="alert">{sellerError}</p>}
        <p className="muted">Add images and ZIP files from one or more folders. Previous selections are kept; choosing the same filename again replaces that file. Only one thumbnail is added per product. AVIF is not allowed.</p>
        <div className="heading-actions"><button className="button" disabled={saving || started} onClick={() => assetInput.current?.click()}><FileArchive size={16} />Choose images & ZIP files</button><button className="button" disabled={saving || started} onClick={() => folderInput.current?.click()}>Choose folder</button><span className="muted caption">{assets.length} files selected · {(assets.reduce((sum, file) => sum + file.size, 0) / 1024 / 1024).toFixed(1)} MB</span>{assets.length > 0 && <button className="button" disabled={saving || started} onClick={() => { setAssets([]); setAssetErrors({}); setError(""); }}>Clear files</button>}</div>
        <p role="status" className="bulk-file-matches">{matchedImages}/{imageReferences} thumbnails matched · {matchedZips}/{zipReferences} ZIP files matched{matchedImages < imageReferences ? " · Add the missing thumbnail images to continue." : matchedZips < zipReferences ? " · Add the missing ZIP files to continue." : ""}</p>
        {assets.length > 0 && <details className="bulk-selected-files"><summary>View selected files ({assets.length})</summary><ul>{assets.map((file, index) => <li key={index}>{file.webkitRelativePath || file.name}</li>)}</ul></details>}
        <input ref={assetInput} className="sr-only" type="file" multiple accept={`${productImageAccept},.zip,application/zip`} aria-label="Choose bulk product images and ZIP files" disabled={saving || started} onChange={event => { chooseAssets(event.currentTarget.files); event.currentTarget.value = ""; }} />
        <input ref={folderInput} className="sr-only" type="file" multiple {...{ webkitdirectory: "" }} aria-label="Choose bulk product folder" disabled={saving || started} onChange={event => { chooseAssets(event.currentTarget.files); event.currentTarget.value = ""; }} />
        {started && <p className="bulk-review-notice" role="status">{imported} of {rows.length} products finished. Keep this page open; Retry remaining continues the saved products.</p>}
      </section>
      <section className="card bulk-review" aria-labelledby="bulk-review-title"><header className="bulk-review-heading"><div><h2 id="bulk-review-title">Review your products</h2><p className="bulk-file-name"><FileSpreadsheet size={16} />{fileName}</p></div><button className="button" disabled={saving || started} onClick={reset}>Replace file</button></header>
        <div className="bulk-counts" aria-live="polite"><span><strong>{rows.length}</strong>Total rows</span><span><strong>{rows.length - invalid.length}</strong>Ready to import</span><span className={invalid.length ? "bulk-invalid" : ""}><strong>{invalid.length}</strong>Rows to fix</span></div>
        {invalid.length ? <div className="bulk-review-warning" role="alert"><div><strong>Fix {invalid.length} {invalid.length === 1 ? "row" : "rows"} or select the missing files</strong><p>Download the CSV error report for the full list.</p></div><button className="button" disabled={saving || downloading} onClick={() => void downloadTemplate("errors")}><ArrowDownToLine size={16} />Download errors (.csv)</button></div> : <p className="bulk-review-notice"><Check size={17} />Rows and file references are ready. {published} Published · {rows.length - published} Draft.</p>}
        <div className="table-scroll bulk-preview-scroll" tabIndex={0} role="region" aria-label="Product import preview"><table className="data-table bulk-preview-table"><thead><tr>{["File row", "Design name", "Category", "Sell price", "Margin price", "Thumbnail", "Product ZIP", "Details", "Validation"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{reviewed.map((row, index) => <tr key={row.line} className={row.errors.length ? "bulk-row-error" : ""}>
          <td>{row.line}</td><td>{row.values[0] || "—"}</td><td>{row.product?.category ?? (row.values[1] || "—")}</td><td>{row.product ? money(row.product.price) : row.values[2] || "—"}</td><td>{row.values[4] ? `₹${row.values[4]}` : "—"}</td><td>{row.thumbnail || "—"}</td><td>{row.zipFile || "—"}</td><td><details><summary>View fields</summary><dl>{productCsvHeaders.slice(5, 11).map((label, index) => <div key={label}><dt>{label.replaceAll("_", " ")}</dt><dd>{row.values[index + 5] || "—"}</dd></div>)}</dl></details></td><td>{row.errors.length ? <ul>{row.errors.map(message => <li key={message}>{message}</li>)}</ul> : <span className="bulk-ready"><Check size={14} />{progress.current.published.has(progress.current.created?.[index]?.id ?? "") ? "Imported" : "Ready"}</span>}</td>
        </tr>)}</tbody></table></div>
        <footer className="bulk-review-footer"><p>{started ? "Saved products are reused when retrying." : "New products only. File contents are checked before any products are created."}</p><button className="button primary" disabled={saving || invalid.length > 0 || !rows.length} onClick={() => { setError(""); setConfirm(true); }}>{saving ? <RefreshCw size={16} className="product-save-spinner" /> : <Upload size={16} />}{saving ? `Importing… ${imported}/${rows.length}` : started ? "Retry remaining" : "Continue to import"}</button></footer>
      </section>
    </>}
    {step === 2 && <section className="card bulk-success" aria-labelledby="bulk-success-title"><span className="bulk-success-icon"><Check size={30} /></span><h2 id="bulk-success-title">{imported} {imported === 1 ? "product" : "products"} imported</h2><p role="status">{adminDemoMode ? "Products, thumbnails and ZIP files were saved on this device." : "Products and files were saved. Uploaded files await malware scanning before customer delivery."}</p><p className="muted">{published} Published · {imported - published} Draft</p><div className="heading-actions"><button className="button" onClick={reset}>Import another file</button><button className="button primary" onClick={onBack}>View products</button></div></section>}
    {confirm && <Modal title={started ? "Retry remaining products" : "Confirm product import"} onClose={() => setConfirm(false)} preventClose={saving}><div className="bulk-confirm" aria-busy={saving}><p>{started ? "Continue the saved import from" : `Add ${rows.length} products from`} <strong>{fileName}</strong>?</p><p>{published} Published · {rows.length - published} Draft</p><p className="muted">{adminDemoMode ? "Details and files are saved in this browser." : "Files are private and require scanning before customer delivery."} Products stay in Draft until their selected files finish uploading.</p></div><div className="modal-actions"><button className="button" data-close-dialog disabled={saving}>Back to review</button><button className="button primary" onClick={() => void importProducts()} disabled={saving}>{saving ? <RefreshCw size={16} className="product-save-spinner" /> : <Upload size={16} />}{saving ? `Importing… ${imported}/${rows.length}` : started ? "Retry remaining" : `Import ${rows.length} products`}</button></div></Modal>}
  </div>;
}
