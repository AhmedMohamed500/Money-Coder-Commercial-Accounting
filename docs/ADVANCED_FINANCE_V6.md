# Money Coder V6 — advanced finance

The release starts at public-trial commit `c364c8b550ed41e9c7b7213929d49235cabb4fdc`. The approved hero, photographs, colors and layout stay in their existing files. The landing body links to the new modules at `/trial#assets`, `#centers`, `#branches`, `#banking` and `#advanced-guardian`.

## Accounting workflow

Fixed assets, including opening assets, use the same journal as the existing financial statements. Creating an asset or a depreciation batch creates a draft. Review, approval and posting are explicit. A posted acquisition can be linked only when the scoped account debit and accumulated depreciation match the register. An existing linked journal is not posted again. For an opening asset, provide the actual opening accumulated depreciation and remaining useful life. Missing history is not inferred.

The straight-line method uses cumulative rounded amounts in minor currency units and reconciles the final installment. The actual-days convention weights partial months by calendar days. The next-month convention starts on the following month when availability is after the first day. Declining balance applies the documented annual rate over the monthly fraction and recognizes the balance to residual value in the final period. The prototype supports additions and impairment at the beginning of an open month after prior depreciation, and disposals after depreciation through the disposal date. Impairment is a reviewed direct carrying-value reduction. The application does not determine recoverable amount. Units-of-production, revaluation and held-for-sale classification are outside this implementation.

Branch and cost-center dimensions derive analytical amounts from posted lines. Cost allocations use either fixed amounts or basis points and assign rounding remainders deterministically. An allocation does not create another ledger expense. Explicit manual branch tags, mapped liquidity accounts and warehouse attribution are shown separately from unassigned activity. Branch contribution is analytical and does not represent a separate statutory balance sheet. Branch authorization in the local Pilot is company-wide for management operations, with read-only branch summaries for explicitly scoped employees. The accounting office receives aggregate V6 controls only for actively assigned companies when review and full warehouse access intersect.

Bank import previews CSV/XLSX locally. PDF.js extracts text inside a local browser worker from pipe-separated tables with a supported header. Scanned statements, password-protected statements and unsupported layouts are not parsed. Use an Excel template for those layouts. The public workspace offers built-in synthetic files and synthetic CSV text. The local Pilot can read synthetic fixtures from disk. The original binary stays local. The matched amounts are independently bounded on both sides, and suggestions never settle a transaction automatically. Timing adjustments only contribute to the reconciliation worksheet. Actual ledger adjustments require their own reviewed drafts.

Guardian findings show rule evidence and review history. Amounts associated with different findings are not added together. The financial trace uses existing journal IDs, asset movements, bank statement rows and supported commercial references.

## Local verification

Use a new checkout without production environment files. The development, database and hosting commands below do not require paid services.

```powershell
npm ci
npm run db:generate
npm run typecheck
npm run lint
npm test
npm run test:contracts
npm run test:db
npm run build:public-trial
node --import tsx scripts/test-advanced-finance-v6.mjs
node --import tsx scripts/test-pilot-finance-v6-browser.mjs
node scripts/test-connected-landing.mjs
npm run test:public-trial
npm run test:commercial
npm run test:inventory:browser
npm run test:v51:browser
node scripts/test-enterprise-v52-browser.mjs
node scripts/package-v6-cloudflare.mjs
```

`npm run test:db` creates a disposable PostgreSQL database on loopback and applies the existing migrations plus the additive Pilot finance table migration. The Pilot browser harness additionally checks an authenticated company screen, an assigned office view and revocation using synthetic accounts.

The persistent feature is gated by `REAL_CLIENT_PILOT=1`, `ADVANCED_FINANCE_PILOT=1`, and a loopback PostgreSQL DSN. Enable `PILOT_SYNTHETIC_IMPORT=1` only for the local synthetic Pilot import workflow. Old hosted deployments and databases do not enter this procedure. The static artifact is checked independently and has no server functions, database clients, or production API routes.

## Optional zero-cost static hosting

The verified Cloudflare packaging step writes files under `test-artifacts/cloudflare-v6/bundle-*/static` and checks the published Free limits. The package includes a top-level `404.html` and a `_headers` file for the content policy. It contains only static assets and does not require a database, Worker, full-stack plan, custom domain or credit card.

Cloudflare documents free static requests, 20,000 files on Pages Free and a maximum of 25 MiB per asset. Cloudflare recommends Workers Static Assets for new CLI deployments. Where an authorized Pages Free project and its dashboard Direct Upload flow are available, upload the exact verified static folder into a new isolated project. Check account authorization, the billing configuration and intended-use terms before upload. Do not attach billable products. Use the provider subdomain after signed-out verification of both routes, missing paths, response headers, and desktop and mobile behavior. No Cloudflare account authorization is available in this environment.

[Cloudflare Pages Free limits](https://developers.cloudflare.com/pages/platform/limits/) · [Static request pricing](https://developers.cloudflare.com/pages/functions/pricing/) · [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [Serving Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/) · [Cloudflare self-serve terms](https://www.cloudflare.com/terms/)
