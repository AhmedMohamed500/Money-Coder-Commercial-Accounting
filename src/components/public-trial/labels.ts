export type Translate = (ar: string, en: string) => string;
export const localized = (t: Translate, [ar, en]: readonly [string, string]) => t(ar, en);
export const warning = "نسخة تجريبية — البيانات محفوظة على هذا الجهاز فقط. يُمنع إدخال بيانات أو مستندات مالية حقيقية.";
export const classNames = {
  ASSET: ["أصول", "Assets"], LIABILITY: ["التزامات", "Liabilities"], EQUITY: ["حقوق الملكية", "Equity"],
  REVENUE: ["إيرادات", "Revenue"], EXPENSE: ["مصروفات", "Expenses"],
} as const;
export const statusNames: Record<string, [string, string]> = {
  DRAFT: ["مسودة", "Draft"], PENDING_APPROVAL: ["قيد المراجعة", "In review"], APPROVED: ["معتمد تجريبيًا", "Approved in simulation"],
  POSTED: ["مرحّل", "Posted"], REVERSED: ["معكوس", "Reversed"], COMPANY_CREATED: ["أُنشئت الشركة", "Company created"],
  ACCOUNT_ADDED: ["أُضيف حساب", "Account added"], ACCOUNT_UPDATED: ["حُدّث حساب", "Account updated"],
  DRAFT_CREATED: ["حُفظت مسودة", "Draft saved"], DRAFT_UPDATED: ["عُدلت مسودة", "Draft updated"],
  PERIOD_CLOSED: ["أُقفلت فترة", "Period closed"], SAMPLE_ADDED: ["أُضيف مرفق عيّنة", "Sample added"],
  SAMPLE_REMOVED: ["أُزيل مرفق عيّنة", "Sample removed"], FINDING_ACKNOWLEDGED: ["رُوجعت ملاحظة", "Finding acknowledged"],
};
export const messages: Record<string, [string, string]> = {
  COMMERCIAL_SETUP: ["راجع إعداد الدفتر التجاري. يحتاج ٨ أكواد حسابات متاحة.", "Check commercial setup. Eight unused account codes are required."],
  COMMERCIAL_FIELDS: ["راجع تاريخ العملية والبنود والكمية والقيمة.", "Check the document dates, quantities and amounts."],
  COMMERCIAL_TARGET: ["اختر طرفًا أو فاتورة مرحّلة تخص الشركة، وراجع ترتيب التواريخ.", "Choose a party or posted invoice in this company and check the date order."],
  COMMERCIAL_REFERENCE: ["الاسم أو مرجع المستند مستخدم بالفعل.", "This party name or document reference is already in use."],
  COMMERCIAL_ALLOCATION: ["القيمة تتجاوز المتاح أو الرصيد اتغيّر. ارجع للمسودة وأنشئها بالقيمة الحالية.", "The amount exceeds the available balance or it changed. Return to draft and recreate with current amounts."],
  COMMERCIAL_MISMATCH: ["القيد لا يطابق المستند. راجع ملاحظات Guardian.", "The journal differs from its source document. Check Guardian."],
  COMMERCIAL_WORKFLOW: ["راجع هذه العملية من الدفتر التجاري.", "Review this entry in the commercial workspace."],
  COMPANY: ["اختر شركة أولًا.", "Choose a company first."], COMPANY_FIELDS: ["راجع الاسم والنشاط والسنة وتاريخ الافتتاح.", "Check the name, activity, year and opening date."],
  LIMIT: ["وصلت إلى حد التخزين للتجربة.", "The sandbox limit has been reached."],
  ACCOUNT: ["استخدم حسابات نشطة وقابلة للترحيل تخص الشركة.", "Use active posting accounts in this company."],
  ACCOUNT_FIELDS: ["راجع اسم الحساب وكوده ونوعه.", "Check the account name, code and class."],
  DUPLICATE_CODE: ["كود الحساب مستخدم بالفعل.", "The account code already exists."],
  PARENT: ["اختر مجموعة أم من نفس التصنيف. لا يمكن نقل مجموعة لها حسابات فرعية.", "Use a parent group of the same class. Groups with children cannot be moved."],
  POSTED_ACCOUNT: ["حساب مرتبط بقيد مرحّل. المتاح فقط تفعيله أو تعطيله.", "This account has posted entries. Only its active state can change."],
  AMOUNT: ["اكتب مبلغًا موجبًا بحد أقصى خانتين عشريتين.", "Enter a positive amount with no more than two decimal places."],
  LINE: ["كل سطر يحتاج مبلغًا في طرف واحد فقط.", "Enter an amount on exactly one side of each line."],
  BALANCE: ["القيد غير متوازن أو لا يحتوي على حسابين مختلفين.", "The entry is unbalanced or has fewer than two distinct accounts."],
  DATE: ["تاريخ القيد لا يمكن أن يسبق تاريخ افتتاح الشركة.", "The entry date cannot precede the opening date."],
  CLOSED: ["الفترة مقفلة أو لا تغطي تاريخ القيد.", "The period is closed or does not cover the entry date."],
  CLOSE_PENDING: ["الفترة مقفلة بالفعل أو فيها قيود بانتظار الاعتماد أو الترحيل.", "The period is already closed or has entries awaiting approval or posting."],
  ENTRY: ["القيد غير موجود في هذه الشركة.", "The entry is not in this company."],
  ENTRY_FIELDS: ["اكتب مرجعًا ووصفًا وأدخل سطرين على الأقل.", "Enter a reference, description and at least two lines."],
  REFERENCE: ["مرجع القيد مستخدم بالفعل.", "This journal reference already exists."],
  STATUS: ["حالة القيد لا تسمح بالإجراء، أو تم تنفيذه بالفعل.", "The status bars this action, or it has already been applied."],
  OPENING: ["استخدم قيد افتتاح واحد بتاريخ الافتتاح وعلى حسابات المركز المالي فقط.", "Use a single opening entry on the opening date with balance sheet accounts only."],
  REVERSAL: ["لا يمكن عكس هذا القيد أو التاريخ، أو يوجد عكس سابق.", "This entry or date cannot be reversed, or a reversal already exists."],
  DOCUMENT: ["المرفق غير متاح.", "The attachment is unavailable."],
  DOCUMENT_LINKED: ["لا يمكن حذف مرفق مرتبط بقيد.", "An attachment linked to an entry cannot be removed."],
  STORAGE: ["تخزين المتصفح غير متاح. لم يتم حفظ التغيير.", "Browser storage is unavailable. No change was saved."],
  STALE: ["البيانات اتغيّرت في تبويب تاني. راجع الحالة الجديدة وحاول مرة أخرى.", "Another tab changed the trial. Review the refreshed data and retry."],
};
