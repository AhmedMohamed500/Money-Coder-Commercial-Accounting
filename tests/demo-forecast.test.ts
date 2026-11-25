import { describe, expect, it } from "vitest";
import { makeForecastPreset, parseForecastInteger, parseForecastMoney, previewForecast } from "@/application/forecasting/demo-forecast";

const base = {
  expectedSalesMinor: 365_000, costOfSalesPercent: 40, operatingExpensesMinor: 50_000,
  collectionDays: 20, supplierPaymentDays: 10, futureCapitalExpenditureMinor: 4_000,
};

describe("synthetic annual forecast", () => {
  it("uses exact minor units and rejects unsupported numeric representations", () => {
    expect(parseForecastMoney("120.03")).toBe(12003);
    expect(parseForecastMoney("1e6")).toBeUndefined();
    expect(parseForecastMoney("0.003")).toBeUndefined();
  });

  it("accepts localized input for amounts, percentages and days", () => {
    expect(parseForecastMoney("١٢٠٫٠٣")).toBe(12003);
    expect(parseForecastMoney("۱۲۰٫۰۳")).toBe(12003);
    expect(parseForecastInteger("٣٦٥", 365)).toBe(365);
    expect(parseForecastInteger("١٠١", 100)).toBeUndefined();
  });

  it("separates operating profit from collection and supplier payment timing", () => {
    const result = previewForecast(base);
    expect(result.operatingProfitMinor).toBe(169_000);
    expect(result.projectedCashImpactMinor).toBe(149_000);
    expect(previewForecast({ ...base, collectionDays: 0 }).projectedCashImpactMinor).toBe(169_000);
    expect(previewForecast({ ...base, supplierPaymentDays: 0 }).projectedCashImpactMinor).toBe(145_000);
  });

  it("provides distinct best and worst cases without changing the base assumptions", () => {
    expect(previewForecast(makeForecastPreset(base, "BEST")).operatingProfitMinor).toBeGreaterThan(previewForecast(base).operatingProfitMinor);
    expect(previewForecast(makeForecastPreset(base, "WORST")).operatingProfitMinor).toBeLessThan(previewForecast(base).operatingProfitMinor);
    expect(base.expectedSalesMinor).toBe(365_000);
  });
});
