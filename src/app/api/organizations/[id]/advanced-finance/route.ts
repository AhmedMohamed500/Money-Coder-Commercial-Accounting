import { NextResponse } from "next/server";
import { z } from "zod";
import { financePayload } from "@/application/pilot/finance-contracts";
import { getSessionUser } from "@/lib/auth";
import { readBoundedDocumentBody } from "@/lib/document-files";
import { PilotError } from "@/lib/pilot-access";
import { pilotFinanceEnabled } from "@/lib/pilot-finance-access";
import { executePilotFinance, readPilotBranchAnalytics, readPilotFinance } from "@/lib/pilot-finance";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isSameOriginMutation } from "@/lib/request-security";

type Context={params:Promise<{id:string}>};
const headers={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const error=(code:string,status:number)=>NextResponse.json({code},{status,headers});
async function authenticate(request:Request,params:Context["params"]) {
  if(!pilotFinanceEnabled())throw new PilotError("NOT_FOUND",404);
  const [{id},user]=await Promise.all([params,getSessionUser()]);
  if(!user?.emailVerifiedAt||!z.uuid().safeParse(id).success)throw new PilotError("NOT_FOUND",404);
  const limit=await enforceRateLimit(request,"pilot-finance",{limit:80,identityLimit:40,identity:user.id,windowMs:60_000});
  return {limit,scope:{request,organizationId:id,actorUserId:user.id}};
}
const failure=(cause:unknown)=>cause instanceof PilotError?error(cause.code,cause.status):error("TEMPORARILY_UNAVAILABLE",503);
export async function GET(request:Request,{params}:Context) {
  try {
    const {scope,limit}=await authenticate(request,params);
    if(limit)return limit;
    const query=new URL(request.url).searchParams;
    const selected=query.get("branch");
    if(selected!==null) {
      if(!z.uuid().safeParse(selected).success)return error("INVALID_INPUT",400);
      return NextResponse.json(await readPilotBranchAnalytics(scope,selected,query.get("from")??"",query.get("through")??""),{headers});
    }
    return NextResponse.json(await readPilotFinance(scope),{headers});
  } catch(cause) { return failure(cause); }
}
export async function POST(request:Request,{params}:Context) {
  if(!pilotFinanceEnabled())return error("NOT_FOUND",404);
  if(!isSameOriginMutation(request))return error("FORBIDDEN",403);
  try {
    const {scope,limit}=await authenticate(request,params);
    if(limit)return limit;
    if(!request.body||request.headers.get("content-type")?.split(";")[0]!=="application/json")return error("INVALID_INPUT",400);
    let data:unknown;
    try {data=JSON.parse((await readBoundedDocumentBody(request.body,512*1024)).toString("utf8"));}
    catch {return error("INVALID_INPUT",400);}
    const result=financePayload.safeParse(data);
    if(!result.success)return error("INVALID_INPUT",400);
    return NextResponse.json(await executePilotFinance(scope,result.data),{headers});
  } catch(cause) { return failure(cause); }
}
