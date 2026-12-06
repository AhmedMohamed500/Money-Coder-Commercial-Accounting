import { describe, expect, it } from "vitest";
import { reconcileBank } from "@/application/public-trial/bank-reconciliation";
import { commercialReport } from "@/application/public-trial/commercial";
import { financeBook } from "@/application/public-trial/finance-book";
import { financeFindings } from "@/application/public-trial/finance-controls";
import { dimensionalReport } from "@/application/public-trial/finance-dimensions";
import { reconcileAssets } from "@/application/public-trial/fixed-assets";
import { inventoryReport } from "@/application/public-trial/inventory-reports";
import { emptyTrial, selectCompany } from "@/application/public-trial/ledger";
import { sandboxReports } from "@/application/public-trial/reports";
import { tradeControls } from "@/application/public-trial/trade-controls";
import { loadUnifiedExample } from "@/application/public-trial/unified-example";

const through = "2026-01-31";

describe("Unified V6 public example", () => {
  it.each(["ar", "en"] as const)("reconciles posted records and separates the two %s company books", locale => {
    const state = emptyTrial();
    state.locale = locale;
    loadUnifiedExample(state);
    const book = financeBook(state);
    expect(state.companies).toHaveLength(2);
    expect(book.branches).toHaveLength(2);
    expect(book.assets).toHaveLength(1);
    expect(reconcileAssets(state, through).map(row => row.difference)).toEqual([0, 0]);
    expect([...dimensionalReport(state, "2026-01-12", "2026-01-12").centers.values()].map(row => row.expense))
      .toEqual([300_000, 480_000, 420_000]);
    expect(reconcileBank(state, book.statements[0].id, [], [])).toMatchObject({ adjustedBank: 4_900_000, adjustedLedger: 4_900_000, difference: 0 });
    expect(inventoryReport(state, { from: "", through, warehouse: "", item: "" })?.reconciliation.map(row => row.difference)).toEqual([0]);
    expect(commercialReport(state, through)).toMatchObject({ receivableDifference: 0, payableDifference: 0 });
    expect(tradeControls(state, through)).toMatchObject({ grni: { expected: 12_000, difference: 0 }, delivered: { difference: 0 } });
    expect(financeFindings(state, "2026-01-01", "2026-12-31").map(row => row.rule)).toContain("missing-depreciation");
    expect(sandboxReports(state, "", "", "position", locale === "en").checks).toMatchObject({ trial: true, position: true });
    expect(state.journals.filter(row => row.organizationId === state.companyId && row.status === "PENDING_APPROVAL")).toHaveLength(1);
    selectCompany(state, state.companies[0].id);
    expect(financeBook(state).assets).toHaveLength(0);
    expect(sandboxReports(state, "", "", "position", locale === "en").checks).toMatchObject({ trial: true, position: true });
  });
});
