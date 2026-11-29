// One fictional quarter, shared by the hero, report windows and report tabs.
export const quarter = [
  { month: "أبريل", revenue: 384_000, expenses: 266_000 },
  { month: "مايو", revenue: 432_000, expenses: 296_000 },
  { month: "يونيو", revenue: 465_000, expenses: 321_000 },
] as const;

export const previousQuarter = { revenue: 1_142_000, expenses: 792_000 };
const sum = (values: readonly number[]) => values.reduce((total, amount) => total + amount, 0);
export const revenue = sum(quarter.map(month => month.revenue));
export const expenses = sum(quarter.map(month => month.expenses));
export const profit = revenue - expenses;
export const previousProfit = previousQuarter.revenue - previousQuarter.expenses;

export const journal = [
  { date: "05/06", reference: "JV-014", label: "تحصيل فاتورة", debit: "البنك", credit: "العملاء", amount: 96_000 },
  { date: "12/06", reference: "JV-015", label: "تحصيل خدمات", debit: "البنك", credit: "إيرادات الخدمات", amount: 58_000 },
  { date: "18/06", reference: "JV-016", label: "سداد لمورد", debit: "الموردون", credit: "البنك", amount: 42_000 },
  { date: "24/06", reference: "JV-017", label: "مصروف تشغيل", debit: "مصروفات التشغيل", credit: "البنك", amount: 32_000 },
] as const;

export const openingBank = 300_000;
export const ledger = journal.map((entry, index) => {
  const signedAmount = (row: typeof journal[number]) => row.debit === "البنك" ? row.amount : -row.amount;
  return { ...entry, movement: signedAmount(entry), balance: openingBank + sum(journal.slice(0, index + 1).map(signedAmount)) };
});
export const closingBank = ledger.at(-1)!.balance;

export const revenueMix = [
  ["مبيعات المنتجات", 958_000], ["إيرادات الخدمات", revenue - 958_000],
] as const;
export const expenseMix = [
  ["مصروفات التشغيل", 456_000], ["مصروفات إدارية", 264_000], ["مصروفات البيع", expenses - 720_000],
] as const;

export const assets = [
  ["البنك", closingBank], ["العملاء", 288_000], ["المخزون", 382_000], ["الأصول الثابتة", 650_000],
] as const;
export const liabilities = [["الموردون", 302_000], ["تمويل طويل الأجل", 250_000]] as const;
export const equity = [["رأس المال", 750_000], ["أرباح الفترة", profit]] as const;
export const totalAssets = sum(assets.map(([, value]) => value));
export const totalLiabilities = sum(liabilities.map(([, value]) => value));
export const totalEquity = sum(equity.map(([, value]) => value));

export const trial = [
  ...assets.map(([name, value]) => ({ name, debit: value, credit: 0 })),
  ...expenseMix.map(([name, value]) => ({ name, debit: value, credit: 0 })),
  ...liabilities.map(([name, value]) => ({ name, debit: 0, credit: value })),
  { name: "رأس المال", debit: 0, credit: equity[0][1] },
  ...revenueMix.map(([name, value]) => ({ name, debit: 0, credit: value })),
];
export const trialDebit = sum(trial.map(row => row.debit));
export const trialCredit = sum(trial.map(row => row.credit));

export const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format;
export const percent = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1, style: "percent" }).format;
