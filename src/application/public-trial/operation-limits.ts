export const operationLimits = {
  invoice: 100,
  count: 1000,
  catalog: 10000,
  movements: 12000,
  order: 100,
  orders: 3000,
  importRows: 10000,
  importFileBytes: 4 * 1024 * 1024,
  journalLines: 256,
} as const;

export type WorkloadLimits = { invoice: number; count: number; importRows: number };
export function activeLimits(overrides?: WorkloadLimits): WorkloadLimits {
  return { invoice: overrides?.invoice ?? operationLimits.invoice, count: overrides?.count ?? operationLimits.count,
    importRows: overrides?.importRows ?? operationLimits.importRows };
}
