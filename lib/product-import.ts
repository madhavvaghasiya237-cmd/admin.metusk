import { categories } from "./data.ts";
import type { Product } from "./data.ts";
import { catalogDetails } from "./catalog.ts";
import type { CatalogDetails } from "./catalog.ts";
import type { CatalogProduct } from "./catalog.ts";
import type { ProductFiles } from "./product-files.ts";
import { toCsv } from "./data.ts";

export const productImportHeaders = ["name", "category", "price", "status"];
export const productCsvHeaders = ["design_name", "category", "sell_price", "status", "margin_price", "short_description", "description", "keywords", "style_code", "lead_time", "parent_sku", "thumbnail", "zip_file", "design_number", "sku"];
export const productImportRowLimit = 500;
export const productImportByteLimit = 1024 * 1024;
export type ProductImportRow = {
  line: number;
  values: string[];
  errors: string[];
  product: (Pick<Product, "name" | "category" | "price" | "status"> & { details?: CatalogDetails; sellerId?: string }) | null;
  thumbnail?: string;
  zipFile?: string;
};

export type ProductImportProgress = { created?: CatalogProduct[]; uploaded: Set<string>; published: Set<string> };

export async function completeProductImport(rows: ProductImportRow[], files: ProductFiles[], progress: ProductImportProgress, actions: {
  create: (rows: ProductImportRow[]) => Promise<CatalogProduct[]>;
  upload: (id: string, files: ProductFiles) => Promise<void>;
  publish: (product: CatalogProduct) => Promise<void>;
  changed: (complete: number) => void;
}) {
  if (!rows.length || files.length !== rows.length || rows.some(row => row.errors.length || !row.product)) throw new Error("Fix every row and its files before importing.");
  if (!progress.created) progress.created = await actions.create(rows.map(row => ({ ...row, product: { ...row.product!, status: "Draft" } })));
  if (progress.created.length !== rows.length) throw new Error("Reload the catalogue to check the created products before continuing.");
  for (const [index, product] of progress.created.entries()) {
    if (!progress.uploaded.has(product.id)) {
      try { await actions.upload(product.id, files[index]); }
      catch (cause) { throw new Error(`Row ${rows[index].line} (${product.name}): ${cause instanceof Error ? cause.message : "File upload failed."} Use Retry remaining to continue; products already created are kept in Draft.`); }
      progress.uploaded.add(product.id);
    }
    if (!progress.published.has(product.id)) {
      if (rows[index].product!.status === "Published") await actions.publish(product);
      progress.published.add(product.id);
    }
    actions.changed(progress.published.size);
  }
  return rows.length;
}

export function createProductCsvTemplate(availableCategories: string[]) {
  if (!availableCategories.length) throw new Error("Add a category before downloading the template.");
  return "\uFEFFsep=,\r\n" + toCsv([productCsvHeaders, ["Your design name", availableCategories[0], "799.00", "Draft", "", "Short product summary", "Describe your design and included files", "floral, hotfix", "", "", "", "design-001.jpg", "design-001.zip", "", ""]]);
}

function readCsv(text: string) {
  const rows: { line: number; cells: string[] }[] = [];
  const separator = /^sep=([,;\t])\r?\n/i.exec(text);
  const delimiter = separator?.[1] ?? ",";
  if (separator) text = text.slice(separator[0].length);
  let cells: string[] = [], field = "", quoted = false, closed = false, line = separator ? 2 : 1, startLine = line;
  function endField() {
    cells.push(field.trim());
    field = "";
    closed = false;
  }
  function endRow() {
    endField();
    if (cells.some(Boolean)) rows.push({ line: startLine, cells });
    cells = [];
    if (rows.length > productImportRowLimit + 1) throw new Error(`Import up to ${productImportRowLimit} products at a time.`);
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else {
        field += char;
        if (char === "\n" || (char === "\r" && text[i + 1] !== "\n")) line++;
      }
    } else if (char === delimiter) endField();
    else if (char === "\r" || char === "\n") {
      endRow();
      if (char === "\r" && text[i + 1] === "\n") i++;
      line++;
      startLine = line;
    } else if (closed) {
      if (char !== " " && char !== "\t") throw new Error(`Row ${line}: unexpected text after a closing quote.`);
    } else if (char === '"') {
      if (field) throw new Error(`Row ${line}: quote the entire cell when it contains quotes.`);
      quoted = true;
    } else field += char;
  }
  if (quoted) throw new Error(`Row ${startLine}: a quoted cell is missing its closing quote.`);
  endRow();
  return rows;
}

function productIdentity(name: string, category: string) {
  return JSON.stringify([name.trim().toLowerCase(), category.toLowerCase()]);
}

