import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CatalogStore } from "../lib/catalog-store.ts";
import { CatalogError, isCatalogSnapshot, catalogSeo, seoSlug, generatedProductSku, categoryDetails, categoryTree } from "../lib/catalog.ts";
import { categoryDescription } from "../lib/category-description.ts";
import { createCatalogHandlers } from "../lib/catalog-http.ts";
import { previewProductImport } from "../lib/product-import.ts";

let database: DatabaseSync;
let store: CatalogStore;
const admin = { id: "owner-1", role: "admin" };
const product = { name: "Fresh design", category: "Hotfix", price: "799.29", status: "Draft" };
const seo = { title: "Wedding designs | Metusk", description: "Find your next wedding invitation design.", slug: "wedding-invitations", imageAlt: "Floral wedding invitation in blue" };
const origin = "http://127.0.0.1:3000";
const localOrigin = "http://localhost:3000";
const handlers = (user: typeof admin | null = admin) => createCatalogHandlers(() => store, async () => user, [origin, localOrigin]);
function request(body?: unknown, from = origin, extra: Record<string, string> = {}) {
  return new Request(`${origin}/api/admin/products`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", Origin: from, ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(async () => {
  database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys=ON");
  store = new CatalogStore(database);
  await store.migrate();
  assert.deepEqual((await store.snapshot()).categories, []);
  for (const name of ["Hotfix", "Embroidery", "Jacquard", "Beads"]) await store.addCategory(name);
});
afterEach(() => database.close());

test("setup preserves saved categories and never adds defaults to an empty catalogue", async () => {
  await store.migrate();
  const snapshot = await store.snapshot();
  assert.equal(snapshot.source, "database");
  assert.equal(snapshot.products.length, 0);
  assert.deepEqual([...snapshot.categories].sort(), ["Beads", "Embroidery", "Hotfix", "Jacquard"]);
  assert.equal(isCatalogSnapshot(snapshot), true);
  for (const name of snapshot.categories) await store.deleteCategory({ name, version: snapshot.categorySeo[name].version });
  await store.migrate();
  const empty = await store.snapshot();
  assert.deepEqual(empty, { source: "database", products: [], categories: [], categorySeo: {} });
  assert.equal(isCatalogSnapshot(empty), true);
  assert.equal(isCatalogSnapshot({ ...empty, products: [{ ...product, category: "Hotfix" }] }), false);
  await assert.rejects(store.create([product], admin.id), /category/i);
  await store.addCategory("Designs");
  await store.create([{ ...product, category: "Designs" }], admin.id);
  assert.equal((await store.snapshot()).products.length, 1);
});

test("category settings, images and tree persist; renaming keeps products and child categories attached", async () => {
  const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGRkAAAAASUVORK5CYII=";
  const details = categoryDetails({ active: false, featured: true, megaMenu: true, image, rank: 2, link: "/designs/wedding", keywords: "wedding, floral", description: '<h2>Wedding designs</h2><p><b>Editable</b> artwork<br>for creators.</p>' });
  assert.equal((await handlers().addCategory(request({ name: "Wedding", seo, details }))).status, 201);
  await store.addCategory("Floral", undefined, { parent: "Wedding", rank: 1 });
  await store.create([{ ...product, category: "Wedding" }], admin.id);
  const before = await store.snapshot(), savedProduct = before.products[0];
  assert.deepEqual(before.categorySeo.Wedding.details, details);
  const renamed = await handlers().updateCategorySeo(request({ previousName: "Wedding", name: "Occasions", version: 1, seo, details }));
  assert.equal(renamed.status, 200);
  const after = await store.snapshot();
  assert.equal(isCatalogSnapshot(after), true);
  assert.equal(after.categories.includes("Wedding"), false);
  assert.equal(after.categorySeo.Occasions.version, 2);
  assert.equal(after.categorySeo.Floral.details?.parent, "Occasions");
  assert.equal(after.categorySeo.Floral.version, 2);
  assert.equal(after.products[0].id, savedProduct.id);
  assert.equal(after.products[0].category, "Occasions");
  assert.equal(after.products[0].version, savedProduct.version + 1);
  await assert.rejects(store.update(savedProduct.id, { ...savedProduct, category: "Occasions" }, admin.id), /changed/);
  assert.equal((await handlers().updateCategorySeo(request({ name: "Occasions", version: 1, seo, details }))).status, 409);
  const caseOnly = await handlers().updateCategorySeo(request({ previousName: "Occasions", name: "occasions", version: 2, seo, details }));
  assert.equal(caseOnly.status, 200);
  assert.equal((await store.snapshot()).categorySeo.Floral.details?.parent, "occasions");
  await store.migrate();
  assert.deepEqual((await store.snapshot()).categorySeo.occasions.details, details);
});

