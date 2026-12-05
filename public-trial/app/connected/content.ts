import { Archive, BookOpen, Boxes, Building2, ChartNoAxesCombined, ClipboardCheck, FileSpreadsheet, FileText,
  PackageCheck, ShieldCheck, ShoppingCart, Store, Truck, UsersRound } from "lucide-react";

export const navigation = [
  ["الرئيسية", "#top"], ["عن النظام", "#about"], ["المزايا", "#advantages"], ["الوحدات", "#modules"],
  ["القطاعات", "#sectors"], ["التقارير المالية", "#reports"],
] as const;

export const modules = [
  { icon: ShoppingCart, id: "purchasing", title: "المشتريات", summary: "أوامر واستلام ومطابقة", image: "purchase", route: "/trial#trade",
    description: "ابدأ بالطلب ثم استقبل الكمية على دفعات وطابق فاتورة المورد مع ما استُلم. يظهر الفرق في مكانه الصحيح قبل الاعتماد.",
    points: ["طلب شراء وأمر معتمد", "استلام جزئي ومتابعة المتبقي", "مطابقة ثلاثية وفروق سعر المورد"] },
  { icon: FileText, id: "sales", title: "المبيعات", summary: "عروض وتسليم وفواتير", image: "sales", route: "/trial#trade",
    description: "اربط العرض والأمر بإذن التسليم والفاتورة، وراجع متى يُعترف بالإيراد والتكلفة ثم سجّل التحصيل.",
    points: ["عروض أسعار وأوامر بيع", "التسليم ومطابقة الفاتورة", "ذمم العملاء والتحصيل والمرتجعات"] },
  { icon: Boxes, id: "inventory", title: "المخزون والتكاليف", summary: "جرد وFIFO ومتوسط مرجّح", image: "inventory", route: "/trial#inventory",
    description: "تابع الكميات والتكلفة على مستوى الصنف والمستودع، وراجع مطابقة قيمة المخزون مع الأستاذ.",
    points: ["أصناف ومستودعات وتحويلات", "جرد فردي ومجمّع واستيراد نتائجه", "تقييم FIFO والمتوسط المرجّح"] },
  { icon: BookOpen, id: "accounting", title: "المحاسبة العامة", summary: "قيود وأستاذ وقوائم", image: "accounts", route: "/trial#report-ledger",
    description: "راجع دليل الحسابات ثم اعتمد القيود ورحّلها لتتحدّث الأرصدة في الأستاذ والميزان والقوائم.",
    points: ["دليل الحسابات والأرصدة الافتتاحية", "مراجعة وترحيل وعكس القيود", "دفتر الأستاذ والميزان والقوائم"] },
  { icon: FileSpreadsheet, id: "excel", title: "Excel Bridge", summary: "استيراد وتحقيق محلي", image: "excel", route: "/trial#bridge" },
  { icon: UsersRound, id: "office", title: "مكتب المحاسبة", summary: "دفاتر ومراجعات متعددة", image: "pilot-office", route: "/trial#review" },
  { icon: ShieldCheck, id: "guardian", title: "Guardian", summary: "ضوابط محاسبية وأدلة", image: "guardian", route: "/trial#guardian" },
] as const;

export const previews = [
  { id: "accounting", title: "المحاسبة العامة", image: "dashboard", route: "/trial#setup", text: "افتح دفتر شركة افتراضية وانطلق من لوحة المؤشرات ودليل الحسابات إلى القيود والقوائم." },
  { id: "sales", title: "المبيعات", image: "sales", route: "/trial#commercial", text: "معاينة فاتورة بيع تجريبية وأثرها على ذمم العميل والإيراد." },
  { id: "purchasing", title: "المشتريات", image: "purchase", route: "/trial#trade", text: "من طلب الشراء إلى الاستلام، ثم مطابقة الفاتورة ومراجعة فرق السعر." },
  { id: "inventory", title: "المخزون", image: "inventory", route: "/trial#inventory", text: "لوحة المخزون الفعلية تعرض الكمية والقيمة وتفتح الطريق إلى الجرد والتسوية." },
  { id: "excel", title: "Excel Bridge", image: "excel", route: "/trial#bridge", text: "نزّل قالبًا افتراضيًا، وطابق الأعمدة، وافحص البيانات قبل اعتماد الدفعة." },
  { id: "reports", title: "التقارير", image: "reports", route: "/trial#report-position", text: "راجع المركز المالي من نفس الدفتر، واعرض القيود أو صدّر التقرير من التجربة." },
  { id: "guardian", title: "Guardian", image: "guardian", route: "/trial#guardian", text: "الملاحظة توضّح سبب التحقق والدليل ومتى يحتاج القيد إلى مراجعة بشرية." },
] as const;

