import type { Product } from "./data.ts";
import { productImageType } from "./product-image-format.ts";
import { categoryDescription, categoryLink } from "./category-description.ts";

export type CatalogSeo = { title: string; description: string; slug: string; imageAlt: string };
export type CatalogDetails = { description: string; sku: string; fileFormats: string; software: string; dimensions: string; designNumber?: string; shortDescription?: string; keywords?: string; styleCode?: string; leadTime?: string; parentSku?: string; marginPrice?: string };
export type CatalogSeller = { id: string; name: string; storeName: string };
export const productCommissionPercent = 20;
export type CategoryDetails = { active: boolean; featured: boolean; megaMenu: boolean; parent: string; rank: number; link: string; image: string; description: string; keywords: string };
export type CategorySeo = Record<string, CatalogSeo & { version: number; details?: CategoryDetails }>;
export type CatalogProduct = Product & { version: number; createdAt: string; updatedAt: string; seo?: CatalogSeo; details?: CatalogDetails; sellerId?: string };
export type CatalogSnapshot = { source: "database"; products: CatalogProduct[]; categories: string[]; categorySeo: CategorySeo };

export function parseProductDetailsLocation(hash: string) {
  return /^#products\/([\w-]{1,100})$/.exec(hash)?.[1] ?? null;
}

export function generatedProductSku(id: string, used: Set<string>) {
  let sku = id;
  for (let suffix = 2; used.has(sku.toLowerCase()); suffix++) {
    const ending = `-${suffix}`;
    sku = `${id.slice(0, 100 - ending.length)}${ending}`;
  }
  used.add(sku.toLowerCase());
  return sku;
}

export function generatedDesignCodes(sellerId: string, usedSkus: Set<string>, usedNumbers: Set<string>) {
  const prefix = `D-${sellerId.slice(0, 72)}-`;
  let sequence = 1;
  for (const code of usedNumbers) {
    if (code.startsWith(prefix.toLowerCase())) {
      const number = Number(code.slice(prefix.length));
      if (Number.isSafeInteger(number) && number >= sequence) sequence = number + 1;
    }
  }
  let designNumber: string, sku: string;
  do {
    designNumber = `${prefix}${String(sequence++).padStart(6, "0")}`;
    sku = `SKU-${designNumber}`;
  } while (usedNumbers.has(designNumber.toLowerCase()) || usedSkus.has(sku.toLowerCase()));
  usedNumbers.add(designNumber.toLowerCase()); usedSkus.add(sku.toLowerCase());
  return { designNumber, sku };
}

export class CatalogError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

export function catalogName(value: unknown, label: string, maximum: number) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    throw new CatalogError(`Enter a ${label} of 1–${maximum} characters.`);
  }
  return value.trim();
}

export function catalogDetails(value: unknown = {}): CatalogDetails {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new CatalogError("Enter valid design information.");
  const input = value as Record<string, unknown>;
  function text(key: string, label: string, maximum: number) {
    const value = input[key] ?? "";
    if (typeof value !== "string" || value.trim().length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw new CatalogError(`${label} must be text of up to ${maximum} characters.`);
    return value.trim();
  }
  const details: CatalogDetails = { description: text("description", "Description", 5000), sku: text("sku", "Design code", 100), fileFormats: text("fileFormats", "File formats", 200), software: text("software", "Software compatibility", 200), dimensions: text("dimensions", "Design dimensions", 100) };
  for (const [key, label, maximum] of [["designNumber", "Design number", 100], ["shortDescription", "Short description", 500], ["keywords", "Keywords", 1000], ["styleCode", "Style code", 100], ["leadTime", "Lead time", 100], ["parentSku", "Parent SKU", 100]] as const) {
    if (input[key] !== undefined) details[key] = text(key, label, maximum);
  }
  if (input.marginPrice !== undefined) {
    const margin = input.marginPrice;
    if (typeof margin !== "string" || margin !== "" && (!/^\d+(?:\.\d{1,2})?$/.test(margin.trim()) || Number(margin) > 1000000)) throw new CatalogError("Margin price must be 0–1000000 INR with up to 2 decimal places, or blank.");
    details.marginPrice = margin.trim();
  }
  return details;
}

export function seoSlug(name: string) {
  return (name.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu)?.join("-") ?? "design").slice(0, 120).replace(/-+$/g, "");
}

