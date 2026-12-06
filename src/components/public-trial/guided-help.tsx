"use client";

import { ArrowDownRight, ArrowUpRight, BookOpen, Check, CircleHelp, Compass } from "lucide-react";
import { accountLabels, canUseDate, projection, roleOf, roles, summaries, type Pair, type View } from "@/application/public-trial/guidance";
import { decimal, type EditableLine, type Trial } from "@/application/public-trial/ledger";
import type { ReportView } from "@/application/public-trial/reports";
import type { Account } from "@/domain/demo/types";
import { localized, type Translate } from "./labels";

type Notes = { title: Pair; why: Pair; how: Pair; effect: Pair; next: Pair };
const labels: Record<View, Notes> = {
  intelligence:{title:["التخطيط والإقفال", "Planning and close"],why:["راجع حركة الدفتر قبل اعتماد الفترة.","Review ledger activity before approving a close."],how:["اختر الفترة وافحص التسويات والأدلة.","Choose the period and inspect adjustments and evidence."],effect:["تقارير التخطيط تقرأ الدفتر. التسوية تدخل الأستاذ بعد الترحيل.","Planning reads the ledger. Adjustments affect it after posting."],next:["افتح قائمة الرقابة وعالج الموانع.","Open the controls and resolve blockers."]},
  office:{title:["مراجعة دفاتر الشركات","Company book review"],why:["تابع قيود الشركات الافتراضية من مكان واحد.","Review fictional company books from one place."],how:["اختر شركة وافتح قائمة مراجعتها.","Choose a company and open its review queue."],effect:["تجربة محلية لدور المراجع.","A local simulation of the reviewer role."],next:["افتح Guardian لفحص الأدلة.","Open Guardian to inspect the evidence."]},
  assets:{title:["الأصول والإهلاك","Assets and depreciation"],why:["وزّع تكلفة الأصل عبر مدة استخدامه.","Spread the depreciable amount over useful life."],how:["أثبت الأصل وحدد تاريخ إتاحته ثم احسب الشهر.","Register the asset, set its available date and calculate the month."],effect:["مدين مصروف الإهلاك ودائن مجمع الإهلاك.","Debit depreciation expense and credit accumulated depreciation."],next:["راجع المسودة واعتمدها قبل الترحيل.","Review and approve the draft before posting."]},
  centers:{title:["تحليل مراكز التكلفة","Cost center analysis"],why:["اعرف أين تحققت الإيرادات والمصروفات.","See where income and expenses originated."],how:["اختر بندًا مرحّلًا ووزع قيمته.","Choose a posted line and allocate its amount."],effect:["يبقى رصيد الأستاذ كما هو.","The ledger balance stays the same."],next:["راجع الجزء غير الموزع.","Review the unallocated amount."]},
  branches:{title:["مقارنة الفروع","Branch comparison"],why:["حلل نشاط فروع الشركة الواحدة.","Analyze activity across one company’s branches."],how:["اربط المستودعات والحسابات بالفروع.","Link warehouses and liquid accounts to branches."],effect:["التحويل الداخلي لا يخلق إيرادًا أو مصروفًا.","An internal transfer creates no revenue or expense."],next:["راجع العمليات غير المنسوبة.","Review unassigned activity."]},
  banking:{title:["تسوية البنك","Bank reconciliation"],why:["قارن كشف البنك بالدفتر وافصل فروق التوقيت.","Compare the bank statement and ledger and separate timing differences."],how:["راجع الكشف واختر المطابقات المناسبة.","Review the statement and choose matches."],effect:["الرسوم والإيداعات غير المسجلة قد تحتاج قيودًا.","Unrecorded charges and deposits may require journals."],next:["اعتمد التسوية بعد حسم الفرق.","Finalize after resolving the difference."]},
  "advanced-guardian":{title:["الرقابة المالية","Advanced financial controls"],why:["راجع مؤشرات الأصول والأبعاد والبنك.","Review asset, dimension and bank control findings."],how:["افتح النتيجة واقرأ الدليل.","Open a finding and read its evidence."],effect:["الرقابة لا تولّد قيدًا آليًا.","Controls do not post journals."],next:["عيّن مراجعًا ووثّق نتيجة المراجعة.","Assign a reviewer and record the outcome."]},
  bridge:{title:["استيراد بيانات التدريب","Import training data"],why:["تحقق من أرصدة البداية والمراجع قبل إدخالها.","Check opening amounts and references before entering them."],how:["نزّل القالب واربط الأعمدة وراجع نتيجة التحقق.","Download the template, map columns and review the validation."],effect:["الأرصدة المالية تظهر كمسودات إلى أن تترحل.","Financial balances appear as drafts until posting."],next:["افتح دفتر الشركة لمراجعة المسودات.","Open the company book to review the drafts."]},
  inventory:{ title:["من المخزون إلى الأستاذ","From stock to the ledger"], why:["تعرف التكلفة الفعلية والربح عند البيع.","Measure product cost and margin when you sell."], how:["اضبط طريقة التقييم وأضف صنفًا ومستودعًا ثم جهز حركة.","Choose the valuation method, add an item and warehouse, and prepare a movement."], effect:["تتغير الكمية والقيمة عند الترحيل، وتظهر القيود المرتبطة في الأستاذ.","Posting updates quantity and value and connects the accounting effects to the ledger."], next:["قارن التقييم بالحساب الرقابي من تقارير المخزون.","Reconcile the valuation to the control account in inventory reports."] },
  commercial:{ title:["من الفاتورة إلى الرصيد","From invoice to balance"], why:["يربط الدفتر التجاري الفواتير والتحصيل والسداد بالأستاذ العام.","The commercial subledger connects invoices and settlements to the general ledger."], how:["أنشئ عميلًا أو موردًا، ثم احفظ مستندًا وراجع قيده قبل الترحيل.","Add a customer or supplier, then save a document and review its journal before posting."], effect:["المستند المرحّل يظهر في كشف الطرف والأعمار والقوائم.","A posted document updates statements, aging and financial reports."], next:["اختَر تاريخ التقرير وطابق صافي الرصيد مع الحساب الرقابي.","Choose a reporting date and reconcile the open total to the control account."] },
  dashboard:{ title:["اقرأ وضع شركتك","Read your financial position"], why:["الأرقام بتستند للقيود المرحّلة في الفترة المختارة.","These figures come from posted entries in the selected period."], how:["راجع الأرصدة أو افتح الإجراء المقترح لإكمال إعداد شركتك.","Review balances or follow the next recommended setup action."], effect:["المسودات تظل خارج التقارير حتى الترحيل.","Drafts stay out of financial reports until posted."], next:["افتح دليل الحسابات أو سجّل أول عملية.","Open your chart or record a transaction."] },
  setup:{ title:["جهّز الشركة خطوة بخطوة","Set up your company step by step"], why:["الدليل والأرصدة الافتتاحية يحددوا نقطة انطلاق التقارير.","The chart and opening balances establish the starting point for reports."], how:["افتح أول خطوة غير مكتملة. الحالة تتغير بعد تنفيذها.","Open the first unfinished step. Progress follows your actual actions."], effect:["ترحيل قيد الافتتاح يضيف الأرصدة الفعلية للأستاذ.","Posting the opening entry brings starting balances into the ledger."], next:["سجّل إيرادًا ومصروفًا ثم راجع التقارير.","Record revenue and an expense, then inspect your reports."] },
  companies:{ title:["اختار دفتر الشركة","Choose a company book"], why:["كل شركة ليها حساباتها وفتراتها وقيودها داخل نفس المتصفح.","Each company has its own local accounts, periods and entries."], how:["اختار شركة من القائمة أو ابدأ المعالج لإضافة واحدة.","Select a company or open the setup wizard to add one."], effect:["تغيير الشركة يغيّر السجلات المعروضة.","Switching companies changes which records you see."], next:["افتح رحلة إعداد الشركة المختارة.","Open the selected company’s setup journey."] },
  settings:{ title:["راجع بيانات الشركة","Review company settings"], why:["اسم الشركة والنشاط يوضحوا مصدر التقارير.","The company name and activity identify your reports."], how:["حدّث الاسم أو النشاط من النموذج وحفظ التغييرات.","Update the name or activity in the form and save."], effect:["الاسم والنشاط وصفيان. تاريخ البداية مربوط بالفترات الحالية.","Name and activity are descriptive. The opening date belongs to the existing periods."], next:["افتح دليل الحسابات أو اختر شركة أخرى.","Open the chart or select another company."] },
  accounts:{ title:["صنّف الحساب حسب وظيفته","Classify each account by its purpose"], why:["التصنيف بيحدد مكان الحساب في القوائم.","The class determines where an account appears in statements."], how:["اختار أصولًا للخزنة والبنك، والتزامات للمبالغ المستحقة للغير. استخدم المجموعة لتنظيم الحسابات الفرعية.","Use Assets for cash and bank, and Liabilities for amounts owed. Use groups to organize subaccounts."], effect:["القيود تستخدم الحسابات النشطة القابلة للترحيل فقط.","Journals can use active posting accounts."], next:["بعد تجهيز الدليل، افتح الأرصدة الافتتاحية.","Once the chart is ready, enter opening balances."] },
  periods:{ title:["اختار الفترة المالية","Manage your financial periods"], why:["ربط كل قيد بفترة يسهل المقارنة والمراجعة.","Period boundaries make review and comparison possible."], how:["راجع القيود المعلقة قبل إقفال الشهر.","Review pending journals before closing a month."], effect:["الفترة المقفلة تمنع القيود والترحيلات الجديدة بداخلها.","A closed period blocks new entries and postings in that period."], next:["افتح تقارير الفترة أو تابع التسجيل في فترة مفتوحة.","View the period report or continue in an open period."] },
  opening:{ title:["سجّل الأرصدة الافتتاحية","Enter opening balances"], why:["دي الأرصدة الموجودة يوم ما بدأت تستخدم الدفتر.","These are the balances you already held on your opening date."], how:["استخدم حسابات المركز المالي بتاريخ الافتتاح. مثال: خزنة مدينة ورأس مال دائن.","Use balance sheet accounts on the opening date. Example: debit cash and credit capital."], effect:["الترحيل يثبت البداية في الأستاذ وميزان المراجعة والمركز المالي.","Posting updates the ledger, trial balance and financial position."], next:["وازن القيد، وراجعه، واعتمده تجريبيًا، ثم رحّله.","Balance, review, simulate approval, and post."] },
  operations:{ title:["حوّل العملية إلى قيد","Turn an event into a journal"], why:["العملية بتوضح اللي حصل، والقيد يوضح الحسابات المتأثرة.","The transaction describes the event. The journal identifies the affected accounts."], how:["اختار نوع العملية، المبلغ والحسابات. راجع الأطراف قبل الحفظ.","Choose a transaction, amount and accounts. Inspect the journal before saving."], effect:["المعاينة تتوقع أثر القيد على الحسابات والقوائم.","The preview estimates the effect on accounts and statements."], next:["أكد المسودة، ثم افتح القيد وأرسله للمراجعة.","Confirm the draft, then submit the entry for review."] },
  journal:{ title:["اكتب وراجع القيد","Write and review the journal"], why:["اليومية بتربط كل حركة بمرجع وتاريخ وبيان.","The journal ties each movement to a reference, date and description."], how:["ضع مبلغًا في طرف واحد لكل سطر، ووازن الإجماليين.","Enter an amount on one side of each line and balance the totals."], effect:["الحفظ يسجّل مسودة. الترحيل هو اللي يغير الأرصدة.","Saving creates a draft. Posting changes balances."], next:["أرسل المسودة للمراجعة لما تبقى جاهزة.","Submit the draft once it is ready."] },
  review:{ title:["راجع أطراف القيد","Review both sides of the entry"], why:["القيد المتوازن ممكن يظل فيه تصنيف أو تاريخ غير مناسب.","A balanced journal can still have an incorrect account or date."], how:["افتح القيد من قائمة المراجعة وتحقق من الحسابات والوصف والمبالغ.","Open the review queue and verify accounts, description and amounts."], effect:["الاعتماد هنا محاكاة لسير العمل.","Approval simulates the workflow."], next:["افتح شاشة الترحيل بعد الاعتماد.","Open the posting queue after approval."] },
  posting:{ title:["رحّل القيد المعتمد","Post an approved entry"], why:["الترحيل يثبت الحركة اللي هتظهر في القوائم.","Posting commits the movement to the financial statements."], how:["راجع معاينة الأثر، ثم أكد الترحيل.","Review the projected impact, then confirm posting."], effect:["تتحدث التقارير مباشرة. التصحيح بعد الترحيل يتم بقيد عكسي.","Reports update immediately. Correct posted entries by reversal."], next:["افتح الأستاذ أو قائمة الدخل للتحقق من النتيجة.","Open the ledger or income statement to verify the result."] },
  reports:{ title:["راجع القوائم المنشورة محليًا","Read your local financial reports"], why:["التقارير تجمع أثر القيود اللي تم ترحيلها.","Reports summarize posted entries."], how:["اختار الفترة والحساب عند توفره، ثم افتح سطر التقرير لتتبّع مصدره.","Choose a period and account when available, then drill into a line."], effect:["تغيير الفلاتر يغيّر العرض فقط.","Filters change the view."], next:["صدّر التقرير أو افتح القيد الأصلي عند المراجعة.","Export the report or inspect the original journal."] },
  documents:{ title:["اربط مستند عينة بالقيد","Link a sample to the entry"], why:["المرجع يساعدك تربط القيد بمستنده.","Evidence helps you trace the entry back to its source."], how:["أضف فاتورة أو إيصال من العينات المضمّنة، ثم اختاره من القيد.","Add a bundled invoice or receipt, then select it from the draft."], effect:["ربط المستند لا يغير المبالغ.","An attachment does not change amounts."], next:["افتح القيد وتأكد من ظهور المرفق.","Open the entry and verify the attachment."] },
  guardian:{ title:["افحص القيود بالقواعد المحلية","Review local validation findings"], why:["القواعد تساعدك تشوف الفروق والحسابات غير المتاحة والفترات المقفلة.","Rules expose imbalance, unavailable accounts and closed periods."], how:["افتح مصدر الملاحظة. راجعها وعدّل المسودة عند الحاجة.","Open the finding, acknowledge it and correct the draft when needed."], effect:["المراجعة تسجل متابعة محلية. الملاحظة تتغير بعد إصلاح سببها.","Acknowledgement records a review. Correcting the cause changes the finding."], next:["ارجع للقيد وأعد المراجعة بعد التصحيح.","Return to the journal and review it after correction."] },
  activity:{ title:["تتبّع العمل المحاسبي","Trace the accounting activity"], why:["السجل يوضح تسلسل الحفظ والمراجعة والترحيل.","The timeline shows the order of saves, reviews and postings."], how:["افتح القيد المرتبط بالحدث لعرض تفاصيله الحالية.","Open the entry associated with an event to see its current details."], effect:["سجل النشاط وصفي ولا يغيّر الأرصدة.","Activity is descriptive and does not change balances."], next:["راجع أحدث قيد أو ارجع للوحة التحكم.","Inspect the latest entry or return to the dashboard."] },
};
const reportNotes: Record<ReportView, Pair> = {
  dashboard:["المؤشرات تلخّص نتيجة النشاط والأصول والالتزامات وحقوق الملكية.","KPIs summarize performance, assets, liabilities and equity."],
  journal:["اليومية تعرض أطراف القيود المرحّلة بالتاريخ والمرجع.","The journal shows posted lines by date and reference."],
  ledger:["الأستاذ يحسب الرصيد بعد كل حركة. الإشارة الموجبة رصيد مدين والسالبة رصيد دائن.","The ledger updates after each movement. Positive balances are debit and negative balances are credit."],
  trial:["ميزان المراجعة يطابق إجمالي المدين والدائن. التوازن وحده ما يثبتش صحة كل قيد.","The trial balance matches total debit and credit. Equality alone does not establish that every entry is correct."],
  income:["قائمة الدخل تخص الفترة المختارة، وتطرح المصروفات من الإيرادات.","The income statement subtracts the selected period’s expenses from its revenue."],
  position:["المركز المالي يعرض أرصدة الأصول والالتزامات وحقوق الملكية لحد نهاية الفترة.","Financial position shows assets, liabilities and equity through the end of the period."],
};

