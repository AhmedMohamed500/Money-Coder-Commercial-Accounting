# Money Coder — Final client delivery gates

## Reproduce local UAT

Run from a clean checkout with no `.env*` credentials or `.vercel` link. Use Node, Edge/Chromium and a PostgreSQL 17 binary distribution with `pg_ctl`. Set `TEMP` and `TMP` to the workspace's test disk when the Windows system drive has limited capacity. `EDGE_PATH` and `CLIENT_STAGING_PG_CACHE` are optional local overrides.

```powershell
npm ci
npm run db:generate
npm run lint
npm run typecheck
npm test
npm run test:db
npm run test:contracts
npm run build -- --webpack
npm run test:staging
```

The browser test starts two production-mode app processes, an authenticated synthetic loopback SMTP receiver and a disposable PostgreSQL cluster with the existing schema and proposed rate-limit table. It checks confirmation and resend, company and office onboarding, invitation and delegation, restricted banking visibility, fail-closed uploads, password recovery and the shared rate limit. It also removes access to the disposable rate-limit table, verifies both instances reject login without issuing a session, and checks readiness recovery after restoring the table. The final step stops the fixture with `pg_ctl`, restores a cold copy into a separate PostgreSQL cluster and verifies the recovered account. Service-native backup retention, object restore, and target RPO/RTO require staging evidence. See [operational procedures](./CLIENT_DELIVERY_OPERATIONS.md).

The database integration runner requires a clean source directory with no local environment files other than `.env.example`. Its fixture binds to loopback, and its child commands receive only host startup variables, the fixture connection, and explicit test settings.

Use the separate [Guardian package procedure](./DEMO_DEPLOYMENT.md) for the offline Vercel artifact. No public service or customer payload is needed for local verification.

## Approval matrix

| Release gate | Configuration and evidence required |
| --- | --- |
| Staging access | Owner approves an isolated staging project, test accounts, a dedicated PostgreSQL connection, SMTP test recipients, and separate secrets. Require TLS and separate the environment from Production. |
| Database change | Review the independent rate-limit schema proposal and expiry cleanup. Apply to staging first with least-privilege access, test failure and several app instances, then obtain explicit approval for any production change. |
| Private storage and scanning | Verify private bucket and signed-link behavior, conditional writes, scanner verdict bound to the immutable digest, rejected/timeout behavior, retention and deletion. Keep real uploads gated until these checks pass. [Storage acceptance](./CLIENT_DELIVERY_PRIVATE_STORAGE.md) |
| Email | Verify the approved provider, sender and HTTPS `APP_URL`. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `EMAIL_FROM` in staging. Use implicit TLS on port 465 or require successful STARTTLS on other ports. The synthetic loopback receiver exercises the application-side exchange. Confirm signup, resend, invitation and recovery through approved inboxes to verify actual delivery. |
| Monitoring and rollback | Set the staging `READINESS_TOKEN`, route generic liveness and private readiness separately, verify alerts, restore a DB plus private objects, and rehearse rollback between two staging deployments with compatible schema. |
| Website content | Owner supplies approved privacy and terms text, support contact and response hours. Review authorization and retention before any analytics. |
| Demo | Run the independent artifact check, confirm `money-coder-demo` identity and All Deployments authentication, review aliases/exceptions, then obtain explicit approval for a protected Preview only. |
| n8n | Manual samples remain inactive. Real delivery requires approved webhook credentials, workflow owner, an authorized durable outbox, deduplication through the final provider, storage/log retention and a failure drill. |
| Publication | Require separate authorization for GitHub Push, merge, staging/Preview deployment, production deployment and any service or credential change. |

## 14-day handover target

| Days | Acceptance milestone |
| --- | --- |
| 1–3 | Owner approves the staging target, restricted access, database role, rate-limit schema and expiry cleanup. Provision test SMTP and a private bucket under separate credentials. |
| 4–7 | Run staging workflow acceptance. Confirm encrypted SMTP and approved inbox delivery. Keep uploads blocked while verifying private object access and scanner verdicts. |
| 8–10 | Rehearse database and object restore, alert delivery and rollback. Approve privacy, terms, support ownership and response hours. Verify protected Guardian Preview separately if authorized. |
| 11–14 | Record customer acceptance against the approved release scope. Keep any failed or unapproved capability gated and obtain the release decision before publication. |

## Customer acceptance boundary

The authenticated company and office workspaces persist profiles, memberships, delegations and bank profile data. Real document uploads remain gated. Guardian, financial journals, reporting, agent runs and bank processing in the demo use synthetic records. n8n samples model notifications and human-approval boundaries without sending or posting. Use the [client acceptance guide](./CLIENT_ACCEPTANCE.md) for sign-off. GO for real customer data requires evidence from the intended deployment environment and approval of the applicable gates above.
