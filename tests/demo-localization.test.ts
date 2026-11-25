import { describe, expect, it } from "vitest";
import { translateDemoText } from "@/i18n/demo/translate";
import { formatFinancialTerm } from "@/i18n/terminology/registry";

describe("demo interface localization", () => {
  it("localizes validated workflow status while preserving the source code", () => {
    expect(translateDemoText("EN", "CONFIRMED")).toBe("Confirmed");
    expect(translateDemoText("AR", "CONFIRMED")).toBe("مؤكد");
    expect(translateDemoText("BILINGUAL", "CONFIRMED")).toBe("مؤكد — Confirmed");
    expect(translateDemoText("EN", "snapshot-org-nile-1")).toBe("snapshot-org-nile-1");
  });

  it("resolves dynamic fixtures, interpolations and terminology", () => {
    expect(translateDemoText("EN", "الحساب 4110 غير نشط.")).toBe("Account 4110 is inactive.");
    expect(translateDemoText("EN", "  4 من 6 مكتملة ")).toBe("  4 of 6 completed ");
    expect(translateDemoText("EN", "النيل التجارية — تجريبي")).toBe("Nile Trading — Demo");
    expect(formatFinancialTerm("financialTwin", "BILINGUAL")).toBe("التوأم المالي — Financial Twin");
  });

  it("localizes generated Arabic labels without changing literal identifiers", () => {
    expect(translateDemoText("AR", "Snapshot v2: 16 سجل")).toBe("اللقطة إصدار 2: 16 سجل");
    expect(translateDemoText("AR", "إعادة تحقق ERP")).toBe("إعادة التحقق من النظام الخارجي");
    expect(translateDemoText("AR", "constructor")).toBe("constructor");
  });
});
