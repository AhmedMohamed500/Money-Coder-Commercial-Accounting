import type { Prisma } from "@prisma/client";
import { pilotEnabled, PilotError } from "./pilot-access";
import type { FinanceBook } from "@/application/public-trial/finance-book";

export function pilotFinanceEnabled() {
  if (!pilotEnabled() || process.env.ADVANCED_FINANCE_PILOT !== "1") return false;
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    return ["postgres:", "postgresql:"].includes(url.protocol) && ["127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}
export async function assertCompanyWideBranchAccess(tx:Prisma.TransactionClient,organizationId:string,userId:string) {
  if(!pilotFinanceEnabled())return;
  const record=await tx.pilotFinanceBook.findUnique({where:{organizationId},select:{book:true}});
  const scope=(record?.book as unknown as FinanceBook|undefined)?.branchScopes?.[userId];
  if(scope)throw new PilotError("V6_BRANCH_SCOPE",403);
}