export const sectors = [
  { icon: Store, title: "الشركات التجارية", text: "المبيعات والمشتريات والمخزون في دفتر واحد.", image: "retail", path: "/trial#commercial" },
  { icon: Truck, title: "شركات التوزيع", text: "متابعة الاستلام والتسليم وأرصدة المستودعات.", image: "contracting", path: "/trial#trade" },
  { icon: Archive, title: "شركات الخدمات", text: "الإيرادات والمصروفات وكشوف حساب الأطراف.", image: "services", path: "/trial#commercial" },
  { icon: Building2, title: "الشركات الصغيرة والمتوسطة", text: "دفتر واضح يبدأ بإعداد بسيط ويصل للقوائم.", image: "restaurants", path: "/trial#setup" },
  { icon: UsersRound, title: "مكاتب المحاسبة", text: "التنقل بين دفاتر الشركات ومراجعة القيود.", image: "offices", path: "#office" },
] as const;

export const importSteps = [
  [FileSpreadsheet, "ملف Excel أو CSV"], [Archive, "ربط الأعمدة"], [ShieldCheck, "التحقق"], [ClipboardCheck, "المراجعة"], [BookOpen, "السجلات المحاسبية"],
] as const;

export const guardianSteps = [
  [PackageCheck, "المعاملة"], [BookOpen, "القيد"], [ChartNoAxesCombined, "التقرير"], [ShieldCheck, "الملاحظة الرقابية"], [UsersRound, "مراجعة بشرية"],
] as const;

export const faq = [
  ["هل التجربة تحتاج تسجيل دخول؟", "تفتح التجربة العامة مباشرةً في المتصفح. ابدأ بشركة عيّنة أو أنشئ دفترًا جديدًا لبيانات خيالية."],
  ["هل النظام مناسب للمحاسبين وأصحاب الشركات؟", "الوضع المبسط يشرح الخطوات وأثر العملية، والوضع الاحترافي يتيح الوصول المباشر للقيود والفترات والتقارير."],
  ["هل يمكن تجربة المخزون والتكاليف؟", "نعم. يمكنك تجربة المستودعات والجرد والفواتير، ومقارنة FIFO والمتوسط المرجّح على نفس سيناريو الشراء والبيع."],
  ["هل يمكن استيراد بيانات Excel؟", "يدعم Excel Bridge ملفات XLSX وCSV وفق القوالب المتاحة. جرّب القالب ببيانات افتراضية، وراجع التحقق قبل حفظ الدفعة."],
  ["أين يتم حفظ بيانات التجربة؟", "تبقى على المتصفح والجهاز الحاليين. لا مزامنة تلقائية أو نسخ احتياطي، ومسح بيانات المتصفح يزيل التجربة المحلية."],
  ["هل يمكن استخدام بيانات شركة حقيقية الآن؟", "الإصدار العام مخصص للبيانات الخيالية فقط. احتفظ بأي بيانات أو مستندات أو أرقام شخصية خارج التجربة."],
  ["هل يدعم النظام مكاتب المحاسبة؟", "يمكنك تبديل دفاتر افتراضية ومراجعة القيود في التجربة. التعيينات وتفويض الوصول وسير التصحيح موثّقة في Pilot خضع لاختبار محلي."],
] as const;
