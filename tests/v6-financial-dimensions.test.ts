import { expect, it } from "vitest";
import { allocateMinor, createBranch, createCostCenter, dimensionalReport, draftBranchTransfer, setLineAnalysis } from "@/application/public-trial/finance-dimensions";
import { financeJournal } from "@/application/public-trial/finance-book";
import { createCompany, emptyTrial, transition, type Trial } from "@/application/public-trial/ledger";

const post=(state:Trial,id:string)=>{for(const action of ["submit","approve","post"] as const)transition(state,id,action);};
it("rounds a full allocation without losing one piastre and rejects duplicates and excess",()=>{
  const rows=[{centerId:"a",value:3333},{centerId:"b",value:3333},{centerId:"c",value:3334}];
  expect(allocateMinor(100,"percent",rows,true)).toEqual({allocated:[{centerId:"a",minor:33},{centerId:"b",minor:33},{centerId:"c",minor:34}],unallocated:0});
  expect(allocateMinor(100,"fixed",[{centerId:"a",value:70}],false).unallocated).toBe(30);
  expect(()=>allocateMinor(100,"fixed",[{centerId:"a",value:70}],true)).toThrow("V6_ALLOCATION");
  expect(()=>allocateMinor(100,"fixed",[{centerId:"a",value:101}],false)).toThrow("V6_ALLOCATION");
  expect(()=>allocateMinor(100,"percent",[rows[0],rows[0]],false)).toThrow("V6_ALLOCATION");
});
it("allocates EGP 12,000 without a second expense and keeps internal transfers out of income",()=>{
  const state=emptyTrial();
  createCompany(state,{name:"Dimensions Example",activity:"Retail",year:2024,openingDate:"2024-01-01",preset:true});
  const account=(code:string)=>state.accounts.find(row=>row.code===code)!.id;
  const north=createBranch(state,{name:"North",address:"",manager:"",liquidIds:[account("100")],warehouseIds:[]});
  const south=createBranch(state,{name:"South",address:"",manager:"",liquidIds:[account("110")],warehouseIds:[]});
  const centers=[["Administration",north.id],["Sales",south.id],["Operations",north.id]].map(([name,branchId])=>
    createCostCenter(state,{name,branchId,parentId:"",manager:""}));
  const rent=financeJournal(state,"2024-01-15","RENT","Synthetic rent",
    [{accountId:account("500"),signed:1_200_000},{accountId:account("100"),signed:-1_200_000}]);
  post(state,rent.id);
  const {allocated}=setLineAnalysis(state,{journalId:rent.id,lineId:rent.lines[0].id,asOf:"2024-01-18",
    branchId:north.id,mode:"percent",full:true,rows:centers.map((center,index)=>({centerId:center.id,value:[2500,4000,3500][index]}))});
  expect(allocated.map(row=>row.minor)).toEqual([300_000,480_000,420_000]);
  const transfer=draftBranchTransfer(state,{from:north.id,to:south.id,fromAccount:account("100"),toAccount:account("110"),date:"2024-01-22",minor:200_000});
  post(state,transfer.id);
  const report=dimensionalReport(state,"2024-01-01","2024-01-31");
  expect(report.ledger).toMatchObject({revenue:0,expense:1_200_000});
  expect(report.branches.get(north.id)?.expense).toBe(720_000);
  expect(report.branches.get(south.id)).toMatchObject({cash:200_000,expense:480_000});
  expect(dimensionalReport(state,"2024-01-01","2024-01-17").unallocated.expense).toBe(1_200_000);
  expect(state.journals).toHaveLength(2);
});
