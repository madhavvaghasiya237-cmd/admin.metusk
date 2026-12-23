import test from "node:test";
import assert from "node:assert/strict";
import { initialProducts, isProduct, toCsv } from "../lib/data.ts";
import { completeProductImport, createImportedProducts, createProductCsvTemplate, previewProductImport, productCsvHeaders, productImportHeaders } from "../lib/product-import.ts";

import type { ProductImportProgress, ProductImportRow } from "../lib/product-import.ts";
import { restoreAdminDemo, saveDemoCatalog } from "../lib/admin-demo.ts";
import type { CatalogProduct } from "../lib/catalog.ts";

const header = "name,category,price,status\r\n";

test("template imports normalize categories and default blank status to Draft", () => {
  const csv = "\uFEFF" + toCsv([productImportHeaders, ["New Floral Design", "hotfix", "799.50", ""], ["New Threadwork", "EMBROIDERY", "0", "published"]]);
  const rows = previewProductImport(csv, initialProducts);
  assert.ok(rows.every((row) => !row.errors.length));
  assert.equal(rows[0].product?.status, "Draft");
  assert.equal(rows[0].product?.price, 799.5);
  assert.equal(rows[1].product?.category, "Embroidery");
  assert.equal(rows[1].product?.status, "Published");
  const products = createImportedProducts(rows, initialProducts);
  assert.equal(products.length, 2);
  assert.ok(products.every(isProduct));
  assert.equal(new Set(products.map((product) => product.id)).size, 2);
  assert.ok(products.every((product) => product.sales === 0));
  assert.equal(initialProducts.length, 8);
});

test("CSV parsing handles quoted commas, escaped quotes, newlines, CRLF and blank lines", () => {
  const rows = previewProductImport(header + '\r\n"Floral, \"\"Royal\"\"\nDesign",Jacquard,12.25,Draft\r\n\r\nPlain,Beads,5,Published\r\n', []);
  assert.equal(rows[0].product?.name, 'Floral, "Royal"\nDesign');
  assert.deepEqual(rows.map((row) => row.line), [3, 6]);
  assert.ok(rows.every((row) => !row.errors.length));
  assert.equal(previewProductImport('name,category,price\nSimple,Hotfix,1', [])[0].product?.status, "Draft");
  assert.equal(previewProductImport('price,status,category,name\n2,Draft,Beads,Reordered', [])[0].product?.name, "Reordered");
});

test("invalid rows show all errors and block the entire import", () => {
  const rows = previewProductImport(header + "Good,Hotfix,1,Draft\n,Unknown,-2,Live\nExtra,Beads,1,Draft,unexpected", []);
  assert.equal(rows[1].errors.length, 4);
  assert.match(rows[2].errors.join(" "), /Expected 4 columns/);
  assert.throws(() => createImportedProducts(rows, []), /Fix every row/);
  assert.throws(() => createImportedProducts([], []), /Fix every row/);
  for (const price of ["", "NaN", "Infinity", "0x10", "1e3", "1.001", "1000000.01", "₹100", "-1"]) {
    assert.match(previewProductImport(header + `Bad,Hotfix,${price},Draft`, [])[0].errors.join(" "), /Price must/);
  }
  assert.equal(previewProductImport(header + "Maximum,Hotfix,1000000,Published", [])[0].errors.length, 0);
  assert.match(previewProductImport(header + `${"x".repeat(101)},Hotfix,1,Draft`, [])[0].errors.join(" "), /Name must/);
});

test("duplicates in the catalogue and file are rejected without changing existing products", () => {
  const rows = previewProductImport(header + " royal floral hotfix ,HOTFIX,2,Draft\nNew,Beads,1,Draft\n new ,beads,2,Published\nNew,Jacquard,1,Draft", initialProducts);
  assert.match(rows[0].errors.join(" "), /already exists/);
  assert.match(rows[2].errors.join(" "), /Duplicate/);
  assert.equal(rows[3].errors.length, 0);
  const valid = previewProductImport(header + "New,Beads,1,Draft", []);
  const imported = createImportedProducts(valid, []);
  assert.throws(() => createImportedProducts(valid, imported), /catalogue changed/);
});