test("category parents reject cycles and missing parents atomically, while rank orders siblings", async () => {
  await store.addCategory("Parent", undefined, { rank: 1 });
  await store.addCategory("Child", undefined, { parent: "Parent", rank: 3 });
  await store.addCategory("First child", undefined, { parent: "Parent", rank: 1 });
  const before = await store.snapshot();
  const rows = categoryTree(before.categories, before.categorySeo), start = rows.findIndex(row => row.name === "Parent");
  assert.deepEqual(rows.slice(start, start + 3), [{ name: "Parent", depth: 0 }, { name: "First child", depth: 1 }, { name: "Child", depth: 1 }]);
  for (const parent of ["Parent", "Child", "missing"]) {
    const response = await handlers().updateCategorySeo(request({ name: "Parent", version: 1, seo: before.categorySeo.Parent, details: { parent } }));
    assert.equal(response.status, 400);
    assert.deepEqual(await store.snapshot(), before);
  }
  assert.equal((await handlers().addCategory(request({ name: "Orphan", details: { parent: "missing" } }))).status, 400);
});

test("deleting categories requires admin, origin and current version; used categories stay intact", async () => {
  await store.addCategory("Parent"); await store.addCategory("Child", undefined, { parent: "Parent" });
  const body = { name: "Parent", version: 1 };
  assert.equal((await handlers(null).deleteCategory(request(body))).status, 401);
  assert.equal((await handlers({ id: "seller", role: "seller" }).deleteCategory(request(body))).status, 403);
  assert.equal((await handlers().deleteCategory(request(body, "https://attacker.example"))).status, 403);
  assert.equal((await handlers().deleteCategory(request({ ...body, version: 0 }))).status, 409);
  assert.equal((await handlers().deleteCategory(request(body))).status, 409);
  await store.create([product], admin.id);
  assert.equal((await handlers().deleteCategory(request({ name: "Hotfix", version: 1 }))).status, 409);
  assert.equal((await handlers().deleteCategory(request({ name: "Child", version: 1 }))).status, 200);
  assert.equal((await handlers().deleteCategory(request(body))).status, 200);
  assert.equal((await handlers().deleteCategory(request({ name: "Beads", version: 1 }))).status, 200);
  await store.migrate();
  assert.equal((await store.categories()).includes("Beads"), false);
  for (const name of ["Embroidery", "Jacquard"]) await store.deleteCategory({ name, version: 1 });
  await assert.rejects(store.deleteCategory({ name: "Hotfix", version: 1 }), /products/);
});

test("category HTML, links, images, flags and ranks are validated at the API boundary", async () => {
  for (const details of [{ active: "true" }, { featured: 1 }, { megaMenu: null }, { rank: -1 }, { rank: 1.5 }, { rank: 1000000 }, { rank: "1" }, { link: "javascript:alert(1)" }, { link: "//attacker.example" }, { link: "/\\attacker.example" }, { image: "data:image/svg+xml;base64,PHN2Zz4=" }, { image: "data:image/png;base64,YmFk" }, { description: '<img src="javascript:alert(1)">' }, { description: '<script>alert(1)</script>' }, { description: '<p>not closed' }]) {
    const response = await handlers().addCategory(request({ name: "Unsafe", details }));
    assert.equal(response.status, 400, JSON.stringify(details));
  }
  assert.equal((await store.categories()).includes("Unsafe"), false);
  const html = categoryDescription('<p style="color:red" onclick="alert(1)">Safe &amp; sound<br><img src="/image.png" onerror="alert(1)"></p>');
  assert.equal(html, '<p>Safe &amp; sound<br /><img src="/image.png" /></p>');
  assert.equal(categoryDescription(html), html);
  assert.throws(() => categoryDescription('<a href="javascript:alert(1)">click</a>'));
});

