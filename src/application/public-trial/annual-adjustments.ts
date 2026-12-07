import { isLedgerEntry } from "@/application/accounting/rules";
import { buildAccountBalances } from "@/application/demo/reporting";
import { commercialBook } from "./commercial";
import { scopedAccount } from "./finance-book";
import { createLifecycleDraft, draftReversal, journal, recordTrialEvent, type Trial } from "./ledger";
import { validFinanceDate } from "./v6-math";
import { intelligence, labeled, required, sumMinor, writeIntelligence } from "./v7-book";
import type { Provision } from "./annual-types";

export const provisions = (state: Trial) => intelligence(state).provisions ?? [];
export const reversalSchedule = (state: Trial) => intelligence(state).reversals ?? [];

export function provisionBalance(state: Trial, provision: Provision, through = "9999-12-31") {
  return sumMinor(provision.events.filter(event => {
    const entry = journal(state, event.journalId);
    return isLedgerEntry(entry) && entry.date <= through;
  }).map(event => event.change));
}

type Recognition = { reference: string; date: string; liabilityId: string; expenseId: string; minor: number;
  obligation: Provision["obligation"]; pastEvent: boolean; probable: boolean; estimable: boolean; evidence: string };

export function recognizeProvision(state: Trial, input: Recognition) {
  scopedAccount(state, input.liabilityId, "LIABILITY", "CREDIT");
  scopedAccount(state, input.expenseId, "EXPENSE", "DEBIT");
  const reference = labeled(input.reference, 3, 28);
  required(["legal", "constructive"].includes(input.obligation) && input.pastEvent && input.probable && input.estimable, "V71_RECOGNITION");
  required(Number.isSafeInteger(input.minor) && input.minor > 0, "AMOUNT");
  required(!provisions(state).some(row => row.reference.toLowerCase() === reference.toLowerCase()), "V7_DUPLICATE");
  const evidence = labeled(input.evidence, 8, 200);
  const id = crypto.randomUUID();
  const entry = createLifecycleDraft(state, { lifecycle: "provision", reference: `PRV-${id.slice(0, 10)}-1`, date: input.date,
    memo: `${reference} · إثبات مخصص / Recognize provision`, balances: [{ accountId: input.liabilityId, signed: -input.minor }, { accountId: input.expenseId, signed: input.minor }] });
  const provision: Provision = { id, reference, obligation: input.obligation, liabilityId: input.liabilityId, expenseId: input.expenseId,
    events: [{ kind: "recognize", journalId: entry.id, change: input.minor, evidence }] };
  (writeIntelligence(state).provisions ??= []).push(provision);
  return entry;
}

export function changeProvision(state: Trial, id: string, input: { kind: "estimate" | "use" | "release"; date: string;
  minor: number; counterpartId?: string; evidence: string; retainRecognition?: boolean }) {
  const provision = provisions(state).find(row => row.id === id);
  required(provision && ["estimate", "use", "release"].includes(input.kind), "V71_PROVISION");
  const last = journal(state, provision.events[provision.events.length - 1].journalId);
  required(last.status === "POSTED" && input.date >= last.date, "V71_PROVISION");
  const previous = provisionBalance(state, provision);
  required(previous > 0 && Number.isSafeInteger(input.minor) && input.minor > 0, "V71_PROVISION");
  if (input.kind !== "estimate") required(input.minor <= previous, "V71_PROVISION");
  else required(input.retainRecognition, "V71_RECOGNITION");
  const business = commercialBook(state);
  let counterpartId = provision.expenseId;
  if (input.kind === "use") {
    const account = scopedAccount(state, input.counterpartId ?? "", "ASSET", "DEBIT");
    required(["cash", "bank"].includes(account.trialRole ?? "") || [business?.accounts.cash, business?.accounts.bank].includes(account.id), "ACCOUNT");
    counterpartId = account.id;
  }
  const change = input.kind === "estimate" ? input.minor - previous : -input.minor;
  required(change !== 0, "V71_PROVISION");
  const evidence = labeled(input.evidence, 8, 200);
  const entry = createLifecycleDraft(state, { lifecycle: "provision", reference: `PRV-${provision.id.slice(0, 10)}-${provision.events.length + 1}`,
    date: input.date, memo: `${provision.reference} · ${input.kind}`, balances: [{ accountId: provision.liabilityId, signed: -change }, { accountId: counterpartId, signed: change }] });
  provision.events.push({ kind: input.kind, journalId: entry.id, change, evidence });
  return entry;
}

export function provisionControls(state: Trial, through: string) {
  const balances = buildAccountBalances(state, state.companyId, { to: through });
  const ids = [...new Set(provisions(state).map(row => row.liabilityId))];
  return ids.map(accountId => {
    const expected = sumMinor(provisions(state).filter(row => row.liabilityId === accountId).map(row => provisionBalance(state, row, through)));
    const actual = -(balances.find(row => row.account.id === accountId)?.rawBalanceMinor ?? 0);
    return { accountId, expected, actual, difference: actual - expected };
  });
}

export function scheduleReversal(state: Trial, sourceId: string, date: string, reason: string) {
  const source = journal(state, sourceId);
  const eligible = intelligence(state).adjustments.some(plan => !plan.canceled &&
    ["accrued-expense", "accrued-revenue"].includes(plan.kind) && plan.journals.includes(sourceId));
  required(eligible && source.status === "POSTED" && validFinanceDate(date) && date.slice(0, 7) > source.date.slice(0, 7) &&
    Number(date.slice(0, 4)) <= Math.min(2099, Number(source.date.slice(0, 4)) + 1), "V71_REVERSAL");
  required(!reversalSchedule(state).some(row => row.sourceId === sourceId && !row.canceled) &&
    !state.journals.some(row => row.organizationId === state.companyId && row.reversalOfId === sourceId), "V7_DUPLICATE");
  const evidence = labeled(reason, 8, 200);
  (writeIntelligence(state).reversals ??= []).push({ sourceId, date, evidence });
  recordTrialEvent(state, state.companyId, "REVERSAL_SCHEDULED", sourceId);
}

export function cancelScheduledReversal(state: Trial, sourceId: string, reason: string) {
  const schedule = reversalSchedule(state).find(row => row.sourceId === sourceId && !row.canceled);
  required(schedule && !schedule.journalId, "V71_REVERSAL");
  schedule.canceled = labeled(reason, 8, 200);
  recordTrialEvent(state, state.companyId, "REVERSAL_SCHEDULE_CANCELED", sourceId);
}

export function draftScheduledReversal(state: Trial, sourceId: string, through: string) {
  const schedule = reversalSchedule(state).find(row => row.sourceId === sourceId && !row.canceled);
  required(schedule && !schedule.journalId && validFinanceDate(through) && schedule.date <= through, "V71_REVERSAL");
  const entry = draftReversal(state, sourceId, schedule.date, schedule.evidence, true);
  schedule.journalId = entry.id;
  recordTrialEvent(state, state.companyId, "SCHEDULED_REVERSAL_DRAFT", entry.id);
  return entry;
}
