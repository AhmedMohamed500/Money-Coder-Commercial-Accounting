# Money Coder Premium Orange Enterprise V3 — تقرير الإصدار

حالة الإصدار **GO**. [صفحة V3 العامة](https://money-coder-public-trial-v3.vercel.app/) · [مساحة المحاسبة](https://money-coder-public-trial-v3.vercel.app/trial) · [صفحة V2 العامة](https://money-coder-public-trial-v2.vercel.app/).

## تحديث وضوح الصفحة الرئيسية

- خُفف وزن العنوان العربي، واستُخدم تباعد الحروف الطبيعي، وأضيف فصل رأسي بين السطرين. قياس Chromium عند عرض 1481 بكسل وتكبير 125% أعطى فجوة 14.7 بكسل بين حدود النص.
- واجهتا اللابتوب والموبايل تُعرضان كعناصر HTML مستقيمة، بأرقام أكبر وألوان أعلى تباينًا. تأثيرات الظلال مقتصرة على الإطار.
- استُبدلت خلفية المكتب بصورة أعلى وضوحًا بدقة 1942×809، ورُفعت صور القطاعات إلى 840×450. الملف المستخدم هو `public/landing/orange-enterprise-office-clear.webp`.
- معاينة التقارير ذات العمودين على الموبايل تعرض المبلغ كاملًا وتسمح لأسماء الحسابات الطويلة بالالتفاف. ظل التمرير متاحًا في التقارير الأوسع.
- لقطتا المقارنة في `test-artifacts/public-trial/clarity`. اختبار الوضوح جزء من فحص الحزمة المبنية.
- التحديث منشور على [نفس رابط V3 العام](https://money-coder-public-trial-v3.vercel.app/) من commit ‏`5f97dd614081562a62172034548d418bf461a5a8`، ومعرّف النشر `dpl_DDUFGmrzb4E7Mk9cjsSshHCq7w8b`. [تفاصيل نشر التصحيح](https://vercel.com/ahmed-mohameds-projects-c51bc2cc/money-coder-public-trial-v3/DDUFGmrzb4E7Mk9cjsSshHCq7w8b)
- فُحص الرابط العام عند تكبير 125%، وتأكدت الصورة الجديدة وفصل العنوان واستقامة واجهتَي الأجهزة. على عرض 390 بكسل، عرض جدول المعاينة المتاح ومحتواه 305 بكسل، والمبالغ ظاهرة كاملة. رابط بدء التجربة يفتح مساحة العمل من غير تسجيل دخول.

<details>
<summary>طلب توليد الخلفية المحدثة باستخدام ImageGen</summary>

> Create a crisp photorealistic ultra-wide 2.4:1 website background for an already-designed orange and charcoal accounting platform. Only show a sophisticated light office room and a pale warm gray matte desk surface across the bottom 17%, ready for HTML laptop and phone mockups to sit on it. Soft neutral daylight. The center and right 62% are a seamless very light warm-gray painted wall, clean and still enough for dark Arabic headline overlaid in code. The far left has a modest modern desk lamp and a small architectural plant, both in focus with sharp edges and finely resolved texture. Deep depth of field, editorial architectural photography with a stopped-down lens, clear fine details, even exposure, no bokeh, no smudging, no lens haze, no heavy black objects, no high-contrast detail in the headline area. Empty desk above the tabletop edge in the center-left, leave devices to frontend code. No text, no logos, no screen, no devices, no people.

</details>

## بيانات النشر

- الفرع `codex/premium-orange-enterprise-v3`، ونسخة التطبيق `6cc44457697d966e4c180b5bf7552e5a52c777c4`. الإصدار مبني على آخر وثائق V2 ‏`c4e1b512e81a05df5f14458edf063aa95dbef664`.
- نُشرت الحزمة مسبقة البناء بعد تحقق SHA-256 لكل الملفات الـ41. المشروع مستقل على خطة Hobby، بمعرّف `prj_O9VRc83z1JSEoBC8v76ea8msgYqa`، ومعرّف النشر `dpl_5t621NYzTpmQdazqzpJgtFrpc6kS`. [تفاصيل النشر](https://vercel.com/ahmed-mohameds-projects-c51bc2cc/money-coder-public-trial-v3/5t621NYzTpmQdazqzpJgtFrpc6kS)
- الاختبار العام فتح الصفحة ومساحة العمل بحالة HTTP 200 من غير تسجيل دخول. مسارات الديمو القديم والمصادقة وملف البيئة أعادت HTTP 404.
- على عرض 390 بكسل، فتحت قائمة الدخل بصافي ربح 566,200.00 جنيه من نفس العينة المعروضة في الصفحة. بعد ترحيل بيع افتراضي بقيمة 75.25 جنيه وإعادة التحميل، تطابقت الأصول وحقوق الملكية عند 746,275.25 جنيه. سجل الفحص 36 طلبًا إلى نفس الأصل، وصفر طلبات خارجية أو محملة بمدخلات محاسبية، وصفر أخطاء JavaScript.
- نطاق V3 منفصل، وبيانات التجربة المحلية موزعة حسب نطاق الموقع. ظل رابط V2 يقدم النسخة المنشورة الخاصة به.

## التصميم قبل وبعد

| الجزء | V2 | V3 |
| --- | --- | --- |
| الهيدر | رأس فاتح بثلاث وصلات وعملية دخول واحدة | شعار يمين، تنقّل مركزي بروابط أقسام حقيقية، زران يسار، وحالة نشطة برتقالية وقائمة موبايل |
| الهيرو | لوحة تفاعلية مسطحة في إطار أزرق | عنوان المرجع، مكتب بإضاءة طبيعية، جهازان بإطارات CSS يعرضان مكوّنات Money Coder الفعلية، وأزرار وقيم مختصرة |
| المزايا والخطوات | شبكة بطاقات ومراحل تعليمية | أربع بطاقات مباشرة تحت الهيرو وخمس خطوات مترابطة بروابط للتجربة |
| التقارير | شرح وعروض داخل مساحة العمل | ست معاينات حقيقية قابلة للاختيار وجدول موسع يقود للتقرير المقابل. الزائر الجديد الذي يختار العيّنة يشاهد نفس أرقام المعاينة |
| الواجهات الداخلية | هوية أزرق وذهبي | برتقالي وأبيض وفحمي، لوحة تحكم بخانات منفصلة للأداء والسيولة والاتجاهات والنشاط، تنظيم أدق للشاشات والجداول واللوحات |
| التسجيل والرقابة | معاينة تأكيد ومساعد سياقي | جدول مقترح لحظي، تلميحات مدين ودائن، عمليات مستخدمة كثيرًا محسوبة محليًا لكل شركة، بحث في صفوف التقارير مع CSV مطابق |

## مقارنة المرجع واللقطات

المرجع الأصلي 1672×941. بنية الصفحة داخل الهيرو والهيدر والبطاقات والخطوات والتقارير بُنيت كعناصر HTML وReact. الخلفية وحدها صورة مكتب. عُرضت بيانات نموذجية محسوبة من نفس محرك القيد والترحيل والتقارير. اختلافات مقصودة عن المرجع:

- زر «مساحة العمل» يؤدي للمسار الحالي بدل الدخول بحساب، والروابط تؤدي إلى أقسام عاملة. صفحة الأسعار ليست جزءًا من التجربة.
- نموذج الجهازين يحافظ على التكوين العام. الإطارات والمنظور والظلال من CSS، ولقطة المتصفح هي دليل التنفيذ الفعلي.
- لوحة التقارير تعرض الجنيه المصري وأرقامًا متوازنة. لم نستخدم نسب نمو أو وعود تشغيلية من الرسم المرجعي. حقوق الملكية والنتيجة تعتمد على القيود المرحّلة.
- البرتقالي الأغمق في نصوص القراءة والأزرار يحسن التباين. على الشاشات الضيقة تتكدس محتويات الهيرو وتتحول خطوات العمل إلى مسار رأسي.
- Guardian يعرض فحص فرق فعلي وسجل مراجعة محلي. Financial Twin يوضح مسار القيد والحساب والتقرير. القطاعات تعرض محاسبة عامة وتكيف القوالب بحسب النشاط.

لقطات V2 الفعلية من المتصفح في `test-artifacts/public-trial/orange/before`. لقطات V3 في `test-artifacts/public-trial/after`. المقارنة على نفس مقاس المرجع في `test-artifacts/public-trial/orange` مع نسخة من صورة الموافقة. اللقطات تشمل الصفحة الكاملة، الترحيب، المعالج، لوحتي العمل، دليل الحسابات، العمليات، المساعد، معاينة القيد، تأكيد الترحيل، الأستاذ، ميزان المراجعة، قائمة الدخل، المركز المالي، Guardian، والموبايل. ملف ZIP يجمع الأدلة المرئية.

## الحفاظ على التجربة والبيانات

- المساران `/` و`/trial` يعملان بدون دخول. روابط الوضع المبسط والاحترافي وخطوات الإعداد والتقارير تستخدم الوجهات الفعلية في نفس مساحة العمل.
- خيارات عرض القيد والتأكيد والفلاتر لا تغيّر قواعد القيود المحاسبية. يدعم المرشح القوالب الـ23 الموجودة، والأرصدة الافتتاحية، والمراجعة، والاعتماد التجريبي، والترحيل، والعكس، وإقفال الفترات، والمرفقات المضمّنة، وGuardian، والجولة والإعادة.
- اختبار ترقية IndexedDB استعمل سجل V2 يحتوي شركة وحسابات وقيدًا مرحّلًا وفترة ومرفقًا وسجلًا، بالإضافة إلى تقدم المعالج والجولة. تبديل الوضع وإعادة التحميل حافظا على السجلات الأصلية. عداد استخدام العمليات حقل تقديمي اختياري داخل السجل القائم.
- المعاينة المحلية على منفذ منفصل لها أصل مختلف؛ المتصفح يحتفظ ببيانات V2 المنشورة على نطاقها. لا يتصل المرشح بـNeon أو قاعدة عملاء.

## المطابقة المحاسبية

| الاختبار | النتيجة بالجنيه المصري |
| --- | --- |
| عيّنة الهيرو وقائمة الدخل | إيرادات 1,248,500.00 − مصروفات 682,300.00 = صافي ربح 566,200.00 |
| عيّنة المركز المالي | الأصول 746,200.00 = الالتزامات 0.00 + حقوق الملكية 746,200.00 |
| Guardian في العيّنة | فرق 150.00 في المسودة EX-VAL-07. المسودة مستبعدة من التقارير المرحّلة |
| رحلة اختبار المتصفح قبل العكس | ميزان المراجعة 1,150.37 = 1,150.37، والأصول 1,110.25 = الالتزامات 0.00 + حقوق الملكية 1,110.25 |
| رحلة اختبار المتصفح بعد العكس | ميزان المراجعة 1,150.37 = 1,150.37، والأصول 1,150.37 = الالتزامات 0.00 + حقوق الملكية 1,150.37 |

## نتائج التحقق والأداء

- نجحت 164 حالة اختبار، وتم تخطي 33. اجتاز الفرع ESLint وTypeScript.
- اكتملت رحلة متصفح كاملة بالعرضين المكتبي والموبايل، مع فحص المقاسات 390 و768 و1280 و1440 و1920 بكسل. شمل الاختبار القيد الافتتاحي، وعزل الشركات، والمراجعة والترحيل والعكس، ورفض الترحيل المكرر، وإقفال الفترة، وتصدير CSV وطباعة PDF.
- سجّل اختبار الحزمة 184 طلبًا من نفس الأصل، وصفر طلبات خارجية أو محملة بمدخلات محاسبية، وصفر أخطاء JavaScript.
- عند مقاس المرجع 1672×941 بلغ ارتفاع كل سطر من العنوان 51 بكسل، وبدأ شريط المزايا عند 481 بكسل ومركز التقارير عند 834 بكسل.
- الحزمة 41 ملفًا بحجم 1,549,653 بايت، مقابل 1,192,557 بايت لـV2. زمن الجاهزية الوسيط في خمس قراءات Chrome محلية كان 414 مقابل 242 مللي ثانية للصفحة الرئيسية، و193 مقابل 197 مللي ثانية لمساحة العمل.

## التشغيل والأدلة

```powershell
npm run build:public-trial
npm run test:public-trial
$env:PUBLIC_TRIAL_PORT='4176'
npm run serve:public-trial
```

- المعاينة: `http://127.0.0.1:4176/`، ومساحة المحاسبة: `http://127.0.0.1:4176/trial`.
- جرد الحزمة والبصمات: `test-artifacts/public-trial/inventory.json`.
- ناتج النشر الثابت: `test-artifacts/public-trial/deployment/.vercel/output`، وعدد وظائف الخادم صفر.
- نتائج المتصفح والعزل والمطابقة: `test-artifacts/public-trial/browser-results.json`. ملف طباعة التقرير: `financial-position.pdf` في نفس الدليل.
- الأداء المحلي المقارن: `test-artifacts/public-trial/orange/performance.json`. القياسات ليست زمن فتح زوار Vercel.
- مسارات الملفات المتغيرة: `public-trial/app` للصفحة والخطوط والهوية؛ `src/components/public-trial` للمعاينات والتنقل والواجهات؛ `src/application/public-trial` لعيّنة العرض وتفضيلات الاستخدام؛ `public/landing/orange-*.webp` للأصول؛ `scripts` لفحص الحزمة والاختبار؛ `tests/public-trial-orange-example.test.ts` للمطابقة؛ `vercel.json` لتعطيل النشر التلقائي على الفرع.

## أصول الصورة والخطوط

صورة خلفية المكتب `public/landing/orange-enterprise-office.webp` ولّدتها أداة ImageGen المدمجة وتم حفظها WebP محليًا. صور القطاعات مشتقة من أصول Money Coder الموجودة. الخطوط من نسخ Alexandria وIBM Plex Sans Arabic الموجودة في مخرجات Light Premium المحلية، وتراخيصها في `docs/third-party-fonts/`. لا توجد طلبات صور أو خطوط خارجية وقت التشغيل.

<details>
<summary>وصف توليد خلفية المكتب بأداة ImageGen</summary>

> Use case: photorealistic-natural. One website hero background plate, extra-wide landscape 2.4:1. Real photographic modern office seen from desk height, closely matching the atmosphere of a quiet understated enterprise product photo. A thin, pale grey matte desk surface runs across the lower 17% and is clearly visible so frontend laptop and smartphone can be placed on it. Large soft nearly white neutral daylight wall fills the center-right; the right 55% is quiet with readable bright white negative space. At far left, cropped blurred green indoor plant and a small softly glowing black modern desk lamp, partially outside the frame. A very subtle blurred green leaf appears at the far upper right edge, well away from the center. Bright overcast natural light with soft shadows, restrained warm greys, high-end real photography. No computers, no desks beyond the foreground surface, no displays, no people, no writing, no logo, no UI or charts, no bright gradients. The room must act only as a photorealistic stage behind independently implemented HTML devices and Arabic copy.

</details>
