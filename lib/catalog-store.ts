import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { Pool, PoolClient } from "pg";
import { categories as defaultCategories } from "./data.ts";
import { CatalogError, catalogInput, catalogName, catalogSeo, assignCatalogSeo, catalogDetails, generatedProductSku, generatedDesignCodes, changeCatalogCategory, categoryDetails } from "./catalog.ts";
import type { CatalogSnapshot, CatalogSeo, CatalogDetails } from "./catalog.ts";
import { productImportRowLimit } from "./product-import.ts";

type Connection = DatabaseSync | PoolClient;
type Row = { id: string; name: string; category: string; price_paise: number; status: "Draft" | "Published"; version: number; created_at: string; updated_at: string; sales: number };
type SeoRow = { kind: "product" | "category"; entity_id: string; title: string; description: string; slug: string; image_alt: string; version: number };
const seoFromRow = (row: SeoRow): CatalogSeo => ({ title: row.title, description: row.description, slug: row.slug, imageAlt: row.image_alt });

export class CatalogStore {
  private queue: Promise<unknown> = Promise.resolve();
  private database: DatabaseSync | Pool;
  constructor(database: DatabaseSync | Pool) { this.database = database; }

  private async query<T>(connection: Connection, sql: string, values: (string | number)[] = []): Promise<T[]> {
    if (connection instanceof DatabaseSync) {
      const bindings: (string | number)[] = [];
      const sqliteSql = sql.replace(/\$(\d+)/g, (_, index: string) => { bindings.push(values[Number(index) - 1]); return "?"; });
      return connection.prepare(sqliteSql).all(...bindings) as T[];
    }
    return (await connection.query(sql, values)).rows as T[];
  }

  private run<T>(operation: (connection: Connection) => Promise<T>, write = false): Promise<T> {
    const execute = async () => {
      const connection = this.database instanceof DatabaseSync ? this.database : await this.database.connect();
      try {
        if (write) await this.query(connection, connection instanceof DatabaseSync ? "BEGIN IMMEDIATE" : "BEGIN");
        const result = await operation(connection);
        if (write) await this.query(connection, "COMMIT");
        return result;
      } catch (error) {
        if (write) { try { await this.query(connection, "ROLLBACK"); } catch { /* Preserve the original error. */ } }
        if (error && typeof error === "object" && ("code" in error && error.code === "23505" || error instanceof Error && error.message.includes("UNIQUE constraint failed"))) {
          throw new CatalogError("That category, product name/category, design code or URL slug already exists. Refresh the catalogue and check for duplicates.", 409);
        }
        throw error;
      } finally {
        if (!(connection instanceof DatabaseSync)) connection.release();
      }
    };
    if (!(this.database instanceof DatabaseSync)) return execute();
    const result = this.queue.then(execute);
    this.queue = result.catch(() => {});
    return result;
  }

