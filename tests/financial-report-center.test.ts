import { describe, expect, it } from "vitest";
import { buildReportCenter, buildReportLedger, reportJournalTotals } from "@/application/demo/report-center";
import { createDemoFixtures } from "@/demo/fixtures/demo-fixtures";

describe("Financial Reports Center", () => {
  it("reconciles period activity, cumulative position, trial balance and the bank ledger", () => {
    const state = createDemoFixtures();
    const period = state.financialPeriods.find(item => item.id === "org-nile-period-current");
    const result = buildReportCenter(state, "org-nile", period);
    expect(result.statements).toMatchObject({ revenueMinor: 12_000_000, expenseMinor: 9_000_000, profitMinor: 3_000_000, assetsMinor: 46_000_000, liabilitiesMinor: 9_000_000, equityMinor: 37_000_000 });
    expect(result.periodEntries.map(entry => entry.reference)).toEqual(["JV-0041", "JV-0042", "JV-0043", "JV-0044"]);
    const [openDebit, openCredit, moveDebit, moveCredit, closeDebit, closeCredit] = result.trialTotals;
    expect(openDebit).toBe(openCredit);
    expect(moveDebit).toBe(moveCredit);
    expect(closeDebit).toBe(closeCredit);
    expect(reportJournalTotals(result.periodEntries)).toEqual({ debitMinor: moveDebit, creditMinor: moveCredit });

    const bank = result.activity.find(({ account }) => account.code === "1110")!.account;
    const ledger = buildReportLedger(result, bank);
    expect(ledger).toMatchObject({ openingMinor: 25_000_000, debitMinor: 8_000_000, creditMinor: 2_000_000, closingMinor: 31_000_000 });
    expect(ledger.rows.map(row => row.entry.reference)).toEqual(["JV-0042", "JV-0043"]);
    const cumulative = buildReportLedger(result, bank, true);
    expect(cumulative.rows[0].entry.reference).toBe("OPEN-2026");
    expect(cumulative.closingMinor).toBe(ledger.closingMinor);
  });

  it("filters company identity, retains booked reversals and excludes drafts", () => {
    const state = createDemoFixtures();
    const initial = state.journals.find(entry => entry.id === "org-nile-sale")!;
    initial.status = "REVERSED";
    state.journals.push(
      { ...initial, id: "reversal", reference: "REV-0041", date: "2026-10-05", status: "POSTED", source: "REVERSAL",
        lines: initial.lines.map(line => ({ ...line, id: line.id + "-reverse", debitMinor: line.creditMinor, creditMinor: line.debitMinor })) },
      { ...initial, id: "draft", reference: "DRAFT-0041", status: "DRAFT" },
    );
    const nile = buildReportCenter(state, "org-nile");
    expect(nile.statements.revenueMinor).toBe(0);
    expect(nile.ledgerEntries.some(entry => entry.id === "draft")).toBe(false);
    expect(nile.ledgerEntries.filter(entry => entry.source === "REVERSAL")).toHaveLength(1);
    const delta = buildReportCenter(state, "org-delta");
    expect(delta.statements.revenueMinor).toBe(24_000_000);
    expect(delta.periodEntries.every(entry => entry.organizationId === "org-delta")).toBe(true);
  });
});