export function catalogSeo(value: unknown, name: string): CatalogSeo {
  if (value === undefined) value = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new CatalogError("Enter valid SEO details.");
  const input = value as Record<string, unknown>;
  function text(key: string, label: string, maximum: number, fallback = "") {
    const value = input[key] === undefined ? fallback : input[key];
    if (typeof value !== "string" || value.trim().length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw new CatalogError(`${label} must be text of up to ${maximum} characters.`);
    return (value.trim() || fallback).trim().replace(/\s+/gu, " ");
  }
  const slug = text("slug", "URL slug", 120, seoSlug(name));
  if (slug !== slug.toLowerCase() || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:-[\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*$/u.test(slug)) throw new CatalogError("Use lowercase letters, numbers and single hyphens in the URL slug.");
  return { title: text("title", "SEO title", 70, name.slice(0, 70)), description: text("description", "Meta description", 320), slug, imageAlt: text("imageAlt", "Image alt text", 200, name) };
}

export function assignCatalogSeo(value: CatalogSeo | undefined, name: string, used: Set<string>) {
  const seo = catalogSeo(value, name), base = seo.slug;
  if (value && used.has(base)) throw new CatalogError("This URL slug is already used. Choose a different slug.", 409);
  for (let suffix = 2; used.has(seo.slug); suffix++) seo.slug = `${base.slice(0, 110).replace(/-+$/g, "")}-${suffix}`;
  used.add(seo.slug);
  return seo;
}

function isCatalogSeo(value: unknown): value is CatalogSeo {
  try {
    const seo = catalogSeo(value, "");
    return !!value && Object.entries(seo).every(([key, text]) => (value as Record<string, unknown>)[key] === text);
  } catch { return false; }
}

export function restoreCategorySeo(value: unknown, names: string[]): CategorySeo {
  if (value !== undefined && (!value || typeof value !== "object" || Array.isArray(value))) throw new CatalogError("Saved category SEO is invalid.");
  const saved = (value ?? {}) as CategorySeo, used = new Set<string>();
  for (const name of Object.keys(saved)) if (!names.includes(name)) throw new CatalogError("Saved category SEO is invalid.");
  const restored = Object.fromEntries(names.map(name => {
    const entry = Object.hasOwn(saved, name) ? saved[name] : undefined;
    if (entry !== undefined && (!isCatalogSeo(entry) || !Number.isSafeInteger(entry.version) || entry.version < 1)) throw new CatalogError("Saved category SEO is invalid.");
    return [name, { ...assignCatalogSeo(entry, name, used), version: entry?.version ?? 1, ...(entry?.details === undefined ? {} : { details: categoryDetails(entry.details) }) }];
  }));
  categoryTree(names, restored);
  return restored;
}

// shortcut: inline thumbnails share the existing JSON/browser storage; move to asset storage before adding many category images.
export const categoryImageDataLimit = 524288;

export function categoryDetails(value: unknown = {}): CategoryDetails {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new CatalogError("Enter valid category details.");
  const input = value as Record<string, unknown>;
  function text(key: string, maximum: number) {
    const text = input[key] ?? "";
    if (typeof text !== "string" || text.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) throw new CatalogError(`Category ${key} must be text of up to ${maximum} characters.`);
    return text.trim();
  }
  function flag(key: string, fallback: boolean) {
    if (input[key] !== undefined && typeof input[key] !== "boolean") throw new CatalogError(`Choose a valid ${key} setting.`);
    return input[key] === undefined ? fallback : input[key] as boolean;
  }
  const rank = input.rank ?? 0;
  if (!Number.isSafeInteger(rank) || Number(rank) < 0 || Number(rank) > 999999) throw new CatalogError("Rank must be a whole number between 0 and 999999.");
  const link = text("link", 2000);
  if (link) {
    try { categoryLink(link); } catch { throw new CatalogError("Use an http(s) URL or a path starting with / for the category link."); }
  }
  const image = text("image", categoryImageDataLimit);
  if (image) {
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
    try {
      if (!match || match[2].length % 4 !== 0) throw new Error();
      const bytes = Uint8Array.from(atob(match[2]), character => character.charCodeAt(0));
      if (productImageType(bytes, `category.${match[1]}`, `image/${match[1]}`) !== `image/${match[1]}`) throw new Error();
    } catch { throw new CatalogError("Choose a valid PNG, JPG or WebP category image under 384 KB."); }
  }
  let description: string;
  try { description = categoryDescription(text("description", 10000)); } catch (error) { throw new CatalogError(error instanceof Error ? error.message : "Enter a valid description."); }
  return { active: flag("active", true), featured: flag("featured", false), megaMenu: flag("megaMenu", false), parent: text("parent", 80), rank: Number(rank), link, image, description, keywords: text("keywords", 1000) };
}

export function categoryTree(names: string[], seo: CategorySeo) {
  const children = new Map<string, string[]>();
  for (const name of names) {
    const seen = new Set([name]);
    let parent = seo[name]?.details?.parent ?? "";
    while (parent) {
      if (!names.includes(parent)) throw new CatalogError("Choose an existing parent category.");
      if (seen.has(parent)) throw new CatalogError("A category cannot be its own parent or a child of its descendants.");
      seen.add(parent); parent = seo[parent]?.details?.parent ?? "";
    }
    const key = seo[name]?.details?.parent ?? "";
    children.set(key, [...(children.get(key) ?? []), name]);
  }
  for (const list of children.values()) list.sort((a, b) => (seo[a]?.details?.rank ?? 0) - (seo[b]?.details?.rank ?? 0) || a.localeCompare(b));
  const stack = [...(children.get("") ?? [])].reverse().map(name => ({ name, depth: 0 })), rows: { name: string; depth: number }[] = [];
  while (stack.length) {
    const row = stack.pop()!; rows.push(row);
    stack.push(...[...(children.get(row.name) ?? [])].reverse().map(name => ({ name, depth: row.depth + 1 })));
  }
  return rows;
}

export function changeCatalogCategory(current: Pick<CatalogSnapshot, "products" | "categories" | "categorySeo">, value: unknown, deleting = false, now = new Date()) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new CatalogError("Enter valid category details.");
  const input = value as Record<string, unknown>, name = catalogName(input.name, "category name", 80);
  const editing = input.version !== undefined || deleting;
  const previousName = editing ? catalogName(input.previousName ?? name, "category name", 80) : name;
  const existing = Object.hasOwn(current.categorySeo, previousName) ? current.categorySeo[previousName] : undefined;
  if (editing && (!existing || !Number.isSafeInteger(input.version) || existing.version !== input.version)) throw new CatalogError("Reload this category before saving changes.", 409);
  const categorySeo = Object.fromEntries(Object.entries(current.categorySeo).filter(([key]) => !editing || key !== previousName));
  if (deleting) {
    if (current.products.some(product => product.category === previousName)) throw new CatalogError("Move this category's products before deleting it.", 409);
    if (Object.values(categorySeo).some(entry => entry.details?.parent === previousName)) throw new CatalogError("Move this category's subcategories before deleting it.", 409);
    if (current.categories.length <= 1) throw new CatalogError("Keep at least one category in your catalogue.", 409);
    return { products: current.products, categories: current.categories.filter(category => category !== previousName), categorySeo };
  }
  if (name.toLowerCase() === "all") throw new CatalogError("All is reserved for catalogue filters. Choose a different category name.");
  if (current.categories.some(category => category !== (editing ? previousName : null) && category.toLowerCase() === name.toLowerCase())) throw new CatalogError("This category already exists.", 409);
  if (editing && input.seo === undefined) throw new CatalogError("Enter SEO details before saving.");
  const seo = assignCatalogSeo(input.seo === undefined ? undefined : catalogSeo(input.seo, name), name, new Set(Object.values(categorySeo).map(entry => entry.slug)));
  const details = input.details === undefined ? existing?.details : categoryDetails(input.details);
  categorySeo[name] = { ...seo, version: editing ? existing!.version + 1 : 1, ...(details === undefined ? {} : { details }) };
  const renamed = editing && previousName !== name;
  if (renamed) for (const [key, entry] of Object.entries(categorySeo)) if (entry.details?.parent === previousName) categorySeo[key] = { ...entry, details: { ...entry.details, parent: name }, version: entry.version + 1 };
  const categories = editing ? current.categories.map(category => category === previousName ? name : category) : [...current.categories, name];
  categoryTree(categories, categorySeo);
  return { categories, categorySeo, products: renamed ? current.products.map(product => product.category === previousName ? { ...product, category: name, version: product.version + 1, updatedAt: now.toISOString() } : product) : current.products };
}

export function catalogInput(value: unknown, categories: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new CatalogError("Enter valid product details.");
  const input = value as Record<string, unknown>;
  const name = catalogName(input.name, "product name", 100);
  const categoryInput = catalogName(input.category, "category", 80);
  const category = categories.find((name) => name.toLowerCase() === categoryInput.toLowerCase());
  if (!category) throw new CatalogError("Choose an existing category.");
  const price = typeof input.price === "number" || typeof input.price === "string" ? String(input.price).trim() : "";
  if (!/^\d+(?:\.\d{1,2})?$/.test(price) || Number(price) > 1000000) throw new CatalogError("Price must be 0–1000000 INR with up to 2 decimal places.");
  const [rupees, fraction = ""] = price.split(".");
  const pricePaise = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  if (input.status !== "Draft" && input.status !== "Published") throw new CatalogError("Choose Draft or Published.");
  const sellerId = input.sellerId === undefined ? undefined : input.sellerId === "" ? "" : catalogName(input.sellerId, "seller account ID", 100);
  if (sellerId && !/^[\w-]{1,100}$/.test(sellerId)) throw new CatalogError("Choose a valid seller account.");
  return { name, category, pricePaise, status: input.status, sellerId, seo: input.seo === undefined ? undefined : catalogSeo(input.seo, name), details: input.details === undefined ? undefined : catalogDetails(input.details) };
}

function isCatalogDetails(value: unknown) {
  try { return !!value && Object.entries(catalogDetails(value)).every(([key, text]) => (value as Record<string, unknown>)[key] === text); }
  catch { return false; }
}

export function isCatalogSnapshot(value: unknown): value is CatalogSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as CatalogSnapshot;
  try { restoreCategorySeo(snapshot.categorySeo, snapshot.categories); } catch { return false; }
  return snapshot.source === "database" && Array.isArray(snapshot.categories) && snapshot.categories.length > 0 &&
    snapshot.categories.every((name) => typeof name === "string" && name.trim().length > 0 && name.length <= 80) &&
    new Set(snapshot.categories.map((name) => name.toLowerCase())).size === snapshot.categories.length &&
    Array.isArray(snapshot.products) && snapshot.products.every((product) => product &&
      typeof product.id === "string" && /^[\w-]{1,100}$/.test(product.id) && typeof product.name === "string" && product.name.trim().length > 0 && product.name.length <= 100 &&
      snapshot.categories.includes(product.category) && Number.isFinite(product.price) && product.price >= 0 && product.price <= 1000000 &&
      ["Published", "Draft"].includes(product.status) && Number.isSafeInteger(product.sales) && product.sales >= 0 &&
      typeof product.color === "string" && ["blue", "purple", "green", "pink"].includes(product.color) &&
      Number.isSafeInteger(product.version) && product.version > 0 && typeof product.createdAt === "string" && Number.isFinite(Date.parse(product.createdAt)) &&
      typeof product.updatedAt === "string" && Number.isFinite(Date.parse(product.updatedAt)) && isCatalogSeo(product.seo) &&
      (product.details === undefined || isCatalogDetails(product.details)) && (product.sellerId === undefined || typeof product.sellerId === "string" && /^[\w-]{1,100}$/.test(product.sellerId))) &&
    new Set(snapshot.products.map((product) => product.id)).size === snapshot.products.length &&
    new Set(snapshot.products.map((product) => product.seo!.slug)).size === snapshot.products.length &&
    !!snapshot.categorySeo && typeof snapshot.categorySeo === "object" && !Array.isArray(snapshot.categorySeo) &&
    Object.keys(snapshot.categorySeo).length === snapshot.categories.length && snapshot.categories.every(name => Object.hasOwn(snapshot.categorySeo, name) && isCatalogSeo(snapshot.categorySeo[name]) && Number.isSafeInteger(snapshot.categorySeo[name].version) && snapshot.categorySeo[name].version > 0) &&
    new Set(Object.values(snapshot.categorySeo).map(seo => seo.slug)).size === snapshot.categories.length;
}
