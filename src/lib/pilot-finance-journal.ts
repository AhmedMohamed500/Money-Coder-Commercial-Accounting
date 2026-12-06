import type { Prisma } from "@prisma/client";
import type { FinanceBook } from "@/application/public-trial/finance-book";
import { PilotError } from "./pilot-access";
import { pilotFinanceEnabled } from "./pilot-finance-access";
import { assertFullWarehouseLedger } from "./pilot-stock-access";

export async function guardFinanceJournal(tx:Prisma.TransactionClient,organizationId:string,journalId:string,
  action:"edit"|"reverse"|"workflow",actorUserId?:string,office=false) {
  if(!pilotFinanceEnabled())return;
  const stored=await tx.pilotFinanceBook.findUnique({where:{organizationId},select:{book:true}});
  if(!stored)return;
  const book=stored.book as unknown as FinanceBook;
  const assetEvents=book.assetEvents.filter(row=>row.journalId===journalId);
  const adjustment=book.bankAdjustments.find(row=>row.journalId===journalId);
  const attributed=book.analysis.some(row=>row.journalId===journalId);
  if((assetEvents.length||adjustment||attributed)&&actorUserId)
    await assertFullWarehouseLedger(tx,organizationId,actorUserId,office);
  if(action==="edit"&&(assetEvents.length||adjustment||attributed))throw new PilotError("V6_LINK",409);
  if(action==="reverse") {
    for(const original of assetEvents) {
      const index=book.assetEvents.indexOf(original);
      const dependent=book.assetEvents.filter((row,i)=>row.assetId===original.assetId &&
        (row.date>original.date||(row.date===original.date&&i>index))&&row.journalId!==journalId);
      const active=dependent.some(row=>row.kind==="transfer")||await tx.pilotJournal.count({where:{organizationId,
        id:{in:dependent.map(row=>row.journalId).filter(Boolean)},status:{not:"REJECTED"},reversals:{none:{status:"POSTED"}}}});
      if(active||book.assets.find(row=>row.id===original.assetId)?.estimates.some(row=>row.at>original.date))
        throw new PilotError("V6_ASSET_DEPENDENCY",409);
    }
    if(book.settlements.some(row=>row.ledger.some(line=>line.id.startsWith(journalId+":")))||
      (adjustment&&book.statements.some(row=>row.id===adjustment.statementId&&row.finalized)))
      throw new PilotError("V6_BANK_MATCH",409);
  }
}