test("whitespace-only edits preserve category details and the last empty category can be deleted", async () => {
  for (const name of ["Beads", "Embroidery", "Jacquard"]) await store.deleteCategory({ name, version: 1 });
  await store.updateCategorySeo({ previousName: " Hotfix ", name: " Hotfix ", version: 1, seo: catalogSeo(undefined, "Hotfix"), details: { featured: true } });
  await store.updateCategorySeo({ name: "Hotfix", version: 2, seo: catalogSeo(undefined, "Hotfix") });
  const after = await store.snapshot();
  assert.deepEqual(after.categories, ["Hotfix"]);
  assert.equal(after.categorySeo.Hotfix.details?.featured, true);
  const response = await handlers().deleteCategory(request({ name: "Hotfix", version: after.categorySeo.Hotfix.version }));
  assert.equal(response.status, 200);
  assert.equal(isCatalogSnapshot(await response.json()), true);
  assert.deepEqual(await store.categories(), []);
});

test("products use integer paise, server IDs, server authors and survive reopening the database", async () => {
  const directory = mkdtempSync(join(tmpdir(), "metusk-catalog-"));
  const path = join(directory, "catalog.sqlite");
  let connection = new DatabaseSync(path);
  try {
    let persistent = new CatalogStore(connection);
    await persistent.migrate();
    await persistent.addCategory("Hotfix");
    await persistent.create([{ ...product, price: "0.29", seo, id: "forged", sales: 999, created_by: "forged", version: 99 }], admin.id);
    const saved = (await persistent.snapshot()).products[0];
    assert.match(saved.id, /^MT-[a-f\d-]{36}$/);
    assert.equal(saved.price, 0.29);
    assert.equal(saved.sales, 0);
    assert.equal(saved.version, 1);
    assert.deepEqual(saved.seo, seo);
    assert.equal(connection.prepare("SELECT price_paise FROM metusk_catalog_product").get()!.price_paise, 29);
    assert.equal(connection.prepare("SELECT created_by FROM metusk_catalog_product").get()!.created_by, admin.id);
    connection.close();
    connection = new DatabaseSync(path);
    persistent = new CatalogStore(connection);
    assert.deepEqual((await persistent.snapshot()).products[0], saved);
  } finally { connection.close(); rmSync(directory, { recursive: true }); }
});

test("SEO defaults use readable unique slugs and ordinary edits preserve saved SEO", async () => {
  await store.create([{ ...product, name: "Royal & Blue" }, { ...product, name: "Royal Blue" }], admin.id);
  const snapshot = await store.snapshot();
  assert.deepEqual(snapshot.products.map(row => row.seo!.slug).sort(), ["royal-blue", "royal-blue-2"]);
  const saved = snapshot.products[0];
  await store.update(saved.id, { ...saved, seo, version: saved.version }, admin.id);
  await store.update(saved.id, { ...product, name: saved.name, price: "20", version: saved.version + 1 }, admin.id);
  assert.deepEqual((await store.snapshot()).products.find(row => row.id === saved.id)!.seo, seo);
  assert.equal(isCatalogSnapshot(await store.snapshot()), true);
  assert.equal(seoSlug("  शादी का डिज़ाइन!  "), "शादी-का-डिज़ाइन");
  assert.equal(seoSlug("❤️ Floral design"), "floral-design");
  assert.equal(seoSlug("🌸"), "design");
  assert.equal(catalogSeo({ description: "First line\nSecond line" }, "Design").description, "First line Second line");
  await store.create([{ ...product, name: "Floral  design\ncollection" }], admin.id);
  assert.equal(isCatalogSnapshot(await store.snapshot()), true);
});

