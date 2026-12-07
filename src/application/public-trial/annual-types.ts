export type AnnualStep = {
  journalId?: string;
  preparer: string;
  evidence: string;
  submittedAt?: string;
  reviewer?: string;
  approvedAt?: string;
  postedAt?: string;
};

export type AnnualBalance = { accountId: string; signed: number };

export type AnnualCycle = {
  id: string;
  year: number;
  retainedId: string;
  result: number;
  balances: AnnualBalance[];
  closing: AnnualStep;
  opening?: AnnualStep;
  correction?: AnnualStep;
  lockedIds: string[];
  nextPeriodIds: string[];
  voidedAt?: string;
  canceledAt?: string;
  archive?: {
    revenue: number; expense: number; assets: number; liabilities: number; equity: number; cash: number;
    settings: Pick<IntelligenceBook, "cashAccounts" | "flowMappings" | "flowOverrides">;
  };
};

export type Provision = {
  id: string;
  reference: string;
  liabilityId: string;
  expenseId: string;
  obligation: "legal" | "constructive";
  events: { kind: "recognize" | "estimate" | "use" | "release"; journalId: string; change: number; evidence: string }[];
};

export type ScheduledReversal = { sourceId: string; date: string; evidence: string; journalId?: string; canceled?: string };
import type { IntelligenceBook } from "./v7-book";
