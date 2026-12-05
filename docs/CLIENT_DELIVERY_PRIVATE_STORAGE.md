# Client delivery private documents

## Current release gate

Production issuance and finalization of upload tickets are blocked in code. Connecting an object bucket alone does not open this gate. No vetted malware scanner, verified staging bucket, or signed staging test result was available in this sprint. The previous production health observation reported `privateStorage=misconfigured`. No production credentials or buckets were changed.

Authorized download and removal of existing records remain separate actions. They require the external storage and rate limit configurations to be available. The local development receiver is disabled in production. Test-memory storage cannot be selected in production even with `STORAGE_TEST_MODE=1`.

## Current document boundary

| Stage | Behavior |
| --- | --- |
| Issue | Requires an authenticated `documents:manage` decision and rate limit admission. Validates the declared extension, MIME type, size and organization quota. A short-lived ticket binds the organization, actor, pending key and final key. |
| Receive | The local receiver reads only up to the ticket size. The direct-upload adapter signs the private organization-scoped pending key, content type, `If-None-Match: *` and the `x-amz-meta-*` headers returned to the browser. The pending object is unavailable through the download route. |
| Finalize | Validates ticket ownership, both key scopes, metadata, size and file signatures. The final key receives the exact verified bytes. A conditional write prevents overwrite. The database transaction locks the organization row while rechecking quota and recording the document, asset and audit event. |
| Retry | A duplicate finalization conflicts. Cleanup after a failed transaction checks whether the final object is referenced first. If the database cannot establish that, the object stays private for reconciliation. |
| Download | Requires `documents:view` and a published key. Both the document and asset must belong to the same organization. Responses are private and non-cacheable. The object adapter can return a signed attachment URL valid for 60 seconds. |
| Delete | Requires `documents:manage` and matching document/asset scopes. Metadata is hidden before object deletion. A provider failure is recorded as pending physical deletion and the authorized request can be retried. |
| Cleanup | The issuance flow requests best-effort aging of old pending uploads. A staging/prod storage lifecycle or scheduled maintenance job is still needed for abandoned objects when no further requests occur. |

File signature and XLSX shape checks are format validation. They do not establish that a file is safe to open. The current data model records one asset per document and a SHA-256 digest. Business document version history would need its own design, data migration and tests.

The browser upload signer does not attach an SDK-generated checksum for an empty request body. The server-side write still uses its existing SDK checksum policy, and finalization still checks the actual bytes and records their SHA-256 digest. [AWS SDK checksum settings](https://docs.aws.amazon.com/sdkref/latest/guide/feature-dataintegrity.html)

## Before opening the upload gate

1. Use a separate approved staging database and private bucket with synthetic files. Check that a request without credentials cannot list or fetch objects. Give the app only its necessary key-prefix permissions and grant the scanner read-only access to pending keys. Validate short-lived signed PUT and GET URLs, credential rotation and browser CORS. Allow only the staged app origin and the actual signed headers in CORS.
2. While the application upload gate remains closed, use a disposable prefix in the approved staging bucket. Verify that a signed browser PUT of a nonempty synthetic PDF succeeds with the returned headers. Check that a duplicate PUT preserves the first object's bytes, that a modified signed header is rejected, and that signed download expires. Confirm provider size limits or a bounded upload mechanism that prevents oversize pending uploads before the scan. Also verify `If-None-Match: *` for concurrent server-side final writes. [Amazon S3 conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)
3. Keep uploads private in quarantine. Dispatch an authenticated scan job for an organization-bound immutable object reference. Record the exact digest or immutable object version with the scanner verdict. Use approved retention for files and logs. Do not send file bytes or reusable download links to n8n.
4. Only a verified clean verdict should permit the existing finalization flow to publish the exact verified bytes. Infected or invalid files stay inaccessible and are quarantined or removed under the retention policy. Scanner timeouts, errors, unavailable service, missing verdicts and callbacks with a mismatched digest must leave the upload unpublished. Scanner outages must not enable a fallback that approves unscanned files.
5. Test scanner downtime, retry, cancellation and replay in staging. Durable cancellation and scan state do not exist today. A presigned upload URL can remain usable until expiry after the current cancellation endpoint removes its pending object. A future durable reservation must prevent a cancelled or expired upload from publishing even if the caller still has an unexpired signed URL.
6. Run the staging document lifecycle and tenant permission suites. Confirm that object deletion failures create a visible operational issue. Establish scheduled reconciliation for aged pending objects, orphaned final objects and physical deletion retries. Confirm retention and delete behavior for staging bucket version history and backups.
7. Record staging evidence for concurrent quota enforcement, duplicate finalization, forced storage failures and the real malformed-file and malware tests agreed for the scanner. Verify a restore using synthetic records and files before enabling client uploads. Opening the code gate then requires separate review and approval.

## Isolated tests and configuration checklist

- `npm test -- tests/storage.test.ts` covers accepted/invalid formats, bounded stream reading, ticket expiry and integrity, the production upload gate, organization/key-stage matching, and real SDK URL signing with synthetic credentials and no provider requests.
- `tests/storage.integration.test.ts` additionally covers the API lifecycle, cross-company decisions, same-ticket and quota races, linked asset isolation, deletion retries, scanner gate enforcement and cleanup. Run it only against the isolated fixture selected by `npm run test:db` or an independently approved disposable database with `STORAGE_TEST_MODE=1`, never the live database.
- Review the storage provider, private access marker, bucket, HTTPS endpoint, region, IAM credentials, size, quota and authorization TTL against `privateStorageConfiguration` and the repository's environment template. Store secrets in the target environment's secret store and never echo them in test or health output.
- Keep demo isolation intact. `/demo` stores simulated document records in memory and never uses this provider or the production ticket routes.