test("design information persists and generated SKUs cannot be overwritten by edits", async () => {
  const details = { description: "Floral design\nIncludes editable source files.", sku: "HF-001", fileFormats: "DST, EMB, PDF", software: "Wilcom", dimensions: "200 × 280 mm" };
  await store.create([{ ...product, details }, { ...product, name: "Another design" }], admin.id);
  const saved = (await store.snapshot()).products.find(row => row.name === product.name)!;
  const storedDetails = { ...details, sku: saved.details!.sku, designNumber: saved.details!.designNumber };
  assert.deepEqual(saved.details, storedDetails);
  await store.update(saved.id, { ...product, status: "Published", version: saved.version }, admin.id);
  await store.migrate();
  const before = await store.snapshot();
  assert.equal(isCatalogSnapshot(before), true);
  assert.deepEqual(before.products.find(row => row.id === saved.id)!.details, storedDetails);
  const other = before.products.find(row => row.id !== saved.id)!;
  await store.update(other.id, { ...other, details: { ...details, sku: saved.id } }, admin.id);
  const after = await store.snapshot();
  assert.equal(after.products.find(row => row.id === other.id)!.details!.sku, other.details!.sku);
  for (const invalid of [null, [], { description: "x".repeat(5001) }, { sku: "x".repeat(101) }, { fileFormats: 42 }, { dimensions: "bad\u0000size" }]) {
    assert.equal((await handlers().create(request({ ...product, name: "Invalid metadata", details: invalid }))).status, 400);
  }
  assert.deepEqual(await store.snapshot(), after);
  assert.equal(isCatalogSnapshot({ ...before, products: [{ ...saved, details: { ...details, description: 12 } }] }), false);
});

test("automatic SKUs avoid existing codes without exceeding the validated size", () => {
  const used = new Set(["mt-1001"]);
  assert.equal(generatedProductSku("MT-1001", used), "MT-1001-2");
  assert.equal(generatedProductSku("MT-1001", used), "MT-1001-3");
  const longId = "a".repeat(100), codes = new Set([longId]);
  assert.equal(generatedProductSku(longId, codes).length, 100);
});

test("SKU migration preserves legacy codes and fills missing codes without changing other design data", async () => {
  await store.create([product], admin.id);
  const saved = (await store.snapshot()).products[0];
  const details = { ...saved.details!, sku: "LEGACY-001", description: "Keep this description" };
  database.prepare("UPDATE metusk_catalog_details SET details=?,sku_key=? WHERE product_id=?").run(JSON.stringify(details), "legacy-001", saved.id);
  await store.migrate();
  assert.deepEqual((await store.snapshot()).products[0].details, details);
  await store.update(saved.id, { ...saved, details: { ...details, sku: "forged-code" } }, admin.id);
  assert.equal((await store.snapshot()).products[0].details!.sku, "LEGACY-001");
  database.prepare("UPDATE metusk_catalog_details SET details=?,sku_key='' WHERE product_id=?").run(JSON.stringify({ ...details, sku: "" }), saved.id);
  await store.migrate();
  const restored = (await store.snapshot()).products[0];
  assert.equal(restored.details!.sku, saved.id);
  assert.equal(restored.details!.description, details.description);
  assert.equal(restored.price, saved.price);
});

test("invalid SEO and duplicate slugs cannot partially change product data", async () => {
  for (const invalid of [null, [], { title: 1 }, { title: "x".repeat(71) }, { description: "x".repeat(321) }, { imageAlt: "x".repeat(201) }, { slug: "x".repeat(121) }, { slug: "../private" }, { slug: "UPPERCASE" }, { slug: "a--b" }, { title: "bad\u0000title" }]) {
    assert.equal((await handlers().create(request({ ...product, seo: invalid }))).status, 400);
  }
  await store.create([{ ...product, seo }, { ...product, name: "Second" }], admin.id);
  const before = await store.snapshot(), second = before.products.find(row => row.name === "Second")!;
  await assert.rejects(store.update(second.id, { ...product, name: "Changed", version: second.version, seo }, admin.id), (error: CatalogError) => error.status === 409);
  assert.deepEqual(await store.snapshot(), before);
  const tampered = { ...before, products: [{ ...before.products[0], seo: { ...seo, slug: "../invalid" } }] };
  assert.equal(isCatalogSnapshot(tampered), false);
});

