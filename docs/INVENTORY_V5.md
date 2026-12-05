# Money Coder V5 inventory and costing

## Workspaces

The browser sandbox opens at `/trial#inventory`. Quick trial creates a synthetic weighted-average company. In the inventory dashboard, either example opens a separate practice company containing two purchases and one sale. Existing IndexedDB records use the same storage version and gain an optional inventory book only when enabled. The static artifact serves `/` and `/trial`, with no functions, external connections, or Pilot credentials.

The persistent workspace is under **Inventory and costs** at `/company/[id]/accounting/commercial` when the existing Pilot is enabled. The company book needs an opening date and at least one open period. The existing commercial workflow still owns customer and supplier balances, approvals, settlement, journals, and financial statements. Commercial office review can find journal-backed stock documents through the existing scope and assignments. Quantity-only transfers and counts require an authorized company-workspace reviewer. Warehouse records and permissions are scoped to a company. The Pilot currently has no separate per-warehouse role assignment.

## Valuation and accounting

- Use EGP piasters and integer thousandths of a base unit. Intermediate proportional calculations use BigInt and round half up. Reject conversions that exceed three base-unit fraction digits. When consuming the last units of a pool or layer, allocate the exact residual carrying value.
- Company policy applies across all warehouses. Perpetual weighted average uses a cost pool for each warehouse and item. FIFO uses receipt order within a warehouse. Transfers preserve carrying cost and FIFO fragment provenance. The destination uses the arrival order of transferred fragments.
- Receipt and purchase invoice post together. There is no separate goods-received-not-invoiced ledger. Cost includes the purchase after discount and eligible invoiced acquisition charges, plus nonrecoverable input tax. Recoverable input tax is debited separately. The counterparty movement is a payable. Use existing vouchers to settle into cash or bank.
- Post a sale with receivable, item revenue, applicable output tax, and a pair of historical COGS and inventory lines. All are in the same journal and database transaction. Sales credit notes put stock back in the original warehouse at the apportioned historical sale cost. A return cumulatively allocates the original net, tax, and cost using the quantity returned so far. It cancels an open balance first and puts any excess into the selected refund account.
- A FIFO purchase return consumes what's still available from the original receipt in its warehouse. Weighted-average returns remove stock at the current pool cost. Purchase return variance records the difference between carrying cost and the capitalized portion of the supplier credit. Input tax is reversed only if it was originally recoverable.
- Opening inventory posts on the company's opening date to inventory and the dedicated opening-equity offset. A count records expected and counted units, rejects stale expected stock, and posts only the difference. A positive count uses on-hand average unit cost, or a supplied base-unit cost for a previously empty pool. Negative counts, damage, and write-offs remove carrying cost to the adjustment account. A no-difference count and a warehouse transfer record evidence without a financial journal.
- Inventory documents follow draft, review, approval and posting. A different authorized human approves in the persistent Pilot. Recalculate a stock plan against the latest approved data during transitions. Recreate an outdated draft if carrying cost or availability changed. Corrections use traceable commercial returns or a reviewed stock adjustment. Existing posted evidence is immutable.
- Stock posting order is chronological by company. Dates earlier than the latest posted movement are rejected. Same-day costing follows posting sequence. Dates must be in an open company period. Valuation is locked after stock postings, and after approval begins for quantity-only orders.

### Acceptance amounts

| Method | Revenue (EGP) | COGS (EGP) | Closing units | Closing value (EGP) | Gross profit (EGP) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Perpetual weighted average | 12,000 | 7,200 | 80 | 4,800 | 4,800 |
| FIFO | 12,000 | 6,400 | 80 | 5,600 | 5,600 |

Both cases use 100 × 50 and 100 × 70 purchases and a sale of 120 × 100. There are no taxes or discounts in this acceptance fixture. The General Ledger inventory account agrees with both closing values.

## Persistence and control

Apply the additive migration `20261205020000_inventory_v5` only in an approved environment. It adds one inventory catalog per existing commercial book and append-only event rows. Every event belongs to one company. Valued events have a compound foreign key to the commercial source. Database guards require the posted journal or approved quantity-only workflow for evidence insert, and require evidence before a stock journal transaction can commit. Source journals are protected by the existing commercial evidence guards. Catalog, orders, and evidence have deliberate pilot-sized bounds. The tenant row lock, revision and request idempotency checks, existing permissions, and transaction-scoped audit block concurrent overselling and failed partial commits. The API validates the new stock commands in the existing commercial route.

The report uses posting dates for historical quantities, values, and cost. Report filters apply to movements and activity. The ledger reconciliation always covers the whole company. Catalog descriptions and current activity flags are current master data. Deterministic Guardian rules show transaction references and account evidence. Accounting review resolves the findings. No automated correction is connected.

## Local acceptance

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run test:db
npm run test:commercial-migration -- --v5
npm run build:public-trial
npm run test:inventory:browser
npm run test:public-trial
npm run test:commercial
npm run build -- --webpack
```

The database fixture requires a disposable loopback PostgreSQL instance. Set `CLIENT_STAGING_PG_CACHE` to an approved local reflection of the embedded binary cache if needed. Browser tests produce screenshots, a CSV, a PDF, and route isolation evidence in `test-artifacts/inventory-v5`. Set `INVENTORY_PUBLIC_URL` to verify the deployed static build with clean browser contexts.

## Scope and hosted acceptance

A stock invoice has one stock item and one warehouse, with whole or fractional quantities. Existing multi-line V4.1 expense and service invoices continue separately. Consolidated multi-item and mixed stock/service invoices, multi-line physical count sessions, separate receipt and invoice timing, and direct bank and cash stock invoices require more work. The Catalog supports creation, read, activation and deactivation. Historical account mappings, code and product type are protected. Manufacturing, restaurant recipes, and tax reporting or compliance are separate work. Stock and adjustments remain limited to 500 posted movements per book.

Deploy the generated prebuilt static files alone for anonymous browsing. Never use the Pilot server build for the public Sandbox. The Pilot stays private. Complete the independent HTTPS, PostgreSQL, private object storage, quarantine and malware scanning, SMTP, monitoring, backup and rollback approvals in [staging gates](./COMMERCIAL_V4_STAGING.md) and [release gates](./FINAL_CLIENT_RELEASE_GATES.md). Keep real customer uploads disabled until hosted acceptance. Confirm privacy, legal and support content before accepting client data.
