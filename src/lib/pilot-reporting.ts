import type { Prisma } from "@prisma/client";
import { moneyString, type ReportKind } from "@/application/pilot/contracts";
import { db } from "@/lib/db";
import { pilotCapabilities, PilotError } from "@/lib/pilot-access";
import { assertFullWarehouseLedger } from "@/lib/pilot-stock-access";
import { assertCompanyWideBranchAccess } from "@/lib/pilot-finance-access";

const zero = BigInt(0);
const day = (date: Date) => date.toISOString().slice(0, 10);
type Totals = { debit: bigint; credit: bigint };
type Filter = { period?: string; account?: string; journal?: string; after?: string; report: ReportKind };
type Cell = { value: string; numeric?: boolean };
type Row = { cells: Cell[]; journal?: string; document?: string };
const value = (text: string): Cell => ({ value: text });
const amount = (number: bigint): Cell => ({ value: moneyString(number), numeric: true });
const pageSize = 500;

export async function readPilotWorkspace(userId: string, organizationId: string, filter: Filter) {
  return db.$transaction(async tx => {
    const grants = await pilotCapabilities(tx, userId, organizationId);
    await assertCompanyWideBranchAccess(tx,organizationId,userId);
    await assertFullWarehouseLedger(tx, organizationId, userId, !grants.directMembership);
    const [book, documents] = await Promise.all([
      tx.pilotBook.findUnique({ where: { organizationId }, include: {
        periods: { orderBy: { startsAt: "desc" } },
        accounts: { orderBy: { code: "asc" } },
      } }),
      grants.documents ? tx.companyDocument.findMany({
        where: { organizationId, deletedAt: null, fileAsset: { organizationId, deletedAt: null } },
        select: { id: true, title: true, category: true, pilotReview: { select: { status: true } } },
        orderBy: { createdAt: "desc" }, take: 100,
      }) : [],
    ]);
    const accounts = book?.accounts ?? [];
    const periods = book?.periods.map(period => ({ id: period.id, name: period.name, start: day(period.startsAt), end: day(period.endsAt), closed: Boolean(period.closedAt) })) ?? [];
    const period = filter.period ? book?.periods.find(item => item.id === filter.period) : book?.periods[0];
    if ((filter.period && !period) || (filter.account && !accounts.some(account => account.id === filter.account))) throw new PilotError("NOT_FOUND", 404);
    const docIds = new Set(documents.map(doc => doc.id));
    const [queue, detail, documentEvents] = await Promise.all([
      book && filter.report === "dashboard" ? tx.pilotJournal.findMany({
        where: { organizationId, ...(period ? { periodId: period.id } : {}), OR: [{ commercialDocument: null }, { commercialDocument: { archivedAt: null } }] },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
        select: { id: true, description: true, reference: true, date: true, status: true, version: true,
          createdById: true, reversalOfId: true, documentId: true, commercialDocument: { select: { id: true } } },
      }) : [],
      filter.journal ? tx.pilotJournal.findUnique({ where: { organizationId_id: { organizationId, id: filter.journal }, OR: [{ commercialDocument: null }, { commercialDocument: { archivedAt: null } }] },
        select: { id: true, description: true, reference: true, date: true, status: true, version: true, createdById: true, reversalOfId: true, documentId: true, commercialDocument: { select: { id: true } },
          lines: { orderBy: { position: "asc" }, select: { accountId: true, debitMinor: true, creditMinor: true } },
          reversals: { where: { status: { not: "REJECTED" } }, select: { id: true }, take: 1 } },
      }) : null,
      documents.length ? tx.auditEvent.findMany({
        where: { organizationId, entityType: "CompanyDocument", action: "PILOT_DOCUMENT_REVIEWED", entityId: { in: [...docIds] } },
        select: { action: true, entityId: true, createdAt: true, metadata: true }, orderBy: { createdAt: "desc" }, take: 100,
      }) : [],
    ]);
    if (filter.journal && !detail) throw new PilotError("NOT_FOUND", 404);
    const eventDto = (event: { action: string; createdAt: Date; metadata: Prisma.JsonValue }) => ({
      action: event.action, at: event.createdAt.toISOString(),
      note: event.metadata && typeof event.metadata === "object" && !Array.isArray(event.metadata) && typeof event.metadata.note === "string" ? event.metadata.note : null,
    });
    const journalEvents = detail ? await tx.auditEvent.findMany({
      where: { organizationId, entityType: "PilotJournal", entityId: detail.id, action: { startsWith: "PILOT_" } },
      select: { action: true, createdAt: true, metadata: true }, orderBy: { createdAt: "desc" }, take: 50,
    }) : [];
    const journalDto = (journal: typeof queue[number]) => ({
      id: journal.id, date: day(journal.date), description: journal.description, reference: journal.reference,
      status: journal.status, version: journal.version, isMine: journal.createdById === userId,
      reversalOfId: journal.reversalOfId, documentId: journal.documentId && docIds.has(journal.documentId) ? journal.documentId : null,
      commercialDocumentId: journal.commercialDocument?.id ?? null,
    });
    const report = period && book ? await buildReport(tx, organizationId, accounts, period, filter, docIds) : null;
    return {
      grants, book: book ? { currency: book.currency, opening: book.openingDate ? day(book.openingDate) : null } : null,
      accounts, periods, periodId: period?.id ?? null, queue: queue.map(journalDto), report,
      detail: detail ? { ...journalDto(detail), reversalId: detail.reversals[0]?.id ?? null,
        hasRestrictedDocument: Boolean(detail.documentId && !docIds.has(detail.documentId)),
        lines: detail.lines.map(line => ({ accountId: line.accountId, debit: moneyString(line.debitMinor), credit: moneyString(line.creditMinor) })),
        events: journalEvents.map(eventDto) } : null,
      documents: documents.map(document => ({ id: document.id, title: document.title, category: document.category,
        status: document.pilotReview?.status ?? "PENDING", events: documentEvents.filter(event => event.entityId === document.id).map(eventDto) })),
    };
  }, { isolationLevel: "RepeatableRead", timeout: 15_000 });
}

