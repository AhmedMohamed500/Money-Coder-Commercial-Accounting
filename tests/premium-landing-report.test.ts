import { describe, expect, it } from "vitest";
import {
  closingBank, expenseMix, expenses, journal, ledger, openingBank, profit, quarter,
  revenue, revenueMix, totalAssets, totalEquity, totalLiabilities, trialCredit, trialDebit,
} from "../src/components/landing/premium-v2/report-data";

describe("premium landing synthetic reporting fixture", () => {
  it("reconciles the income statement and financial position", () => {
    expect(revenue).toBe(1_281_000);
    expect(expenses).toBe(883_000);
    expect(profit).toBe(398_000);
    expect(quarter.reduce((sum, month) => sum + month.revenue - month.expenses, 0)).toBe(profit);
    expect(totalAssets).toBe(totalLiabilities + totalEquity);
    expect(trialDebit).toBe(totalAssets + expenses);
    expect(trialDebit).toBe(trialCredit);
    expect(revenueMix.reduce((sum, [, value]) => sum + value, 0)).toBe(revenue);
    expect(expenseMix.reduce((sum, [, value]) => sum + value, 0)).toBe(expenses);
  });

  it("reconciles bank balances with the sample double-entry journal", () => {
    expect(journal.every(row => row.debit !== row.credit && row.amount > 0)).toBe(true);
    expect(openingBank + ledger.reduce((sum, entry) => sum + entry.movement, 0)).toBe(closingBank);
    expect(ledger.map(entry => entry.balance)).toEqual([396_000, 454_000, 412_000, 380_000]);
  });
});
