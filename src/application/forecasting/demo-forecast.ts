import type { ForecastResult, ForecastScenario } from "@/domain/forecasting/types";

export type ForecastAssumptions = Pick<ForecastScenario, "expectedSalesMinor" | "costOfSalesPercent"
  | "operatingExpensesMinor" | "collectionDays" | "supplierPaymentDays" | "futureCapitalExpenditureMinor">;
export type ForecastCase = "BEST" | "BASE" | "WORST";

function roundedRatio(value: number, numerator: number, denominator: number) {
  const divisor = BigInt(denominator);
  return Number((BigInt(value) * BigInt(numerator) + divisor / BigInt(2)) / divisor);
}

export function makeForecastPreset(base: ForecastAssumptions, kind: ForecastCase): ForecastAssumptions {
  if (kind === "BASE") return { ...base };
  const best = kind === "BEST";
  return {
    ...base,
    expectedSalesMinor: roundedRatio(base.expectedSalesMinor, best ? 115 : 80, 100),
    operatingExpensesMinor: roundedRatio(base.operatingExpensesMinor, best ? 95 : 110, 100),
    collectionDays: best ? Math.max(0, base.collectionDays - 10) : Math.min(365, base.collectionDays + 20),
    supplierPaymentDays: best ? Math.min(365, base.supplierPaymentDays + 10) : Math.max(0, base.supplierPaymentDays - 10),
  };
}

export function parseForecastMoney(value: string) {
  value = normalizeForecastDigits(value).replace("٫", ".");
  if (!/^\d{1,8}(?:\.\d{1,2})?$/u.test(value)) return undefined;
  const [major, fraction = ""] = value.split(".");
  return Number(major) * 100 + Number(fraction.padEnd(2, "0"));
}

export function parseForecastInteger(value: string, maximum: number) {
  const normalized = normalizeForecastDigits(value);
  if (!/^\d{1,3}$/u.test(normalized)) return undefined;
  const parsed = Number(normalized);
  return parsed <= maximum ? parsed : undefined;
}

function normalizeForecastDigits(value: string) {
  return value.replace(/[٠-٩۰-۹]/gu, digit => String(digit.charCodeAt(0) & 0x0f));
}

export function previewForecast(input: ForecastAssumptions): ForecastResult {
  const revenueMinor = input.expectedSalesMinor;
  const costOfSalesMinor = roundedRatio(revenueMinor, input.costOfSalesPercent, 100);
  const grossProfitMinor = revenueMinor - costOfSalesMinor;
  const operatingProfitMinor = grossProfitMinor - input.operatingExpensesMinor;
  const collections = roundedRatio(revenueMinor, 365 - input.collectionDays, 365);
  const supplierPayments = roundedRatio(costOfSalesMinor, 365 - input.supplierPaymentDays, 365);
  return {
    revenueMinor,
    costOfSalesMinor,
    grossProfitMinor,
    operatingProfitMinor,
    projectedCashImpactMinor: collections - supplierPayments - input.operatingExpensesMinor - input.futureCapitalExpenditureMinor,
  };
}
