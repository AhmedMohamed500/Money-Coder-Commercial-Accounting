# Money Coder — Commercial V4.1 and isolated Pilot

`codex/commercial-accounting-v4-1-integration` starts from V4 `d611b57ee2908eacb1383da2b869dbb462d51799`. The local integration foundation applies the reviewed accounting changes from `7f8dc585e580096571d16f461feb23c7255f42f8` and the signed storage fix from `0a898064d33b2c568af58ac9cd76acf37d3ffd26`. The Pilot's Vercel configuration was excluded. No baseline branch needs to be moved to consume these commits.

## Two artifacts

| Artifact | Entry and build | Boundary |
| --- | --- | --- |
| Public commercial sandbox | `npm run build:public-trial` emits `test-artifacts/public-trial/deployment/.vercel/output`. Open `/trial#commercial` with the local static server. | Browser-local IndexedDB, a static route allowlist and `connect-src 'none'`. Use synthetic data only. Older V4 books can add missing accounts with **Upgrade commercial accounts**. |
| Persistent Pilot | `npm run build -- --webpack` builds the normal Next application. `deploy/pilot.Containerfile` describes a separate server image. With the feature enabled inside the isolated test environment, `/company/[id]/accounting/commercial` opens the book. `/office/[id]/commercial` opens the office review workspace. | Authenticated Next server and independent PostgreSQL. Existing accounting UI and reporting read the Pilot journal. Real uploads are gated. The browser sandbox data is never imported automatically. |

## Shared accounting rules

- Set up the Pilot ledger and an open period before enabling commercial accounting. V4.1 adds dedicated control accounts without replacing earlier accounts. The authenticated pilot and browser ledger use EGP with integer minor units. Input document dates cover 2000–2099. The Pilot accepts up to 500 active commercial documents per book and fails explicitly if its control-journal projection exceeds the tested range. Expand this boundary with paginated server-side reports before larger pilots.
- Settlement vouchers accept up to 20 distinct invoice allocations for a single party. The sum of allocations determines the gross voucher. Customer and supplier advances use separate balance-sheet accounts and can be applied to multiple posted invoices. Opening subsidiary balances are entered at the opening date with an opening-equity offset. Payment terms supply a default due date. Optional credit limits constrain new sales and purchases against the existing balance for the corresponding party.
- VAT inputs and settlement collection/withholding policy are illustrative. Receipt withholding creates a recoverable asset and payment withholding creates a liability. The voucher and original invoice retain the rate used at creation. Releases with regulatory calculations, returns and remittance workflows require a separate compliance decision.
- Each source document produces a draft with explicit balanced lines. Revised balances and allocations are checked again on submit, approve and post. Historical reports count effective postings through the chosen accounting date. Reversal entries invert the original receipt, payment or transfer lines and undo the corresponding allocations on the reversal date. Voiding an advance or an application is outside this release. The original posted evidence remains available.
- The shared form shows invoice impact before saving and generated journals after saving. Printing uses the browser print dialog and OS PDF support. The public workflow simulates its roles. In the Pilot a different authorized person must approve, and an actor with company control permission performs posting.

## Server transactions and authorization

The service takes the same transaction-scoped organization row lock as the Pilot ledger. It verifies the actor, loads the organization's accounts, periods, counterparties and relevant posted entries, executes the shared accounting rules, then persists document, items, allocations, journal lines and audit evidence in one transaction. A posting changes the authoritative `PilotJournal` status. Ledger and subledger reports recognize the posting from that common fact. The manual Pilot mutation path rejects edits, approvals, posting or reversal on linked commercial journals.

Organization-bound foreign keys link parties, invoices, allocated advances, reversals and journals. Database guards protect posted journal lines and commercial evidence. Drafts discarded in the authenticated Pilot are archived, preserving journal identity and audit history. The return/reapproval path retains the SQL posting checks. Request keys are scoped to the actor and organization. A request with an existing key and a changed command conflicts. Authorization is checked before a replay response. Concurrent settlement requests serialize and recheck current invoice balances before posting.

Office visibility requires an active office membership, client authorization, an active assignment and the intersection of the three permissions. Office reviewers can add notes and complete review tasks for assigned clients. Notes are scoped to the office, preserved in audit history and have no ledger effect. The company sees the accounting outcome through its own authorized workflow. Office approval requires delegated review permission and a different author. Posting requires direct company control.

## Migration and local acceptance

The migration `20261205010000_commercial_v41` layers normalized parties, documents, invoice lines, allocations, book settings, review tasks and request IDs onto the previously accepted Pilot migration. It does not require a data backfill. It adds constraints and commercial immutability checks. Opening balances in the Pilot are explicit signed-off records. Do not use amounts from the browser sandbox as client opening balances.

```powershell
npm ci
npm run db:generate
npm run lint
npm run typecheck
npm test
npm run test:db
npm run test:commercial-migration
npm run build:public-trial
npm run test:commercial
npm run test:public-trial
npm run build -- --webpack
$env:CLIENT_STAGING_TEST_PILOT = '1'
npm run test:staging
```

Database and browser verification use disposable loopback PostgreSQL. The Pilot browser journey uses a local synthetic SMTP receiver and a seeded private-file fixture for combined database/file recovery while application uploads remain gated. The earlier development-only upload route check can be requested separately with `CLIENT_STAGING_USE_DEV_UPLOAD=1`. During a hosted upgrade, keep the old service version available until the additive migration, permissions and new version are accepted. Preserve a DB restore point and the related object versions before any staging migration.

## Hosted gates with owners and evidence

| Gate | Required staging evidence | Approval |
| --- | --- | --- |
| Private staging and separate database | Owner-approved isolated project and HTTPS URL, staging `DATABASE_URL` with TLS, migration role, restricted app role, secrets separated. Apply the reviewed migrations and distributed rate-limit table there. Check tenant roles and shared rate-limit failure/recovery. | Platform, data owner and security |
| Private objects, quarantine and scanner | Separate bucket and credentials under the existing storage configuration, private region/endpoint and approved CORS. Verify nonempty signed upload, duplicate write rejection, secure download/expiry and physical deletion. Match the scanner verdict to immutable bytes or object version. Disconnection, inconclusive scan and digest mismatch must keep objects quarantined. | Storage and security. Real uploads stay closed pending acceptance |
| Email | Approved staging sender, SMTP configuration and encrypted transport. Verify all verification, invitation and recovery emails in test inboxes using `APP_URL` on HTTPS. | Mail operator and product owner |
| Monitoring | Test separate liveness and authenticated readiness, delivery of synthetic alerts, rate-limit outage, mail failure and storage denial. Store bearer credentials in the staging secret store. | Platform operator |
| Backup and rollback | Restore a matching PostgreSQL backup and object versions into replacement resources. Verify tenant membership, reconciled ledger numbers and file digests. Demonstrate rollback to a compatible app build and record RPO and RTO. | Data owner and operational reviewer |
| Legal and release | Approve privacy and terms for the intended scope and confirm support contact. Review illustrative tax and unimplemented automation boundaries with the pilot audience. Before sharing a protected preview, test its protection from a signed-out browser. | Product owner and legal reviewer |

See [privacy and terms drafts](./COMMERCIAL_V4_LEGAL_DRAFTS.md), [operational gates](./COMMERCIAL_V4_STAGING.md) and [private storage acceptance](./CLIENT_DELIVERY_PRIVATE_STORAGE.md).
