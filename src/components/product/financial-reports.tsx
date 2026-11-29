import { useRef, useState, type ReactNode } from "react";
import { ArrowDownToLine, ArrowUpRight, BadgeCheck, BarChart3, FileText, Printer } from "lucide-react";
import { buildReportCenter, buildReportLedger, reportJournalTotals } from "@/application/demo/report-center";
import { statementBalance, type AccountBalance } from "@/application/demo/reporting";
import { useDemo } from "@/demo/state/demo-provider";
import { useDemoFormats, useDemoText } from "@/demo/state/use-demo-text";
import { sumJournalSide, type Account, type JournalEntry } from "@/domain/demo/types";
import { translateDemoText } from "@/i18n/demo/translate";
import type { ReportView } from "./demo-entrypoints";
import { handleDemoTabKey } from "./demo-tab-keyboard";
import "./financial-reports.css";

const tabs = [
  ["income", "قائمة الدخل", "قائمة الدخل"],
  ["position", "المركز المالي", "قائمة المركز المالي"],
  ["trial", "ميزان المراجعة", "ميزان المراجعة"],
  ["ledger", "الأستاذ العام", "دفتر الأستاذ العام"],
  ["journal", "دفتر اليومية", "تقرير دفتر اليومية"],
  ["kpi", "المؤشرات المالية", "لوحة المؤشرات المالية"],
] as const;

type ReportEntry = { key: string; view: ReportView; accountCode?: string };
type Text = (value: string) => string;
type Cell = string | number | { label: string; open: () => void } | { balance: number };
type Row = { id: string; cells: Cell[]; kind?: "subtotal" | "total" };
type Grid = { labels: string[]; rows: Row[] };