type Account = { id: string; code: string; name: string; class: string; normalSide: string };
async function buildReport(tx: Prisma.TransactionClient, organizationId: string, accounts: Account[],
  period: { startsAt: Date; endsAt: Date }, filter: Filter, docIds: ReadonlySet<string>) {
  const scope = { organizationId, ...(filter.account ? { accountId: filter.account } : {}) };
  const posted = { organizationId, status: "POSTED" as const };
  const activityFilter = { ...posted, date: { gte: period.startsAt, lte: period.endsAt } };
  async function group(date: Prisma.DateTimeFilter) {
    const rows = await tx.pilotJournalLine.groupBy({ by: ["accountId"], where: { ...scope, journal: { ...posted, date } },
      _sum: { debitMinor: true, creditMinor: true } });
    return new Map(rows.map(row => [row.accountId, { debit: row._sum.debitMinor ?? zero, credit: row._sum.creditMinor ?? zero }]));
  }
  const [before, activity] = await Promise.all([group({ lt: period.startsAt }), group(activityFilter.date)]);
  const balance = (map: Map<string, Totals>, id: string) => { const row = map.get(id); return row ? row.debit - row.credit : zero; };
  const relevant = accounts.filter(account => !filter.account || account.id === filter.account);
  const movement = (id: string) => activity.get(id) ?? { debit: zero, credit: zero };
  const closing = (id: string) => balance(before, id) + balance(activity, id);
  function sum(classes: string[], measure: (id: string) => bigint) {
    return relevant.filter(account => classes.includes(account.class)).reduce((total, account) => total + measure(account.id), zero);
  }
  const revenue = -sum(["REVENUE"], id => balance(activity, id));
  const expenses = sum(["EXPENSE"], id => balance(activity, id));
  const retained = -sum(["REVENUE", "EXPENSE"], closing);
  const assets = sum(["ASSET"], closing);
  const liabilities = -sum(["LIABILITY"], closing);
  const equity = -sum(["EQUITY"], closing) + retained;
  const debitMovement = relevant.reduce((total, account) => total + movement(account.id).debit, zero);
  const creditMovement = relevant.reduce((total, account) => total + movement(account.id).credit, zero);
  const endingSum = sum(["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"], closing);
  const summary = { revenue: moneyString(revenue), expenses: moneyString(expenses), net: moneyString(revenue - expenses),
    assets: moneyString(assets), liabilities: moneyString(liabilities), equity: moneyString(equity),
    reconciled: filter.account ? null : debitMovement === creditMovement && endingSum === zero && assets === liabilities + equity };
  const make = (columns: readonly (readonly [string, string])[], rows: Row[], next?: string) => ({ columns, rows, summary, next });
  const accountsById = new Map(accounts.map(account => [account.id, account]));
  const accountLabel = (account: Account) => value(account.code + " · " + account.name);
  const visibleAccounts = relevant.filter(account => before.has(account.id) || activity.has(account.id));
  if (filter.report === "trial") return make([["الحساب", "Account"], ["الافتتاحي الصافي", "Net opening"], ["حركة مدين", "Debit movement"], ["حركة دائن", "Credit movement"], ["ختامي مدين", "Closing debit"], ["ختامي دائن", "Closing credit"]],
    visibleAccounts.map(account => {
      const final = closing(account.id);
      return { cells: [accountLabel(account), amount(balance(before, account.id)), amount(movement(account.id).debit),
        amount(movement(account.id).credit), amount(final > zero ? final : zero), amount(final < zero ? -final : zero)] };
    }));
  if (filter.report === "income" || filter.report === "position" || filter.report === "dashboard") {
    const income = filter.report !== "position";
    const allowed = income ? ["REVENUE", "EXPENSE"] : ["ASSET", "LIABILITY", "EQUITY"];
    const rows = visibleAccounts.filter(account => allowed.includes(account.class)).map(account => {
      const number = income ? balance(activity, account.id) : closing(account.id);
      return { cells: [accountLabel(account), value(account.class), amount(["REVENUE", "LIABILITY", "EQUITY"].includes(account.class) ? -number : number)] };
    });
    if (!income && !filter.account) rows.push({ cells: [value("الأرباح المتراكمة / Accumulated earnings"), value("EQUITY"), amount(retained)] });
    return make([["الحساب", "Account"], ["التصنيف", "Class"], ["الرصيد", "Balance"]], rows);
  }
  let cursor: { journal: { date: Date; reference: string }; position: number } | null = null;
  if (filter.after) {
    const [journalId, position] = filter.after.split(":");
    cursor = await tx.pilotJournalLine.findFirst({ where: { ...scope, journalId, position: Number(position), journal: activityFilter },
      select: { position: true, journal: { select: { date: true, reference: true } } } });
    if (!cursor) throw new PilotError("NOT_FOUND", 404);
  }
  const afterFilter: Prisma.PilotJournalLineWhereInput[] | undefined = cursor ? [
    { journal: { date: { gt: cursor.journal.date } } },
    { journal: { date: cursor.journal.date, reference: { gt: cursor.journal.reference } } },
    { journal: cursor.journal, position: { gt: cursor.position } },
  ] : undefined;
  const lines = await tx.pilotJournalLine.findMany({ where: { ...scope, journal: activityFilter, OR: afterFilter },
    select: { position: true, accountId: true, debitMinor: true, creditMinor: true,
      journal: { select: { id: true, date: true, reference: true, description: true, documentId: true } } },
    orderBy: [{ journal: { date: "asc" } }, { journal: { reference: "asc" } }, { position: "asc" }], take: pageSize + 1 });
  const running = new Map<string, bigint>();
  const ledger = filter.report === "ledger";
  if (ledger && cursor) {
    const prior = await tx.pilotJournalLine.groupBy({ by: ["accountId"], where: { ...scope, journal: activityFilter, OR: [
      { journal: { date: { lt: cursor.journal.date } } },
      { journal: { date: cursor.journal.date, reference: { lt: cursor.journal.reference } } },
      { journal: cursor.journal, position: { lte: cursor.position } },
    ] }, _sum: { debitMinor: true, creditMinor: true } });
    for (const row of prior) running.set(row.accountId, balance(before, row.accountId) + (row._sum.debitMinor ?? zero) - (row._sum.creditMinor ?? zero));
  }
  const visibleLines = lines.slice(0, pageSize);
  const last = visibleLines.at(-1);
  const rows = visibleLines.map(line => {
    const current = (running.get(line.accountId) ?? balance(before, line.accountId)) + line.debitMinor - line.creditMinor;
    running.set(line.accountId, current);
    const account = accountsById.get(line.accountId)!;
    const document = line.journal.documentId && docIds.has(line.journal.documentId) ? line.journal.documentId : undefined;
    return { journal: line.journal.id, document, cells: [
      value(day(line.journal.date)), value(line.journal.reference), accountLabel(account), value(line.journal.description),
      amount(line.debitMinor), amount(line.creditMinor), ...(ledger ? [amount(account.normalSide === "DEBIT" ? current : -current)] : []), value(document ?? ""),
    ] };
  });
  const headers = [["التاريخ", "Date"], ["المرجع", "Reference"], ["الحساب", "Account"], ["البيان", "Description"], ["مدين", "Debit"], ["دائن", "Credit"],
    ...(ledger ? [["الرصيد بطبيعة الحساب", "Normal-side balance"]] : []), ["معرّف المستند", "Document ID"]] as [string, string][];
  return make(headers, rows, lines.length > pageSize && last ? last.journal.id + ":" + last.position : undefined);
}

export function reportCsv(report: NonNullable<Awaited<ReturnType<typeof readPilotWorkspace>>["report"]>) {
  function csv(cell: Cell) {
    const raw = !cell.numeric && /^[\s\uFEFF]*[=+\-@\t\r\n＝＋－＠]/u.test(cell.value) ? "'" + cell.value : cell.value;
    return '"' + raw.replaceAll('"', '""') + '"';
  }
  return "\uFEFF" + [report.columns.map(column => value(column[1])), ...report.rows.map(row => row.cells)].map(row => row.map(csv).join(",")).join("\r\n");
}