test("category SEO saves through the protected API and rejects stale or duplicate edits", async () => {
  assert.equal((await handlers().addCategory(request({ name: "Wedding", seo }))).status, 201);
  const before = await store.snapshot(), saved = before.categorySeo.Wedding;
  assert.deepEqual(saved, { ...seo, version: 1 });
  assert.equal((await handlers(null).updateCategorySeo(request({ name: "Wedding", seo, version: 1 }))).status, 401);
  assert.equal((await handlers({ id: "seller", role: "seller" }).updateCategorySeo(request({ name: "Wedding", seo, version: 1 }))).status, 403);
  assert.equal((await handlers().updateCategorySeo(request({ name: "Wedding", seo, version: 1 }, "https://attacker.example"))).status, 403);
  const changed = { ...seo, title: "Updated wedding designs" };
  assert.equal((await handlers().updateCategorySeo(request({ name: "Wedding", seo: changed, version: 1 }))).status, 200);
  assert.equal((await handlers().updateCategorySeo(request({ name: "Wedding", seo, version: 1 }))).status, 409);
  assert.equal((await handlers().updateCategorySeo(request({ name: "Hotfix", seo, version: 1 }))).status, 409);
  assert.equal((await handlers().updateCategorySeo(request({ name: "Wedding", seo: null, version: 2 }))).status, 400);
  assert.deepEqual((await store.snapshot()).categorySeo.Wedding, { ...changed, version: 2 });
  assert.equal(isCatalogSnapshot(await store.snapshot()), true);
});

test("SEO migration preserves old products and repeat setup preserves customized metadata", async () => {
  await store.create([product], admin.id);
  const original = (await store.snapshot()).products[0];
  database.exec("DROP TABLE metusk_catalog_seo");
  await store.migrate();
  const migrated = await store.snapshot();
  assert.equal(migrated.products[0].id, original.id);
  assert.equal(migrated.products[0].price, original.price);
  assert.equal(migrated.products[0].seo!.slug, "fresh-design");
  await store.update(original.id, { ...product, seo, version: original.version }, admin.id);
  const customized = await store.snapshot();
  await store.migrate();
  assert.deepEqual(await store.snapshot(), customized);
});

test("server validation rejects malformed money, names, statuses and categories without saving anything", async () => {
  for (const price of ["", "NaN", "Infinity", "1e3", "0x10", "1.001", "-1", "1000000.01", null, true]) {
    await assert.rejects(store.create([{ ...product, price }], admin.id), CatalogError);
  }
  for (const input of [null, [], {}, { ...product, name: " " }, { ...product, name: "x".repeat(101) }, { ...product, name: "a\u0000b" }, { ...product, category: "missing" }, { ...product, status: "admin" }]) {
    await assert.rejects(store.create([input], admin.id), CatalogError);
  }
  assert.equal((await store.snapshot()).products.length, 0);
  await store.create([{ ...product, price: 0 }, { ...product, name: "Maximum", price: "1000000.00" }], admin.id);
  assert.deepEqual((await store.snapshot()).products.map((item) => item.price).sort((a, b) => a - b), [0, 1000000]);
});

test("custom categories persist, normalize lookup and work in the existing CSV preview", async () => {
  await store.addCategory(" Digital Prints ");
  await assert.rejects(store.addCategory("digital prints"), (error: CatalogError) => error.status === 409);
  const categories = await store.categories();
  const rows = previewProductImport("name,category,price,status\nCustom,digital prints,1.25,Published", [], categories);
  assert.equal(rows[0].errors.length, 0);
  await store.create(rows.map((row) => row.product), admin.id);
  const snapshot = await store.snapshot();
  assert.equal(snapshot.products[0].category, "Digital Prints");
  assert.equal(isCatalogSnapshot(snapshot), true);
  await assert.rejects(store.addCategory("x".repeat(81)), CatalogError);
  await assert.rejects(store.addCategory(" "), CatalogError);
  await assert.rejects(store.addCategory("All"), /reserved/);
});

