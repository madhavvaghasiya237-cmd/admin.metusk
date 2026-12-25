# Metusk Admin

A Next.js + React + TypeScript admin with Metusk branding, INR prices, locally hosted Geist fonts and the existing dashboard design pattern. The fresh backend uses PostgreSQL in production or SQLite for local/single-server use; the Designhub repository is not reused.

Typography uses 14px/21px body and controls, 18px/28px headings, 20px/28px summary values, and 12px/16px table headers, badges and chart axes. Light/dark preferences, keyboard navigation and responsive layouts are retained.

## Run locally

Requires Node.js 24.15 or newer.

```sh
npm ci
npm run auth:setup -- --local
npm run kyc:setup -- --local
npm run backend:setup
npm run dev
```

Open the printed local URL. The random local admin credentials are in the Git-ignored `.openai/local/admin-login.txt`. There is no hardcoded production account. Pages are bookmarkable with fragments such as `#products`, `#orders`, `#seller-earnings` and `#seller-payouts`.

Public registration is closed. Signed-in administrators can create accounts on the separate **Settings → Create account** screen (`#settings/create-account`) using a name, email and password (12–128 characters). These accounts receive full admin access and can sign in immediately; creating one keeps the current administrator signed in. The screen also lists account names, emails, stored roles and creation dates/times in IST, with the newest accounts first and automatic refresh after creation. The old signup URL redirects to sign-in, and the registration API rejects callers without an active admin session. Initial provisioning and password recovery remain available through the `auth:setup` and `auth:reset` terminal commands.

Local development uses Webpack to avoid a Turbopack Fast Refresh loop in this workspace. Recheck Turbopack after upgrading Next.js; production builds keep the default bundler.

## Included

