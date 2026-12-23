import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { strToU8, zipSync, unzipSync } from "fflate";
import { createProductTemplate, createProductErrorWorkbook, previewProductWorkbook } from "../lib/product-workbook.ts";
import { previewProductImport, productCsvHeaders, productImportHeaders } from "../lib/product-import.ts";

const categories = ["Hotfix", "Embroidery", "Custom Designs"];
async function workbook(rows: ExcelJS.CellValue[][]) {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Products").addRows(rows);
  return new Uint8Array(await book.xlsx.writeBuffer());
}

test("Excel template is a real XLSX with INR formatting, editable examples, categories and instructions", async () => {
  const bytes = await createProductTemplate(categories);
  assert.deepEqual([...bytes.slice(0, 4)], [80, 75, 3, 4]);
  const sheetXml = new TextDecoder().decode(unzipSync(bytes)["xl/worksheets/sheet1.xml"]);
  const drawing = sheetXml.indexOf("<legacyDrawing"), tables = sheetXml.indexOf("<tableParts");
  assert.ok(drawing < 0 || drawing < tables, "Legacy drawings must precede table parts for Excel to load the worksheet.");
  const book = new ExcelJS.Workbook(); await book.xlsx.load(bytes.buffer);
  assert.deepEqual(book.worksheets.map(sheet => sheet.name), ["Products", "Categories", "Instructions"]);
  const sheet = book.getWorksheet("Products")!;
  assert.deepEqual(Array.from(sheet.getRow(1).values as ExcelJS.CellValue[]).slice(1), productCsvHeaders);
  assert.equal(sheet.getCell("A1").font.name, "Arial");assert.equal(sheet.getCell("A1").font.bold, true);
  assert.equal(sheet.getCell("C2").value, 799);assert.ok(sheet.getCell("C2").numFmt.includes("₹"));
  assert.deepEqual(sheet.getCell("B2").dataValidation.formulae, ["ProductCategories"]);
  assert.deepEqual(sheet.getCell("D501").dataValidation.formulae, ['"Draft,Published"']);
  assert.equal(sheet.views[0].state, "frozen");
  const table = sheet.getTable("ProductsTable") as unknown as { table: { columns: { filterButton: boolean }[] } };
  assert.equal(sheet.getTables().length, 1); assert.equal(table.table.columns.length, 15);
  assert.ok(table.table.columns.every(column => column.filterButton));
  assert.equal(sheet.getCell("L2").value, "design-001.jpg"); assert.equal(sheet.getCell("M2").value, "design-001.zip");
  assert.ok(!sheet.getCell("A2").isMerged); assert.equal(sheet.getCell("N2").value || "", ""); assert.equal(sheet.getCell("O2").value || "", "");
  const rows = await previewProductWorkbook(bytes, [], categories);
  assert.equal(rows.length, 2);assert.ok(rows.every(row => !row.errors.length));
  assert.equal(rows[0].product?.price, 799);assert.equal(rows[1].product?.status, "Draft");
  await assert.rejects(createProductTemplate([]), /category/);
});

test("edited Excel values preserve row numbers, Unicode, numeric INR and existing import validation", async () => {
  const bytes = await workbook([productImportHeaders, ["फूल, Royal\nDesign", "custom designs", 799.5, ""], [], ["Second", "Hotfix", 0, "published"]]);
  const rows = await previewProductWorkbook(bytes, [], categories);
  assert.deepEqual(rows.map(row => row.line), [2, 4]);
  assert.equal(rows[0].product?.name, "फूल, Royal\nDesign");assert.equal(rows[0].product?.category, "Custom Designs");
  assert.equal(rows[0].product?.price, 799.5);assert.equal(rows[0].product?.status, "Draft");
  assert.equal(rows[1].product?.status, "Published");
  const reordered = await previewProductWorkbook(await workbook([["price", "category", "name"], [50.25, "Hotfix", "Reordered"]]), [], categories);
  assert.equal(reordered[0].product?.price, 50.25);assert.equal(reordered[0].product?.status, "Draft");
  const bad = await previewProductWorkbook(await workbook([productImportHeaders, ["A", "Unknown", 1.001, "Live"], ["New", "Hotfix", 1, "Draft"], ["new", "hotfix", 2, "Draft"]]), [], categories);
  assert.equal(bad[0].errors.length, 3);assert.match(bad[2].errors.join(" "), /Duplicate/);
});

