# Money Coder V5.2 — تجهيز Staging معزولة

نطاق هذه الوثيقة قبول Pilot ببيانات اصطناعية بعد موافقة مالك المشروع. التشغيل الدائم للنسخة العامة يظل منفصلًا عن هذا الـPilot. أسعار بالدولار الأمريكي من صفحات المزودين في 5 ديسمبر 2026.

## المقترح والتكلفة الشهرية

| المكوّن | الحجم والسعر | اعتماد المالك |
| --- | --- | --- |
| التطبيق وHTTPS | DigitalOcean Basic Droplet في FRA1، مع 2 vCPU و4 GiB و80 GiB SSD، بسعر 24 دولارًا شهريًا. Caddy مع شهادة ACME على نطاق اختبار مستقل. قِس الذاكرة قبل استضافة عامل الفحص على نفس الجهاز. البديل قياسًا على السعر الحالي هو 8 GiB مقابل 48 دولارًا. [أسعار Droplets](https://www.digitalocean.com/pricing/droplets) | اعتماد المضيف وميزانية الاستضافة وسجل DNS. |
| نسخ المضيف | DigitalOcean Basic Weekly بـ20% من قيمة المضيف، أي 4.80 دولار شهريًا على الجهاز المقترح. نسخة القرص لإعادة بناء المضيف. قاعدة البيانات والملفات لها نسخ مستقلة. [أسعار النسخ](https://docs.digitalocean.com/products/backups/details/pricing/) | اعتماد احتفاظ النسخ واستعادة الجهاز. |
| قاعدة البيانات | مشروع Neon مستقل في Frankfurt. Free يوفر 100 CU-hour شهريًا و1 GB لقاعدة البيانات لكل مشروع. بديل Launch بـ0.106 دولار لكل CU-hour و0.35 دولار لكل GB-month للقاعدة. Neon يعرض 15 دولارًا شهريًا مثالًا لحمل متقطع بحجم 1 GB. احسب تاريخ الاستعادة ونقل البيانات بشكل مستقل حسب الخطة. [أسعار Neon](https://neon.com/pricing) | اعتماد معرف المشروع والمنطقة، حسابَي التطبيق والترحيل، وخطة الاحتفاظ. |
| ملفات التطبيق | حاوية Neon Object Storage خاصة متوافقة مع المحوّل الحالي. Free حتى 5 GB لكل مشروع، وLaunch بـ0.023 دولار لكل GB-month دون تكاليف عمليات مستقلة، ويقع النقل تحت حصة الشبكة. [أسعار Neon](https://neon.com/pricing) | اعتماد إعداد الخصوصية، CORS، صلاحيات الماسح واختبارات مسارات الاستلام والتنزيل. |
| الحجر والفحص | ClamAV على شبكة خاصة مع تحديث التواقيع وموعد فحص قصير. تقدير 0 دولار ترخيص مع تشغيله على الجهاز نفسه بعد قياس المورد. خصص 2 GiB مبدئيًا للماسح وسجل الذروة قبل اعتماد السعة. إذا لزم فصل العامل أضف جهاز 4 GiB بتكلفة 24 دولارًا شهريًا. ربط العامل بنتائج دائمة ومرحلة ترقية معتمدة ما زال مطلوبًا. [توثيق ClamAV](https://docs.clamav.net/) [أسعار المضيف](https://www.digitalocean.com/pricing/droplets) | اعتماد فريق الأمن للإغلاق عند الفشل وفحص الملفات الضارة عينات اختبار. |
| البريد | Resend Free، 3,000 رسالة شهريًا و100 يوميًا. Pro بـ20 دولارًا مقابل 50,000 رسالة شهريًا. اضبط منفذ STARTTLS ‏2587 لأن مضيف DigitalOcean يحجب 25 و465 و587. [أسعار Resend](https://resend.com/pricing) [إعداد SMTP](https://resend.com/docs/send-with-smtp) [منافذ DigitalOcean](https://docs.digitalocean.com/support/why-is-smtp-blocked/) | اعتماد نطاق المرسل وSPF/DKIM، مفتاح مقيّد، وصناديق اختبار. |
| نسخ خارجية | حاوية Cloudflare R2 Standard منفصلة ومقفولة. الحصة المجانية 10 GB-month ومليون عملية كتابة و10 ملايين قراءة شهريًا. بعد الحصة 0.015 دولار لكل GB-month، و4.50 دولارات لكل مليون كتابة و0.36 دولار لكل مليون قراءة. [أسعار R2](https://developers.cloudflare.com/r2/pricing/) | اعتماد تشفير النسخ ومفتاح الاستعادة، مدة الاحتفاظ، وسياسة صلاحيات الحاوية. |
| المراقبة | فحص محلي كل دقيقة باستخدام systemd timer مع رمز readiness في ملف خاص. UptimeRobot Free اختياري لمسار liveness وحده، حتى 50 مراقبًا كل 5 دقائق. راقب رابط التطبيق من شبكة المراجعين. [خطة UptimeRobot](https://help.uptimerobot.com/en/articles/11604710-who-should-use-uptimerobot-s-free-plan) | اعتماد جهة تلقي التنبيهات واختبار وصولها في حال توقف الخدمة. |

التقدير الأساسي 28.80 دولارًا شهريًا مع نسخ المضيف وبقاء الاستهلاك داخل حصص الخطط المجانية. مثال Neon Launch يرفع التقدير إلى 43.80 دولارًا. إضافة Resend Pro ترفعه إلى 63.80 دولارًا. المبالغ قبل الضرائب والنطاق والاستخدام المتغير. جهاز ماسح إضافي يضيف 24 دولارًا قبل تكلفة نسخه.

## متغيرات البيئة وتوزيع الأسرار

يحتفظ المشغّل بملفي أسرار منفصلين بصلاحية مقيدة خارج Git وداخل مخزن مؤسسي. ملف تشغيل التطبيق يحتوي القيم التالية. ملف الترحيل يحتوي فقط الاتصال المباشر لحساب DDL بقاعدة Staging. ابدأ بملف التطبيق والماسح مع تعطيل تكاملات النظام الحي. المتغيرات الفارغة للخدمات الخارجية مقصودة حتى الاعتماد.

```dotenv
NODE_ENV=production
NEXT_TELEMETRY_DISABLED=1
APP_URL=https://<approved-staging-hostname>
DATABASE_URL=postgresql://<restricted-app-role>:<secret>@<staging-endpoint>/<staging-db>?sslmode=require
AUTH_SECRET=<staging-only-secret-at-least-32-characters>
REAL_CLIENT_PILOT=1
PILOT_SYNTHETIC_IMPORT=1
DEMO_ONLY_DEPLOYMENT=0
RATE_LIMIT_BACKEND=postgresql
RATE_LIMIT_TRUSTED_IP_HEADER=x-mc-staging-client-ip
READINESS_TOKEN=<different-staging-only-secret-at-least-32-characters>
SMTP_HOST=smtp.resend.com
SMTP_PORT=2587
SMTP_USER=resend
SMTP_PASSWORD=<staging-only-resend-key>
EMAIL_FROM=Money Coder Staging <no-reply@<verified-staging-sender-domain>>
PRIVATE_STORAGE_PROVIDER=neon
PRIVATE_STORAGE_ACCESS=private
PRIVATE_STORAGE_BUCKET=<staging-only-bucket>
AWS_ENDPOINT_URL_S3=https://<staging-neon-object-endpoint>
AWS_REGION=eu-central-1
AWS_ACCESS_KEY_ID=<staging-only-object-key>
AWS_SECRET_ACCESS_KEY=<staging-only-object-secret>
MAX_UPLOAD_BYTES=5242880
STORAGE_UPLOAD_TTL_SECONDS=300
ORGANIZATION_STORAGE_QUOTA_BYTES=104857600
ORGANIZATION_DOCUMENT_LIMIT=100
```

حساب التطبيق يمتلك عمليات القراءة والكتابة المطلوبة على جداول التطبيق دون إدارة المخطط. خصّص حساب قراءة منفصلًا لمهام النسخ. اترك مفاتيح R2 ومفاتيح التشفير ضمن خدمة النسخ فقط. بيئة التطوير تستعمل PostgreSQL وSMTP اصطناعيين محليًا، وStaging لها حسابات مستقلة عن Production. مفتاح `PILOT_SYNTHETIC_IMPORT` يتيح إرسال البيانات المعيّنة من ملفات اصطناعية. أبقه متوقفًا في البيئات المتاحة لعملاء حقيقيين. رفع المستندات في وضع الإنتاج محجوب برمجيًا حتى يكتمل اعتماد الفحص.

## تنفيذ بعد الموافقة

1. ثبّت صورة Node من ملف `deploy/pilot.Containerfile` وابنِ من checkout نظيف يطابق SHA المقبول. احفظ SHA والتجزئة للصورة في سجل الإصدار. ابنِ خارج مضيف Staging إذا لم تكفِ مساحة RAM للبناء.
2. تحقّق يدويًا من معرّف مشروع Neon، اسم المضيف واسم قاعدة Staging قبل تشغيل أي أمر، ثم افحص حالة الترحيل بنسخة حساب DDL المخصصة. سجّل قاعدة ما قبل الترحيل ونسخة مشفرة منها.
3. طبّق الترحيلات من الصورة الجديدة بحساب DDL. شغّل التطبيق بحساب runtime فقط خلف Caddy. اربط منفذ التطبيق على واجهة loopback، وقيّد SSH وعناوين المراجعين. اضبط Caddy ليعيد تعيين ترويسة عنوان العميل، ثم اختبر رفض طلب من خارج شبكة السماح.
4. عرّف أسماء النطاقات والبريد في إعداداتها المستقلة فقط. افحص SMTP بعملية تسجيل واستعادة بصناديق اختبار معروفة. اختبر رفض الطلبات عند تعطل جدول rate limit. راقب `ready` كحالة تعتمد على بوابات الإطلاق. `503` متوقعة حاليًا عند حجب الرفع، و`/api/health` يقيس تشغيل العملية.
5. ابدأ بحسابين وشركتين وحاوية اصطناعية. أتم دورة التجارة، المطابقة والاستيراد وتحقق من الترحيل، وعزل الشركة والمستودع ثم الإلغاء الفوري. آخر خطوة هي اختبار الفحص واستعادة قاعدة البيانات والملفات معًا.

أوامر مضيف Staging بعد ضبط أسماء الصور والملفات واعتماد الموارد.

```sh
RELEASE_SHA="$(git rev-parse HEAD)"
docker build --label "org.opencontainers.image.revision=$RELEASE_SHA" \
  -f deploy/pilot.Containerfile -t "money-coder-pilot:$RELEASE_SHA" .
docker run --rm --env-file /run/money-coder/staging-migrations.env \
  "money-coder-pilot:$RELEASE_SHA" npx prisma migrate status
docker run --rm --env-file /run/money-coder/staging-migrations.env \
  "money-coder-pilot:$RELEASE_SHA" npm run db:deploy
docker run -d --name money-coder-staging --restart unless-stopped \
  --env-file /run/money-coder/staging-app.env -p 127.0.0.1:3000:3000 \
  "money-coder-pilot:$RELEASE_SHA"
curl --fail http://127.0.0.1:3000/api/health
docker restart money-coder-staging
curl --fail --retry 8 --retry-connrefused http://127.0.0.1:3000/api/health
```

راجع خروج `migrate status` عند وجود ترحيلات معلّقة. شغّل خطوة الترحيل المعتمدة بعد فحص قائمة الترحيلات، ثم أعد أمر status وتحقق من اكتمال الترحيل. بدّل CIDR التجريبي في إعداد Caddy بعنوان المراجعين المعتمد.

```caddyfile
staging.example.invalid {
    @reviewers remote_ip 192.0.2.0/24
    handle @reviewers {
        reverse_proxy 127.0.0.1:3000 {
            header_up X-MC-Staging-Client-IP {remote_host}
        }
    }
    handle {
        respond 404
    }
}
```

## قبول الحجر والاستعادة والرجوع

- استخدم مجلد كائنات حجر منفصلًا، مع هوية ماسح تقرأ من الحجر فقط وهوية ترقية مستقلة. اعتماد الترقية يتطلب النتيجة النظيفة، نفس إصدار الكائن أو SHA-256، ووقت فحص حديثًا. اختبر أن نتيجة خبيثة أو معرّف كائن مختلف أو انقطاع الخدمة أو انتهاء المهلة يمنع النشر. ابدأ الاختبار بملفات غير حقيقية ومسار حجر منفصل. اترك بوابة الرفع الحالية حتى تجتاز الاختبارات.
- في وقت النسخة أوقف كتابة قاعدة وملفات Staging أو اختم نقطة متسقة، وسجّل بيان مفاتيح الكائنات وأحجامها وبصماتها. نفّذ `pg_dump -Fc` بحساب النسخ، وشفّر الناتج والبيان قبل كتابتهما إلى الحاوية الخاصة. استعد في PostgreSQL وحاوية جديدتين، ثم تحقق من SHA-256 والملفات اليتيمة وعزل الشركتين والأرصدة وفتح الحساب. هدف Staging المقترح RPO 24 ساعة وRTO ساعتان. سجّل الزمن والفقد بعد التجربة لمالك المنتج.
- احتفظ بتجزئة صورة التطبيق السابقة. أوقف الكتابة، واعكس اتجاه Caddy إلى حاوية الإصدار السابق فقط إذا تقرر توافقه مع المخطط الحالي في تجربة. عند عدم التوافق، استعد النسخة المطابقة في موارد جديدة، وتحقق من البيانات وامنع الرجوع الذي يسقط معاملات أُنشئت بعد النسخة. اعتمد القرار من مالك البيانات.
