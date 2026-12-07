import { financeBook } from "./finance-book";
import { parseAmount, TrialError, type Trial } from "./ledger";
import { intelligence, required, scopedAccounts, type AdjustmentKind, type FlowGroup } from "./v7-book";
import { addAdjustment, createBudget, setBudgetLine } from "./v7-planning";
import { setFlowClassification } from "./v7-reporting";
import { recognizeProvision, scheduleReversal } from "./annual-adjustments";
import { sumJournalSide } from "@/domain/demo/types";

export const planningTemplates = {
  "v7-budget": ["Version", "Month", "Account", "Amount", "Branch", "CostCenter"],
  "v7-adjustments": ["Type", "Reference", "SourceJournal", "From", "Through", "DebitAccount", "CreditAccount", "Amount", "Branch", "CostCenter"],
  "v7-cash-mapping": ["Account", "Classification"],
  "v71-provisions": ["Reference", "Date", "Liability", "Expense", "Amount", "Obligation", "PastEvent", "Probable", "Reliable", "Evidence"],
  "v71-reversals": ["SourceJournal", "Date", "Evidence"],
} as const;
export type PlanningTemplate = keyof typeof planningTemplates;
export type PlanningBatch = { template: PlanningTemplate; fingerprint: string; records: Record<string, string>[] };
export const isPlanning = (value: string): value is PlanningTemplate => Object.hasOwn(planningTemplates, value);

function plan(state: Trial, batch: PlanningBatch) {
  const history = intelligence(state).imports ?? [];
  required(/^[a-f0-9]{64}$/.test(batch.fingerprint) && batch.records.length > 0 && batch.records.length <= 120 && history.length < 100);
  required(!history.some(row => row.fingerprint === batch.fingerprint), "V7_DUPLICATE");
  const copy = structuredClone(state), dimensions = financeBook(copy);
  const accounts = new Map(scopedAccounts(copy).filter(row => row.active).map(row => [row.code.toUpperCase(), row.id]));
  const code = (value: string) => value.trim().toUpperCase();
  const lookup = (value: string) => { const id = accounts.get(code(value)); required(id); return id; };
  const scope = (value: string, list: {code:string;id:string;active:boolean}[]) => {
    if (!value.trim()) return "";
    const found = list.find(row => row.active && code(row.code) === code(value));
    required(found);
    return found.id;
  };
  const records = batch.records.map(row => Object.fromEntries(Object.entries(row).map(([key,value]) => [key,value.trim()])));
  const errors: { row: number; code: string }[] = [];
  const keys = new Set<string>();
  let versionId = "";
  for (const [index, row] of records.entries()) {
    try {
      requireColumns(batch.template, row);
      const branchId = scope(row.Branch ?? "", dimensions.branches), centerId = scope(row.CostCenter ?? "", dimensions.centers);
      if (batch.template === "v7-budget") {
        if (!versionId) versionId = createBudget(copy, row.Version).id;
        required(row.Version === records[0].Version);
        const accountId = lookup(row.Account), key = [row.Month, accountId, branchId, centerId].join("/");
        required(!keys.has(key), "V7_DUPLICATE");
        setBudgetLine(copy, versionId, { month: row.Month, accountId, minor: parseAmount(row.Amount), branchId, centerId });
        keys.add(key);
      } else if (batch.template === "v7-adjustments") {
        const source = row.SourceJournal ? copy.journals.find(entry => entry.organizationId === copy.companyId && entry.reference === row.SourceJournal) : undefined;
        required(!row.SourceJournal || source, "V7_SOURCE");
        addAdjustment(copy, { kind: row.Type as AdjustmentKind, reference: row.Reference, sourceJournalId: source?.id ?? "", from: row.From,
          through: row.Through, debitId: lookup(row.DebitAccount), creditId: lookup(row.CreditAccount), total: parseAmount(row.Amount), branchId, centerId });
      } else if (batch.template === "v71-provisions") {
        recognizeProvision(copy, { reference: row.Reference, date: row.Date, liabilityId: lookup(row.Liability), expenseId: lookup(row.Expense),
          minor: parseAmount(row.Amount), obligation: row.Obligation.toLowerCase() as "legal" | "constructive", pastEvent: code(row.PastEvent) === "YES",
          probable: code(row.Probable) === "YES", estimable: code(row.Reliable) === "YES", evidence: row.Evidence });
      } else if (batch.template === "v71-reversals") {
        const source = copy.journals.find(entry => entry.organizationId === copy.companyId && entry.reference.toUpperCase() === code(row.SourceJournal));
        required(source, "V71_REVERSAL");
        scheduleReversal(copy, source.id, row.Date, row.Evidence);
      } else {
        const id = lookup(row.Account);
        required(!keys.has(id) && row.Classification, "V7_DUPLICATE");
        setFlowClassification(copy, "account", id, row.Classification as FlowGroup);
        keys.add(id);
      }
    } catch (error) { errors.push({ row: index + 2, code: error instanceof TrialError ? error.message : "V7_FIELDS" }); }
  }
  const journals = copy.journals.slice(state.journals.length);
  return { book: intelligence(copy), errors, count: records.length, journals, history: copy.history,
    drafts: journals.length, debit: journals.reduce((total, entry) => total + sumJournalSide(entry.lines, "DEBIT"), 0),
    credit: journals.reduce((total, entry) => total + sumJournalSide(entry.lines, "CREDIT"), 0) };
}

function requireColumns(template: PlanningTemplate, row: Record<string, string>) {
  required(planningTemplates[template].every(column => Object.hasOwn(row, column)));
}

export function reviewPlanningImport(state: Trial, batch: PlanningBatch) {
  const { errors, count, drafts, debit, credit } = plan(state, batch);
  return { errors, count, drafts, debit, credit };
}

export function applyPlanningImport(state: Trial, batch: PlanningBatch) {
  const { book, errors, count, journals, history } = plan(state, batch);
  required(errors.length === 0);
  book.imports = [...(book.imports ?? []), { fingerprint: batch.fingerprint, template: batch.template, count, at: new Date().toISOString() }];
  (state.intelligence ??= {})[state.companyId] = book;
  state.journals.push(...journals);
  state.history = history;
}
