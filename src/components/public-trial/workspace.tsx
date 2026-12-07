"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Building2, ChartNoAxesCombined, CircleAlert, Compass, Layers3, LayoutDashboard, Menu, PanelRightClose, PanelRightOpen, Plus, ShieldCheck, X } from "lucide-react";
import { isClosingTransfer, isLedgerEntry } from "@/application/accounting/rules";
import { activities, milestones, projection, type ExperienceMode, type Pair, type View, type Visit, type WizardDraft } from "@/application/public-trial/guidance";
import { activeCompany, createCompany, decimal, draftReversal, emptyTrial, findings, saveDraft, selectCompany, transition, TrialError, type EditableLine, type Trial } from "@/application/public-trial/ledger";
import { createGuidedCompany, operations } from "@/application/public-trial/operations";
import { createOrangeExampleCompany } from "@/application/public-trial/orange-example-company";
import { createInventoryExample } from "@/application/public-trial/inventory-example";
import { loadUnifiedExample } from "@/application/public-trial/unified-example";
import { loadIntelligenceExample } from "@/application/public-trial/v7-example";
import { loadAnnualExample } from "@/application/public-trial/annual-example";
import { latestFinancialYear } from "@/application/public-trial/v7-book";
import type { InventoryMethod } from "@/application/public-trial/inventory";
import { sandboxReports, type ReportView } from "@/application/public-trial/reports";
import { readTrial, updateTrial } from "@/application/public-trial/storage";
import { commercialBook, commercialFindings, runCommercialAction } from "@/application/public-trial/commercial";
import type { Account, JournalEntry } from "@/domain/demo/types";
import { Brand } from "./brand";
import { DraftEditor, onForm, value, type DraftValues } from "./editor";
import { Glossary, Guide, Impact } from "./guided-help";
import { accountName, Accounts, ActivityLog, CashSnapshot, Documents, Guardian, Periods, reportNames, Reports, Trends, type Apply } from "./guided-views";
import { Numbers } from "./metric-grid";
import { CompanyWizard, Journey, steps } from "./onboarding";
import { Operations } from "./operations-center";
import { localized, messages, statusNames, warning, type Translate } from "./labels";
import { CommercialControls, CommercialWorkspace, type CommercialDispatch } from "./commercial-workspace";
import { InventoryWorkspace } from "./inventory-workspace";
import { ExcelBridge } from "./excel-bridge";
import { AdvancedFinanceSummary, FinanceWorkspace } from "./finance-v6";
import { runFinanceCommand } from "@/application/public-trial/finance-commands";
import { IntelligenceCenter, type IntelligenceTab } from "./intelligence-center";

const viewNames: Record<View, Pair> = {
  dashboard:["لوحة التحكم","Dashboard"], setup:["رحلة إعداد الشركة","Company setup journey"], companies:["الشركات","Companies"], settings:["إعدادات الشركة","Company settings"],
  accounts:["دليل الحسابات","Chart of accounts"], periods:["الفترات المالية","Financial periods"], opening:["الأرصدة الافتتاحية","Opening balances"],
  operations:["العمليات المالية","Financial operations"], commercial:["الفواتير والدفتر التجاري","Invoices & commercial books"], journal:["القيود اليومية","Journal entries"], review:["مراجعة القيود","Review queue"],
  posting:["الترحيل والعكس","Posting and reversals"], reports:["التقارير","Reports"], documents:["مستندات العيّنة","Sample documents"],
  inventory:["المخزون والتكاليف","Inventory and costs"],
  bridge:["ترحيل Excel","Excel Bridge"],
  guardian:["Guardian","Guardian"], activity:["سجل النشاط","Activity log"],
  assets:["الأصول الثابتة","Fixed assets"], centers:["مراكز التكلفة","Cost centers"], branches:["محاسبة الفروع","Branch accounting"],
  banking:["التسوية البنكية","Bank reconciliation"], "advanced-guardian":["Guardian Advanced","Guardian Advanced"],
  office:["مكتب المحاسبة · محاكاة","Accounting office · simulation"],
  intelligence:["التخطيط والإقفال والقوائم","Planning, close and statements"],
};
const menus: { name:Pair; icon:typeof BookOpen; items:[View,ReportView?][] }[] = [
  {name:["نظرة عامة","Overview"],icon:LayoutDashboard,items:[["dashboard"],["setup"]]},
  {name:["العمليات التجارية","Commercial operations"],icon:BookOpen,items:[["operations"],["commercial"],["inventory"]]},
  {name:["الدفتر والإدارة المالية","Ledger and finance"],icon:Layers3,items:[["accounts"],["opening"],["journal"],["review"],["posting"],["assets"],["centers"],["branches"],["banking"]]},
  {name:["التخطيط والتقارير","Planning and reports"],icon:ChartNoAxesCombined,items:[["intelligence"],["reports"],["reports","ledger"],["reports","trial"],["reports","income"],["reports","position"],["reports","dashboard"]]},
  {name:["الرقابة والمكتب","Controls and office"],icon:ShieldCheck,items:[["guardian"],["advanced-guardian"],["office"],["documents"],["activity"]]},
  {name:["إعداد الشركة والأدوات","Company setup and tools"],icon:Building2,items:[["companies"],["settings"],["periods"],["bridge"]]},
];
const channelName="money-coder-public-trial-v1";
const visitFor=(view:View,report?:ReportView):Visit|undefined=>view==="accounts"?"accounts":view==="guardian"?"guardian":view==="reports"
  ? report==="ledger"?"ledger":report==="trial"?"trial":report==="income"||report==="position"?"statements":undefined : undefined;
type Destination={view:View;report?:ReportView;mode?:ExperienceMode;trade?:boolean;intelligence?:IntelligenceTab};
const destinations:Record<string,Destination>={setup:{view:"setup"},operations:{view:"operations"},commercial:{view:"commercial"},review:{view:"review"},
  assets:{view:"assets"},centers:{view:"centers"},branches:{view:"branches"},banking:{view:"banking"},"advanced-guardian":{view:"advanced-guardian"},office:{view:"office"},
  inventory:{view:"inventory"}, trade:{view:"inventory",trade:true}, bridge:{view:"bridge"},
  posting:{view:"posting"},guardian:{view:"guardian"},guided:{view:"dashboard",mode:"guided"},professional:{view:"dashboard",mode:"professional"},
  "report-dashboard":{view:"reports",report:"dashboard"},"report-journal":{view:"reports",report:"journal"},
  "report-ledger":{view:"reports",report:"ledger"},"report-trial":{view:"reports",report:"trial"},
  "report-income":{view:"reports",report:"income"},"report-position":{view:"reports",report:"position"},
  "financial-close":{view:"intelligence",intelligence:"close"}, "cash-flow":{view:"intelligence",intelligence:"cash-flow"},
  "annual-close":{view:"intelligence",intelligence:"annual"}, "year-comparison":{view:"intelligence",intelligence:"comparison"},
  "provisions":{view:"intelligence",intelligence:"provisions"},
  "adjustment-center":{view:"intelligence",intelligence:"adjustments"}, "budgets":{view:"intelligence",intelligence:"budgets"}};
