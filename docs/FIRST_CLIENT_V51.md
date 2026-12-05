# Money Coder V5.1 release and first-client gates

This branch starts at V5 `a85eba46341a1c6c42f4dd088a3b9e00dc370c4e`. Publish only `npm run build:public-trial` output to a separate public Sandbox Vercel project. Preserve the original production project and the V5 trial. The normal server build remains a persistent Pilot package for isolated acceptance.

## Inventory and commercial acceptance

- Direct commercial invoices retain their original behavior; Inventory supports groups of up to 12 lines with stock, non-stock items and services. Select each stock line's warehouse and unit. Allocate invoice discounts proportionally over line totals after line discounts. Tax mode comes from the selected item; record recoverability on purchases. Each committed group uses one commercial journal, deducts or adds each stock line once, and updates the receivable or payable. The company scope lock and transaction protect approvals and concurrent overselling.
- A grouped return references a posted group and line positions and removes the eligible remaining quantity. Value and tax are allocated using original line totals and cumulative returns. Existing V5 single-line returns stay available. A purchase return follows the original FIFO layer or the current moving average policy. The warehouse and unit follow the original line.
- A count records one warehouse, an expected quantity for up to 12 distinct items and the observed event count. A new movement in that warehouse invalidates a stale count. Review and posting create stock variance events. Where the entire count has no net journal, keep independently reviewed quantity evidence. Capture rows by category or all eligible items, print the sheet and import the `itemCode,actual,reason` CSV/XLSX result.
- Reversal keeps the posted advance and allocation history. Return the allocation before refunding an already applied advance. A future-dated dependent settlement blocks an earlier reversal. The commercial posting workflow still requires separate roles.
- The two V5.1 migrations extend the existing stock evidence and office task records. They do not seed company data. Run them in a disposable loopback database before attempting an owner-approved staged upgrade.

## Excel Bridge and role boundaries

The Sandbox supports fictional data, one XLSX sheet with literal values or UTF-8 CSV, up to 512 KiB and 250 rows per file. Dates use ISO text and amounts use a dot decimal separator. XLSX templates use explicit literal headers. Map distinct source columns, validate against the selected company, and approve saving the complete batch. A file fingerprint prevents exact duplicate submissions in that company. Business-level account, code, invoice and opening-balance checks supplement the hash. Rows are eligible only when the source has the required reference and exact amount. A rejected or interrupted write leaves the previous IndexedDB snapshot intact. Account, counterparty and catalog masters use existing rules; eligible financial imports create reviewed-workflow drafts rather than editing balances. Reconcile and post drafts separately. The persistent Pilot accepts neither customer files nor Excel writes in this version.

Warehouse grants increase restrictions within the existing company access model. For scoped direct company members, every referenced warehouse must permit the operation. Both ends of a transfer are checked, as are all warehouses in a group. A scoped read can omit cost and an unauthorized warehouse is unavailable. Full commercial workspace access requires view and cost access to all warehouses once the restrictions are enabled. These grants do not expand company-level permissions or change financial report permissions. Office delegation continues to require existing company authorization and office assignment. Per-warehouse assignment for office members is outside this slice.

The office portfolio shows authorized clients separately, unposted count, pending reviews, stock reconciliation, period states and overdue items. Office managers with delegated review can assign critical review tasks to an eligible colleague. Assigned reviewers update stages and include evidence. Version checks reject stale updates. The task never posts a journal. Comments and actions are audited under the authorized office and client.

## Local release commands

```sh
npm ci
npm run db:generate
npm run lint
npm run typecheck
npm test
npm run test:db
npm run test:commercial-migration -- --v5
npm run build:public-trial
npm run test:public-trial
npm run test:commercial
npm run test:inventory:browser
npm run test:v51:browser
npm run build -- --webpack
```

Use `CLIENT_STAGING_TEST_PILOT=1` and `npm run test:staging` for local synthetic email, organization, office and recovery. The Windows Docker client cannot reach the `dockerDesktopLinuxEngine` pipe until its daemon is available. On an approved Docker host use `docker build -f deploy/pilot.Containerfile -t money-coder-pilot:v5.1 .`, then run with independent test secrets and a disposable test database. Never bake credentials into the image.

## Hosted Staging gates

| Resource | Purpose and first acceptance | Capacity or cost to verify | Owner |
| --- | --- | --- | --- |
| Private HTTPS app | Reviewer access, distinct secrets, synthetic onboarding | Small runtime instance, ingress and TLS | Platform and product owner |
| PostgreSQL | Test migrations, persistence, scoped permissions and distributed rate limiting | Instance size, backup retention and restore quotas | Data owner |
| Private object store and scanner | Quarantine and scan before access, expiry and deletion | Stored bytes, request volume, scan concurrency | Security and storage |
| SMTP | Registration, invitations and recovery into allowed test inboxes | Sender and monthly allowance, delivery costs | Mail and product owner |
| Monitoring and backup | Readiness, alerts, coordinated database and object restore, rollback demonstration | Log retention, alert targets, data retention and restore time | Operations |
| Client approval | Approved terms, privacy, support and sign-off | Written legal and operating decisions | Business and legal owners |

Obtain current provider quotes before choosing any resource. See [existing staging gates](./COMMERCIAL_V4_STAGING.md) and [release gates](./FINAL_CLIENT_RELEASE_GATES.md) for the required environment variables and recovery sequence. Keep uploads disabled until private storage, scanning and recovery pass hosted acceptance.

## Scope remaining before first-client release

Purchasing orders, separated goods receipts and supplier-invoice matching with received-but-not-invoiced clearing remain pending. Likewise the split sales-order, delivery and invoicing flow still requires its own delivery posting and matching policy. Existing direct purchases and sales remain available. Settlement corrections use linked reversals; the broader refund approval flow is pending. Persisted Excel migration, hosted infrastructure acceptance, larger count sessions, more detailed warehouse delegation, expanded clearing and delivery Guardian controls, and the full first-client hosted journey remain release blockers. The static Sandbox can be shared using fictional data.