test("Excel input rejects formulas, dates, incorrect columns and oversized product counts", async () => {
  await assert.rejects(previewProductWorkbook(await workbook([productImportHeaders, ["A", "Hotfix", {formula:"1+1", result:2}, "Draft"]]), [], categories), /Row 2.*plain text or numbers/);
  await assert.rejects(previewProductWorkbook(await workbook([productImportHeaders, ["A", "Hotfix", new Date(), "Draft"]]), [], categories), /plain text or numbers/);
  await assert.rejects(previewProductWorkbook(await workbook([["name", "price"], ["A", 1]]), [], categories), /template columns/);
  await assert.rejects(previewProductWorkbook(await workbook([productImportHeaders, ["A", "Hotfix", 1, "Draft", "extra"]]), [], categories), /template columns/);
  const rows = Array.from({length:500}, (_, index) => [`Product ${index}`, "Hotfix", 1, "Draft"]);
  assert.equal((await previewProductWorkbook(await workbook([productImportHeaders, ...rows]), [], categories)).length, 500);
  await assert.rejects(previewProductWorkbook(await workbook([productImportHeaders, ...rows, ["Overflow", "Hotfix", 1, "Draft"]]), [], categories), /500 products/);
});

test("Excel input bounds ZIP expansion and sparse or huge named ranges before parsing", async () => {
  await assert.rejects(previewProductWorkbook(strToU8("name,category,price"), [], categories), /valid.*xlsx/);
  await assert.rejects(previewProductWorkbook(new Uint8Array(1024*1024+1), [], categories), /1 MB/);
  const expanded = zipSync({"oversized.xml":new Uint8Array(10*1024*1024+1)});
  await assert.rejects(previewProductWorkbook(expanded, [], categories), /too complex|too large/);
  const sparse = zipSync({"xl/worksheets/sheet1.xml":strToU8('<worksheet><sheetData><row r="1"><c r="XFD1048576"><v>1</v></c></row></sheetData></worksheet>')});
  await assert.rejects(previewProductWorkbook(sparse, [], categories), /too complex/);
  const names = zipSync({"xl/workbook.xml":strToU8('<workbook><definedNames><definedName name="Big">Products!$A$1:$XFD$1048576</definedName></definedNames></workbook>')});
  await assert.rejects(previewProductWorkbook(names, [], categories), /too complex/);
});

test("Excel error reports keep formula-like product names as literal text", async () => {
  const rows = previewProductImport("name,category,price,status\n=SUM(A1),Unknown,invalid,Draft", []);
  const bytes = await createProductErrorWorkbook(rows);
  const book = new ExcelJS.Workbook(); await book.xlsx.load(bytes.buffer);
  const sheet = book.getWorksheet("Import errors")!;
  assert.equal(sheet.getCell("B2").value, "=SUM(A1)");assert.equal(sheet.getCell("B2").type, ExcelJS.ValueType.String);
  assert.ok(String(sheet.getCell("F2").value).includes("Category must"));
});

test("full formatted Excel rows round-trip all design details and preserve text codes", async () => {
  const book = new ExcelJS.Workbook(); await book.xlsx.load((await createProductTemplate(categories)).buffer);
  const sheet = book.getWorksheet("Products")!;
  sheet.getCell("E2").value = 125.50;
  sheet.getCell("I2").value = "000123";
  sheet.getCell("K2").value = "000456";
  const [row] = await previewProductWorkbook(new Uint8Array(await book.xlsx.writeBuffer()), [], categories);
  assert.deepEqual(row.errors, []);
  assert.equal(row.product?.details?.marginPrice, "125.5");
  assert.equal(row.product?.details?.styleCode, "000123"); assert.equal(row.product?.details?.parentSku, "000456");
  assert.equal(row.product?.details?.keywords, "floral, wedding"); assert.equal(row.product?.details?.leadTime, "Instant download");
  assert.equal(row.thumbnail, "design-001.jpg"); assert.equal(row.zipFile, "design-001.zip");
});