  async migrate() {
    await this.run(async (connection) => {
      await this.query(connection, `CREATE TABLE IF NOT EXISTS metusk_catalog_category (
        name TEXT PRIMARY KEY, name_key TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL
      )`);
      await this.query(connection, `CREATE TABLE IF NOT EXISTS metusk_catalog_product (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL,
        category TEXT NOT NULL REFERENCES metusk_catalog_category(name),
        price_paise INTEGER NOT NULL CHECK(price_paise BETWEEN 0 AND 100000000),
        status TEXT NOT NULL CHECK(status IN ('Draft','Published')),
        version INTEGER NOT NULL CHECK(version > 0), created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        created_by TEXT NOT NULL, updated_by TEXT NOT NULL, UNIQUE(name_key, category)
      )`);
      await this.query(connection, "CREATE INDEX IF NOT EXISTS metusk_catalog_product_category ON metusk_catalog_product(category)");
      await this.query(connection, "CREATE TABLE IF NOT EXISTS metusk_seller(id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL,store_name TEXT NOT NULL,account_id TEXT UNIQUE,product_config_id TEXT,verified_kyc_version INTEGER,provider_status TEXT NOT NULL DEFAULT 'not_connected',gateway_key TEXT,hold_reason TEXT NOT NULL DEFAULT '',updated_at TEXT NOT NULL)");
      await this.query(connection, "CREATE TABLE IF NOT EXISTS metusk_product_seller(product_id TEXT PRIMARY KEY REFERENCES metusk_catalog_product(id),seller_id TEXT NOT NULL REFERENCES metusk_seller(id))");
      await this.query(connection, "CREATE TABLE IF NOT EXISTS metusk_catalog_details(product_id TEXT PRIMARY KEY REFERENCES metusk_catalog_product(id),details TEXT NOT NULL,sku_key TEXT NOT NULL)");
      await this.query(connection, "CREATE UNIQUE INDEX IF NOT EXISTS metusk_catalog_details_sku ON metusk_catalog_details(sku_key) WHERE sku_key<>''");
      const detailsRows = (await this.query<{ id: string; details: string | null }>(connection, "SELECT p.id,d.details FROM metusk_catalog_product p LEFT JOIN metusk_catalog_details d ON d.product_id=p.id")).map(row => ({ id: row.id, details: catalogDetails(row.details ? JSON.parse(row.details) : undefined) }));
      const codes = new Set(detailsRows.filter(row => row.details.sku).map(row => row.details.sku.toLowerCase()));
      for (const row of detailsRows) {
        if (!row.details.sku) await this.writeDetails(connection, row.id, { ...row.details, sku: generatedProductSku(row.id, codes) });
      }
      await this.query(connection, "CREATE TABLE IF NOT EXISTS metusk_catalog_sales(product_id TEXT PRIMARY KEY REFERENCES metusk_catalog_product(id),sales INTEGER NOT NULL CHECK(sales>=0))");
      await this.query(connection, `CREATE TABLE IF NOT EXISTS metusk_catalog_seo (
        kind TEXT NOT NULL CHECK(kind IN ('product','category')), entity_id TEXT NOT NULL,
        title TEXT NOT NULL, description TEXT NOT NULL, slug TEXT NOT NULL, image_alt TEXT NOT NULL,
        version INTEGER NOT NULL CHECK(version > 0), PRIMARY KEY(kind,entity_id), UNIQUE(kind,slug)
      )`);
      await this.query(connection, "CREATE TABLE IF NOT EXISTS metusk_catalog_category_details(name TEXT PRIMARY KEY REFERENCES metusk_catalog_category(name),details TEXT NOT NULL)");
      for (const name of (await this.categoryNames(connection)).length ? [] : defaultCategories) {
        await this.query(connection, "INSERT INTO metusk_catalog_category(name, name_key, created_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [name, name.toLowerCase(), new Date().toISOString()]);
      }
      for (const kind of ["product", "category"] as const) {
        const existing = await this.query<SeoRow>(connection, "SELECT * FROM metusk_catalog_seo WHERE kind=$1", [kind]);
        const used = new Set(existing.map(row => row.slug)), ids = new Set(existing.map(row => row.entity_id));
        const entities = kind === "product" ? await this.query<{ id: string; name: string }>(connection, "SELECT id,name FROM metusk_catalog_product ORDER BY id") : (await this.categoryNames(connection)).map(name => ({ id: name, name }));
        for (const entity of entities) if (!ids.has(entity.id)) await this.writeSeo(connection, kind, entity.id, assignCatalogSeo(undefined, entity.name, used));
      }
    }, true);
  }

  private async writeSeo(connection: Connection, kind: "product" | "category", id: string, seo: CatalogSeo) {
    await this.query(connection, `INSERT INTO metusk_catalog_seo(kind,entity_id,title,description,slug,image_alt,version) VALUES ($1,$2,$3,$4,$5,$6,1)
      ON CONFLICT(kind,entity_id) DO UPDATE SET title=$3,description=$4,slug=$5,image_alt=$6,version=metusk_catalog_seo.version+1`, [kind, id, seo.title, seo.description, seo.slug, seo.imageAlt]);
  }

  private async writeDetails(connection: Connection, id: string, details: CatalogDetails) {
    await this.query(connection, `INSERT INTO metusk_catalog_details(product_id,details,sku_key) VALUES ($1,$2,$3)
      ON CONFLICT(product_id) DO UPDATE SET details=$2,sku_key=$3`, [id, JSON.stringify(details), details.sku.toLowerCase()]);
  }

  private async categoryNames(connection: Connection) {
    return (await this.query<{ name: string }>(connection, "SELECT name FROM metusk_catalog_category ORDER BY created_at, name")).map((row) => row.name);
  }

  async categories() { return this.run((connection) => this.categoryNames(connection)); }

  async snapshot(): Promise<CatalogSnapshot> { return this.run(connection => this.readSnapshot(connection)); }

  private async readSnapshot(connection: Connection): Promise<CatalogSnapshot> {
      // shortcut: existing screens filter the full catalogue locally; move filtering/pagination to the API before 5,000 products.
      const rows = await this.query<Row & { seller_id: string | null }>(connection, "SELECT p.*,owner.seller_id,COALESCE(s.sales,0) AS sales FROM metusk_catalog_product p LEFT JOIN metusk_product_seller owner ON owner.product_id=p.id LEFT JOIN metusk_catalog_sales s ON s.product_id=p.id ORDER BY p.created_at DESC,p.id");
      const categories = await this.categoryNames(connection);
      const seo = await this.query<SeoRow>(connection, "SELECT * FROM metusk_catalog_seo");
      const details = new Map((await this.query<{ product_id: string; details: string }>(connection, "SELECT * FROM metusk_catalog_details")).map(row => [row.product_id, catalogDetails(JSON.parse(row.details))]));
      const productSeo = new Map(seo.filter(row => row.kind === "product").map(row => [row.entity_id, seoFromRow(row)]));
      const categoryInfo = new Map((await this.query<{ name: string; details: string }>(connection, "SELECT * FROM metusk_catalog_category_details")).map(row => [row.name, categoryDetails(JSON.parse(row.details))]));
      const categorySeo = Object.fromEntries(seo.filter(row => row.kind === "category").map(row => [row.entity_id, { ...seoFromRow(row), version: row.version, ...(categoryInfo.has(row.entity_id) ? { details: categoryInfo.get(row.entity_id)! } : {}) }]));
      return { source: "database", categories, categorySeo, products: rows.map((row) => ({
        id: row.id, name: row.name, category: row.category, price: row.price_paise / 100, status: row.status,
        sales: row.sales, color: ["blue", "purple", "green", "pink"][Math.max(0, categories.indexOf(row.category)) % 4],
        version: row.version, createdAt: row.created_at, updatedAt: row.updated_at,
        seo: productSeo.get(row.id),
        details: details.get(row.id),
        ...(row.seller_id ? { sellerId: row.seller_id } : {}),
      })) };
  }

  async addCategory(value: unknown, seoValue?: unknown, details?: unknown) { await this.changeCategory({ name: value, seo: seoValue, details }); }

  async updateCategorySeo(value: unknown) {
    if (!value || typeof value !== "object" || !("version" in value)) throw new CatalogError("Reload the category before saving changes.");
    await this.changeCategory(value);
  }

  async deleteCategory(value: unknown) { await this.changeCategory(value, true); }

  private async changeCategory(value: unknown, deleting = false) {
    await this.run(async connection => {
      if (!(connection instanceof DatabaseSync)) await this.query(connection, "SELECT name FROM metusk_catalog_category ORDER BY name FOR UPDATE");
      const before = await this.readSnapshot(connection), now = new Date();
      const next = changeCatalogCategory(before, value, deleting, now);
      const input = value as { name: string; previousName?: string; version?: number }, name = input.name.trim(), previousName = (input.previousName ?? name).trim();
      const editing = input.version !== undefined;
      if (!deleting && editing && name !== previousName && name.toLowerCase() === previousName.toLowerCase()) await this.query(connection, "UPDATE metusk_catalog_category SET name_key=$1 WHERE name=$2", [`renaming-${randomUUID()}`, previousName]);
      if (!deleting && editing && name !== previousName) await this.query(connection, "INSERT INTO metusk_catalog_category(name,name_key,created_at) SELECT $1,$2,created_at FROM metusk_catalog_category WHERE name=$3", [name, name.toLowerCase(), previousName]);
      if (!deleting && !editing) await this.query(connection, "INSERT INTO metusk_catalog_category(name,name_key,created_at) VALUES ($1,$2,$3)", [name, name.toLowerCase(), now.toISOString()]);
      if (!deleting && editing && name !== previousName) await this.query(connection, "UPDATE metusk_catalog_product SET category=$1,version=version+1,updated_at=$2 WHERE category=$3", [name, now.toISOString(), previousName]);
      for (const [key, entry] of Object.entries(next.categorySeo)) {
        if (before.categorySeo[key] === entry) continue;
        if (editing && key === name) {
          const updated = await this.query(connection, `UPDATE metusk_catalog_seo SET entity_id=$1,title=$2,description=$3,slug=$4,image_alt=$5,version=version+1 WHERE kind='category' AND entity_id=$6 AND version=$7 RETURNING entity_id`, [key, entry.title, entry.description, entry.slug, entry.imageAlt, previousName, Number(input.version)]);
          if (!updated.length) throw new CatalogError("Reload this category before saving changes.", 409);
        } else await this.writeSeo(connection, "category", key, entry);
        if (entry.details) await this.query(connection, "INSERT INTO metusk_catalog_category_details(name,details) VALUES ($1,$2) ON CONFLICT(name) DO UPDATE SET details=$2", [key, JSON.stringify(entry.details)]);
      }
      if (deleting || editing && name !== previousName) {
        await this.query(connection, "DELETE FROM metusk_catalog_category_details WHERE name=$1", [previousName]);
        if (deleting) await this.query(connection, "DELETE FROM metusk_catalog_seo WHERE kind='category' AND entity_id=$1", [previousName]);
        await this.query(connection, "DELETE FROM metusk_catalog_category WHERE name=$1", [previousName]);
      }
    }, true);
  }

  async create(inputs: unknown, actorId: string) {
    if (!Array.isArray(inputs) || !inputs.length || inputs.length > productImportRowLimit) throw new CatalogError(`Add 1–${productImportRowLimit} products at a time.`);
    await this.run(async (connection) => {
      const categories = await this.categoryNames(connection);
      const products = inputs.map((input) => catalogInput(input, categories));
      const rows = await this.query<{ slug: string }>(connection, "SELECT slug FROM metusk_catalog_seo WHERE kind='product'");
      const used = new Set(rows.map(row => row.slug));
      const codes = new Set((await this.query<{ sku_key: string }>(connection, "SELECT sku_key FROM metusk_catalog_details WHERE sku_key<>''")).map(row => row.sku_key));
      const numbers = new Set((await this.query<{ details: string }>(connection, "SELECT details FROM metusk_catalog_details")).flatMap(row => { const number = catalogDetails(JSON.parse(row.details)).designNumber; return number ? [number.toLowerCase()] : []; }));
      const sellers = new Set((await this.query<{ id: string }>(connection, "SELECT id FROM metusk_seller")).map(row => row.id));
      const now = new Date().toISOString();
      for (const product of products) {
        if (product.sellerId && !sellers.has(product.sellerId)) throw new CatalogError("Seller account not found. Refresh and choose an existing seller.");
        const id = `MT-${randomUUID()}`, seo = assignCatalogSeo(product.seo, product.name, used);
        await this.query(connection, `INSERT INTO metusk_catalog_product(id,name,name_key,category,price_paise,status,version,created_at,updated_at,created_by,updated_by)
          VALUES ($1,$2,$3,$4,$5,$6,1,$7,$7,$8,$8)`,
        [id, product.name, product.name.toLowerCase(), product.category, product.pricePaise, product.status, now, actorId]);
        await this.writeSeo(connection, "product", id, seo);
        const generated = generatedDesignCodes(product.sellerId || "PLATFORM", codes, numbers);
        await this.writeDetails(connection, id, { ...(product.details ?? catalogDetails()), ...generated });
        if (product.sellerId) await this.query(connection, "INSERT INTO metusk_product_seller(product_id,seller_id) VALUES($1,$2)", [id, product.sellerId]);
      }
    }, true);
  }

  async update(id: string, value: unknown, actorId: string) {
    if (!/^[\w-]{1,100}$/.test(id)) throw new CatalogError("Choose a valid product.");
    const version = value && typeof value === "object" && "version" in value ? value.version : undefined;
    if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) throw new CatalogError("Refresh the product before saving changes.");
    await this.run(async (connection) => {
      const product = catalogInput(value, await this.categoryNames(connection));
      const existing = await this.query(connection, "SELECT id FROM metusk_catalog_product WHERE id=$1", [id]);
      if (!existing.length) throw new CatalogError("Product not found.", 404);
      const [owner] = await this.query<{ seller_id: string }>(connection, "SELECT seller_id FROM metusk_product_seller WHERE product_id=$1", [id]);
      if (product.sellerId !== undefined && product.sellerId !== (owner?.seller_id ?? "")) throw new CatalogError("Seller ownership cannot be changed from the product editor.");
      const updated = await this.query(connection, `UPDATE metusk_catalog_product SET name=$1,name_key=$2,category=$3,price_paise=$4,status=$5,
        version=version+1,updated_at=$6,updated_by=$7 WHERE id=$8 AND version=$9 RETURNING id`,
      [product.name, product.name.toLowerCase(), product.category, product.pricePaise, product.status, new Date().toISOString(), actorId, id, version]);
      if (!updated.length) throw new CatalogError("This product changed in another session. Refresh the catalogue before editing again.", 409);
      if (product.seo) await this.writeSeo(connection, "product", id, product.seo);
      if (product.details) {
        const [saved] = await this.query<{ details: string }>(connection, "SELECT details FROM metusk_catalog_details WHERE product_id=$1", [id]);
        const previous = catalogDetails(saved ? JSON.parse(saved.details) : undefined);
        const details = { ...previous, ...product.details, sku: previous.sku || id };
        if (previous.designNumber) details.designNumber = previous.designNumber; else delete details.designNumber;
        await this.writeDetails(connection, id, details);
      }
    }, true);
  }
}
