import { expectedSide, roleClass, roleOf, roles, type AccountRole, type Activity, type Pair } from "./guidance";
import { createCompany, parseAmount, saveAccount, TrialError, type EditableLine, type Trial } from "./ledger";
import type { Account } from "@/domain/demo/types";

export const categories = {
  selling: ["المبيعات والتحصيل", "Sales and receipts"],
  spending: ["المشتريات والمصروفات", "Purchases and expenses"],
  treasury: ["النقدية والبنوك", "Cash and banking"],
  funding: ["الأصول والتمويل", "Assets and financing"],
  adjustments: ["التسويات المحاسبية", "Accounting adjustments"],
} as const;
export type Category = keyof typeof categories;
type Operation = { id: string; category: Category; label: Pair; debit: readonly AccountRole[]; credit: readonly AccountRole[]; reason: Pair };
const liquid = ["cash", "bank"] as const;
const operatingCosts = ["expense", "rent", "salaries", "utilities"] as const;
export const operations: Operation[] = [
  { id:"cash-sale", category:"selling", label:["بيع نقدي","Cash sale"], debit:["cash"], credit:["revenue"], reason:["الخزنة زادت لأن العميل دفع فورًا. الإيراد زاد لأنك أتممت البيع.","Cash increases because payment is immediate. Revenue increases because the sale is earned."] },
  { id:"bank-sale", category:"selling", label:["بيع عن طريق البنك","Bank sale"], debit:["bank"], credit:["revenue"], reason:["المبلغ دخل البنك وأصبح البيع إيرادًا.","The funds arrive in the bank and the sale is earned."] },
  { id:"credit-sale", category:"selling", label:["بيع آجل","Credit sale"], debit:["receivable"], credit:["revenue"], reason:["أثبت المبلغ المستحق على العميل والإيراد في تاريخ البيع.","Recognize both the receivable and earned revenue on the sale date."] },
  { id:"receipt", category:"selling", label:["تحصيل من عميل","Customer receipt"], debit:liquid, credit:["receivable"], reason:["النقدية تزيد، والمبلغ المستحق على العميل يقل. البيع اتسجّل قبل التحصيل.","Available funds increase and the receivable decreases. Revenue was recorded on the original sale."] },
  { id:"cash-purchase", category:"spending", label:["شراء مستلزمات مستهلكة نقدًا","Cash purchase of consumed supplies"], debit:["expense"], credit:["cash"], reason:["المستلزمات استُهلكت في التشغيل. سجّل تكلفتها مصروفًا وخفّض الخزنة.","Recognize consumed supplies as an operating cost and reduce cash."] },
  { id:"credit-purchase", category:"spending", label:["شراء مستلزمات مستهلكة آجلًا","Credit purchase of consumed supplies"], debit:["expense"], credit:["payable"], reason:["سجّل تكلفة المستلزمات المستهلكة والتزام الدفع للمورد.","Recognize consumed supplies as an expense and the amount due to the supplier."] },
  { id:"expense", category:"spending", label:["مصروف إداري مدفوع","Paid administration expense"], debit:["expense"], credit:liquid, reason:["تكلفة التشغيل تزيد والحساب الذي تم الدفع منه يقل.","Operating costs increase and the payment account decreases."] },
  { id:"rent", category:"spending", label:["إيجار الفترة","Rent expense"], debit:["rent"], credit:liquid, reason:["سجّل إيجار الفترة الذي تم دفعه. الدفعة المستقبلية تعالج كمصروف مقدّم.","Recognize paid rent for this period. Future-period rent belongs in a prepaid asset."] },
  { id:"salaries", category:"spending", label:["رواتب مدفوعة","Paid salaries"], debit:["salaries"], credit:liquid, reason:["سجّل تكلفة رواتب الفترة المدفوعة كمبلغ إجمالي معتمد.","Recognize paid salaries as an approved total for the period."] },
  { id:"utilities", category:"spending", label:["مرافق مدفوعة","Paid utilities"], debit:["utilities"], credit:liquid, reason:["المرافق تكلفة تشغيل تقلل سيولة الحساب المدفوع منه.","Utilities are an operating cost paid from the funding account."] },
  { id:"supplier", category:"spending", label:["سداد مورد","Supplier payment"], debit:["payable"], credit:liquid, reason:["التزام المورد يقل مع انخفاض النقدية. المصروف سُجّل عند الشراء.","Reduce the existing payable and the payment account. The expense was recorded on purchase."] },
  { id:"deposit", category:"treasury", label:["إيداع نقدي في البنك","Deposit cash into bank"], debit:["bank"], credit:["cash"], reason:["حوّل الرصيد من الخزنة للبنك. إجمالي الأصول والنتيجة لا يتغيران.","Move funds from cash to bank. Total assets and profit stay the same."] },
  { id:"withdraw", category:"treasury", label:["سحب من البنك للخزنة","Withdraw from bank into cash"], debit:["cash"], credit:["bank"], reason:["الخزنة تزيد والبنك يقل بالمبلغ نفسه.","Cash increases by the amount removed from the bank."] },
  { id:"transfer", category:"treasury", label:["تحويل بين حسابين بنكيين","Bank-to-bank transfer"], debit:["bank"], credit:["bank"], reason:["مدين للبنك المستلم ودائن للبنك المرسل. اختر حسابين مختلفين.","Debit the receiving bank and credit the sending bank. Use two distinct accounts."] },
  { id:"cash", category:"treasury", label:["دفع مصروف من الخزنة","Cash expense payment"], debit:operatingCosts, credit:["cash"], reason:["سجّل المصروف المباشر الذي دفعته من الخزنة.","Recognize the direct expense paid out of cash."] },
  { id:"bank", category:"treasury", label:["دفع مصروف من البنك","Bank expense payment"], debit:operatingCosts, credit:["bank"], reason:["سجّل المصروف المباشر الذي دفعته من البنك.","Recognize the direct expense paid from the bank."] },
  { id:"capital", category:"funding", label:["مساهمة في رأس المال","Capital contribution"], debit:liquid, credit:["capital"], reason:["المساهمة تزيد الأصول وحقوق الملكية من غير إثبات إيراد.","A contribution increases assets and equity without recording revenue."] },
  { id:"fixed", category:"funding", label:["شراء أصل ثابت مدفوع","Paid fixed asset purchase"], debit:["fixed"], credit:liquid, reason:["حوّل المبلغ من النقدية إلى أصل ثابت. اختر تكلفة اقتناء سبق تحديدها.","Move the approved acquisition cost from available funds into a fixed asset."] },
  { id:"loan", category:"funding", label:["استلام أصل قرض","Loan receipt"], debit:liquid, credit:["loan"], reason:["القرض يزيد النقدية والالتزامات بالمبلغ المستلم.","The proceeds increase available funds and the outstanding loan liability."] },
  { id:"principal", category:"funding", label:["سداد أصل قرض","Loan principal repayment"], debit:["loan"], credit:liquid, reason:["سجّل أصل الدين المسدَّد فقط. قيمة الفائدة خارج العملية.","Reduce the loan balance by principal paid. Interest is outside this transaction."] },
  { id:"accrual", category:"adjustments", label:["إثبات مصروف مستحق","Accrued expense"], debit:operatingCosts, credit:["accrued"], reason:["سجّل تكلفة الفترة الآن والتزام الدفع لاحقًا.","Recognize the current-period expense and the liability to be paid later."] },
  { id:"prepaid", category:"adjustments", label:["تسوية مصروف مقدّم","Prepaid expense adjustment"], debit:operatingCosts, credit:["prepaid"], reason:["انقل للنتيجة الجزء المستهلَك من الرصيد المقدّم.","Expense the portion used from a previously recognized prepaid asset."] },
  { id:"depreciation", category:"adjustments", label:["إثبات الإهلاك","Depreciation entry"], debit:["depreciation"], credit:["accumulated"], reason:["أدخل مبلغ الإهلاك المحسوب. المصروف يزيد ومجمع الإهلاك يخفض صافي الأصول.","Enter the calculated depreciation amount. Expense increases and accumulated depreciation reduces net assets."] },
];

