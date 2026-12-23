import ExcelJS from "exceljs/dist/exceljs.min.js";
import type { Workbook } from "exceljs";
import { Unzip, UnzipInflate } from "fflate";
import { SaxesParser } from "saxes";
import type { Product } from "./data.ts";
import { previewProductRows, productImportByteLimit, productImportHeaders, productCsvHeaders, productImportRowLimit } from "./product-import.ts";
import type { ProductImportRow } from "./product-import.ts";

export const productWorkbookMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function worksheet(book: Workbook, name: string, headers: string[], widths: number[]) {
  const sheet = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1, showGridLines: true }], properties: { defaultRowHeight: 21 } });
  sheet.columns = headers.map((header, index) => ({ header, width: widths[index], style: { font: { name: "Arial", size: 11 } } }));
  sheet.getRow(1).eachCell(cell => { cell.font = { name: "Arial", size: 11, bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF286CF0" } }; });
  sheet.getRow(1).height = 27;
  return sheet;
}

export async function createProductTemplate(categories: string[]) {
  if (!categories.length) throw new Error("Add a category before downloading the template.");
  const book = new ExcelJS.Workbook();
  book.creator = "Metusk Admin";
  const products = worksheet(book, "Products", productCsvHeaders, [34, 24, 18, 18, 18, 40, 60, 35, 22, 24, 28, 30, 30, 32, 36]);
  products.addTable({ name: "ProductsTable", ref: "A1", headerRow: true, totalsRow: false,
    style: { theme: "TableStyleMedium9", showRowStripes: true },
    columns: productCsvHeaders.map(name => ({ name, filterButton: true })),
    rows: [
      ["New Floral Design", categories[0], 799, "Draft", "", "Editable floral design", "CDR source files and instructions included", "floral, wedding", "FLORAL-01", "Instant download", "", "design-001.jpg", "design-001.zip", "", ""],
      ["New Threadwork Design", categories[1] ?? categories[0], 1299, "Draft", "", "Threadwork design", "Describe the design files included in this ZIP", "embroidery, threadwork", "THREAD-01", "Instant download", "", "design-002.jpg", "design-002.zip", "", ""],
    ],
  });
  products.columns.forEach((column, index) => { column.numFmt = [2, 4].includes(index) ? '\"₹\"#,##0.00' : "@"; });
  products.getColumn(6).alignment = { vertical: "top", wrapText: true };
  products.getColumn(7).alignment = { vertical: "top", wrapText: true };
  const choices = worksheet(book, "Categories", ["Available categories"], [35]);
  categories.forEach(category => choices.addRow([category]));
  book.definedNames.add(`Categories!$A$2:$A$${categories.length + 1}`, "ProductCategories");
  for (let row = 2; row <= productImportRowLimit + 1; row++) {
    products.getCell(row, 2).dataValidation = { type: "list", allowBlank: false, formulae: ["ProductCategories"], showErrorMessage: true, errorStyle: "stop", error: "Choose a category from the list." };
    products.getCell(row, 3).dataValidation = { type: "decimal", operator: "between", allowBlank: false, formulae: [0, 1000000], showErrorMessage: true, errorStyle: "stop", error: "Enter an INR amount from 0 to 1000000, with up to 2 decimal places." };
    products.getCell(row, 5).dataValidation = { type: "decimal", operator: "between", allowBlank: true, formulae: [0, 1000000], showErrorMessage: true, errorStyle: "stop", error: "Enter a margin price in INR or leave blank." };
    products.getCell(row, 4).dataValidation = { type: "list", allowBlank: true, formulae: ['"Draft,Published"'], showErrorMessage: true, errorStyle: "stop", error: "Choose Draft or Published." };
  }
  // Keep guidance here: ExcelJS places legacy note drawings after table parts, which Excel cannot load.
  const instructions = worksheet(book, "Instructions", ["Field", "How to fill the template"], [26, 100]);
  instructions.addRows([
    ["Editable cells", "Fill the product rows below the blue table header in Products. Replace or delete the two example rows before importing your own products. Keep the header row."],
    ["design_name", "Required design name, up to 100 characters."],
    ["category", "Choose a category from the dropdown. Available categories are listed on the Categories sheet."],
    ["sell_price", "Enter a number in INR with up to 2 decimal places. The rupee symbol is display formatting; do not type it into the value."],
    ["margin_price", "Optional INR amount, saved as entered with no cost/profit calculation."],
    ["short_description / description", "Optional product summaries (up to 500 / 5000 characters)."],
    ["keywords", "Optional search keywords, separated with commas (up to 1000 characters)."],
    ["style_code / lead_time / parent_sku", "Optional design details, up to 100 characters each. Leave parent SKU blank for a standalone design."],
    ["thumbnail / zip_file", "One image filename and one ZIP filename per product. Put CDR files inside the ZIP. Select actual files or their folder in Bulk Products after uploading this workbook; maximum 25 MB per file."],
    ["design_number / sku", "Leave both columns blank. Select a seller account for the batch during import. Codes are generated automatically from that seller's login account ID."],
    ["status", "Draft or Published. Blank means Draft."],
    ["Limits", "Maximum 500 products and 1 MB per file. Use values rather than formulas. These are the admin import limits."],
    ["Duplicates", "A matching product name and category is a duplicate. Existing products are not overwritten."],
    ["Import", "Save as .xlsx, upload the workbook in Bulk products, review every row, then confirm the import."],
  ]);
  instructions.eachRow((row, index) => { if (index > 1) { row.height = 42; row.alignment = { vertical: "middle", wrapText: true }; } });
  return new Uint8Array(await book.xlsx.writeBuffer());
}

function boundedWorkbookXml() {
  const parser = new SaxesParser();
  const message = "This workbook is too complex. Copy the product values into a fresh template.";
  let inName = false, nameText = "", namedCells = 0;
  function position(value: string) {
    const match = /^([A-Z]{1,3})(\d+)$/.exec(value.replace(/\$/g, ""));
    if (!match) throw new Error(message);
    const column = [...match[1]].reduce((sum, char) => sum * 26 + char.charCodeAt(0) - 64, 0), row = Number(match[2]);
    if (column > 64 || row < 1 || row > 10000) throw new Error(message);
    return { column, row };
  }
  parser.on("doctype", () => { throw new Error("Choose a valid Excel workbook without XML document declarations."); });
  parser.on("opentag", tag => {
    const name = tag.name.split(":").at(-1);
    if (name === "c") position(String(tag.attributes.r ?? ""));
    if (name === "row" && Number(tag.attributes.r) > 10000) throw new Error(message);
    if (name === "definedName") {
      if (["__proto__", "constructor", "prototype"].includes(String(tag.attributes.name))) throw new Error(message);
      inName = true; nameText = "";
    }
  });
  parser.on("text", value => { if (inName) nameText += value; });
  parser.on("cdata", value => { if (inName) nameText += value; });
  parser.on("closetag", tag => {
    if (tag.name.split(":").at(-1) !== "definedName") return;
    inName = false;
    for (const range of nameText.split(",")) {
      const [start, end = start] = range.split("!").at(-1)!.split(":");
      const a = position(start), b = position(end);
      namedCells += (Math.abs(b.row - a.row) + 1) * (Math.abs(b.column - a.column) + 1);
      if (namedCells > 10000) throw new Error(message);
    }
  });
  return parser;
}

function checkWorkbookSize(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > productImportByteLimit) throw new Error("Choose an Excel file no larger than 1 MB.");
  if (bytes[0] !== 80 || bytes[1] !== 75 || bytes[2] !== 3 || bytes[3] !== 4) throw new Error("Choose a valid, unprotected .xlsx workbook.");
  let total = 0, count = 0;
  const limit = 10 * 1024 * 1024;
  const unzip = new Unzip(file => {
    if (++count > 64 || (file.originalSize ?? 0) > limit) throw new Error("This workbook is too complex. Copy the product values into a fresh template.");
    const parser = /^xl\/(workbook\.xml|worksheets\/[^/]+\.xml)$/.test(file.name) ? boundedWorkbookXml() : null;
    const decoder = new TextDecoder("utf-8", { fatal: true });
    file.ondata = (error, chunk, final) => {
      if (error) throw error;
      total += chunk.length;
      if (total > limit) { file.terminate(); throw new Error("This workbook is too large when opened. Use a fresh template."); }
      if (parser) { parser.write(decoder.decode(chunk, { stream: !final })); if (final) parser.close(); }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  // Small compressed chunks bound expansion before the workbook parser runs.
  for (let offset = 0; offset < bytes.length; offset += 512) unzip.push(bytes.subarray(offset, offset + 512), offset + 512 >= bytes.length);
}

export async function previewProductWorkbook(bytes: Uint8Array, existing: Product[], categories: string[]) {
  checkWorkbookSize(bytes);
  const book = new ExcelJS.Workbook();
  try { await book.xlsx.load(new Uint8Array(bytes).buffer, { ignoreNodes: ["dataValidations", "conditionalFormatting", "mergeCells", "cols", "extLst"] }); }
  catch { throw new Error("This Excel file could not be opened. Save an unprotected .xlsx workbook and try again."); }
  const sheet = book.getWorksheet("Products") ?? book.worksheets[0];
  if (!sheet) throw new Error("The workbook has no product worksheet. Download the template to get started.");
  const table: { line: number; cells: string[] }[] = [];
  let columns = 0;
  sheet.eachRow((row, line) => {
    const cells: string[] = Array(columns).fill("");
    row.eachCell((cell, column) => {
      if (column > productCsvHeaders.length) throw new Error("Use only the template columns from a fresh product template.");
      const value = cell.value;
      if (value !== null && value !== undefined && typeof value !== "string" && typeof value !== "number") throw new Error(`Row ${line}: use plain text or numbers, not formulas, dates or linked cells.`);
      cells[column - 1] = String(value ?? "").trim();
    });
    if (!table.length) columns = cells.length;
    else if (cells.length > columns) throw new Error("Use only the template columns; remove values outside the header columns.");
    if (cells.some(Boolean)) {
      if (table.length > productImportRowLimit) throw new Error(`Import up to ${productImportRowLimit} products at a time.`);
      table.push({ line, cells: Array.from(cells, value => value ?? "") });
    }
  });
  return previewProductRows(table, existing, categories);
}

export async function createProductErrorWorkbook(rows: ProductImportRow[]) {
  const book = new ExcelJS.Workbook();
  const sheet = worksheet(book, "Import errors", ["File row", ...productImportHeaders, "Errors"], [12, 42, 26, 20, 20, 90]);
  rows.forEach(row => sheet.addRow([row.line, ...row.values.slice(0, 4), row.errors.join(" ")]));
  sheet.getColumn(6).alignment = { wrapText: true };
  return new Uint8Array(await book.xlsx.writeBuffer());
}
