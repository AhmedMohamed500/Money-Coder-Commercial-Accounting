import { describe, expect, it } from "vitest";
import { emptyTrial, findings } from "@/application/public-trial/ledger";
import { createOrangeExampleCompany } from "@/application/public-trial/orange-example-company";
import { sandboxReports } from "@/application/public-trial/reports";

describe("Orange Enterprise report examples",()=>{
  it("reconciles the showcase with the report opened inside the trial",()=>{
    const state=emptyTrial();
    createOrangeExampleCompany(state);
    const result=sandboxReports(state,"","","income",true);
    const metrics=Object.fromEntries(result.metrics);
    expect(metrics.Revenue).toBe(124_850_000);
    expect(metrics.Expenses).toBe(68_230_000);
    expect(metrics["Net profit"]).toBe(metrics.Revenue-metrics.Expenses);
    expect(metrics.Assets).toBe(metrics.Liabilities+metrics.Equity);
    expect(result.checks.trial).toBe(true);
  });

  it("keeps the live Guardian example as an unposted draft with the real imbalance",()=>{
    const state=emptyTrial();
    const {draft}=createOrangeExampleCompany(state);
    expect(draft.status).toBe("DRAFT");
    expect(findings(state).find(item=>item.entry.id===draft.id)?.rule).toBe("BALANCE");
    expect(draft.lines.reduce((total,line)=>total+line.debitMinor-line.creditMinor,0)).toBe(15_000);
    const journal=sandboxReports(state,"","","journal",true);
    expect(journal.report.rows.some(row=>row.entryId===draft.id)).toBe(false);
  });
});