const tourStops: {view:View; report?:ReportView; copy:Pair}[] = [
  {view:"dashboard",copy:["ابدأ بلوحة الشركة وشاهد الأرقام الناتجة من القيود المرحلة.","Start at the company dashboard and inspect figures from posted entries."]},
  {view:"commercial",copy:["راجع دورة البيع والشراء وأرصدة العملاء والموردين.","Review sales, purchasing and trade balances."]},
  {view:"inventory",copy:["افحص الكميات وقيمة المخزون وتكلفة المبيعات.","Inspect stock quantities, valuation and cost of sales."]},
  {view:"journal",copy:["افتح قيدًا لترى المدين والدائن ومصدر الحركة.","Open a journal to inspect debits, credits and its source."]},
  {view:"assets",copy:["افتح أصلًا وتتبّع جدول الإهلاك.","Open an asset and inspect its depreciation schedule."]},
  {view:"banking",copy:["قارن كشف البنك بالدفتر.","Compare a bank statement to the ledger."]},
  {view:"reports",report:"position",copy:["افحص المركز المالي ويمكنك طباعة التقرير.","Inspect financial position and print the report."]},
  {view:"advanced-guardian",copy:["راجع ملاحظة رقابية ومرجعها قبل إنهاء الجولة.","Review a control finding and its evidence before finishing."]},
];

