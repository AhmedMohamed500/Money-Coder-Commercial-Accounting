import { buildReportCenter, buildReportLedger, trialColumns } from "@/application/demo/report-center";
import { statementBalance } from "@/application/demo/reporting";
import { decimal, type Trial } from "./ledger";
import { isPostedJournal } from "@/application/accounting/rules";
import { annualSpan } from "./annual-close";
import { latestFinancialYear, reportPeriod } from "./v7-book";

export const reportViews = ["dashboard", "journal", "ledger", "trial", "income", "position"] as const;
export type ReportView = typeof reportViews[number];
type Label = readonly [string, string];
export type Cell = string | number;
export type Report = { columns: Label[]; rows: { cells: Cell[]; entryId?: string; accountId?: string; documentId?: string }[] };
const accountColumn: Label = ["الحساب", "Account"];
const amountColumn: Label = ["القيمة (ج.م.)", "Amount (EGP)"];
const dateColumn: Label = ["التاريخ", "Date"];
const refColumn: Label = ["المرجع", "Reference"];
const debitColumn: Label = ["مدين", "Debit"];
const creditColumn: Label = ["دائن", "Credit"];
const metrics: Label[] = [["الإيرادات", "Revenue"], ["المصروفات", "Expenses"], ["صافي الربح", "Net profit"], ["الأصول", "Assets"], ["الالتزامات", "Liabilities"], ["حقوق الملكية", "Equity"]];
const trialLabels: Label[] = [["افتتاحي مدين","Opening debit"],["افتتاحي دائن","Opening credit"],["حركة مدين","Debit movement"],["حركة دائن","Credit movement"],["ختامي مدين","Closing debit"],["ختامي دائن","Closing credit"]];
export function sandboxReports(state: Trial, periodId: string, accountId: string, view: ReportView, english: boolean) {
  const company = state.companies.find(row => row.id === state.companyId);
  const latest = latestFinancialYear(state);
  const year = periodId.startsWith("year-") ? Number(periodId.slice(5)) : latest;
  const yearRange = company && Number.isInteger(year) && year >= company.year && year <= latest &&
    (periodId.startsWith("year-") || !periodId && latest !== company.year);
  const period = yearRange ? reportPeriod(state, annualSpan(state, year)) :
    state.financialPeriods.find(period => period.organizationId === state.companyId && period.id === periodId);
  const data = buildReportCenter(state, state.companyId, period);
  const accounts = state.accounts.filter(account => account.organizationId === state.companyId && account.postingAllowed);
  const account = accounts.find(item => item.id === accountId);
  const accountName = (id: string) => { const item = accounts.find(row => row.id === id); return item ? item.code + " · " + item.name : "—"; };
  const { revenueMinor, expenseMinor, profitMinor, assetsMinor, liabilitiesMinor, equityMinor } = data.statements;
  const values = [revenueMinor, expenseMinor, profitMinor, assetsMinor, liabilitiesMinor, equityMinor];
  const totalsEqual = [0, 2, 4].every(index => data.trialTotals[index] === data.trialTotals[index + 1]);
  let report: Report;
  if (view === "dashboard") {
    report = { columns: [["المؤشر", "Indicator"], amountColumn], rows: metrics.map((label, index) => ({ cells: [label[english ? 1 : 0], values[index]] })) };
  } else if (view === "journal") {
    const carry = state.journals.filter(entry => entry.organizationId === state.companyId && entry.lifecycle === "opening-carry" && isPostedJournal(entry) &&
      (!period || entry.date >= period.startsAt && entry.date <= period.endsAt));
    const entries = [...data.periodEntries, ...carry].sort((a, b) => a.date.localeCompare(b.date) || Number(b.lifecycle === "opening-carry") - Number(a.lifecycle === "opening-carry") || a.reference.localeCompare(b.reference));
    report = { columns: [dateColumn, refColumn, accountColumn, ["البيان", "Description"], debitColumn, creditColumn],
      rows: entries.flatMap(entry => entry.lines.filter(line => !account || line.accountId === account.id).map(line => ({
        entryId: entry.id, accountId: line.accountId, documentId: entry.sourceDocumentId,
        cells: [entry.date, entry.reference, accountName(line.accountId), entry.memo + (entry.lifecycle === "opening-carry" && entry.status === "REVERSED" ? (english ? " · Voided" : " · ملغى") : ""), line.debitMinor, line.creditMinor],
      }))) };
  } else if (view === "ledger") {
    report = { columns: [dateColumn, refColumn, ["البيان", "Description"], debitColumn, creditColumn, ["الرصيد الصافي", "Net running balance"]],
      rows: account ? (() => {
        const ledger = buildReportLedger(data, account);
        return [{ cells: ["—", "—", english ? "Opening" : "الرصيد الافتتاحي", 0, 0, ledger.openingMinor] },
          ...ledger.rows.map(({ entry, line, runningMinor }) => ({ entryId: entry.id, documentId: entry.sourceDocumentId,
            cells: [entry.date, entry.reference, entry.memo, line.debitMinor, line.creditMinor, runningMinor] }))];
      })() : [] };
  } else if (view === "trial") {
    const rows = data.trial.filter(row => !account || row.account.id === account.id).map(row => ({
      accountId: row.account.id, cells: [accountName(row.account.id), ...trialColumns.map(column => row[column])],
    }));
    report = { columns: [accountColumn, ...trialLabels], rows: account ? rows : [...rows, { cells: [english ? "Totals" : "الإجمالي", ...data.trialTotals] }] };
  } else {
    const income = view === "income";
    const allowed = income ? ["REVENUE", "EXPENSE"] : ["ASSET", "LIABILITY", "EQUITY"];
    const rows = (income ? data.activity : data.position).filter(row => allowed.includes(row.account.type) && row.rawBalanceMinor !== 0)
      .map(row => ({ accountId: row.account.id, cells: [accountName(row.account.id), statementBalance(row)] }));
    const extra = income ? [[metrics[2][english ? 1 : 0], profitMinor]]
      : [[english ? "Accumulated result" : "النتيجة المتراكمة", data.currentProfitInEquityMinor], ...metrics.slice(3).map((label, i) => [label[english ? 1 : 0], values[i + 3]])];
    report = { columns: [accountColumn, amountColumn], rows: [...rows, ...extra.map(cells => ({ cells }))] };
  }
  return { report, metrics: metrics.map((label, index) => [label[english ? 1 : 0], values[index]] as const),
    checks: { trial: totalsEqual, position: assetsMinor === liabilitiesMinor + equityMinor, debit: data.trialTotals[4], credit: data.trialTotals[5] } };
}
export function asCsv(report: Report, english: boolean) {
  const escape = (cell: Cell) => {
    let value = typeof cell === "number" ? decimal(cell) : cell;
    if (typeof cell !== "number" && /^[\s\uFEFF]*[=+\-@＝＋－＠\r\n\t]/u.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + [report.columns.map(column => column[english ? 1 : 0]), ...report.rows.map(row => row.cells)].map(row => row.map(escape).join(",")).join("\r\n");
}