test("empty files, malformed CSV, bad headers and limits fail with actionable errors", () => {
  for (const csv of ["", "\uFEFF\n , , "]) assert.throws(() => previewProductImport(csv, []), /empty/);
  assert.throws(() => previewProductImport(header, []), /at least one/);
  for (const csv of ["name,price\nA,2", "name,name,price\nA,A,2", "name,category,price,image\nA,Beads,1,a.png"]) assert.throws(() => previewProductImport(csv, []), /template columns/);
  assert.throws(() => previewProductImport(header + '"Unclosed,Hotfix,2,Draft', []), /closing quote/);
  assert.throws(() => previewProductImport(header + '"Closed"oops,Hotfix,2,Draft', []), /unexpected text/);
  assert.throws(() => previewProductImport(header + 'Bad"quote,Hotfix,2,Draft', []), /quote the entire cell/);
  assert.throws(() => previewProductImport("x".repeat(1024 * 1024 + 1), []), /1 MB/);
  const csv = header + Array.from({ length: 500 }, (_, i) => `Product ${i},Hotfix,1,Draft`).join("\n");
  assert.equal(createImportedProducts(previewProductImport(csv, []), []).length, 500);
  assert.throws(() => previewProductImport(csv + "\nOverflow,Hotfix,1,Draft", []), /500 products/);
});

test("error reports escape formula-like names with the existing CSV protection", () => {
  const [row] = previewProductImport(header + "=SUM(A1),Bad,invalid,Draft", []);
  const csv = toCsv([[row.line, ...row.values, row.errors.join(" ")]]);
  assert.match(csv, /"'=SUM\(A1\)"/);
});

test("CSV template contains the complete design fields and leaves generated codes blank", () => {
  const template = createProductCsvTemplate(["Hotfix", "Embroidery"]);
  const [row] = previewProductImport(template, []);
  assert.equal(template.charCodeAt(0), 0xfeff);
  assert.equal(row.errors.length, 0);
  assert.equal(row.values.length, productCsvHeaders.length);
  assert.equal(row.thumbnail, "design-001.jpg"); assert.equal(row.zipFile, "design-001.zip");
  assert.deepEqual(row.values.slice(-2), ["", ""]);
  const values = ["फूल, Royal", "hotfix", "799.25", "published", "125.50", "Short summary", "Full description\nCDR included", "floral, wedding", "STYLE-01", "Instant download", "PARENT-01", "front.JPG", "source.zip", "", ""];
  const [filled] = previewProductImport(toCsv([productCsvHeaders, values]), []);
  assert.deepEqual(filled.errors, []);
  assert.deepEqual(filled.product?.details, { description: values[6], sku: "", fileFormats: "", software: "", dimensions: "", marginPrice: "125.50", shortDescription: values[5], keywords: values[7], styleCode: values[8], leadTime: values[9], parentSku: values[10] });
  assert.equal(filled.product?.price, 799.25); assert.equal(filled.product?.status, "Published");
  for (const [index, value, message] of [[4, "-1", /Margin price/], [4, "1.001", /Margin price/], [5, "x".repeat(501), /Short description/], [11, "one.jpg|two.jpg", /filename/], [11, "image.avif", /AVIF/], [11, "../image.jpg", /without folders/], [12, "source.cdr", /inside this archive/], [13, "manual", /generated/], [14, "manual", /generated/]] as const) {
    const invalid = [...values]; invalid[index] = value;
    assert.match(previewProductImport(toCsv([productCsvHeaders, invalid]), [])[0].errors.join(" "), message);
  }
});

