import { adminDemoMode } from "./admin-demo.ts";
import { commerceRequest } from "./commerce-client.ts";
import { convertedImageName, productImageLimit, productImageType } from "./product-image-format.ts";
import type { ProductImportRow } from "./product-import.ts";
export { productImageLimit } from "./product-image-format.ts";

export const productImageCountLimit = 10;
export type ProductFiles = { images?: File[]; design?: File; removedImageNames?: string[] };

function importFilename(name: string) {
  return name.normalize("NFC").replace(/[\u00a0\u202f]/g, " ").trim().toLowerCase();
}

export function addProductImportFiles(current: File[], incoming: File[]) {
  const replaced = new Set(incoming.map(file => importFilename(file.name)));
  return [...current.filter(file => !replaced.has(importFilename(file.name))), ...incoming];
}

export function matchProductImportFiles(rows: ProductImportRow[], files: File[]) {
  const byName = new Map<string, File[]>();
  for (const file of files) {
    const name = importFilename(file.name);
    byName.set(name, [...(byName.get(name) ?? []), file]);
  }
  return rows.map(row => {
    const errors: string[] = [];
    function find(name: string | undefined) {
      if (!name) return undefined;
      const matches = byName.get(importFilename(name)) ?? [];
      if (matches.length !== 1) errors.push(matches.length ? `More than one file is named ${name}. Use unique filenames.` : `Select the file ${name}.`);
      return matches.length === 1 ? matches[0] : undefined;
    }
    const image = find(row.thumbnail), design = find(row.zipFile);
    return { files: { images: image ? [image] : [], design } as ProductFiles, errors };
  });
}

function validateFilename(file: File) {
  if (file.name.length > 150 || /[\\/<>:"|?*\u0000-\u001f\u007f]/.test(file.name)) throw new Error("Use a filename of up to 150 characters without paths or special characters.");
}

export async function productImageMime(file: File) {
  validateFilename(file);
  if (!file.size || file.size > productImageLimit) throw new Error("Choose an image no larger than 25 MB.");
  const mime = productImageType(new Uint8Array(await file.slice(0, 65536).arrayBuffer()), file.name, file.type);
  if (mime) return mime;
  throw new Error("Choose a valid PNG, JPG, WebP, BMP, SVG or TIFF image. AVIF is not allowed.");
}

export async function prepareProductImage(file: File) {
  const mime = await productImageMime(file);
  if (!["image/tiff", "image/svg+xml"].includes(mime)) return file.type === mime ? file : new File([file], file.name, { type: mime, lastModified: file.lastModified });
  const response = await fetch("/api/admin/images/prepare", { method: "POST", headers: { "Content-Type": mime, "X-File-Name": encodeURIComponent(file.name) }, body: file });
  if (!response.ok) { const result = await response.json(); throw new Error(result.error ?? "This image could not be prepared."); }
  return new File([await response.blob()], convertedImageName(file.name), { type: "image/png" });
}

export async function productZipMime(file: File) {
  validateFilename(file);
  if (!file.size || file.size > productImageLimit) throw new Error("Choose a ZIP file no larger than 25 MB.");
  const bytes = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (!/\.zip$/i.test(file.name) || ![80, 75, 3, 4].every((value, index) => bytes[index] === value)) throw new Error("Choose a ZIP archive with a matching file extension.");
  return "application/zip";
}

export async function validateProductFiles(files: ProductFiles) {
  const images = files.images ?? [];
  if (images.length > productImageCountLimit) throw new Error("Choose up to 10 preview images at a time.");
  if (new Set(images.map(file => file.name.toLowerCase())).size !== images.length) throw new Error("Choose preview images with different filenames.");
  for (const image of images) {
    await productImageMime(image);
    try { const bitmap = await createImageBitmap(image); bitmap.close(); }
    catch { throw new Error("This preview image could not be opened. Choose a valid image supported by your browser."); }
  }
  if (files.design) await productZipMime(files.design);
}

function imageDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("metusk-product-images-v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("images");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Could not open image storage in this browser."));
  });
}

async function readDemoValue<T>(key: string): Promise<T | undefined> {
  const database = await imageDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction("images").objectStore("images").get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error("Could not load the saved product file."));
    });
  } finally { database.close(); }
}

export function readDemoProductFile(productId: string, kind: "image" | "design") {
  return readDemoValue<File>(kind === "image" ? productId : `${productId}:design`);
}

export async function readDemoProductImages(productId: string): Promise<File[]> {
  const images = await readDemoValue<File[]>(`${productId}:gallery`);
  if (images) return images;
  const legacy = await readDemoProductFile(productId, "image");
  return legacy ? [legacy] : [];
}

export async function saveProductFiles(productId: string, files: ProductFiles) {
  await validateProductFiles(files);
  const images = files.images ?? [];
  if (adminDemoMode) {
    const names = new Set(images.map(file => file.name.toLowerCase()));
    const removed = new Set((files.removedImageNames ?? []).map(name => name.toLowerCase()));
    const imagesChanged = images.length > 0 || removed.size > 0;
    const gallery = imagesChanged ? [...images, ...(await readDemoProductImages(productId)).filter(file => !names.has(file.name.toLowerCase()) && !removed.has(file.name.toLowerCase()))] : [];
    const database = await imageDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction("images", "readwrite"), store = transaction.objectStore("images");
        if (imagesChanged) { if (gallery.length) store.put(gallery[0], productId); else store.delete(productId); store.put(gallery, `${productId}:gallery`); }
        if (files.design) store.put(files.design, `${productId}:design`);
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(new Error("Files could not be saved. Check available browser storage and try again."));
      });
    } finally { database.close(); }
    return;
  }
  if (files.removedImageNames?.length) await commerceRequest(`/api/admin/products/${encodeURIComponent(productId)}/images/remove`, { names: files.removedImageNames });
  // The last uploaded image becomes the cover; keep the first selected image last.
  for (const file of [...images].reverse().concat(files.design ? [files.design] : [])) {
    const mime = file === files.design ? await productZipMime(file) : await productImageMime(file);
    const response = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/uploads`, {
      method: "POST", headers: { "Content-Type": mime, "X-File-Name": encodeURIComponent(file.name) }, body: file,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "File upload failed.");
  }
}
