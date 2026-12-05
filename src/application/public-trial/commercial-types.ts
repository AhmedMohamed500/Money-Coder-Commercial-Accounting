import type { StockCommand, StockInput, StockPlan } from "./inventory";
import type { GroupDocument, GroupPlan } from "./inventory-group";
import type { TradeAction, TradePlan } from "./trade-operations";

export const commercialKinds = ["sale", "purchase", "sales-credit", "purchase-return", "receipt", "payment", "transfer", "opening-receivable", "opening-payable", "customer-advance", "supplier-advance", "apply-advance", "refund", "reversal"] as const;
export type CommercialKind = typeof commercialKinds[number];
export type PartyKind = "customer" | "supplier";
export type Treasury = "cash" | "bank";
export type CoreCommercialAccount = Treasury | "receivable" | "payable" | "sales" | "purchases" | "inputTax" | "outputTax";
export type ExtensionAccount = "customerAdvance" | "supplierAdvance" | "openingEquity" | "collectionTax" | "withholdingTax" | "customerCredit" | "supplierCredit";
export type CommercialAccount = CoreCommercialAccount | ExtensionAccount;
export type TaxTreatment = "exclusive" | "inclusive" | "exempt";
export type CommercialParty = { id: string; kind: PartyKind; name: string; termsDays?: number; creditLimitMinor?: number };
export type SettlementAllocation = { invoiceId: string; amountMinor: number };
export type InvoiceLine = { description: string; units: number; priceMinor: number; netMinor: number; taxMinor: number };
export type CommercialDocument = {
  id: string;
  journalId: string;
  kind: CommercialKind | "stock-movement";
  reference: string;
  date: string;
  partyId?: string;
  dueDate?: string;
  invoiceId?: string;
  treasury?: Treasury;
  lines?: InvoiceLine[];
  tax?: { rateBps: number; treatment: TaxTreatment };
  netMinor: number;
  taxMinor: number;
  /** Applied to the invoice. A return can refund any remainder through treasury. */
  appliedMinor: number;
  allocations?: SettlementAllocation[];
  advanceId?: string;
  reversalOfId?: string;
  side?: PartyKind;
  withheldMinor?: number;
  settlementRateBps?: number;
  stock?: StockPlan;
  group?: GroupPlan;
  operation?: TradePlan;
  deferRefund?: boolean;
  refundSourceId?: string;
  refundAccount?: "customerAdvance" | "supplierAdvance" | "customerCredit" | "supplierCredit";
};
export type CompanyCommercialBook = {
  version: 1;
  rateBps: number;
  accounts: Record<CoreCommercialAccount, string> & Partial<Record<ExtensionAccount, string>>;
  settlementTax?: { receiptBps: number; paymentBps: number };
  parties: CommercialParty[];
  documents: CommercialDocument[];
};
export type InvoiceFormLine = { description: string; units: number; unitPrice: string };
type Header = { reference: string; date: string };
type AllocationInput = { invoiceId: string; amount: string };
export type DocumentInput =
  | { kind: "sale" | "purchase"; reference: string; date: string; partyId: string; dueDate: string; lines: InvoiceFormLine[]; treatment: TaxTreatment }
  | (Header & { kind: "sales-credit" | "purchase-return"; invoiceId: string; amount: string; treasury: Treasury; deferRefund?: boolean })
  | (Header & { kind: "receipt" | "payment"; invoiceId: string; amount: string; treasury: Treasury; withTax?: boolean })
  | (Header & { kind: "receipt" | "payment"; allocations: AllocationInput[]; treasury: Treasury; withTax?: boolean })
  | (Header & { kind: "transfer"; amount: string; treasury: Treasury })
  | (Header & { kind: "opening-receivable" | "opening-payable"; partyId: string; dueDate: string; amount: string })
  | (Header & { kind: "customer-advance" | "supplier-advance"; partyId: string; amount: string; treasury: Treasury })
  | (Header & { kind: "apply-advance"; advanceId: string; allocations: AllocationInput[] })
  | (Header & { kind: "refund"; refundSourceId: string; amount: string; treasury: Treasury })
  | (Header & { kind: "reversal"; reversalOfId: string });

export type CommercialAction =
  | StockCommand
  | TradeAction
  | { action: "trade-setup" }
  | { action: "stock-group"; reference: string; date: string; document: GroupDocument }
  | { action: "stock-invoice"; input: StockInput; date: string; reference: string; partyId?: string; dueDate?: string; treasury?: Treasury }
  | { action: "initialize" | "upgrade" }
  | { action: "add-party"; kind: PartyKind; name: string }
  | { action: "party-terms"; id: string; termsDays: number; creditLimit: string }
  | { action: "tax"; rate: string }
  | { action: "settlement-tax"; receipt: string; payment: string }
  | { action: "create"; document: DocumentInput }
  | { action: "submit" | "approve" | "return" | "post" | "discard"; id: string; version: number };
