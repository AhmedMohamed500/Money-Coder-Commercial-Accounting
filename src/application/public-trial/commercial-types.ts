export const commercialKinds = ["sale", "purchase", "sales-credit", "purchase-return", "receipt", "payment", "transfer"] as const;
export type CommercialKind = typeof commercialKinds[number];
export type PartyKind = "customer" | "supplier";
export type Treasury = "cash" | "bank";
export type CommercialAccount = Treasury | "receivable" | "payable" | "sales" | "purchases" | "inputTax" | "outputTax";
export type TaxTreatment = "exclusive" | "inclusive" | "exempt";
export type CommercialParty = { id: string; kind: PartyKind; name: string };
export type InvoiceLine = { description: string; units: number; priceMinor: number; netMinor: number; taxMinor: number };
export type CommercialDocument = {
  id: string;
  journalId: string;
  kind: CommercialKind;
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
};
export type CompanyCommercialBook = {
  version: 1;
  rateBps: number;
  accounts: Record<CommercialAccount, string>;
  parties: CommercialParty[];
  documents: CommercialDocument[];
};
export type InvoiceFormLine = { description: string; units: number; unitPrice: string };
export type DocumentInput =
  | { kind: "sale" | "purchase"; reference: string; date: string; partyId: string; dueDate: string; lines: InvoiceFormLine[]; treatment: TaxTreatment }
  | { kind: "sales-credit" | "purchase-return" | "receipt" | "payment"; reference: string; date: string; invoiceId: string; amount: string; treasury: Treasury }
  | { kind: "transfer"; reference: string; date: string; amount: string; treasury: Treasury };