export function Guide({ view, report, detail, status, t }: { view: View; report: ReportView; detail?: string; status?: string; t: Translate }) {
  const note = labels[view];
  return <div className="v2-guide-body">
    <div className="v2-guide-title"><Compass aria-hidden /><h2>{localized(t,note.title)}</h2></div>
    {view === "reports" && <p className="v2-callout">{localized(t,reportNotes[report])}</p>}
    {detail && <p className="v2-callout" aria-live="polite">{detail}</p>}
    {status && <p className="v2-guide-status">{t("حالة القيد", "Journal status")} · {status}</p>}
    <dl>{([[["لماذا؟","Why?"],note.why],[["إزاي؟","How?"],note.how],[["الأثر المحاسبي","Accounting impact"],note.effect],[["الخطوة التالية","Next step"],note.next]] as [Pair,Pair][]).map(([label,content]) =>
      <div key={label[1]}><dt>{localized(t,label)}</dt><dd>{localized(t,content)}</dd></div>)}</dl>
  </div>;
}

export function Glossary({ t }: { t: Translate }) {
  const other: [Pair,Pair][] = [
    [["مدين","Debit"],["الطرف المدين يزيد عادةً الأصول والمصروفات.","A debit generally increases assets and expenses."]],
    [["دائن","Credit"],["الطرف الدائن يزيد عادةً الالتزامات وحقوق الملكية والإيرادات.","A credit generally increases liabilities, equity and revenue."]],
    [["الترحيل","Posting"],["تثبيت قيد معتمد ليظهر أثره في التقارير.","Committing an approved entry so its effects appear in reports."]],
    [["القيد العكسي","Reversal"],["قيد جديد بأطراف معاكسة للقيد الأصلي.","A new journal that reverses the original journal’s sides."]],
    [["الفترة المالية","Financial period"],["نطاق زمني لتجميع ومراجعة الحركات.","A date range for grouping and reviewing transactions."]],
  ];
  return <details className="v2-glossary"><summary><CircleHelp aria-hidden />{t("دليل المصطلحات","Accounting glossary")}</summary>
    <dl>{[...Object.entries(accountLabels).map(([key,label]) => [label,summaries[key as keyof typeof summaries]] as [Pair,Pair]),...other].map(([label,copy]) =>
      <div key={label[1]}><dt>{localized(t,label)}</dt><dd>{localized(t,copy)}</dd></div>)}</dl>
  </details>;
}

