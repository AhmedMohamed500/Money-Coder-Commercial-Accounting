# Guardian V1.2 HTTP contract validation

The current frontend uses the in-memory demo port. The HTTP adapter accepts an injected transport. The contract server is a separate developer tool that binds only to `127.0.0.1` and keeps synthetic fixtures in memory. It imports no Prisma client, service SDK or production environment configuration.

## Run against the mock

```powershell
npm ci
npm run test:contracts
npm run mock:contracts
```

The tests start and close an isolated server on an ephemeral port for each case. The manual command defaults to `127.0.0.1:3212`. Set `MOCK_CONTRACT_PORT` in the local shell to choose a different port.

```powershell
Invoke-RestMethod -Uri http://127.0.0.1:3212/api/v1/organizations/org-nile/financial-imports -Headers @{ Cookie = 'mc_session=mock-nile' }
```

Synthetic sessions use `mock-nile` for writes in `org-nile`, `mock-nile-reader` for reads in the same organization, and `mock-delta` for writes in `org-delta`. These values select fixtures. They have no use outside the mock.

## Operation coverage

| Group | Operations and cases |
|---|---|
| Imports | List, register, map, validate, confirm, roll back. Required fields and headers, incorrect types, malformed JSON, source fingerprint deduplication, rejected mapping and invalid state. |
| Snapshots and controls | List and paginate snapshots, execute a control, read the run, retain monetary precision as decimal strings, freeze confirmed mappings, preserve snapshot versions and stable finding identities. |
| Findings | Tenant-scoped paginated lists and filters, assignment and review transition, rejection of missing or unrelated correction evidence. |
| Revalidation | Synthetic posted-journal proof, external ERP proof with exact records and posting reference, snapshot version/link checks, and reopening when evidence is withdrawn. |
| Agents | Create and poll runs, cancel with revision and idempotency headers, preserve cancellation, validate failed tool results and separate retry runs. |
| Permission simulation | No session gives `401`, a read-only session attempting a command gives `403`, and an unavailable tenant-owned resource gives `404`. This tests API shape and simulated policy. |

Each recognized request is validated against its OpenAPI parameters and JSON request body on the mock. The mock validates replies before writing them. The test transport independently validates the actual HTTP status and JSON response against the documented operation without coercion. Unknown or repeated query parameters are rejected. The client starts with no default outbound transport and rejects non-loopback origins and redirects in the test harness.

## Reuse for a future implementation

1. Import `HttpGuardianAdapter`, `createGuardianContract` and `createValidatedLoopbackTransport`. Run the implementation on a disposable loopback environment and inject the test transport.
2. Seed synthetic companies, accounts, sessions and source fixtures. Replace mock-issued IDs and the simulated clock setup with that implementation's fixture provisioning and bounded polling.
3. Use `exchange` to assert both numeric HTTP status and typed errors. Use the typed adapter for valid scenarios. Keep operations in `tests/guardian-http-contract.test.ts` as reference fixtures for requirements and edge conditions.
4. Check wire decimals as strings and preserve opaque page cursors. A production idempotency store and entity revisions require concurrent and restart tests in addition to these cases.

## Production security gate

Before handling customer data, verify session authentication, CSRF protections for cookie-authenticated commands, tenant-scoped storage and authorization on every resource relation, immutable tenant-derived provenance and correction evidence, transaction isolation and persistent idempotency across concurrent callers and deployments. Verify distributed limits, secrets management, private storage retention and scanning, audit retention and backup restoration. Test deployment protections and deny-by-default routing in an independently configured staging environment. No mock status response establishes any of these production properties.
