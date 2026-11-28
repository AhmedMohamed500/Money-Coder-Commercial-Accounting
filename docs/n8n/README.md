# Money Coder automation handoff

التنفيذ الحالي محلي تجريبي. لا يوجد اتصال من التطبيق أو الديمو بـn8n، ولا إرسال إشعارات أو بريد حقيقي. لا تضع بيانات عملاء في الأمثلة.

## Implemented boundary

`src/integrations/automation/port.ts` defines the versioned `AutomationPort` and strictly validates the supported event shapes:

| Event | Additional fields | Local behavior |
| --- | --- | --- |
| `document.review-status-changed` | Previous and new review status | Queue the synthetic notification when the event is due |
| `document.review-reminder-due` | Recipient role and `dueAt` | Dispatch only at or after the due time, except for cancelled reminders |

Both types carry `version`, `eventId`, `organizationId`, `documentId`, `reviewId`, and millisecond-precision UTC `occurredAt`. IDs are opaque. The reminder roles are `ASSIGNED_ACCOUNTANT`, `REVIEWER`, and `FINANCE_MANAGER`. The wire payload has no document title, file content, URL, amount, message draft, name, or email address. The backend must derive tenant scope, validate the review change, and resolve eligible recipients from its own authorized records.

- The disabled provider records `DISABLED` without sending anything. The mock provider records synthetic acceptance and can return scripted failures. `ACCEPTED` means that the adapter accepted the event. A future notification delivery receipt is a separate state.
- The queue deduplicates by `(organizationId, eventId)`, rejects changed payloads under the same key, and prevents simultaneous dispatch of one event in a single process. Use one stable event ID per committed state transition or scheduled reminder. Replaying an attempt reuses that ID.
- Transient failures retry after one and then two minutes. Three attempts without acceptance or a permanent failure end in `DEAD_LETTER`. A queued or retrying reminder may be cancelled before a worker claims it. The local log stores timestamps and bounded outcome codes, including for provider exceptions.
- The queue is an in-memory test implementation. It has no durable state, cross-instance locking, timer, HTTP route, or provider credentials. It is excluded from the isolated demo build. The pre-existing `src/integrations/n8n/client.ts` is an unused legacy compatibility helper with a different event shape. The new port does not invoke it.

## Workflow examples

These files are synthetic manual workflows with no credential bindings. Import them into an isolated n8n workspace and use **Execute Workflow** for inspection. The repository tests parse the exports and execute their deterministic JavaScript steps. All three examples were also imported and run successfully through n8n CLI 2.15.1 against an isolated local SQLite user folder. None of the runs sent a notification or posted a journal. Keep diagnostics and external services disabled when repeating this exercise. [n8n CLI commands](https://docs.n8n.io/hosting/cli-commands/) · [Manual Trigger](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.manualworkflowtrigger) · [Code node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.code)

| Workflow | Expected sample result |
| --- | --- |
| `workflows/review-status.synthetic.json` | One review transition with a synthetic acceptance receipt and no notification sent |
| `workflows/pending-reminders.synthetic.json` | The due assigned-accountant reminder is selected. The future reviewer reminder and cancelled finance-manager reminder are skipped |
| `workflows/bank-statement.future.synthetic.json` | A secure-intake fixture passes the synthetic marker check, emits fixture rows, maps a fixture bank, and creates an Excel-shaped review preview. It stops at `AWAITING_HUMAN_APPROVAL` with `imported: false` and `posted: false` |

Real bank processing requires quarantined private intake, signature and malware validation, authorized extraction, bank mapping, verified Excel review, human approval, and a controlled import command. Money Coder remains responsible for financial calculation and journal posting.

## Production integration gates

1. Write the event into a durable outbox in the same transaction as a committed, tenant-authorized review change. Keep event writes independent of provider availability. Require a unique organization/event key, use transactional worker claims with expiring leases, and resolve reminder recipients against current assignment and permissions before sending. Cancel stale jobs when the underlying review is closed or reassigned. Any outbox schema or migration requires separate review and approval.
2. Implement a server-only `AutomationPort` adapter with explicit enablement and an approved dedicated n8n workflow. Use HTTPS to a fixed allowlisted destination and authenticated backend-to-backend requests. Bind a dedicated service credential through n8n's webhook authentication. When using signatures, verify the signature against the exact body and timestamp, reject stale requests, and deduplicate in a durable receiver before side effects. [Webhook authentication options](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook#supported-authentication-methods)
3. Use the organization/event ID to deduplicate through to the notification provider, even when an HTTP timeout follows a successful send. Acknowledge only after durable acceptance. Classify timeouts, overload, and temporary provider failures as retryable. Dead-letter invalid configuration or invalid requests and alert operators. Confirm that replays after operator recovery reuse the same provider key.
4. Use isolated credentials per environment, least-privilege workflow access, redacted logs, and short retention for execution histories. Keep secrets in server-side credential stores. Monitor the oldest pending job, retry count, and dead-letter queue. Store delivery outcomes separately from the accounting ledger and review status.
5. Verify workflow authorization, receiver deduplication, provider timeouts and outage handling, and consent for real outbound notifications in staging before enabling the adapter. No n8n instance, real provider, or external secrets were activated for this implementation.