export function TermHint({label,children}:{label:string;children:string}) {
  return <details className="v3-term"><summary aria-label={label}><CircleHelp aria-hidden/></summary><span>{children}</span></details>;
}

export function Impact({ accounts, lines, t, posted = false, state, date }: {
  accounts: Account[]; lines: EditableLine[]; t: Translate; posted?: boolean; state?: Trial; date?: string;
}) {
  const model = projection(accounts, lines);
  const covered = posted || !date || !state || canUseDate(state, date);
  const signed = (amount: number) => (amount > 0 ? "+" : "") + decimal(amount);
  const totals = Object.entries(model.totals).filter(([, amount]) => amount !== 0)
    .map(([key, amount]) => [localized(t,accountLabels[key as keyof typeof accountLabels]), amount] as const);
  return <div className="v2-impact" data-impact={model.valid && covered ? "valid" : "invalid"}>
    <header><h3>{posted ? t("أثر القيد المرحّل","Posted impact") : t("الأثر المتوقع بعد الترحيل","Projected posting impact")}</h3><BookOpen aria-hidden /></header>
    <div className="v2-totals"><span>{t("إجمالي المدين","Total debit")} <b dir="ltr">{decimal(model.debit)}</b></span><span>{t("إجمالي الدائن","Total credit")} <b dir="ltr">{decimal(model.credit)}</b></span></div>
    {model.difference !== 0 ? <p className="v2-validation" aria-live="polite">{t("القيد غير متوازن. راجع المبالغ قبل الترحيل. الفرق (ج.م.)","The entry is unbalanced. Check the amounts before posting. Difference (EGP)")} <strong dir="ltr">{decimal(Math.abs(model.difference))}</strong></p>
      : !covered ? <p className="v2-validation">{t("اختار تاريخًا في فترة مفتوحة بعد بداية الشركة.","Choose a date in an open period on or after the company opening date.")}</p>
      : !model.valid ? <p>{t("أدخل مبالغ صحيحة على طرف واحد لكل سطر، واختار حسابين مختلفين على الأقل.","Enter a valid amount on one side of each line and use at least two distinct accounts.")}</p>
      : <><p className="v2-balanced"><Check aria-hidden />{t("القيد متوازن","The journal balances")} · EGP</p>
        <dl>{model.changes.map(({account,delta}) => {
          const role = roleOf(account);
          return <div key={account.id}><dt>{account.name}{role && <small>{localized(t,roles[role])}</small>}</dt>
            <dd dir="ltr">{delta < 0 ? <ArrowDownRight aria-hidden /> : delta > 0 && <ArrowUpRight aria-hidden />}{signed(delta)}</dd></div>;
        })}</dl>
        <dl className="v2-impact-summary">{[...totals,[t("صافي الربح أو الخسارة","Net profit or loss"),model.profit] as const].map(([name,amount]) =>
          <div key={name}><dt>{name}</dt><dd dir="ltr">{signed(amount)}</dd></div>)}</dl>
      </>}
  </div>;
}
