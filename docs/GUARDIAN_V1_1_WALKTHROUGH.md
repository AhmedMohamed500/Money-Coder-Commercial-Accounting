# Guardian V1.1 customer walkthrough

Open the demo and select Arabic, English or bilingual mode. On mobile the selector sits in the navigation drawer. Use the synthetic fixtures throughout.

Open the notification bell to see messages for the active company and shared demo notices. Switching companies updates the list. Review decisions are rendered in the selected language.

| Journey | What to demonstrate |
|---|---|
| Company Owner | Follow the evidence behind a finding, understand what is under review, and see how the issue is confirmed or reopened. |
| General Accountant | Map accounts, validate the import and prepare a balanced correction draft for review. |
| Finance Manager | Inspect the evidence and approve the correction from the finance-manager role. Switch to an authorized posting role to complete the journal. |
| Accounting Firm | Open the client portfolio, select one company, then review the same workflow with that company's data and status. |
| ERP Guardian Customer | Start with Odoo. Confirm the source snapshot and validate a new ERP correction snapshot without posting in Money Coder. |

## Internal correction

1. Choose one of the Money Coder journeys. Load the Excel sample from the first step.
2. Suggest and save mappings, validate the batch, and confirm the snapshot. Open the bank finding through the guide or run controls from the snapshot first.
3. Open the balanced bank receipt finding under BNK-001 and inspect the original source records. Use the mock agent or create a draft correction.
4. Submit as Company Accountant, approve as Finance Manager, and post as Senior Accountant.
5. Revalidate the finding. The proof shows the new run and linked correction. If the linked journal is reversed, Guardian recomputes the control and reopens the finding if necessary.

## External correction

1. Choose ERP Guardian Customer. Load Odoo, map, validate and confirm.
2. Open the bank finding. Load the corrected ERP fixture and confirm it as a newer snapshot.
3. Return to the same finding and revalidate. The proof identifies the imported records.
4. Re-import the uncorrected Odoo sample and run controls to demonstrate automatic reopening using newer evidence. The historical result remains available, and the internal ledger remains separate.

## Agent reliability and forecasting

- At AI Agents, run a simulation, cancel during execution, and retry. Use the simulated failure command to see a failed tool and a successful retry in the same history.
- In Forecasting, compare Best, Base and Worst. Edit revenue, costs, operating expenses, collection days and supplier-payment days. Each case retains its edits while the screen is open. The projection uses a 365-day period with evenly distributed revenue and supplier costs. It shows operating profit and cash impact separately.