export function previewProductImport(text: string, existing: Product[], availableCategories: string[] = categories): ProductImportRow[] {
  if (new TextEncoder().encode(text).length > productImportByteLimit) throw new Error("Choose a CSV file no larger than 1 MB.");
  return previewProductRows(readCsv(text.replace(/^\uFEFF/, "")), existing, availableCategories);
}

export function previewProductRows(table: { line: number; cells: string[] }[], existing: Product[], availableCategories: string[] = categories): ProductImportRow[] {
  const [header, ...rows] = table;
  if (!header) throw new Error("The product file is empty. Download the template to get started.");
  if (rows.length > productImportRowLimit) throw new Error(`Import up to ${productImportRowLimit} products at a time.`);
  const aliases: Record<string, string> = { name: "design_name", price: "sell_price" };
  const headers = header.cells.map((cell) => aliases[cell.toLowerCase()] ?? cell.toLowerCase());
  if (new Set(headers).size !== headers.length || headers.some((cell) => !productCsvHeaders.includes(cell)) || ["design_name", "category", "sell_price"].some((cell) => !headers.includes(cell))) {
    throw new Error("Use the template columns: design_name, category, sell_price and the optional product fields. Download a fresh CSV template.");
  }
  if (!rows.length) throw new Error("Add at least one product below the header.");
  const existingNames = new Set(existing.map((product) => productIdentity(product.name, product.category)));
  const seen = new Set<string>();
  return rows.map(({ line, cells }) => {
    const values = productCsvHeaders.map((column) => cells[headers.indexOf(column)] ?? "");
    const [name, categoryInput, priceInput, statusInput] = values;
    const category = availableCategories.find((value) => value.toLowerCase() === categoryInput.toLowerCase());
    const status = statusInput ? ["Draft", "Published"].find((value) => value.toLowerCase() === statusInput.toLowerCase()) : "Draft";
    const price = Number(priceInput);
    const errors: string[] = [];
    if (cells.length !== headers.length) errors.push(`Expected ${headers.length} columns; found ${cells.length}.`);
    if (!name || name.length > 100) errors.push("Name must contain 1–100 characters.");
    if (!category) errors.push(`Category must be ${availableCategories.join(", ")}.`);
    if (!/^\d+(?:\.\d{1,2})?$/.test(priceInput) || !Number.isFinite(price) || price > 1000000) errors.push("Price must be 0–1000000 INR, with up to 2 decimal places.");
    if (!status) errors.push("Status must be Draft or Published.");
    let details: CatalogDetails | undefined;
    try {
      details = catalogDetails({ marginPrice: values[4], shortDescription: values[5], description: values[6], keywords: values[7], styleCode: values[8], leadTime: values[9], parentSku: values[10] });
    } catch (cause) { errors.push(cause instanceof Error ? cause.message : "Check the product details."); }
    const thumbnail = values[11], zipFile = values[12];
    for (const [label, filename] of [["Thumbnail", thumbnail], ["ZIP file", zipFile]]) {
      if (filename && (filename.length > 150 || /[\\/<>:"|?*\u0000-\u001f\u007f]/.test(filename))) errors.push(`${label}: enter one filename without folders or special characters (up to 150 characters).`);
    }
    if (thumbnail && !/\.(png|apng|jpe?g|jpe|jfif|webp|bmp|svg|tiff?)$/i.test(thumbnail)) errors.push("Thumbnail must name one supported image; AVIF is not allowed.");
    if (zipFile && !/\.zip$/i.test(zipFile)) errors.push("ZIP file must end in .zip. Put CDR and other design files inside this archive.");
    if (values[13] || values[14]) errors.push("Leave design_number and sku blank; both are generated from the selected seller account.");
    if (name && category) {
      const identity = productIdentity(name, category);
      if (existingNames.has(identity)) errors.push("A product with this name and category already exists.");
      else if (seen.has(identity)) errors.push("Duplicate name and category in this file.");
      seen.add(identity);
    }
    return { line, values, errors, thumbnail, zipFile, product: errors.length ? null : { name, category: category!, price, status: status as Product["status"], details } };
  });
}

export function createImportedProducts(rows: ProductImportRow[], existing: Product[]): Product[] {
  if (!rows.length || rows.length > productImportRowLimit || rows.some((row) => !row.product || row.errors.length)) throw new Error("Fix every row before importing products.");
  const names = new Set(existing.map((product) => productIdentity(product.name, product.category)));
  return rows.map((row) => {
    const product = row.product!;
    const identity = productIdentity(product.name, product.category);
    if (names.has(identity)) throw new Error("The catalogue changed. Upload the file again to check for duplicates.");
    names.add(identity);
    return { ...product, id: `MT-${Date.now()}-${crypto.randomUUID()}`, sales: 0, color: ["blue", "purple", "green", "pink"][categories.indexOf(product.category)] };
  });
}