export function TrialWorkspace() {
  const [state,setState]=useState<Trial>(()=>emptyTrial());
  const [ready,setReady]=useState(false);
  const [storageFailed,setStorageFailed]=useState(false);
  const [screen,setScreen]=useState<View>("dashboard");
  const [report,setReport]=useState<ReportView>("dashboard");
  const [reportMenu,setReportMenu]=useState(false);
  const [period,setPeriod]=useState("");
  const [account,setAccount]=useState("");
  const [entryId,setEntryId]=useState("");
  const [commercialId,setCommercialId]=useState("");
  const [operation,setOperation]=useState("");
  const [wizard,setWizard]=useState(false);
  const [error,setError]=useState("");
  const [updated,setUpdated]=useState(false);
  const [busy,setBusy]=useState(false);
  const [navCollapsed,setNavCollapsed]=useState(false);
  const [navMobile,setNavMobile]=useState(false);
  const [navQuery,setNavQuery]=useState("");
  const [collapsedGroups,setCollapsedGroups]=useState<string[]>([]);
  const [intelligenceTab,setIntelligenceTab]=useState<IntelligenceTab>("close");
  const [demoStep,setDemoStep]=useState<number>();
  const [guidePreference,setGuideCollapsed]=useState<boolean>();
  const [guideMobile,setGuideMobile]=useState(false);
  const [context,setContext]=useState("");
  const [landingDestination,setLandingDestination]=useState<Destination>();
  const [openTrade,setOpenTrade]=useState(false);
  const lock=useRef(false);
  const broadcast=useRef<BroadcastChannel|null>(null);
  const main=useRef<HTMLDivElement>(null);
  const english=state.locale==="en";
  const t:Translate=(ar,en)=>english?en:ar;
  const mode=state.guided?.mode??"guided";
  const guideCollapsed=guidePreference??mode==="professional";
  const company=activeCompany(state);
  const accounts=useMemo(()=>state.accounts.filter(item=>item.organizationId===state.companyId),[state.accounts,state.companyId]);
  const entries=useMemo(()=>state.journals.filter(item=>item.organizationId===state.companyId),[state.journals,state.companyId]);
  const periods=state.financialPeriods.filter(item=>item.organizationId===state.companyId);
  const commercialThrough=company ? `${latestFinancialYear(state)}-12-31` : "";
  const issueCount=findings(state).length+(commercialThrough ? commercialFindings(state,commercialThrough).length : 0);
  const reviewCount=entries.filter(entry=>entry.status==="PENDING_APPROVAL").length;
  const approvedCount=entries.filter(entry=>entry.status==="APPROVED").length;
  const opened=entries.find(entry=>entry.id===entryId);
  const formatStatus=(key:string)=>statusNames[key]?localized(t,statusNames[key]):key;
  const labels=(view:View)=>localized(t,viewNames[view]);
  const visibleMenus=menus.map(group=>({...group,items:group.items.filter(([view,target])=>
    (target?reportNames[target]:viewNames[view]).some(name=>name.toLowerCase().includes(navQuery.trim().toLowerCase()))) })).filter(group=>group.items.length);
  const selectedOperation=operations.find(item=>item.id===operation);

  useEffect(()=>{
    let active=true;
    const reload=()=>readTrial().then(result=>{if(active){setState(result);setReady(true);setStorageFailed(false);}})
      .catch(()=>{if(active){setReady(true);setStorageFailed(true);}});
    async function initialize(){
      const hash=window.location.hash.slice(1);
      const target=Object.hasOwn(destinations,hash)?destinations[hash]:undefined;
      if(!target){await reload();return;}
      try{
        let current=await readTrial();
        if(!active)return;
        if(target.mode&&target.mode!==(current.guided?.mode??"guided")){
          try{current=await updateTrial(current.revision,next=>{(next.guided??={}).mode=target.mode;});}
          catch(cause){if(!(cause instanceof TrialError)||cause.message!=="STALE")throw cause;current=await readTrial();}
        }
        if(!active)return;
        setState(current);
        if(activeCompany(current)){
          setScreen(target.view);
          setOpenTrade(Boolean(target.trade));
          if(target.report)setReport(target.report);
          if(target.intelligence)setIntelligenceTab(target.intelligence);
          if(target.report==="ledger")setAccount(current.accounts.find(item=>item.organizationId===current.companyId&&item.postingAllowed)?.id??"");
        }else setLandingDestination(target);
        setReady(true);
      }catch{if(active){setReady(true);setStorageFailed(true);}}
    }
    void initialize();
    const channel=typeof BroadcastChannel==="undefined"?null:new BroadcastChannel(channelName);
    broadcast.current=channel;
    if(channel)channel.onmessage=()=>void reload();
    return()=>{active=false;channel?.close();broadcast.current=null;};
  },[]);

  const apply:Apply=async(change,done,reset=false)=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);setError("");setUpdated(false);
    try {
      const next=await updateTrial(state.revision,change,reset);
      setState(next);broadcast.current?.postMessage("changed");done?.();setUpdated(true);
    }catch(cause){
      const code=cause instanceof TrialError?cause.message:"STORAGE";
      if(code==="STALE")await readTrial().then(setState).catch(()=>undefined);
      setError(code);
    }finally{lock.current=false;setBusy(false);}
  };
  function navigate(view:View,nextReport?:ReportView,template?:string) {
    setScreen(view);setNavMobile(false);setGuideMobile(false);setNavQuery("");setError("");setUpdated(false);setContext("");setEntryId("");
    setCommercialId("");setOpenTrade(false);
    if(view==="operations")setOperation(template??"");
    if(view==="reports"){
      setReportMenu(nextReport===undefined);
      if(nextReport)setReport(nextReport);
      if(nextReport==="ledger")setAccount(accounts.find(item=>item.postingAllowed)?.id??"");
      else setAccount("");
    }
    mark(view,nextReport);
    requestAnimationFrame(()=>{
      if(!main.current)return;
      main.current.focus({preventScroll:true});
      window.scrollTo({top:0,behavior:"instant"});
    });
  }
  function mark(view:View,report?:ReportView){
    const visit=visitFor(view,report);
    if(!visit||!company||state.guided?.visits?.[company.id]?.includes(visit))return;
    const id=company.id;
    void apply(next=>{const prefs=next.guided??={};const visits=prefs.visits??={};visits[id]=[...new Set([...(visits[id]??[]),visit])];});
  }
  function openLedger(id:string){navigate("reports","ledger");setAccount(id);}
  function openJournal(id:string){navigate("journal");setEntryId(id);}
  function openCommercial(id:string){navigate("commercial");setCommercialId(id);}
  const dispatchCommercial: CommercialDispatch = (command, done) => {
    let id = "";
    void apply(next => { id = runCommercialAction(next, command); }, () => done?.(id));
  };
  function addEntry(draft:DraftValues) {
    let id="";
    void apply(next=>{
      id=saveDraft(next,draft).id;
      if(draft.templateId){
        const usage=(next.guided??={}).operationUsage??={};
        const companyUsage=usage[next.companyId]??={};
        companyUsage[draft.templateId]=(companyUsage[draft.templateId]??0)+1;
      }
    },()=>{if(screen!=="opening")navigate("journal");setEntryId(id);});
  }
  function describeLines(lines:EditableLine[]){
    const result=projection(accounts,lines);
    const amount=decimal(Math.abs(result.difference));
    setContext(result.difference ? t("فرق المدين والدائن","Debit and credit difference")+" · "+amount+" EGP"
      : result.valid ? t("الأطراف متوازنة. قبل الترحيل راجع التصنيف والتاريخ.","The sides balance. Check classification and date before posting.") : "");
  }
  function firstVisit(next:WizardDraft){
    const activity=localized(t,activities[next.activity]);
    return {name:next.name,activity,year:Number(next.year),openingDate:next.date,preset:next.plan==="recommended"};
  }
  function modeSwitch(next:ExperienceMode){
    if(mode!==next)void apply(data=>{(data.guided??={}).mode=next;},()=>{setGuideCollapsed(next==="professional");});
  }
  function changeCompany(id:string){
    void apply(next=>selectCompany(next,id),()=>{setWizard(false);setPeriod("");navigate("dashboard");});
  }
  function tour(hide:boolean){
    if(!company)return;
    const id=company.id;
    void apply(next=>{
      const prefs=next.guided??={};
      prefs.dismissed=(prefs.dismissed??[]).filter(item=>item!==id);
      if(hide)prefs.dismissed.push(id);else if(prefs.visits)delete prefs.visits[id];
    });
  }
  function startSample(unified=false, financeExample=false){
    let firstAccount="";
    void apply(next=>{
      if(financeExample||landingDestination?.view==="intelligence")loadIntelligenceExample(next);
      else if(unified||["assets","centers","branches","banking","advanced-guardian","office"].some(view=>landingDestination?.view===view))loadUnifiedExample(next);
      else if(landingDestination?.view==="inventory") createInventoryExample(next, "average");
      else if(landingDestination?.report||landingDestination?.view==="guardian")createOrangeExampleCompany(next);
      else createCompany(next,{name:t("شركة النور التجريبية","Al Nour Example Company"),activity:t("خدمات افتراضية","Fictional services"),year:2026,openingDate:"2026-01-01",preset:true,quick:true});
      firstAccount=next.accounts.find(item=>item.organizationId===next.companyId&&item.postingAllowed)?.id??"";
    },()=>{
      setWizard(false);setPeriod("");
      navigate(landingDestination?.view??"dashboard",landingDestination?.report);
      if(landingDestination?.intelligence)setIntelligenceTab(landingDestination.intelligence);
      setOpenTrade(Boolean(landingDestination?.trade));
      if(landingDestination?.report==="ledger")setAccount(firstAccount);
      setLandingDestination(undefined);
    });
  }
  function startStockSample(method: InventoryMethod) {
    void apply(next => createInventoryExample(next, method), () => {
      setPeriod(""); setWizard(false); navigate("inventory"); setLandingDestination(undefined);
    });
  }
  function startAnnualSample() {
    void apply(loadAnnualExample, () => {
      setPeriod(""); setWizard(false); setLandingDestination(undefined);
      navigate("intelligence"); setIntelligenceTab("comparison");
    });
  }
  const wizardForm=wizard&&<CompanyWizard draft={state.guided?.wizard} t={t} busy={busy}
    store={draft=>void apply(next=>{(next.guided??={}).wizard=draft;})}
    create={(draft,target)=>void apply(next=>{
      createGuidedCompany(next,firstVisit(draft),draft.activity);
      const prefs=next.guided??={};
      delete prefs.wizard;
      if(draft.next==="operations")(prefs.zeroOpening??=[]).push(next.companyId);
    },
      ()=>{setWizard(false);setPeriod("");navigate(draft.plan==="blank"?"accounts":target);})}
    close={()=>setWizard(false)}/>;
  const entryViews=screen==="journal"||screen==="review"||screen==="posting"||screen==="opening";
  function visitDemo(index:number){
    const target=tourStops[index];
    if(!target){setDemoStep(undefined);return;}
    setDemoStep(index);navigate(target.view,target.report);
  }
  const heading=screen==="reports"&&!reportMenu?localized(t,reportNames[report]):selectedOperation&&screen==="operations"?localized(t,selectedOperation.label):labels(screen);
  const welcomeLinks=ready&&!company&&!storageFailed;

  return <main className="trial-shell v2-shell v3-workspace" data-mode={mode} dir={english?"ltr":"rtl"} lang={english?"en":"ar"}
    onKeyDown={event=>{if(event.key==="Escape"){setNavMobile(false);setGuideMobile(false);}}}>
    <header className="trial-top v2-top">
      {/* Full document navigation keeps the stand-alone export independent from RSC requests. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/"><Brand subtitle="ACCOUNTING WORKSPACE"/></a>
      <div className="v2-mode" role="group" aria-label={t("طريقة العمل","Accounting mode")}>
        <button type="button" disabled={!ready||busy||storageFailed} aria-pressed={mode==="guided"} onClick={()=>modeSwitch("guided")}><Compass aria-hidden/>{t("الوضع المبسط","Guided mode")}</button>
        <button type="button" disabled={!ready||busy||storageFailed} aria-pressed={mode==="professional"} onClick={()=>modeSwitch("professional")}><Layers3 aria-hidden/>{t("الوضع الاحترافي","Professional mode")}</button>
      </div>
      <button className="trial-secondary" disabled={!ready||busy||storageFailed} onClick={()=>void apply(next=>{next.locale=english?"ar":"en";})}>{english?"العربية":"English"}</button>
    </header>
    <aside className="trial-warning"><CircleAlert aria-hidden/><span>{english?"Trial version — data is stored only on this device. Never enter real financial data or documents.":warning}</span></aside>
    {!ready ? <p role="status">{t("جارٍ فتح التخزين المحلي…","Opening local storage…")}</p>:storageFailed&&<p role="alert">{localized(t,messages.STORAGE)}</p>}
    {error&&<p role="alert" className="trial-feedback trial-error">{localized(t,messages[error]??messages.STORAGE)}</p>}
    {updated&&<p role="status" className="trial-feedback">{t("تم الحفظ على هذا الجهاز.","Saved on this device.")}</p>}
    {welcomeLinks&&<section className="v2-welcome">
      <div className="v2-welcome-title"><p className="trial-kicker">{t("دفتر تدريبي مجاني","Free practice book")}</p>
        <h1>{t("كيف تحب تبدأ تجربتك؟","How would you like to start?")}</h1>
        <p>{landingDestination&&landingDestination.view!=="dashboard"
          ?t("ابدأ بشركة مثال لفتح","Open an example company to view")+" "+(landingDestination.report?localized(t,reportNames[landingDestination.report]):labels(landingDestination.view))+"."
          :t("ابدأ من شركة مثال أو ابنِ شركتك خطوة بخطوة، وشوف الأرقام تتغيّر لما ترحّل.","Open an example company or build your own, then watch the numbers change when you post.")}</p></div>
      {!wizard&&<div className="trial-choices">
        <article className="trial-card"><BookOpen aria-hidden/><h2>{t("استكشف شركة مثال","Explore an example company")}</h2>
          <p>{t("شركة المدار جاهزة ببيانات مترابطة للتجارة والمخزون والبنك والأصول والموازنات والتقارير.","Al Madar comes with linked data for trade, inventory, banking, assets, budgets and reports.")}</p>
          <div className="trial-actions"><button disabled={busy} onClick={()=>startSample(true,true)}>{t("افتح شركة V7 المالية","Open the V7 finance example")}<ArrowLeft aria-hidden/></button>
            {landingDestination?.view!=="intelligence"&&<button className="trial-secondary" disabled={busy} onClick={()=>startSample()}>{t("ابدأ تجربة سريعة","Start quick trial")}</button>}
            {landingDestination?.view!=="intelligence"&&<button className="trial-secondary" disabled={busy} onClick={()=>startSample(true)}>{t("افتح شركة V6 المتكاملة","Open the full V6 example")}</button>}
            <button className="trial-secondary" disabled={busy} onClick={startAnnualSample}>{t("افتح عينة V7.1 لثلاث سنوات","Open the V7.1 three-year example")}</button></div></article>
        <article className="trial-card"><Building2 aria-hidden/><h2>{t("أنشئ شركة تجريبية","Create an example company")}</h2>
          <p>{t("اختار نشاط وسنة مالية، واتعلم تجهيز الحسابات والأرصدة خطوة بخطوة.","Choose an activity and financial year, then learn how to set up balances.")}</p>
          <button className="trial-secondary" onClick={()=>setWizard(true)}>{state.guided?.wizard?t("كمّل إعداد الشركة","Continue company setup"):t("إعداد شركة جديدة","Set up a new company")}</button></article>
      </div>}
      {wizardForm}
    </section>}
    {company&&ready&&!storageFailed&&<>
      <div className="v2-mobile-tools"><button className="trial-secondary" aria-expanded={navMobile} aria-controls="workspace-nav" onClick={()=>{setNavMobile(!navMobile);setGuideMobile(false);}}>
        {navMobile?<X aria-hidden/>:<Menu aria-hidden/>}{t("القائمة","Menu")}</button><strong>{heading}</strong>
        <button className="trial-secondary" aria-expanded={guideMobile} aria-controls="workspace-guide" onClick={()=>{setGuideMobile(!guideMobile);setNavMobile(false);}}><Compass aria-hidden/>{t("مساعدة","Help")}</button></div>
      <div className="v2-layout" data-side={navCollapsed?"closed":"open"} data-guide={guideCollapsed?"closed":"open"}>
        <aside className="v2-side" id="workspace-nav" data-mobile={navMobile}>
          <button className="v2-side-toggle trial-text" aria-label={t("طي أو فتح التنقل","Toggle navigation")} aria-expanded={!navCollapsed} aria-controls="nav-items" onClick={()=>setNavCollapsed(!navCollapsed)}>
            <Menu aria-hidden/><span>{t("التنقل","Navigation")}</span></button>
          <button className="v2-close-mobile trial-text" aria-label={t("إغلاق القائمة","Close menu")} onClick={()=>setNavMobile(false)}><X aria-hidden/></button>
          <nav id="nav-items" aria-label={t("التنقل","Workspace navigation")}>
            <input className="v2-nav-search" type="search" value={navQuery} onChange={event=>setNavQuery(event.target.value)}
              aria-label={t("ابحث في الوحدات","Search modules")} placeholder={t("ابحث في الوحدات","Search modules")}/>
            {visibleMenus.length===0&&<p role="status">{t("لا توجد وحدات مطابقة.","No matching modules.")}</p>}
            {visibleMenus.map(({name,icon:Icon,items})=><section key={name[1]}><h2><button type="button" className="v7-nav-group" aria-expanded={Boolean(navQuery.trim())||!collapsedGroups.includes(name[1])}
              onClick={()=>setCollapsedGroups(current=>current.includes(name[1])?current.filter(key=>key!==name[1]):[...current,name[1]])}><Icon aria-hidden/>{localized(t,name)}</button></h2>
              {(navQuery.trim()||!collapsedGroups.includes(name[1]))&&<ul>{items.map(([view,target])=>{
              const badge=view==="review"?reviewCount:view==="posting"?approvedCount:view==="guardian"?issueCount:0;
              const current=screen===view&&(view!=="reports"||(target?report===target&&!reportMenu:reportMenu));
              const name=target?localized(t,reportNames[target]):labels(view);
              return <li key={view+(target??"")}><button type="button" title={name} aria-label={name} aria-current={current?"page":undefined}
                onClick={()=>navigate(view,target)}><span>{name}</span>{badge>0&&<small>{badge}</small>}</button></li>;
            })}</ul>}</section>)}
          </nav>
        </aside>
        <div className="trial-content v2-main" ref={main} tabIndex={-1}>
          <header className="v2-workspace-header">
            <div><p className="v2-breadcrumb">{company.name} <span aria-hidden>/</span> {heading}</p><h1>{screen==="dashboard"?company.name:heading}</h1></div>
            <div className="trial-actions"><label><span>{t("اختيار الشركة","Select company")}</span><select disabled={busy} value={company.id}
              onChange={event=>changeCompany(event.target.value)}>{state.companies.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <button className="trial-secondary" onClick={()=>{navigate("companies");setWizard(true);}}><Plus aria-hidden/>{t("إضافة شركة","Add company")}</button></div>
          </header>
          {demoStep!==undefined?<section className="trial-card finance-print-hide"><p>{localized(t,tourStops[demoStep].copy)}</p>
            <div className="trial-actions"><button type="button" onClick={()=>visitDemo(demoStep+1)}>{demoStep===tourStops.length-1?t("إنهاء الجولة","Finish tour"):t("الخطوة التالية","Next tour stop")}</button>
              <button type="button" className="trial-secondary" onClick={()=>visitDemo(0)}>{t("أعد الجولة","Restart tour")}</button>
              <button type="button" className="trial-secondary" onClick={()=>setDemoStep(undefined)}>{t("تخطّ الجولة","Skip tour")}</button></div></section>:
            screen==="dashboard"&&<button type="button" className="trial-secondary" onClick={()=>visitDemo(0)}>{t("اكتشف Money Coder في 5 دقائق","Discover Money Coder in five minutes")}</button>}
          {screen==="dashboard"&&<Dashboard {...{state,company,accounts,entries,period,periods,mode,english,t,navigate}} onPeriod={setPeriod} open={openJournal}/>}
          {screen==="setup"&&<Journey {...{state,t,navigate}} dismiss={()=>tour(true)} restart={()=>tour(false)}/>}
          {screen==="companies"&&<>{wizardForm||<section className="trial-card">
            <header><div><h2>{t("شركاتك التجريبية","Your example companies")}</h2><p>{t("دليل وفترات وقيود مستقلة لكل شركة على هذا المتصفح.","Each company has its own chart, periods and journals in this browser.")}</p></div>
              <div className="trial-actions"><button className="trial-secondary" onClick={()=>setWizard(true)}>{state.guided?.wizard?t("كمّل إعداد الشركة","Continue company setup"):t("إعداد شركة جديدة","Set up a new company")}</button>
                <button className="trial-secondary" disabled={busy} onClick={()=>startSample(true,true)}>{t("افتح شركة V7 المالية","Open the V7 finance example")}</button>
                <button className="trial-secondary" disabled={busy} onClick={startAnnualSample}>{t("افتح عينة V7.1 لثلاث سنوات","Open the V7.1 three-year example")}</button>
                <button className="trial-secondary" disabled={busy} onClick={()=>startSample(true)}>{t("افتح شركة V6 المتكاملة","Open the full V6 example")}</button></div></header>
              <ul className="trial-list">{state.companies.map(item=><li key={item.id}><div><strong>{item.name}</strong><small>{item.activity} · {item.year} · EGP</small></div>
                <button className="trial-text" onClick={()=>item.id===company.id?navigate("settings"):changeCompany(item.id)}>
                  {item.id===company.id?t("إعدادات الشركة","Company settings"):t("افتح الشركة","Open company")}</button>
              </li>)}</ul>
            </section>}</>}
          {screen==="office"&&<section className="trial-card">
            <h2>{t("مراجعة دفاتر افتراضية","Fictional company review")}</h2>
            <p>{t("محاكاة محلية ببيانات افتراضية. التعيينات والتفويض وطلبات التصحيح المشتركة متاحة في Pilot ذي المصادقة.","Local simulation using fictional data. Assignments, delegation and shared correction requests belong to the authenticated Pilot.")}</p>
            <ul className="trial-list">{state.companies.map(item=>{
              const pending=state.journals.filter(entry=>entry.organizationId===item.id&&entry.status==="PENDING_APPROVAL").length;
              return <li key={item.id}><div><strong>{item.name}</strong><small>{t("بانتظار المراجعة","Awaiting review")} · {pending}</small></div>
                <button className="trial-text" disabled={busy} onClick={()=>item.id===company.id?navigate("review"):
                  void apply(next=>selectCompany(next,item.id),()=>{setPeriod("");navigate("review");})}>{t("افتح قائمة المراجعة","Open review queue")}</button></li>;
            })}</ul>
            <div className="trial-actions">{(["intelligence","reports","inventory","assets","centers","branches","banking","advanced-guardian"] as const).map(view=>
              <button className="trial-secondary" key={view} onClick={()=>navigate(view)}>{labels(view)}</button>)}</div>
          </section>}
          {screen==="settings"&&<section className="trial-card"><h2>{t("إعدادات الشركة الحالية","Current company settings")}</h2>
            <form className="trial-fields" key={company.id} onSubmit={event=>onForm(event,form=>void apply(next=>{
              const item=activeCompany(next)!;const name=value(form,"name").trim(),activity=value(form,"activity").trim();
              if(!name||!activity)throw new TrialError("COMPANY_FIELDS");item.name=name;item.activity=activity;
            }))}><label>{t("اسم الشركة","Company name")}<input name="name" required maxLength={80} defaultValue={company.name}/></label>
              <label>{t("النشاط","Activity")}<input name="activity" required maxLength={100} defaultValue={company.activity}/></label>
              <label>{t("تاريخ الافتتاح","Opening date")}<input value={company.openingDate} readOnly/></label>
              <button disabled={busy}>{t("حفظ الإعدادات","Save company settings")}</button></form>
            </section>}
          {screen==="accounts"&&<Accounts key={company.id} {...{accounts,entries,busy,apply,t}} ledger={openLedger}/>}
          {screen==="operations"&&<Operations key={company.id} {...{state,accounts,t,busy,navigate}} selected={operation} choose={setOperation} context={setContext} save={addEntry}/>}
          {(screen==="assets"||screen==="centers"||screen==="branches"||screen==="banking"||screen==="advanced-guardian")&&
            <FinanceWorkspace key={company.id+screen} section={screen} {...{state,t,busy,openJournal}}
              dispatch={(command,done)=>{let id="";void apply(next=>{id=runFinanceCommand(next,command);},()=>done?.(id));}}/>}
          {screen==="commercial"&&<CommercialWorkspace key={company.id+":"+commercialId} {...{state,t,busy,openJournal}} dispatch={dispatchCommercial} focusDocument={commercialId}/>}
          {screen==="inventory"&&<InventoryWorkspace key={company.id+":"+openTrade} {...{state,t,busy,openJournal}} dispatch={dispatchCommercial} initialTab={openTrade?"trade":undefined}
            professional={state.guided?.mode==="professional"} loadExample={startStockSample}/>}
          {screen==="bridge"&&<ExcelBridge key={company.id} {...{state,t,busy,apply}}/>}
          {entryViews&&<Journals key={company.id+screen} {...{state,entries,accounts,screen,opened,busy,t,apply,mode}}
            save={addEntry} select={setEntryId} navigate={navigate} openLedger={openLedger} openCommercial={openCommercial} describe={describeLines}/>}
          {screen==="periods"&&<Periods {...{state,t,busy,apply}} openClose={()=>{setIntelligenceTab("close");navigate("intelligence");}}/>}
          {screen==="intelligence"&&<IntelligenceCenter key={company.id} {...{state,t,busy,apply,openJournal}} tab={intelligenceTab} choose={setIntelligenceTab}/>}
          {screen==="reports"&&<Reports key={company.id+report} {...{state,accounts,report,period,account,t,english}} choose={next=>{
            setReport(next);setReportMenu(false);if(next==="ledger"&&!account)setAccount(accounts.find(item=>item.postingAllowed)?.id??"");mark("reports",next);
          }} changePeriod={setPeriod} changeAccount={setAccount} open={openJournal} ledger={openLedger} documents={()=>navigate("documents")}/>}
          {screen==="documents"&&<Documents {...{state,t,busy,apply}}/>}
          {screen==="guardian"&&<><Guardian {...{state,t,busy,apply}} open={openJournal}/><CommercialControls {...{state,t}} through={commercialThrough} open={openCommercial}/></>}
          {screen==="activity"&&<ActivityLog {...{state,t}} open={openJournal}/>}
        </div>
        <aside id="workspace-guide" className="v2-assistant" data-mobile={guideMobile}>
          <div className="v2-assistant-bar"><button className="v2-guide-toggle trial-text" aria-label={t("طي أو فتح المساعد","Toggle accounting guide")} aria-expanded={!guideCollapsed} aria-controls="guide-content" onClick={()=>setGuideCollapsed(!guideCollapsed)}>
            {guideCollapsed?<PanelRightOpen aria-hidden/>:<PanelRightClose aria-hidden/>}<span>{t("مساعدك المحاسبي","Accounting guide")}</span></button>
            <button className="v2-close-mobile trial-text" onClick={()=>setGuideMobile(false)} aria-label={t("إغلاق المساعدة","Close help")}><X aria-hidden/></button></div>
          <div id="guide-content"><Guide view={screen} report={report} detail={context||(selectedOperation&&screen==="operations"?localized(t,selectedOperation.reason):undefined)}
            status={entryViews&&opened?formatStatus(opened.status):undefined} t={t}/><Glossary t={t}/></div>
        </aside>
      </div>
    </>}
    <footer className="trial-footer"><p>{t("البيانات محفوظة في هذا المتصفح فقط. لا توجد مزامنة أو نسخ احتياطية تلقائية. مسح بيانات الموقع قد يمحو التجربة.","Records live in this browser only. They are never synced or automatically backed up. Clearing site data can erase the trial.")}</p>
      {company&&<button className="trial-secondary" disabled={busy} onClick={()=>{
        if(window.confirm(t("امسح كل الشركات والقيود التجريبية من هذا المتصفح؟","Remove every example company and journal from this browser?")))
          void apply(()=>{},()=>{setWizard(false);setPeriod("");navigate("dashboard");},true);
      }}>{t("إعادة ضبط التجربة","Reset trial")}</button>}</footer>
  </main>;
}

function Dashboard({state,company,accounts,entries,period,periods,mode,english,t,navigate,onPeriod,open}:{
  state:Trial;company:NonNullable<ReturnType<typeof activeCompany>>;accounts:Account[];entries:JournalEntry[];period:string;periods:Trial["financialPeriods"];
  mode:ExperienceMode;english:boolean;t:Translate;navigate:(view:View,report?:ReportView,template?:string)=>void;onPeriod:(id:string)=>void;open:(id:string)=>void;
}) {
  const data=useMemo(()=>sandboxReports(state,period,"","dashboard",english),[state,period,english]);
  const completed=milestones(state);
  const incomplete=completed.findIndex(item=>!item);
  const visible=period?entries.filter(entry=>entry.periodId===period):entries;
  const last=periods.find(item=>item.id===period);
  const next=incomplete>=0?steps[incomplete]:undefined;
  return <>
    <section className="trial-card v2-dashboard-intro">
      <div><p className="trial-kicker">{t("دفاتر الشركة","Company books")} · EGP</p><h2>{t("تابع أرقام شركتك","Your company at a glance")}</h2>
        <p>{company.activity} · {last?.name??company.year}</p></div>
      <label>{t("الفترة المالية","Financial period")}<select value={period} onChange={event=>onPeriod(event.target.value)}>
        <option value="">{t("السنة كاملة","Full year")}</option>{periods.map(item=><option key={item.id} value={item.id}>{item.name} · {item.status==="CLOSED"?t("مقفلة","Closed"):t("مفتوحة","Open")}</option>)}</select></label>
      <div className="trial-actions"><button onClick={()=>navigate(mode==="guided"?"operations":"journal")}>
        <Plus aria-hidden/>{mode==="guided"?t("عملية مالية جديدة","New financial operation"):t("قيد يومية جديد","New journal entry")}</button>
        <button className="trial-secondary" onClick={()=>navigate("reports")}>{t("فتح التقارير","Open reports")}</button></div>
    </section>
    <div className="v3-dashboard-summary">
      <section className="trial-card v2-dashboard-metrics"><header><h2>{t("الأداء والمركز المالي","Performance and financial position")}</h2><span>EGP</span></header>
        <Numbers metrics={data.metrics}/></section>
      <section className="trial-card v3-liquidity"><header><h2>{t("السيولة","Liquidity")}</h2><span>EGP</span></header>
        <CashSnapshot {...{accounts,entries,t}} through={last?.endsAt}/></section>
    </div>
    <section className="v2-shortcuts">
      {([[t("بانتظار المراجعة","Awaiting review"),visible.filter(item=>item.status==="PENDING_APPROVAL").length,"review"],
        [t("قيود مرحّلة","Posted journals"),visible.filter(isLedgerEntry).length,"posting"],
        [t("ملاحظات Guardian","Guardian findings"),findings(state).filter(item=>!period||item.entry.periodId===period).length,"guardian"]] as const).map(([label,count,view])=>
        <button key={view} className="trial-secondary" onClick={()=>navigate(view)}><span><b>{count}</b>{label}</span><ArrowLeft aria-hidden/></button>)}
    </section>
    <AdvancedFinanceSummary {...{state,t}} through={last?.endsAt??company.year+"-12-31"}/>
    {(mode==="guided"||next)&&<section className="trial-card v2-next"><header><div><h2>{t("تبدأ منين؟","Where do I start?")}</h2>
      <p>{next?localized(t,next[0]):t("الرحلة مكتملة. تابع نشاطك أو راجع التقارير.","The journey is complete. Review activity or explore the reports.")}</p></div>
      <button className="trial-secondary" onClick={()=>navigate(next?.[1]??"setup",next?.[2],incomplete===3?"cash-sale":incomplete===4?"expense":undefined)}>
        {t("افتح الخطوة","Open next step")}<ArrowLeft aria-hidden/></button></header>
      <progress max={completed.length} value={completed.filter(Boolean).length} aria-label={t("تقدم الإعداد","Setup progress")}/></section>}
    <div className="v3-dashboard-lower"><Trends {...{state,t,period}}/><ActivityLog {...{state,t,open}} limit={5}/></div>
  </>;
}

function Journals({state,entries,accounts,screen,opened,busy,t,apply,mode,save,select,navigate,openLedger,openCommercial,describe}:{
  state:Trial;entries:JournalEntry[];accounts:Account[];screen:View;opened?:JournalEntry;busy:boolean;t:Translate;apply:Apply;mode:ExperienceMode;
  save:(draft:DraftValues)=>void;select:(id:string)=>void;navigate:(view:View,report?:ReportView)=>void;openLedger:(id:string)=>void;describe:(lines:EditableLine[])=>void;
  openCommercial:(id:string)=>void;
}) {
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("");
  const [confirm,setConfirm]=useState("");
  const [create,setCreate]=useState(screen==="opening"||mode==="professional");
  const company=activeCompany(state)!;
  const docs=state.documents.filter(item=>item.organizationId===state.companyId);
  const isOpening=screen==="opening";
  const opening=entries.find(entry=>entry.source==="OPENING");
  const detail=opened??(isOpening?opening:undefined);
  const commercial=detail?.source==="COMMERCIAL";
  const annual=detail&&(isClosingTransfer(detail)||detail.lifecycle==="opening-carry");
  const commercialDocument=commercial?commercialBook(state)?.documents.find(item=>item.journalId===detail.id):undefined;
  const status=(key:string)=>statusNames[key]?localized(t,statusNames[key]):key;
  const selectable=entries.filter(entry=>(screen==="review"?["PENDING_APPROVAL","DRAFT"].includes(entry.status):screen==="posting"?["APPROVED","POSTED","REVERSED"].includes(entry.status):true)&&
    (!filter||entry.status===filter)&&(entry.reference+" "+entry.memo).toLowerCase().includes(search.trim().toLowerCase())).reverse();
  const editor={accounts,documents:docs,company,busy,t,state,explain:describe,save};
  const flow=[["DRAFT",t("مسودة","Draft")],["PENDING_APPROVAL",t("قيد المراجعة","In review")],["APPROVED",t("اعتماد تجريبي","Simulated approval")],["POSTED",t("ترحيل","Posted")]];
  const phase=flow.findIndex(([key])=>key===detail?.status);
  return <>
    {!isOpening&&<section className="trial-card"><header><div><h2>{localized(t,viewNames[screen])}</h2>
      <p>{screen==="review"?t("راجع الحسابات والمبالغ قبل الاعتماد التجريبي.","Check the accounts and amounts before simulated approval."):screen==="posting"
        ?t("رحّل القيود المعتمدة أو افتح قيدًا مرحّلًا لعكسه.","Post an approved journal or open a posted one to reverse it."):t("إدارة المسودات والقيود المرحّلة في دفتر الشركة.","Manage draft and posted journals in this company.")}</p></div>
      {screen==="journal"&&<div className="trial-actions"><button className="trial-secondary" onClick={()=>{select("");setCreate(true);}}>{t("قيد جديد","New entry")}</button>
        <button className="trial-text" onClick={()=>navigate("operations")}>{t("عملية مبسطة","Quick transaction")}</button></div>}</header>
      <div className="trial-fields"><label>{t("بحث بالمرجع أو البيان","Search by reference or memo")}<input value={search} onChange={event=>setSearch(event.target.value)}/></label>
        <label>{t("حالة القيد","Journal status")}<select value={filter} onChange={event=>setFilter(event.target.value)}><option value="">{t("كل الحالات","All statuses")}</option>
          {[...flow,["REVERSED",t("معكوس","Reversed")]].map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
      {selectable.length?<ul className="trial-list v2-journal-list">{selectable.map(entry=><li key={entry.id}>
        <button className="trial-text" aria-pressed={entry.id===detail?.id} onClick={()=>{select(entry.id);setConfirm("");}}>{entry.reference} · {entry.memo}</button>
        <small dir="ltr">{entry.date}</small><span className="v2-badge" data-state={entry.status}>{status(entry.status)}</span>
      </li>)}</ul>:<p className="trial-empty">{t("لا توجد قيود مطابقة في هذه القائمة.","There are no matching journals in this list.")}</p>}
    </section>}
    {detail?<section className="trial-card" data-entry="detail" key={detail.id}>
      <header><div><h2>{detail.reference} · {status(detail.status)}</h2><p>{detail.date} · {detail.memo}</p></div>
        {!isOpening&&<button className="trial-secondary" onClick={()=>{select("");setConfirm("");}}>{t("إغلاق التفاصيل","Close details")}</button>}</header>
      <ol className="v2-lifecycle">{flow.map(([key,label],index)=><li key={key} data-complete={index<=phase||detail.status==="REVERSED"}>{label}</li>)}</ol>
      <div className="trial-table" tabIndex={0}><table><thead><tr><th>{t("الحساب","Account")}</th><th>{t("مدين","Debit")}</th><th>{t("دائن","Credit")}</th><th>{t("التفاصيل","Details")}</th></tr></thead>
        <tbody>{detail.lines.map(line=><tr key={line.id}><td>{accountName(accounts.find(item=>item.id===line.accountId))}</td><td dir="ltr">{decimal(line.debitMinor)}</td><td dir="ltr">{decimal(line.creditMinor)}</td>
          <td><button className="trial-text" onClick={()=>openLedger(line.accountId)}>{t("الأستاذ","Ledger")}</button></td></tr>)}</tbody></table></div>
      {annual ? <p>{t("يُدار اعتماد القيد من مركز الإقفال السنوي.","Manage approval for this journal in Annual accounting close.")}</p> :
        <Impact {...{accounts,t,state}} lines={detail.lines.map(line=>({accountId:line.accountId,debit:decimal(line.debitMinor),credit:decimal(line.creditMinor)}))} posted={isLedgerEntry(detail)} date={detail.date}/>}
      <div className="trial-actions">
        {commercialDocument&&<button className="trial-secondary" onClick={()=>openCommercial(commercialDocument.id)}>{t("افتح المستند التجاري","Open commercial document")}</button>}
        {detail.reversalOfId&&<button className="trial-secondary" onClick={()=>select(detail.reversalOfId!)}>{t("القيد الأصلي","Original entry")}</button>}
        {detail.reversedById&&<button className="trial-secondary" onClick={()=>select(detail.reversedById!)}>{t("القيد العكسي","Reversal entry")}</button>}
        {detail.sourceDocumentId&&<button className="trial-secondary" onClick={()=>navigate("documents")}>{t("عرض مرفق العينة","Show sample attachment")}</button>}
        {!commercial&&!annual&&detail.status==="DRAFT"&&<button disabled={busy} onClick={()=>void apply(next=>transition(next,detail.id,"submit"))}>{t("إرسال للمراجعة","Submit for review")}</button>}
        {!commercial&&!annual&&detail.status==="PENDING_APPROVAL"&&<>
          <button disabled={busy} onClick={()=>void apply(next=>transition(next,detail.id,"approve"))}>{t("محاكاة الاعتماد","Simulate approval")}</button>
          <button className="trial-secondary" disabled={busy} onClick={()=>void apply(next=>transition(next,detail.id,"return"))}>{t("إرجاع لمسودة","Return to draft")}</button></>}
        {!commercial&&!annual&&detail.status==="APPROVED"&&confirm!==detail.id&&<button disabled={busy} onClick={()=>setConfirm(detail.id)}>{t("ترحيل القيد","Post entry")}</button>}
        {isLedgerEntry(detail)&&<><button className="trial-secondary" onClick={()=>openLedger(detail.lines[0].accountId)}>{t("عرض دفتر الأستاذ","View general ledger")}</button>
          <button className="trial-secondary" onClick={()=>navigate("reports","trial")}>{t("عرض ميزان المراجعة","View trial balance")}</button>
          <button className="trial-secondary" onClick={()=>navigate("reports","position")}>{t("عرض أثر العملية على القوائم","View statement impact")}</button></>}
      </div>
      {!commercial&&!annual&&detail.status==="APPROVED"&&confirm===detail.id&&<div className="v2-callout">
        <p>{t("ترحيل القيد يحدّث دفاتر الشركة وتقاريرها. راجع الأطراف والتاريخ قبل التأكيد.","Posting updates the company ledger and reports. Check both sides and the date before confirming.")}</p>
        <div className="trial-actions"><button disabled={busy} onClick={()=>void apply(next=>transition(next,detail.id,"post"),()=>setConfirm(""))}>{t("أكد الترحيل","Confirm posting")}</button>
        <button className="trial-secondary" onClick={()=>setConfirm("")}>{t("إلغاء","Cancel")}</button></div>
      </div>}
      {!commercial&&!detail.lifecycle&&detail.status==="DRAFT"&&detail.source!=="REVERSAL"&&<DraftEditor key={detail.id+":"+detail.revision} original={detail} opening={detail.source==="OPENING"} {...editor}/>}
      {!commercial&&!detail.lifecycle&&detail.status==="POSTED"&&detail.source!=="REVERSAL"&&!entries.some(entry=>entry.reversalOfId===detail.id)&&<details className="v2-glossary">
        <summary>{t("إنشاء قيد عكسي","Create reversal")}</summary>
        <form className="trial-fields" onSubmit={event=>onForm(event,form=>{
          let id="";void apply(next=>{id=draftReversal(next,detail.id,value(form,"date"),value(form,"reason")).id;},()=>select(id));
        })}><label>{t("تاريخ العكس","Reversal date")}<input name="date" type="date" required defaultValue={detail.date}/></label>
          <label>{t("سبب العكس","Reversal reason")}<input name="reason" maxLength={240} required/></label>
          <button className="trial-secondary" disabled={busy}>{t("مسودة قيد عكسي","Draft reversal")}</button></form>
      </details>}
    </section>:(isOpening||screen==="journal"&&create)&&<section className="trial-card">
      <h2>{isOpening?t("قيد افتتاحي","Opening entry"):t("قيد يومية جديد","New journal entry")}</h2>
      <p>{isOpening?t("أدخل الأرصدة الفعلية في أول يوم للشركة عن طريق حسابات المركز المالي.","Enter beginning balances through balance sheet accounts on the opening date."):t("الحفظ ينشئ مسودة. الاعتماد تجريبي والترحيل يحتاج تأكيدًا.","Saving creates a draft. Approval is simulated and posting requires confirmation.")}</p>
      {accounts.filter(item=>item.active&&item.postingAllowed).length<2&&<button className="trial-secondary" onClick={()=>navigate("accounts")}>{t("جهّز حسابين قابلين للترحيل","Set up two posting accounts")}</button>}
      <DraftEditor opening={isOpening} {...editor}/>
    </section>}
  </>;
}
