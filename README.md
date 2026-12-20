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

Local development uses Webpack to avoid a Turbopack Fast Refresh loop in this workspace. Recheck Turbopack after upgrading Next.js; production builds keep the default bundler.

## Included

- Database catalogue, categories, versioned product editing and atomic CSV imports (500 products / 1 MB).
- Product/category SEO titles, descriptions, unique URL slugs, main-image alt text and a live search appearance preview. Open a product editor or **Products → Category SEO**; public website integration is separate.
- Persistent customers and notes, pending orders with server-owned prices and idempotent creation.
- Razorpay order/capture/full-refund APIs, signed webhooks, durable reconciliation and integer-paise accounting.
- Server-issued hashed/encrypted licence keys, packages, renew/revoke/verify/reveal APIs and protected downloads.
- Seller profile and product pages with design previews, current prices, sales, orders, earnings, payouts, private KYC proofs and review history.
- Customer details with purchase history in Overview and separate documents; previous Deals/Activity bookmarks open Overview.
- Design ownership, append-only seller earnings/refund ledger, commission versions, common 15-calendar-day payout cycles and a persistent server worker.
- Private design uploads, scanner quarantine/release and purchase/licence checks on customer downloads.
- Database analytics for captures, refunds, orders, customers and authenticated activity, refreshing every 30 seconds.

Fresh databases contain no demo transactions or products. At the owner’s request, the admin currently uses its original demo data (`adminDemoMode` in `lib/admin-demo.ts`). Catalogue/customer edits, demo payment actions, licence changes and customer notes stay in browser storage. The backend remains available separately; preview payment/refund actions never call the gateway. New real orders, checkout, file uploads and finance writes are unavailable in this preview. Authentication and Seller KYC retain their existing backend flows; no fake sellers or KYC submissions are created.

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