test("bulk file retry reuses created IDs, skips finished rows and publishes only after uploading", async () => {
  const rows = previewProductImport(header + "One,Hotfix,1,Published\nTwo,Beads,2,Published", []);
  const progress: ProductImportProgress = { uploaded: new Set(), published: new Set() };
  let creates = 0, fail = true;
  const uploads: string[] = [], published: string[] = [], counts: number[] = [];
  const actions = {
    create: async (input: ProductImportRow[]) => { creates++; assert.ok(input.every(row => row.product?.status === "Draft")); return input.map((row, index) => ({ ...row.product!, id: `id-${index}`, version: 1 } as CatalogProduct)); },
    upload: async (id: string) => { uploads.push(id); if (id === "id-1" && fail) { fail = false; throw new Error("No storage"); } },
    publish: async (product: CatalogProduct) => { assert.ok(progress.uploaded.has(product.id)); published.push(product.id); },
    changed: (count: number) => counts.push(count),
  };
  await assert.rejects(completeProductImport(rows, [{}, {}], progress, actions), /Row 3.*Retry remaining/);
  assert.equal(creates, 1); assert.deepEqual(published, ["id-0"]);
  assert.equal(await completeProductImport(rows, [{}, {}], progress, actions), 2);
  assert.equal(creates, 1); assert.deepEqual(uploads, ["id-0", "id-1", "id-1"]);
  assert.deepEqual(published, ["id-0", "id-1"]); assert.equal(counts.at(-1), 2);
  await completeProductImport(rows, [{}, {}], progress, actions);
  assert.equal(uploads.length, 3); assert.equal(published.length, 2);
});

test("full CSV import keeps demo details and seller codes while staging files before publishing", async () => {
  const sellers = [{ id: "seller-one", name: "Seller", storeName: "Seller designs" }];
  let catalog = restoreAdminDemo();
  const rows = previewProductImport(toCsv([productCsvHeaders, ["Full import", "Hotfix", "799.50", "Published", "125.25", "Brief", "Full description", "floral, wedding", "STYLE-1", "Instant", "PARENT-1", "front.jpg", "design.zip", "", ""]]), catalog.products).map(row => ({ ...row, product: { ...row.product!, sellerId: sellers[0].id } }));
  const progress: ProductImportProgress = { uploaded: new Set(), published: new Set() };
  await completeProductImport(rows, [{}], progress, {
    create: async input => {
      catalog = { ...catalog, ...saveDemoCatalog(catalog.products, catalog.categories, "/api/admin/products/import", { products: input.map(row => row.product) }, new Date(), catalog.categorySeo, sellers) };
      return [catalog.products[0]];
    },
    upload: async id => { assert.equal(catalog.products.find(product => product.id === id)!.status, "Draft"); },
    publish: async product => { catalog = { ...catalog, ...saveDemoCatalog(catalog.products, catalog.categories, `/api/admin/products/${product.id}`, { ...product, status: "Published" }, new Date(), catalog.categorySeo, sellers) }; },
    changed: () => {},
  });
  const restored = restoreAdminDemo(JSON.parse(JSON.stringify(catalog))), saved = restored.products.find(product => product.name === "Full import")!;
  assert.equal(saved.status, "Published"); assert.equal(saved.price, 799.5);
  assert.equal(saved.details!.marginPrice, "125.25"); assert.equal(saved.details!.keywords, "floral, wedding");
  assert.equal(saved.details!.sku, "SKU-D-seller-one-000001"); assert.equal(saved.details!.description, "Full description");
});

test("Excel separator hints round-trip CSV without becoming product headers or changing file row numbers", () => {
  const template = createProductCsvTemplate(["Hotfix"]);
  assert.ok(template.startsWith("\uFEFFsep=,\r\n"));
  const [row] = previewProductImport(template, []);
  assert.equal(row.line, 3); assert.deepEqual(row.errors, []);
  const semicolon = '\uFEFFsep=;\r\nname;category;price;status\r\n"Floral; wedding";Hotfix;799.50;Draft';
  const [semicolonRow] = previewProductImport(semicolon, []);
  assert.equal(semicolonRow.product?.name, "Floral; wedding"); assert.equal(semicolonRow.line, 3);
  assert.equal(previewProductImport('sep=,\nname,category,price\n"First\nSecond",Hotfix,1', [])[0].product?.name, "First\nSecond");
  assert.throws(() => previewProductImport('sep=|\nname|category|price\nA|Hotfix|1', []), /template columns/);
});
