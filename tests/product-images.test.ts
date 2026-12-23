import test from "node:test";
import assert from "node:assert/strict";
import { addProductImportFiles, matchProductImportFiles, productImageLimit, productImageMime, productZipMime, prepareProductImage, validateProductFiles, saveProductFiles, readDemoProductImages, readDemoProductFile } from "../lib/product-files.ts";
import { previewProductImport } from "../lib/product-import.ts";
import { parseProductDetailsLocation } from "../lib/catalog.ts";

test("product details bookmarks accept product IDs and reject other or malformed locations", () => {
  assert.equal(parseProductDetailsLocation("#products/MT-1001"), "MT-1001");
  for (const hash of ["#products", "#products/", "#products/../private", "#products/a/details", `#products/${"a".repeat(101)}`]) {
    assert.equal(parseProductDetailsLocation(hash), null);
  }
});

test("image batches reject duplicates and excessive counts before any storage work", async () => {
  const image = new File([new Uint8Array([137,80,78,71,13,10,26,10])], "preview.png");
  await assert.rejects(validateProductFiles({ images: Array(11).fill(image) }), /10 preview images/);
  await assert.rejects(validateProductFiles({ images: [image, image] }), /different filenames/);
  await assert.rejects(productImageMime(new File([image], "../preview.png")), /without paths/);
});

test("design files require ZIP signatures and reject disguised files", async () => {
  assert.equal(await productZipMime(new File([new Uint8Array([80,75,3,4,0])], "design.zip")), "application/zip");
  for (const file of [new File([], "empty.zip"), new File(["not a zip"], "fake.zip"), new File([new Uint8Array([80,75,3,4])], "design.exe")]) await assert.rejects(productZipMime(file), /ZIP/);
});

test("preview images require matching raster signatures, extensions and bounded file size", async () => {
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const jpeg = new Uint8Array([255, 216, 255, 224]);
  assert.equal(await productImageMime(new File([png], "Design.PNG")), "image/png");
  assert.equal(await productImageMime(new File([jpeg], "design.jpeg")), "image/jpeg");
  for (const file of [new File([], "empty.png"), new File([png], "fake.jpg"), new File(["<svg></svg>"], "fake.png"), new File([png], "image.svg"), new File([new Uint8Array(productImageLimit + 1)], "large.png")]) {
    await assert.rejects(productImageMime(file), /image/);
  }
});