- Database catalogue, categories, versioned product editing and atomic CSV imports (legacy Excel uploads supported) (500 products / 1 MB).
- **Products → All Categories** includes a searchable category tree and an editor using the admin theme. Add/rename categories, upload a category image, choose a parent, set rank/link and Active/Featured/Megamenu flags, edit SEO/keywords and format descriptions with headings, lists, links, images, tables or HTML. **Add category** opens a separate `#categories/new` page with category name, image, slug, link and rank, plus Save/Cancel actions. Saving opens the new category in the details editor. The category SEO card uses compact fields and a collapsible search preview. Saves persist in the current preview or database. Renames retain products and child categories; deletion requires an empty category with no children and keeps at least one category. Storefront display/navigation integration remains separate.
- Product List shows up to 20 products per page, individual checkboxes and a header checkbox that selects the current page. Selection clears when the page or filters change. It has image thumbnails and a borderless **View details** action (`#products/{id}`). Details uses the same populated, editable form as Add Product; **Save changes** updates the saved product. Published switches/text use green. Returning from details refreshes the list and animates its refresh icon. Bulk image/ZIP file matching is not connected yet.
- Bulk Products downloads a UTF-8 `.csv` template and CSV error reports, with a `sep=,` hint for Excel. For ready-to-edit separate columns, use **Download Excel template**: its `.xlsx` workbook has all 15 fields, a formatted filterable table, category/status dropdowns, INR display, and Categories/Instructions sheets. Upload the filled workbook directly. Open it in Excel and replace the example row. Columns: `design_name`, `category`, `sell_price`, `status`, `margin_price`, `short_description`, `description`, `keywords`, `style_code`, `lead_time`, `parent_sku`, `thumbnail`, `zip_file`, `design_number`, `sku`. Only design name, existing category and selling price are required. Leave design number/SKU blank; select the seller once for the batch. CSV has no dropdowns or cell formatting. Older four-column CSV/XLSX files remain accepted; CSV separator hints are ignored as metadata on import.
- Select images and per-product ZIP archives together, or choose their folder. CSV references exact filenames, case-insensitively: one thumbnail and one ZIP per product, each up to 25 MB. CDR files go inside the ZIP. File/folder selections accumulate, so images and ZIPs can be selected from separate folders. Selecting the same filename again replaces its earlier selection; duplicate filenames within one selection remain ambiguous and block import. The review shows selected filenames and separate thumbnail/ZIP match counts. macOS Unicode normalization and narrow/nonbreaking timestamp spaces are handled when matching filenames. Missing or ambiguous filenames block import. File contents are validated before creating metadata. Imports stage products in Draft, upload files, then apply requested Published statuses. Retry remaining reuses the created IDs and skips completed rows while this page stays open; closing/reloading loses that retry progress, so open saved Draft products to finish files afterward.
- New design numbers use `D-<seller login account ID>-000001`; SKUs use `SKU-<design number>`. Platform/admin designs use PLATFORM. Seller accounts must already exist; payout Linked Account IDs are unrelated. Existing codes are preserved. Margin price is a separately saved INR amount with no inferred profit/cost calculation.
- Add/Product Details includes a gallery (up to 10 new PNG/JPEG, WebP, GIF, BMP, ICO, SVG or TIFF images per save; AVIF is blocked), full/short descriptions, keywords, seller-based read-only design number/SKU, style code, lead time, parent SKU, margin price, file formats, software compatibility, dimensions, private ZIP, INR pricing, a fixed 20% commission display, category, publishing and **SEO**. The first selected image becomes the cover; live previews appear after scanning. Demo files stay in this browser's IndexedDB. Product details and files save in separate steps; a failed upload leaves the saved product available for retry without creating a duplicate. Settlement policy and payment/payout activation remain managed separately.
- Product/category SEO titles, descriptions, unique URL slugs, main-image alt text and a live search appearance preview. Open a product editor or **Products → All Categories → select a category → SEO**; public website integration is separate.
- Persistent customers and notes, pending orders with server-owned prices and idempotent creation.
- Razorpay order/capture/full-refund APIs, signed webhooks, durable reconciliation and integer-paise accounting.
- Server-issued hashed/encrypted licence keys, packages, renew/revoke/verify/reveal APIs and protected downloads.
- Seller profile and product pages with design previews, current prices, sales, orders, earnings, payouts, private KYC proofs and review history.
- Customer details with purchase history in Overview and separate documents; previous Deals/Activity bookmarks open Overview.
- Design ownership, append-only seller earnings/refund ledger, commission versions, common 15-calendar-day payout cycles and a persistent server worker.
- Private design uploads, scanner quarantine/release and purchase/licence checks on customer downloads.
- Database analytics for captures, refunds, orders, customers and authenticated activity, refreshing every 30 seconds.

Local development (`npm run dev`) uses demo data across the admin: products, customers, orders, payments, licences, analytics, sellers, KYC, settlements and unfinished checkouts. Catalogue/customer edits, demo payment actions, licence changes and customer notes stay in browser storage. Seller finance, KYC reviews and checkout recovery are read-only previews; no seller accounts, KYC submissions or money transfers are created. Login and account creation continue to use local authentication. Production builds use the database; the local demo mode cannot activate in production.

See [BACKEND.md](BACKEND.md) for endpoint contracts, deployment, provider setup and current boundaries, [AUTHENTICATION.md](AUTHENTICATION.md) for administrator access/recovery, and [SELLER-KYC.md](SELLER-KYC.md) for KYC storage/review.

## Checks and deployment

```sh
npm test
npm run check
npm run build
npm run backend:worker
```

Deploy with `npm start` on a Node server with its own persistent database and private storage. The worker is a bounded server job; schedule it independently of the browser. Static Sites/out-folder hosting cannot run this backend.

Razorpay keys/webhooks, approved Route accounts, commission/cycle settings, ClamAV and the production scheduler still need deployment configuration. Funds remain disabled until configured/explicitly activated. The existing website's authentication/checkout is not connected. Test and live environments must use separate databases/storage; no real money has been moved during development.
