import type { Product } from "./data.ts";

export type CatalogSeo = { title: string; description: string; slug: string; imageAlt: string };
export type CategorySeo = Record<string, CatalogSeo & { version: number }>;
export type CatalogProduct = Product & { version: number; createdAt: string; updatedAt: string; seo?: CatalogSeo };
export type CatalogSnapshot = { source: "database"; products: CatalogProduct[]; categories: string[]; categorySeo: CategorySeo };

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
  return Object.fromEntries(names.map(name => {
    const entry = Object.hasOwn(saved, name) ? saved[name] : undefined;
    if (entry !== undefined && (!isCatalogSeo(entry) || !Number.isSafeInteger(entry.version) || entry.version < 1)) throw new CatalogError("Saved category SEO is invalid.");
    return [name, { ...assignCatalogSeo(entry, name, used), version: entry?.version ?? 1 }];
  }));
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
  return { name, category, pricePaise, status: input.status, seo: input.seo === undefined ? undefined : catalogSeo(input.seo, name) };
}

export function isCatalogSnapshot(value: unknown): value is CatalogSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as CatalogSnapshot;
  return snapshot.source === "database" && Array.isArray(snapshot.categories) && snapshot.categories.length > 0 &&
    snapshot.categories.every((name) => typeof name === "string" && name.trim().length > 0 && name.length <= 80) &&
    new Set(snapshot.categories.map((name) => name.toLowerCase())).size === snapshot.categories.length &&
    Array.isArray(snapshot.products) && snapshot.products.every((product) => product &&
      typeof product.id === "string" && /^[\w-]{1,100}$/.test(product.id) && typeof product.name === "string" && product.name.trim().length > 0 && product.name.length <= 100 &&
      snapshot.categories.includes(product.category) && Number.isFinite(product.price) && product.price >= 0 && product.price <= 1000000 &&
      ["Published", "Draft"].includes(product.status) && Number.isSafeInteger(product.sales) && product.sales >= 0 &&
      typeof product.color === "string" && ["blue", "purple", "green", "pink"].includes(product.color) &&
      Number.isSafeInteger(product.version) && product.version > 0 && typeof product.createdAt === "string" && Number.isFinite(Date.parse(product.createdAt)) &&
      typeof product.updatedAt === "string" && Number.isFinite(Date.parse(product.updatedAt)) && isCatalogSeo(product.seo)) &&
    new Set(snapshot.products.map((product) => product.id)).size === snapshot.products.length &&
    new Set(snapshot.products.map((product) => product.seo!.slug)).size === snapshot.products.length &&
    !!snapshot.categorySeo && typeof snapshot.categorySeo === "object" && !Array.isArray(snapshot.categorySeo) &&
    Object.keys(snapshot.categorySeo).length === snapshot.categories.length && snapshot.categories.every(name => Object.hasOwn(snapshot.categorySeo, name) && isCatalogSeo(snapshot.categorySeo[name]) && Number.isSafeInteger(snapshot.categorySeo[name].version) && snapshot.categorySeo[name].version > 0) &&
    new Set(Object.values(snapshot.categorySeo).map(seo => seo.slug)).size === snapshot.categories.length;
}