const dateText = (value: string, locale: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));
const cellValue = (cell: Cell) => typeof cell === "object" ? ("balance" in cell ? cell.balance : cell.label) : cell;

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const serialize = (value: string | number) => {
    const text = typeof value === "number" ? (value / 100).toFixed(2) : value;
    const safe = typeof value === "string" && /^\s*[=+\-@\t\r\n]/u.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const data = "\uFEFF" + rows.map(row => row.map(serialize).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([data], { type: "text/csv;charset=utf-8" }));
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function ReportTable({ grid, label, money, t }: { grid: Grid; label: string; money: (value: number) => string; t: Text }) {
  const normal = grid.rows.filter(row => row.kind !== "total");
  const totals = grid.rows.filter(row => row.kind === "total");
  const isAmount = (cell: Cell) => typeof cell === "number" || (typeof cell === "object" && "balance" in cell);
  const numericColumn = (index: number) => grid.rows.some(row => isAmount(row.cells[index]));
  const render = (cell: Cell): ReactNode => {
    if (typeof cell === "number") return <bdi>{money(cell)}</bdi>;
    if (typeof cell === "string") return <bdi>{cell}</bdi>;
    if ("balance" in cell) return <><bdi>{money(Math.abs(cell.balance))}</bdi>{cell.balance !== 0 && <small>{t(cell.balance > 0 ? "مدين" : "دائن")}</small>}</>;
    return <button type="button" className="frc-drill" onClick={cell.open}><bdi>{cell.label}</bdi><ArrowUpRight aria-hidden="true" /></button>;
  };
  return <div className="frc-table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table className="frc-table">
      <thead><tr>{grid.labels.map((name, i) => <th scope="col" key={i} className={numericColumn(i) ? "frc-amount" : undefined}>{name}</th>)}</tr></thead>
      <tbody>{normal.map(row => <tr key={row.id} className={row.kind ? "frc-subtotal" : undefined} data-group={row.kind && row.id} tabIndex={row.kind ? -1 : undefined}>
        {row.cells.map((cell, i) => i === 0
          ? <th key={i} scope="row">{render(cell)}</th>
          : <td key={i} className={isAmount(cell) ? "frc-amount" : undefined}>{render(cell)}</td>)}
      </tr>)}</tbody>
      {totals.length > 0 && <tfoot>{totals.map(row => <tr key={row.id} data-group={row.id} tabIndex={-1}>
        {row.cells.map((cell, i) => i === 0
          ? <th key={i} scope="row">{render(cell)}</th>
          : <td key={i} className={isAmount(cell) ? "frc-amount" : undefined}>{render(cell)}</td>)}
      </tr>)}</tfoot>}
    </table>
  </div>;
}

function Notice({ children, kind = "empty" }: { children: ReactNode; kind?: "empty" | "loading" | "error" }) {
  return <p className={"frc-notice frc-notice-" + kind} role={kind === "error" ? "alert" : "status"}><FileText aria-hidden="true" />{children}</p>;
}

export function FinancialReports({ entry, tourPeriod }: { entry?: ReportEntry; tourPeriod?: { id: string; change: (id: string) => void } }) {
  const { state, service, execute, operation } = useDemo();
  const t = useDemoText();
  const { money: formatMoney } = useDemoFormats();
  const [selection, setSelection] = useState({ key: entry?.key, view: entry?.view ?? "income" });
  const [periodId, setPeriodId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [journalId, setJournalId] = useState("");
  const [cumulative, setCumulative] = useState(false);
  if (entry?.key !== selection.key) {
    setSelection({ key: entry?.key, view: entry?.view ?? "income" });
    setAccountId("");
    setJournalId("");
    setCumulative(false);
  }
  const [generated] = useState(() => new Date().toISOString());
  const [feedback, setFeedback] = useState<{ key: string; error: boolean }>();
  const toolbarMenu = useRef<HTMLDetailsElement>(null);
  const organization = state.organizations.find(item => item.id === state.currentOrganizationId)!;
  const periods = state.financialPeriods.filter(item => item.organizationId === organization.id);
  const period = periods.find(item => item.id === (tourPeriod?.id ?? periodId));
  const mode = state.displayMode;
  const view = selection.view;
  const setView = (next: ReportView) => setSelection({ key: entry?.key, view: next });
  const locale = mode === "EN" ? "en-US" : "ar-EG";
  const money = (value: number) => formatMoney(value, organization.currency);
  const data = buildReportCenter(state, organization.id, period);
  const ledgerAccounts = data.activity.map(({ account }) => account);
  const activeAccount = ledgerAccounts.find(account => account.id === accountId)
    ?? ledgerAccounts.find(account => account.code === (entry?.accountCode ?? "1110"))
    ?? ledgerAccounts[0];
  const activeJournal = data.ledgerEntries.find(entry => entry.id === journalId);
  const viewingPriorJournal = Boolean(period && activeJournal && activeJournal.date < period.startsAt);
  const asOfLedger = Boolean(period && cumulative);
  const waiting = operation.status === "loading" && operation.key === "switch-context";
  const titleKey = tabs.find(([id]) => id === view)![2];
  const title = t(titleKey);
  const periodName = period ? t(period.name) : t("كل الفترات");
  const periodDates = period ? dateText(period.startsAt, locale) + " — " + dateText(period.endsAt, locale) : undefined;
  const exportKey = [organization.id, period?.id, view, activeAccount?.id, asOfLedger].join("/");
  const accountNames = new Map(ledgerAccounts.map(account => [account.id, account]));

  const changeView = (next: ReportView) => {
    setView(next);
    setCumulative(false);
    setJournalId("");
  };
  const drillFocus = () => requestAnimationFrame(() => document.getElementById("frc-panel")?.focus());
  const openAccount = (account: Account, asOf = false) => {
    setAccountId(account.id);
    setCumulative(asOf);
    setJournalId("");
    setView("ledger");
    drillFocus();
  };
  const openJournal = (entry: JournalEntry) => {
    setJournalId(entry.id);
    setView("journal");
    drillFocus();
  };
  const focusGroup = (id: string) => {
    const row = document.querySelector<HTMLTableRowElement>(".frc [data-group='" + id + "']");
    row?.focus();
  };
  const changePeriod = (id: string) => {
    (tourPeriod?.change ?? setPeriodId)(id);
    setCumulative(false);
    setJournalId("");
  };

  const statement = data.statements;
  const incomeMetrics = [
    ["revenue", "الإيرادات", statement.revenueMinor],
    ["expenses", "المصروفات", statement.expenseMinor],
    ["profit", "صافي الربح", statement.profitMinor],
  ] as const;
  const positionMetrics = [
    ["asset", "إجمالي الأصول", statement.assetsMinor],
    ["liability", "إجمالي الالتزامات", statement.liabilitiesMinor],
    ["equity", "حقوق الملكية", statement.equityMinor],
  ] as const;
  const metricCards = (metrics: typeof incomeMetrics | typeof positionMetrics) => <div className="frc-metrics">
    {metrics.map(([id, label, value]) => <button type="button" key={id} onClick={() => focusGroup(id)}>
      <span>{t(label)}<ArrowUpRight aria-hidden="true" /></span><strong><bdi>{money(value)}</bdi></strong>
    </button>)}
  </div>;
  const accountRows = (balances: AccountBalance[], type: Account["type"], asOf = false): Row[] => balances
    .filter(balance => balance.account.type === type && (balance.debitTurnoverMinor !== 0 || balance.creditTurnoverMinor !== 0))
    .map(balance => ({ id: balance.account.id, cells: [
      { label: t(balance.account.name), open: () => openAccount(balance.account, asOf) }, balance.account.code, statementBalance(balance),
    ] }));
  const row = (id: string, label: string, value: number, kind: Row["kind"] = "subtotal"): Row =>
    ({ id, kind, cells: [t(label), "", value] });
  const statementLabels = [t("الحساب"), t("الكود"), t("القيمة")];
  const incomeGrid: Grid = { labels: statementLabels, rows: [
    row("revenue", "إيرادات النشاط", statement.revenueMinor),
    ...accountRows(data.activity, "REVENUE"),
    row("expenses", "تكلفة ومصروفات النشاط", statement.expenseMinor),
    ...accountRows(data.activity, "EXPENSE"),
    row("profit", "صافي الربح", statement.profitMinor, "total"),
  ] };
  const positionGrid: Grid = { labels: statementLabels, rows: [
    row("asset", "إجمالي الأصول", statement.assetsMinor), ...accountRows(data.position, "ASSET", true),
    row("liability", "إجمالي الالتزامات", statement.liabilitiesMinor), ...accountRows(data.position, "LIABILITY", true),
    row("equity", "حقوق الملكية", statement.equityMinor), ...accountRows(data.position, "EQUITY", true),
    { id: "result", cells: [t("النتيجة حتى تاريخ التقرير"), "", data.currentProfitInEquityMinor] },
    row("position-total", "الالتزامات + حقوق الملكية", statement.liabilitiesMinor + statement.equityMinor, "total"),
  ] };
  const trialGrid: Grid = { labels: [t("الحساب"), t("الكود"), ...["افتتاحي", "حركة الفترة", "ختامي"].flatMap(label => [t(label) + " · " + t("مدين"), t(label) + " · " + t("دائن")])],
    rows: [...data.trial.map(item => ({ id: item.account.id, cells: [
      { label: t(item.account.name), open: () => openAccount(item.account) }, item.account.code,
      item.openingDebitMinor, item.openingCreditMinor, item.movementDebitMinor, item.movementCreditMinor, item.closingDebitMinor, item.closingCreditMinor,
    ] })), { id: "total", kind: "total", cells: [t("الإجمالي"), "", ...data.trialTotals] }],
  };
  const ledger = activeAccount ? buildReportLedger(data, activeAccount, asOfLedger) : undefined;
  const ledgerGrid: Grid = {
    labels: [t("التاريخ"), t("المرجع"), t("البيان"), t("مدين"), t("دائن"), t("الرصيد الجاري")],
    rows: ledger ? [
      ...ledger.rows.map(({ entry, line, runningMinor }) => ({ id: line.id, cells: [
        entry.date, { label: entry.reference, open: () => openJournal(entry) }, t(line.description || entry.memo),
        line.debitMinor, line.creditMinor, { balance: runningMinor },
      ] })),
      { id: "total", kind: "total", cells: [t("الإجمالي"), "", "", ledger.debitMinor, ledger.creditMinor, { balance: ledger.closingMinor }] },
    ] : [],
  };
  const journalGrid: Grid = {
    labels: [t("المرجع"), t("التاريخ"), t("البيان"), t("مدين"), t("دائن"), t("الحالة")],
    rows: data.periodEntries.map(entry => ({ id: entry.id, cells: [
      { label: entry.reference, open: () => openJournal(entry) }, entry.date, t(entry.memo),
      sumJournalSide(entry.lines, "DEBIT"), sumJournalSide(entry.lines, "CREDIT"), t(entry.status),
    ] })),
  };
  const journalTotals = reportJournalTotals(data.periodEntries);
  journalGrid.rows.push({ id: "total", kind: "total", cells: [t("الإجمالي"), "", "", journalTotals.debitMinor, journalTotals.creditMinor, ""] });
  const kpiGrid: Grid = { labels: [t("المؤشر"), t("القيمة")], rows: [
    ...incomeMetrics.map(([id, label, value]) => ({ id, cells: [t(label), value] })),
    ...positionMetrics.map(([id, label, value]) => ({ id, cells: [t(label), value] })),
  ] };
  const gridByView = { income: incomeGrid, position: positionGrid, trial: trialGrid, ledger: ledgerGrid, journal: journalGrid, kpi: kpiGrid };
  const reportTable = (grid: Grid, label = title) => <ReportTable grid={grid} label={label} money={money} t={t} />;

  const exportReport = (summary: boolean) => {
    try {
      const grid = gridByView[view];
      const summaryRows = [
        ["Money Coder Demo Export"], ["Company", organization.tradeName], ["Currency", organization.currency],
        ["Revenue", statement.revenueMinor], ["Expenses", statement.expenseMinor], ["Profit", statement.profitMinor],
        ["Assets", statement.assetsMinor], ["Liabilities", statement.liabilitiesMinor],
        ["Equity including current profit", statement.equityMinor], ["Notice", "Synthetic demo data only"],
      ];
      const ledgerMeta = view === "ledger" && activeAccount && ledger ? [[t("الحساب"), activeAccount.code, t(activeAccount.name)],
        [t("الرصيد الافتتاحي"), ledger.openingMinor],
        ...(asOfLedger ? [[t("نطاق الأستاذ"), t("كل الحركات حتى نهاية الفترة")]] : [])] : [];
      downloadCsv(summary ? "money-coder-demo-report.csv" : "money-coder-demo-" + view + ".csv", summary ? summaryRows : [
        ["Money Coder", title], [t("الشركة"), t(organization.tradeName)], [t("الفترة المالية"), periodName, period?.startsAt ?? "", period?.endsAt ?? ""],
        [t("العملة"), organization.currency], [t("تاريخ إعداد التقرير"), generated.slice(0, 10)], [t("بيانات افتراضية فقط")],
        ...ledgerMeta, [], grid.labels, ...grid.rows.map(item => item.cells.map(cellValue)),
      ]);
      setFeedback({ key: exportKey, error: false });
    } catch {
      setFeedback({ key: exportKey, error: true });
    } finally {
      if (toolbarMenu.current) toolbarMenu.current.open = false;
      toolbarMenu.current?.querySelector("summary")?.focus();
    }
  };
  const detailGrid: Grid | undefined = activeJournal && {
    labels: [t("الحساب"), t("البيان"), t("مدين"), t("دائن")],
    rows: [
      ...activeJournal.lines.map(line => {
        const account = accountNames.get(line.accountId);
        const label = account ? account.code + " · " + t(account.name) : line.accountId;
        return { id: line.id, cells: [
          account ? { label, open: () => openAccount(account, viewingPriorJournal) } : label,
          t(line.description || activeJournal.memo), line.debitMinor, line.creditMinor,
        ] };
      }),
      { id: "entry-total", kind: "total", cells: [
        t("الإجمالي"), "", sumJournalSide(activeJournal.lines, "DEBIT"), sumJournalSide(activeJournal.lines, "CREDIT"),
      ] },
    ],
  };
  const largest = Math.max(1, ...incomeMetrics.map(([, , value]) => Math.abs(value)));
  const printWide = view === "trial" || view === "ledger" || view === "journal";
  const positionBalanced = statement.assetsMinor === statement.liabilitiesMinor + statement.equityMinor;
  const trialBalanced = data.trialTotals[0] === data.trialTotals[1] && data.trialTotals[2] === data.trialTotals[3] && data.trialTotals[4] === data.trialTotals[5];

  return <section className="frc" id="financial-reports-center" aria-label={t("مركز التقارير المالية")} data-report={view}>
    <div className="frc-controls">
      <div className="frc-toolbar">
        <div className="frc-filters">
          <label>{t("الشركة")}<select data-testid="report-company" value={organization.id} disabled={waiting}
            onChange={event => { const company = event.target.value; void execute("switch-context", () => service.switchOrganization(company), "تم تبديل الشركة مع عزل بياناتها."); }}>
            {state.organizations.map(item => <option key={item.id} value={item.id}>{t(item.tradeName)}</option>)}
          </select></label>
          <label>{t("الفترة المالية")}<select data-testid="report-period" value={period?.id ?? ""} onChange={event => changePeriod(event.target.value)}>
            <option value="">{t("كل الفترات")}</option>
            {periods.map(item => <option key={item.id} value={item.id}>{t(item.name)}</option>)}
          </select></label>
        </div>
        <div className="frc-actions">
          <details ref={toolbarMenu} className="frc-export"><summary><ArrowDownToLine aria-hidden="true" />{t("تصدير CSV")}</summary>
            <div><button type="button" onClick={() => exportReport(false)}>{t("التقرير الحالي")}</button><button type="button" onClick={() => exportReport(true)}>{t("الملخص المالي")}</button></div>
          </details>
          <button type="button" onClick={() => window.print()}><Printer aria-hidden="true" />{t("طباعة / حفظ PDF")}</button>
        </div>
      </div>
      {waiting && <Notice kind="loading">{t("جارٍ تحميل تقارير الشركة…")}</Notice>}
      {feedback?.key === exportKey && (feedback.error
        ? <Notice kind="error">{t("تعذر تصدير التقرير. حاول مجددًا.")}</Notice>
        : <p role="status" className="frc-status">{t("تم تجهيز ملف CSV بقيم عشرية وبيانات مصطنعة فقط.")}</p>)}
      <div className="frc-tabs" role="tablist" aria-label={t("التقارير المالية")}>
        {tabs.map(([id, label], index) => <button type="button" role="tab" key={id} id={"frc-tab-" + id} aria-selected={view === id}
          aria-controls="frc-panel" tabIndex={view === id ? 0 : -1} onClick={() => changeView(id)}
          aria-label={mode === "BILINGUAL" ? label : undefined}
          aria-describedby={mode === "BILINGUAL" ? "frc-tab-" + id + "-en" : undefined}
          onKeyDown={event => handleDemoTabKey(event, index, next => changeView(tabs[next][0]))}>
          {t(label)}{mode === "BILINGUAL" && <span className="frc-tab-translation" lang="en" dir="ltr" id={"frc-tab-" + id + "-en"}>{translateDemoText("EN", label)}</span>}
        </button>)}
      </div>
    </div>
    <article className="frc-paper" data-paper={printWide ? "wide" : "portrait"} role="tabpanel" id="frc-panel"
      aria-labelledby={"frc-tab-" + view} aria-busy={waiting} tabIndex={0}>
      <header className="frc-cover">
        <div className="frc-cover-brand"><span className="frc-brand" dir="ltr"><span aria-hidden="true">▥</span> Money Coder</span><span className="frc-demo-tag">{t("بيانات افتراضية فقط")}</span></div>
        <h2>{title}{mode === "BILINGUAL" && <span className="frc-title-translation" lang="en" dir="ltr">{translateDemoText("EN", titleKey)}</span>}</h2>
        <dl className="frc-meta">
          <div><dt>{t("الشركة")}</dt><dd>{t(organization.tradeName)}</dd></div>
          <div><dt>{t("الفترة المالية")}</dt><dd><span>{periodName}</span>{periodDates && <small><bdi>{periodDates}</bdi></small>}</dd></div>
          <div><dt>{t("العملة")}</dt><dd><bdi>{organization.currency}</bdi></dd></div>
          <div><dt>{t("تاريخ إعداد التقرير")}</dt><dd><bdi>{dateText(generated, locale)}</bdi></dd></div>
        </dl>
      </header>
      <div className="frc-body" key={view}>
        {printWide && <p className="frc-scroll-hint">{t("مرّر الجدول أفقيًا لعرض بقية الأعمدة.")}</p>}
        {view === "income" && <>
          {metricCards(incomeMetrics)}
          {data.periodEntries.length ? reportTable(incomeGrid) : <Notice>{t("لا توجد قيود مرحلة في الفترة المختارة.")}</Notice>}
        </>}
        {view === "position" && <>
          <p className="frc-caption">{t("الأرصدة تراكمية حتى نهاية الفترة المختارة.")}</p>
          {metricCards(positionMetrics)}
          {data.ledgerEntries.length ? reportTable(positionGrid) : <Notice>{t("لا توجد أرصدة حتى تاريخ التقرير.")}</Notice>}
          <p className={"frc-status" + (positionBalanced ? "" : " frc-notice-error")}><BadgeCheck aria-hidden="true" />{t(positionBalanced ? "المعادلة متوازنة" : "المعادلة تحتاج مراجعة")}</p>
        </>}
        {view === "trial" && <>
          {data.trial.length ? <>{reportTable(trialGrid)}<p className={"frc-status" + (trialBalanced ? "" : " frc-notice-error")}><BadgeCheck aria-hidden="true" />{t(trialBalanced ? "ميزان المراجعة متساوٍ" : "يوجد فرق يحتاج مراجعة")}</p></>
            : <Notice>{t("لا توجد أرصدة أو حركات في الفترة المختارة.")}</Notice>}
        </>}
        {view === "ledger" && <>
          <div className="frc-ledger-heading">
            <label>{t("الحساب")}<select data-testid="report-account" value={activeAccount?.id ?? ""} disabled={!activeAccount} onChange={event => setAccountId(event.target.value)}>
              {ledgerAccounts.map(account => <option value={account.id} key={account.id}>{account.code} · {t(account.name)}</option>)}
            </select></label>
            {asOfLedger && <button type="button" onClick={() => setCumulative(false)}>{t("عرض حركات الفترة فقط")}</button>}
          </div>
          {activeAccount && <p className="frc-caption"><bdi>{activeAccount.code}</bdi> · {t(activeAccount.name)}{asOfLedger && " · " + t("كل الحركات حتى نهاية الفترة")}</p>}
          {ledger && <dl className="frc-metrics frc-ledger-totals">{([
            ["الرصيد الافتتاحي", ledger.openingMinor], ["إجمالي المدين", ledger.debitMinor],
            ["إجمالي الدائن", ledger.creditMinor], ["الرصيد الختامي", ledger.closingMinor],
          ] as const).map(([label, value], i) => <div key={label}><dt>{t(label)}</dt><dd><bdi>{money(Math.abs(value))}</bdi> {value !== 0 && (i === 0 || i === 3) && <small>{t(value > 0 ? "مدين" : "دائن")}</small>}</dd></div>)}</dl>}
          {ledger?.rows.length ? reportTable(ledgerGrid) : <Notice>{t("لا توجد حركات لهذا الحساب في النطاق المعروض.")}</Notice>}
        </>}
        {view === "journal" && <>
          {activeJournal && detailGrid && <section className="frc-entry">
            <header><h3>{t("تفاصيل القيد")} <bdi>{activeJournal.reference}</bdi></h3><button type="button" onClick={() => setJournalId("")}>{t("إغلاق التفاصيل")}</button></header>
            <p className="frc-caption"><bdi>{activeJournal.date}</bdi> · {t(activeJournal.memo)} · {t(activeJournal.status)}</p>
            {viewingPriorJournal && <p className="frc-caption">{t("قيد سابق للفترة المختارة. يبقى إجمالي اليومية ضمن الفترة.")}</p>}
            {reportTable(detailGrid, t("تفاصيل القيد") + " " + activeJournal.reference)}
          </section>}
          {data.periodEntries.length ? reportTable(journalGrid) : <Notice>{t("لا توجد قيود مرحلة في الفترة المختارة.")}</Notice>}
        </>}
        {view === "kpi" && <>
          {data.periodEntries.length ? <div className="frc-chart"><h3><BarChart3 aria-hidden="true" />{t("الأداء خلال الفترة")}</h3>
            {incomeMetrics.map(([id, label, value]) => <button type="button" key={id} onClick={() => { changeView("income"); requestAnimationFrame(() => focusGroup(id)); }}>
              <span>{t(label)} <ArrowUpRight aria-hidden="true" /></span><span className="frc-chart-track" aria-hidden="true"><i data-series={id} style={{ width: Math.abs(value) / largest * 100 + "%" }} /></span>
              <strong><bdi>{money(value)}</bdi></strong>
            </button>)}
          </div> : <Notice>{t("لا توجد قيود مرحلة في الفترة المختارة.")}</Notice>}
          {positionMetrics.map(([id, label, value]) => <button className="frc-position-link" key={id} type="button" onClick={() => { changeView("position"); requestAnimationFrame(() => focusGroup(id)); }}>
            <span>{t(label)}</span><strong><bdi>{money(value)}</bdi></strong><ArrowUpRight aria-hidden="true" />
          </button>)}
        </>}
        <p className="frc-caption">{t("تقارير العرض من القيود الاصطناعية المثبتة في الأستاذ.")}</p>
      </div>
    </article>
  </section>;
}