export function eligibleFor(accounts: Account[], accepted: readonly AccountRole[]) {
  return accounts.filter(account => {
    const role = roleOf(account);
    return role && account.active && account.postingAllowed && accepted.includes(role) &&
      roleClass[role] === account.type && expectedSide(role) === account.normalBalance;
  });
}

export function mappedLines(operation: Operation, accounts: Account[], debit: string, credit: string, amount: string): EditableLine[] {
  if (!parseAmount(amount)) throw new TrialError("AMOUNT");
  if (debit === credit || !eligibleFor(accounts, operation.debit).some(account => account.id === debit) ||
    !eligibleFor(accounts, operation.credit).some(account => account.id === credit)) throw new TrialError("ACCOUNT");
  return [{ accountId: debit, debit: amount, credit: "" }, { accountId: credit, debit: "", credit: amount }];
}

const extensions: [string, AccountRole][] = [
  ["111","bank"],["150","fixed"],["155","accumulated"],["160","prepaid"],["210","accrued"],["220","loan"],
  ["510","rent"],["520","salaries"],["530","utilities"],["540","depreciation"],
];
export function createGuidedCompany(state: Trial, input: Parameters<typeof createCompany>[1], activity: Activity) {
  createCompany(state, input);
  if (!input.preset || input.quick) return;
  for (const [code, role] of extensions) {
    const name = code === "111" ? "حساب بنكي ثانٍ / Second bank account" : roles[role].join(" / ");
    saveAccount(state, { code, name, type: roleClass[role], normalBalance: expectedSide(role), postable: true, active: true, trialRole: role });
  }
  if (activity === "services" || activity === "office") {
    saveAccount(state, { code:"410", name:"إيراد الخدمات / Service revenue", type:"REVENUE", normalBalance:"CREDIT", postable:true, active:true, trialRole:"revenue" });
  }
}
