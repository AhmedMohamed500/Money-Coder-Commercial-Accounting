import { TrialError } from "./ledger";

export const rejectFinance = (code = "V6_INPUT"): never => { throw new TrialError(code); };
export function assertFinance(condition: unknown, code?: string): asserts condition {
  if (!condition) rejectFinance(code);
}
export const validFinanceDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const iso = (date: Date) => date.toISOString().slice(0, 10);
export const monthEnd = (month: string) => {
  assertFinance(/^\d{4}-(0[1-9]|1[0-2])$/.test(month));
  const [year, number] = month.split("-").map(Number);
  return iso(new Date(Date.UTC(year, number, 0)));
};
export function offsetMonth(date: string, months: number) {
  assertFinance(validFinanceDate(date));
  const [year, month, day] = date.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return iso(target);
}
export const dayOffset = (date: string, days: number) => iso(new Date(Date.parse(date) + days * 86_400_000));
export const dayCount = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;

export function roundRatio(amount: number, numerator: number, denominator: number) {
  assertFinance([amount, numerator, denominator].every(Number.isSafeInteger) && amount >= 0 && numerator >= 0 && denominator > 0);
  const divisor = BigInt(denominator);
  const result = Number((BigInt(amount) * BigInt(numerator) + divisor / BigInt(2)) / divisor);
  assertFinance(Number.isSafeInteger(result));
  return result;
}
export function assertMinor(amount: number, min = 0) {
  assertFinance(Number.isSafeInteger(amount) && amount >= min && amount <= 10_000_000_000, "AMOUNT");
}
export type DepreciationPolicy = {
  basis: number; residual: number; from: string; months: number;
  method: "straight" | "declining" | "none"; annualBasisPoints?: number;
  convention: "actual-days" | "next-month";
};
export function depreciationSchedule(policy: DepreciationPolicy, until?: string) {
  const {basis, residual, months, method, annualBasisPoints = 0} = policy;
  assertMinor(basis); assertMinor(residual);
  assertFinance(residual <= basis && validFinanceDate(policy.from) &&
    Number.isInteger(months) && months >= 1 && months <= 600 &&
    ["actual-days", "next-month"].includes(policy.convention) &&
    ["straight", "declining", "none"].includes(method));
  if (until !== undefined) assertFinance(validFinanceDate(until));
  assertFinance(method !== "declining" || (Number.isInteger(annualBasisPoints) && annualBasisPoints > 0 && annualBasisPoints <= 10_000));
  if (method === "none" || basis === residual) return [];
  const from = policy.convention === "next-month" && !policy.from.endsWith("-01") ? offsetMonth(policy.from.slice(0, 7) + "-01", 1) : policy.from;
  const finish = dayOffset(offsetMonth(from, months), -1);
  const end = until && until < finish ? until : finish;
  if (end < from) return [];
  const segments: {month: string; through: string; weight: number; fullWeight: number}[] = [];
  for (let start = from; start <= finish; start = offsetMonth(start.slice(0, 7) + "-01", 1)) {
    const month = start.slice(0, 7), last = monthEnd(month);
    const stop = last < finish ? last : finish;
    const weight = (date: string) => roundRatio(1_000_000, dayCount(start, date), Number(last.slice(-2)));
    const through = end >= start && end < stop ? end : stop;
    segments.push({month, through, weight: weight(through), fullWeight: weight(stop)});
  }
  const fullWeight = segments.reduce((sum, segment) => sum + segment.fullWeight, 0);
  let elapsed = 0, cumulative = 0;
  return segments.filter(segment => segment.through <= end)
    .map(({month, through, weight}) => {
      elapsed += weight;
      const remaining = basis - residual - cumulative;
      const amount = through === finish ? remaining : method === "straight"
        ? roundRatio(basis - residual, elapsed, fullWeight) - cumulative
        : Math.min(remaining, roundRatio(basis - cumulative, annualBasisPoints * weight, 120_000_000_000));
      cumulative += amount;
      return {month, through, amount, cumulative, net: basis - cumulative};
    });
}