test("common image signatures and aliases are supported while renamed AVIF files are blocked", async () => {
  const encoder = new TextEncoder();
  for (const [name, bytes, mime] of [
    ["preview.webp", encoder.encode("RIFF0000WEBP"), "image/webp"],
    ["bitmap.bmp", encoder.encode("BM"), "image/bmp"],
    ["scan.tif", new Uint8Array([73,73,42,0]), "image/tiff"],
    ["drawing.svg", encoder.encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'), "image/svg+xml"],
    ["photo.jfif", new Uint8Array([255,216,255]), "image/jpeg"],
  ] as const) assert.equal(await productImageMime(new File([bytes], name)), mime);
  for (const file of [new File(["GIF89a"], "animation.gif"), new File(["GIF89a"], "hidden.png"), new File([new Uint8Array([0,0,1,0])], "icon.ico"), new File([new Uint8Array([0,0,2,0])], "cursor.cur"), new File([new Uint8Array([137,80,78,71,13,10,26,10])], "fake.png", {type:"image/gif"})]) await assert.rejects(productImageMime(file), /GIF and icon images are not allowed/);
  const avif = encoder.encode("\0\0\0\x18ftypmif1\0\0\0\0avifmiaf");
  for (const file of [new File([avif], "hidden.png"), new File([avif], "hidden.webp"), new File(["not an image"], "image.AVIF"), new File(["GIF89a"], "fake.gif", {type:"image/avif"})]) await assert.rejects(productImageMime(file), /AVIF images are not allowed/);
  await assert.rejects(productImageMime(new File([encoder.encode("GIF89a")], "spoof.webp")), /GIF and icon images are not allowed/);
});

test("SVG/TIFF preparation uses the authenticated converter and preserves meaningful failure messages", async (t) => {
  const file = new File(['<svg width="2" height="2"></svg>'], "drawing.svg", {type:"image/svg+xml"});
  const png = new Uint8Array([137,80,78,71,13,10,26,10]);
  const mocked = t.mock.method(globalThis, "fetch", async (path: Parameters<typeof fetch>[0], options?: Parameters<typeof fetch>[1]) => {
    assert.equal(path, "/api/admin/images/prepare");assert.equal(options?.method, "POST");assert.equal(options?.body, file);
    return new Response(png, {headers:{"Content-Type":"image/png"}});
  });
  const prepared = await prepareProductImage(file);
  assert.equal(prepared.name, "drawing.svg.png");assert.equal(prepared.type, "image/png");assert.equal(await productImageMime(prepared), "image/png");
  mocked.mock.mockImplementation(async () => Response.json({error:"This image could not be opened."}, {status:415}));
  await assert.rejects(prepareProductImage(file), /This image could not be opened/);
});

test("live image changes validate before removal and upload replacements and ZIPs through the API", async (t) => {
  const bitmapDescriptor = Object.getOwnPropertyDescriptor(globalThis, "createImageBitmap");
  Object.defineProperty(globalThis, "createImageBitmap", { configurable: true, value: async () => ({ close() {} }) });
  t.after(() => { if (bitmapDescriptor) Object.defineProperty(globalThis, "createImageBitmap", bitmapDescriptor); else Reflect.deleteProperty(globalThis, "createImageBitmap"); });
  const calls: { path: string; options: RequestInit | undefined }[] = [];
  t.mock.method(globalThis, "fetch", async (path: Parameters<typeof fetch>[0], options?: RequestInit) => {
    calls.push({ path: String(path), options });
    return Response.json({ saved: true });
  });
  const image = new File([new Uint8Array([137,80,78,71,13,10,26,10])], "replacement.png");
  const design = new File([new Uint8Array([80,75,3,4])], "design.zip");
  await saveProductFiles("product", { removedImageNames: ["first.png"], images: [image], design });
  assert.deepEqual(calls.map(call => call.path), ["/api/admin/products/product/images/remove", "/api/admin/products/product/uploads", "/api/admin/products/product/uploads"]);
  assert.deepEqual(JSON.parse(String(calls[0].options?.body)), { names: ["first.png"] });
  assert.equal(calls[1].options?.body, image);
  assert.equal(calls[2].options?.body, design);
  calls.length = 0;
  await assert.rejects(saveProductFiles("product", { removedImageNames: ["first.png"], images: [new File(["invalid"], "bad.png")] }), /valid/);
  assert.equal(calls.length, 0, "invalid replacement must never remove saved files");
});

test("bulk assets match one thumbnail and ZIP by filename and reject missing or ambiguous files", () => {
  const rows = previewProductImport('design_name,category,sell_price,thumbnail,zip_file\nOne,Hotfix,1,front.jpg,one.zip\nTwo,Beads,2,back.png,two.zip', []);
  const image = new File(["image"], "FRONT.JPG"), zip = new File(["zip"], "one.zip");
  const matched = matchProductImportFiles(rows, [image, zip]);
  assert.deepEqual(matched[0].errors, []); assert.deepEqual(matched[0].files.images, [image]); assert.equal(matched[0].files.design, zip);
  assert.equal(matched[1].errors.length, 2); assert.match(matched[1].errors.join(" "), /back.png.*two.zip/);
  const duplicate = matchProductImportFiles(rows, [image, new File(["second"], "front.jpg"), zip]);
  assert.match(duplicate[0].errors.join(" "), /More than one file/); assert.equal(duplicate[0].files.images?.length, 0);
  assert.deepEqual(matchProductImportFiles(previewProductImport('name,category,price\nNo files,Beads,1', []), [image])[0].errors, []);
});

test("adding separate image and ZIP folders keeps earlier selections and both products become ready", () => {
  const rows = previewProductImport('design_name,category,sell_price,thumbnail,zip_file\nOne,Hotfix,58,front.jpg,3.cdr.zip\nTwo,Beads,90,back.jpg,4.cdr.zip', []);
  const images = [new File(["image"], "front.jpg"), new File(["image"], "back.jpg")];
  const zips = [new File(["zip"], "3.cdr.zip"), new File(["zip"], "4.cdr.zip")];
  const first = addProductImportFiles([], images), complete = addProductImportFiles(first, zips);
  assert.equal(first.length, 2); assert.equal(complete.length, 4);
  assert.ok(matchProductImportFiles(rows, complete).every(row => !row.errors.length));
  assert.equal(addProductImportFiles(complete, zips).length, 4);
  assert.ok(matchProductImportFiles(rows, addProductImportFiles(zips, images)).every(row => !row.errors.length));
  const replacement = new File(["new image"], "FRONT.JPG");
  const replaced = addProductImportFiles(complete, [replacement]);
  assert.equal(replaced.length, 4); assert.equal(matchProductImportFiles(rows, replaced)[0].files.images![0], replacement);
  const duplicates = addProductImportFiles(complete, [images[0], replacement]);
  assert.match(matchProductImportFiles(rows, duplicates)[0].errors.join(" "), /More than one file/);
});

test("import filenames match macOS Unicode and WhatsApp timestamp spaces without hiding ambiguous files", () => {
  const rows = previewProductImport('design_name,category,sell_price,thumbnail,zip_file\nOne,Hotfix,58,WhatsApp Image 2026-12-18 at 3.41.28 PM.jpeg,café.zip', []);
  const image = new File(["image"], "WhatsApp Image 2026-12-18 at 3.41.28\u202fPM.jpeg");
  const zip = new File(["zip"], "cafe\u0301.zip");
  assert.deepEqual(matchProductImportFiles(rows, [image, zip])[0].errors, []);
  const duplicate = new File(["other"], "WhatsApp Image 2026-12-18 at 3.41.28 PM.jpeg");
  assert.match(matchProductImportFiles(rows, [image, duplicate, zip])[0].errors.join(" "), /More than one file/);
});
