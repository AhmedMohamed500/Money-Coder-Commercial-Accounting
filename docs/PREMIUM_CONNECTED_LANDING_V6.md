# Money Coder V5.2+ connected landing page

Local release candidate for visual review on `codex/premium-connected-landing-v6`. The parent is `f3196bae625ba44980406d3aa120200b37872ce8` and the published V5.2+ application's reference commit is `3b258ba79d03e92b168a294e793333979975c830`.

## Visual and product review

| Area | Implementation |
| --- | --- |
| Header and hero | Original brand, sticky Arabic navigation, centered two-line desktop headline, warm office photography and subtle orange paths |
| Commercial workflow | Six selectable stages above a centered HTML laptop. The journal and four surrounding panels use the selected stage and display Egyptian pounds. On smaller screens the panels stack below the laptop. |
| Modules and audiences | Seven module shortcuts, audience cards, alternating module detail, real trial screenshots and a selectable seven-view product tour |
| Calculation showcase | Weighted average and FIFO, each with its own inventory balances, journal and ledger figures |
| Excel, Accounting Office and Guardian | Browser-only Excel Bridge, a locally tested Pilot screenshot, and a controls walkthrough with review links. Agent simulations are identified separately from deterministic checks. |
| Reporting and footer | Eight reports, table search, links to corresponding workspace reports for filtering and export, five verified industry use cases, technical test evidence, expandable FAQ and the final CTA |

Visual review compared the live V5.2+ capture and the isolated candidate with the approved image. The candidate preserves the centered device and four-card composition and uses larger previews and section spacing for reading. The technical evidence band contains release-test figures. Pricing, customer endorsements and contact details require approved source material. The landing is Arabic, and the trial retains its existing Arabic and English options.

## Accounting evidence

The landing prepares a read-only demonstration from the existing sandbox engine at build time. The accounting engine and browser-persisted trial are unchanged.

- Confirming the purchase order produces no journal. Receiving 20 units at EGP 60 increases inventory and the goods-received-not-invoiced balance by EGP 1,200.
- Matching the supplier invoice at EGP 65 proposes a journal. Posting clears EGP 1,200 of receipt accrual, books a EGP 1,300 payable and recognizes the EGP 100 price difference without recording a second receipt.
- Transferring ten units moves EGP 600 between warehouses and preserves consolidated inventory.
- Selling 120 of 200 units at EGP 100 yields EGP 12,000 in revenue and 80 remaining units under both methods.

| Method | Cost of goods sold | Remaining inventory | Gross profit |
| --- | ---: | ---: | ---: |
| Weighted average | EGP 7,200 | EGP 4,800 | EGP 4,800 |
| FIFO | EGP 6,400 | EGP 5,600 | EGP 5,600 |

## Build, boundaries and release gate

`npm run build:public-trial` builds the allowlisted static package at `test-artifacts/public-trial/deployment`. It serves only `/` and `/trial`, with zero server functions. The artifact verifier checks the route manifest, asset allowlist, content security policy and production server markers. Browser checks verify route isolation and capture any unexpected request or console error. The landing reads synthetic props only. Trial edits and file processing run in the browser. Authenticated Pilot functionality and actual client-data handling require a separate environment and acceptance.

The verified artifact has 54 files and 2,388,213 bytes. That is within the existing 2,500,000-byte regression limit. Local WebP previews load on demand. Sector photos use trial-specific copies at the original 840 × 450 dimensions with lower transfer sizes.

| Check | Local result |
| --- | --- |
| ESLint and TypeScript | Passed |
| Vitest | 191 passed, 38 database cases skipped in the default run |
| Isolated PostgreSQL | The 38 database cases passed separately after eight migrations |
| Public trial build | Passed. The route and artifact checks verified zero server functions. |
| Connected landing browser test | Passed at 390, 768, 1280, 1440 and 1920 px. No horizontal overflow, external requests, failed resources or console errors. |
| Public trial browser regression | Passed all 10 checkpoints, including 125% desktop text readability, keyboard selection, Arabic and English, posting, reversal, reporting, exports and IndexedDB compatibility. |
| Commercial, inventory, V5.1 and V5.2 browser regressions | Passed. Purchase and sales fulfillment, warehouse reconciliation, XLSX validation, persistence and duplicate prevention were exercised. |

Reproduce browser checks with `node scripts/test-connected-landing.mjs`, `npm run test:public-trial`, `npm run test:commercial`, `npm run test:inventory:browser`, `npm run test:v51:browser` and `node scripts/test-enterprise-v52-browser.mjs` after building. Run database regression against a disposable local PostgreSQL instance.

Local visual evidence and performance observations are stored under `test-artifacts/connected-landing-v6`. The comparison shows the published site on the left and this candidate on the right. Local timing is a Chromium observation from the test workstation and varies with device and load.

| Viewport | Time to loaded page and visible dashboard | Largest contentful paint sample |
| ---: | ---: | ---: |
| 390 px | 530 ms | 852 ms |
| 768 px | 504 ms | 420 ms |
| 1280 px | 672 ms | 548 ms |
| 1440 px | 551 ms | 404 ms |
| 1920 px | 506 ms | 344 ms |

Approval of the visual result is the release gate. Following approval, rebuild from the exact accepted clean commit, re-run verification, and check the target project ID and prebuilt deployment inventory before publishing to the existing isolated public-trial project. Verify the published build and its route map before sharing it. The published site and backend services were left as observed during this local review.
