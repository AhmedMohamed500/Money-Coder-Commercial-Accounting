import { describe, expect, it } from "vitest";
import { clientTour, demoReportHref, demoTourHref, parseDemoEntrypoint, reportViews } from "@/components/product/demo-entrypoints";

describe("demo entrypoints", () => {
  it("links directly to all six reports", () => {
    for (const report of reportViews) {
      const { hash } = new URL(demoReportHref(report), "http://localhost");
      expect(parseDemoEntrypoint(hash)).toEqual({ key: hash, section: "reports", report });
    }
  });

  it("starts the guided steps in order and selects accounts receivable for the ledger", () => {
    expect(demoTourHref()).toBe("/demo#tour-overview");
    expect(clientTour.map(step => step.id)).toEqual(["overview", "journal", "ledger", "trial", "statements", "guardian"]);
    expect(parseDemoEntrypoint("#tour-ledger")).toMatchObject({ section: "reports", report: "ledger", accountCode: "1120" });
    expect(parseDemoEntrypoint("#tour-statements")).toMatchObject({ section: "reports", report: "income" });
    expect(parseDemoEntrypoint("#tour-guardian")).toMatchObject({ section: "guardian" });
  });

  it.each(["", "#demo-main", "#tour-unknown", "#report-guardian", "#report-__proto__"])("ignores unsupported fragment %s", fragment => {
    expect(parseDemoEntrypoint(fragment)).toBeNull();
  });
});
