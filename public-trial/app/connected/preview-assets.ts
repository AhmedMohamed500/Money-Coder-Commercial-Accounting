export const previewAssets = {
  accounts: { width: 1480, height: 709 },
  dashboard: { width: 1480, height: 647 },
  excel: { width: 1480, height: 492 },
  guardian: { width: 1480, height: 465 },
  inventory: { width: 1480, height: 340 },
  "pilot-office": { width: 366, height: 740 },
  purchase: { width: 1480, height: 594 },
  reports: { width: 1480, height: 588 },
  sales: { width: 1480, height: 595 },
} as const;

export type PreviewName = keyof typeof previewAssets;