test("bulk imports are atomic and reject duplicates, concurrent retries and oversized batches", async () => {
  await store.create([product], admin.id);
  await assert.rejects(store.create([{ ...product, name: "Would be partial" }, { ...product, name: " fresh DESIGN " }], admin.id), (error: CatalogError) => error.status === 409);
  assert.equal((await store.snapshot()).products.length, 1);
  const results = await Promise.allSettled([store.create([{ ...product, name: "Concurrent" }], admin.id), store.create([{ ...product, name: "Concurrent" }], admin.id)]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal((await store.snapshot()).products.length, 2);
  await assert.rejects(store.create([], admin.id), CatalogError);
  await assert.rejects(store.create(Array.from({ length: 501 }, (_, i) => ({ ...product, name: `Item ${i}` })), admin.id), CatalogError);
  await store.create(Array.from({ length: 500 }, (_, i) => ({ ...product, name: `Item ${i}` })), admin.id);
  assert.equal((await store.snapshot()).products.length, 502);
});

test("a stale edit cannot overwrite another administrator's changes", async () => {
  await store.create([product], admin.id);
  const saved = (await store.snapshot()).products[0];
  const results = await Promise.allSettled([
    store.update(saved.id, { ...product, name: "First editor", version: saved.version }, "admin-2"),
    store.update(saved.id, { ...product, name: "Second editor", version: saved.version }, "admin-3"),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
  assert.equal(rejected.reason.status, 409);
  const updated = (await store.snapshot()).products[0];
  assert.equal(updated.name, "First editor");
  assert.equal(updated.version, 2);
  assert.equal(database.prepare("SELECT updated_by FROM metusk_catalog_product").get()!.updated_by, "admin-2");
  await assert.rejects(store.update(saved.id, product, admin.id), CatalogError);
  await assert.rejects(store.update("missing", { ...product, version: 1 }, admin.id), (error: CatalogError) => error.status === 404);
});

test("catalogue reads and writes require a server-verified administrator", async () => {
  for (const user of [null, { id: "pending", role: "pending" }, { id: "seller", role: "seller" }]) {
    const expected = user ? 403 : 401;
    const api = handlers(user);
    assert.equal((await api.list(request())).status, expected);
    assert.equal((await api.categories(request())).status, expected);
    assert.equal((await api.create(request(product))).status, expected);
    assert.equal((await api.addCategory(request({ name: "Forbidden" }))).status, expected);
    assert.equal((await api.update(request({ ...product, version: 1 }), "missing")).status, expected);
    assert.equal((await api.import(request({ products: [product] }))).status, expected);
  }
  const response = await handlers().list(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(isCatalogSnapshot(await response.json()), true);
});

test("mutation origin checks reject cross-site requests and accept both local aliases", async () => {
  for (const from of ["https://attacker.example", "null", "", "http://localhost:3001"]) {
    assert.equal((await handlers().create(request(product, from))).status, 403);
  }
  assert.equal((await handlers().create(request(product, origin, { "Sec-Fetch-Site": "cross-site" }))).status, 403);
  assert.equal((await handlers().create(request(product, localOrigin))).status, 201);
  const category = await handlers().addCategory(request({ name: "Secure category" }, origin));
  assert.equal(category.status, 201);
  assert.equal(isCatalogSnapshot(await category.json()), true);
  const saved = (await store.snapshot()).products[0];
  assert.equal((await handlers().update(request({ ...product, price: "9.99", version: saved.version }, localOrigin), saved.id)).status, 200);
  assert.equal((await handlers().import(request({ products: [{ ...product, name: "Batch" }] }, localOrigin))).status, 201);
});

test("JSON requests are bounded and malformed bodies do not change the catalogue", async () => {
  const api = handlers();
  assert.equal((await api.create(request(product, origin, { "Content-Type": "text/plain" }))).status, 415);
  assert.equal((await api.create(new Request(`${origin}/api/admin/products`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: "{" }))).status, 400);
  assert.equal((await api.create(request(product, origin, { "Content-Length": String(1024 * 1024 + 1) }))).status, 413);
  assert.equal((await api.create(request({ ...product, extra: "x".repeat(1024 * 1024) }))).status, 413);
  assert.equal((await api.import(request({ products: [{ ...product, name: "Valid" }, { ...product, price: -1 }] }))).status, 400);
  assert.equal((await store.snapshot()).products.length, 0);
});

test("response validation rejects malformed records, duplicate IDs and browser-demo snapshots", async () => {
  await store.create([product], admin.id);
  const snapshot = await store.snapshot();
  assert.equal(isCatalogSnapshot(snapshot), true);
  assert.equal(isCatalogSnapshot({ ...snapshot, source: "demo" }), false);
  assert.equal(isCatalogSnapshot({ ...snapshot, products: [...snapshot.products, ...snapshot.products] }), false);
  for (const change of [{ price: -1 }, { version: 0 }, { category: "missing" }, { status: "unknown" }, { createdAt: "invalid" }, { color: "url(javascript:bad)" }]) {
    assert.equal(isCatalogSnapshot({ ...snapshot, products: [{ ...snapshot.products[0], ...change }] }), false);
  }
});

test("seller account generates sequential design numbers and SKUs, with ownership and codes preserved on edit", async () => {
  for (const id of ["seller-one", "seller-two"]) database.prepare("INSERT INTO metusk_seller(id,name,email,store_name,updated_at) VALUES(?,?,?,?,?)").run(id, id, `${id}@example.test`, id, new Date().toISOString());
  const details = { shortDescription: "Quick summary", description: "CDR source", keywords: "floral, hotfix", styleCode: "STYLE-01", leadTime: "Instant download", parentSku: "PARENT-1", marginPrice: "12.25", sku: "forged", designNumber: "forged" };
  await store.create([{ ...product, name: "First", sellerId: "seller-one", details }, { ...product, name: "Second", sellerId: "seller-one", details }, { ...product, name: "Third", sellerId: "seller-two", details }], admin.id);
  let saved = await store.snapshot();
  const first = saved.products.find(row => row.name === "First")!, second = saved.products.find(row => row.name === "Second")!, third = saved.products.find(row => row.name === "Third")!;
  assert.equal(first.details!.designNumber, "D-seller-one-000001"); assert.equal(first.details!.sku, "SKU-D-seller-one-000001");
  assert.equal(second.details!.designNumber, "D-seller-one-000002"); assert.equal(third.details!.designNumber, "D-seller-two-000001");
  assert.equal(first.sellerId, "seller-one");
  for (const [key, value] of Object.entries(details).filter(([key]) => !["sku", "designNumber"].includes(key))) assert.equal(first.details![key as keyof typeof first.details], value);
  await store.update(first.id, { ...first, details: { ...details, sku: "replacement", designNumber: "replacement" } }, admin.id);
  saved = await store.snapshot();
  assert.equal(saved.products.find(row => row.id === first.id)!.details!.sku, first.details!.sku);
  assert.equal(saved.products.find(row => row.id === first.id)!.details!.designNumber, first.details!.designNumber);
  await assert.rejects(store.update(first.id, { ...first, version: first.version + 1, sellerId: "seller-two" }, admin.id), /ownership/);
  const before = await store.snapshot();
  await assert.rejects(store.create([{ ...product, name: "Unknown seller", sellerId: "missing" }], admin.id), /Seller account not found/);
  assert.deepEqual(await store.snapshot(), before);
  for (const invalid of [{ marginPrice: "-1" }, { marginPrice: "1.001" }, { marginPrice: 12 }, { keywords: "x".repeat(1001) }, { styleCode: "x".repeat(101) }]) await assert.rejects(store.create([{ ...product, details: invalid }], admin.id));
  await store.migrate(); assert.deepEqual(await store.snapshot(), before);
});
