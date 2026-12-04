import { createCompany, saveDraft, transition, type Trial } from "./ledger";

/** Seed posted example journals through the same workflow as the local workspace. */
export function createOrangeExampleCompany(state:Trial){
  const english=state.locale==="en";
  createCompany(state,{name:english?"Al Nour Example Company":"شركة النور التجريبية",
    activity:english?"Fictional services":"خدمات افتراضية",year:2026,openingDate:"2026-01-01",preset:true});
  const account=(code:string)=>state.accounts.find(item=>item.organizationId===state.companyId&&item.code===code)!;
  const cash=account("100"),bank=account("110"),capital=account("300"),income=account("400"),cost=account("500");
  function post(reference:string,memo:string,date:string,debit:string,credit:string,amount:number,opening=false){
    const entry=saveDraft(state,{reference,memo,date,source:opening?"OPENING":"MANUAL",lines:[
      {accountId:debit,debit:String(amount),credit:""},{accountId:credit,debit:"",credit:String(amount)}
    ]});
    for(const step of ["submit","approve","post"] as const)transition(state,entry.id,step);
    return entry;
  }
  post("OPEN-01",english?"Opening balance":"رصيد افتتاحي","2026-01-01",cash.id,capital.id,180000,true);
  const revenues=[130000,172000,151500,222000,234000,339000];
  const expenses=[85000,98000,89000,127300,122000,161000];
  for(const [index,revenue] of revenues.entries()){
    const month="2026-"+String(index+1).padStart(2,"0");
    const liquid=index%2===0?cash.id:bank.id;
    post("SALE-"+(index+1),english?"Service revenue":"بيع خدمات",month+"-12",liquid,income.id,revenue);
    post("COST-"+(index+1),english?"Operating expense":"مصروفات تشغيل",month+"-20",cost.id,liquid,expenses[index]);
  }
  const draft=saveDraft(state,{reference:"EX-VAL-07",memo:english?"Sale draft to review":"مسودة بيع تحتاج مراجعة",source:"MANUAL",date:"2026-06-25",
    lines:[{accountId:cash.id,debit:"1500",credit:""},{accountId:income.id,debit:"",credit:"1350"}]});
  return {cash,income,draft,saleAmount:revenues[0]*100};
}
