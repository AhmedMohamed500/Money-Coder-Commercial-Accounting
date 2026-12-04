import { describe, expect, it } from "vitest";
import { createCompany, emptyTrial, parseAmount, saveAccount, saveDraft, transition } from "@/application/public-trial/ledger";
import { asCsv, sandboxReports } from "@/application/public-trial/reports";

function company() {
  const state = emptyTrial();
  createCompany(state, { name: "Fictional company", activity: "Example services", year: 2026, openingDate: "2026-01-01", preset: true });
  return state;
}

describe("public accounting trial", () => {
  it("parses Arabic and Persian decimal digits as exact minor units", () => {
    expect(parseAmount("١٥٠٫٣٧")).toBe(15037);
    expect(parseAmount("۱۵۰٫۳۷")).toBe(15037);
    expect(() => parseAmount("1.001")).toThrow("AMOUNT");
  });

  it("deducts a credit-nature contra asset and rejects a second post", () => {
    const state = company();
    const cash = state.accounts.find(account => account.code === "100")!;
    const capital = state.accounts.find(account => account.code === "300")!;
    const contra = saveAccount(state, { code: "199", name: "Contra asset", type: "ASSET", normalBalance: "CREDIT", postable: true, active: true });
    const entry = saveDraft(state, { source: "OPENING", reference: "OPEN", date: "2026-01-01", memo: "Fictional opening",
      lines: [{ accountId: cash.id, debit: "150.37", credit: "" }, { accountId: contra.id, debit: "", credit: "40.12" },
        { accountId: capital.id, debit: "", credit: "110.25" }] });
    for (const action of ["submit", "approve", "post"] as const) transition(state, entry.id, action);
    expect(() => transition(state, entry.id, "post")).toThrow("STATUS");
    const report = sandboxReports(state, "", "", "position", true);
    expect(report.checks).toEqual({ trial: true, position: true, debit: 15037, credit: 15037 });
    expect(report.metrics).toContainEqual(["Assets", 11025]);
    expect(report.report.rows).toContainEqual({ accountId: contra.id, cells: ["199 · Contra asset", -4012] });
  });

  it("protects CSV spreadsheet cells with user-entered formula prefixes", () => {
    expect(asCsv({ columns: [["المرجع", "Reference"]], rows: [{ cells: [" =2+2", -100] }] }, true))
      .toBe("\uFEFF\"Reference\"\r\n\"' =2+2\",\"-1.00\"");
  });
});
