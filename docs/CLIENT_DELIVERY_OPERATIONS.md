# Money Coder — التشغيل الآمن وقبول الإصدار

## Real Client Accounting Pilot V1

The pilot starts from approved landing commit `b32a547a8acaf610f61f3792ec4f3cb5efb68fe2`. The landing page and isolated static demo are unchanged. The real workflow exists only in the normal backend-enabled build, behind server flag `REAL_CLIENT_PILOT=1`. Do not set it in the static preview or on Production.

Implementation and acceptance checklist:

- Reuse and verify existing registration, email verification, recovery, sessions, company onboarding, memberships, delegated authorization and private document controls. Add company creation and simple profile editing for verified users.
- Apply the additive `20261202010000_real_client_pilot_v1` migration only to an isolated test database. Confirm two companies cannot read or write across tenants and no posting or document retention control can be bypassed by a repeated request.
- Configure the accounting book from the approved company currency, inclusive nonoverlapping date periods, and tenant-specific accounts. Test maker/checker approval, idempotent posting and independently approved reversals. Review the six report outputs against fixture totals, including opening versus period movement.
- Verify test SMTP, account and office role boundaries, revocation, signed-in browser workflow, rollback, and backup restoration. Existing browser fixture starts separate application instances using only loopback PostgreSQL and restricted synthetic SMTP.
- Keep external activation, private file ingestion and release approval separate. Having a local test upload or a healthy bucket does not authorize customer uploads.

### Isolated staging preparation

1. Use the normal Next.js server build. `deploy/pilot.Containerfile` and `deploy/pilot.env.example` are templates. Build the container from a clean source archive containing only tracked files. No cloud project, container, migration or object bucket is created by these files. Do not connect the project to Git auto-deploy before authorization.
2. Create a separate protected staging service, PostgreSQL instance and dedicated database roles, private object bucket and sandbox SMTP account only after approval. Use synthetic identities and fixture records. Set `APP_URL` to the staging HTTPS origin. Verify database hostname/name and permitted target out of band before using a migration credential. Require TLS for remote PostgreSQL. Keep all secrets outside Git. Use the existing PostgreSQL rate-limit table DDL below as an independently reviewed provisioning step.
3. For a newly approved database, back it up, run `npx prisma migrate status`, review both the base and additive migrations, then run `npx prisma migrate deploy` from the reviewed commit using the dedicated staging migrator. Use a separate non-owner runtime role with table grants and no DDL privileges. Do not grant access to other databases. Confirm that posting, approval, revocation and restore tests pass before setting the pilot flag.
4. Start the normal app with `npm run start`; keep the flag off until acceptance. Verify `/api/health` and authenticated `/api/health/readiness`, and monitor `429` and `503`, mail delivery and rate-limit failures, audit backlog and reporting reconciliation failures. Never log document contents, session cookies or secrets.
5. For recovery, snapshot the staging database and versioned objects, store encrypted copies with separate access, and prove restore into a new isolated database and bucket. Verify memberships, book totals, linked files and checksums. To roll back the application, disable `REAL_CLIENT_PILOT` first. Keep the additive tables and journals. Do not drop the ledger as a rollback tactic.

### Boundaries

The book uses two-decimal minor units and supports EGP, USD, EUR, GBP, SAR and AED as a single base currency per company. No FX, opening balance import, multi-entity consolidation, statutory reporting approval, inventory accounting or late-period reopen is claimed. Opening amounts can be entered as conventional journals and reviewed under the same controls. Preview reports use only posted entries; a reversal is a separately approved posting, so historical reports keep their original periods intact.

Production-mode document upload remains fail-closed. Before a future change could allow customer upload, verify isolated private storage, scanning/quarantine, authorized downloads, recovery and an approved retention policy. Document review and journal retention are available locally. This branch exposes no real Guardian provider or AI write surface. Only basic deterministic journal validation runs in the pilot. Guardian V1.2 stays in the synthetic demo.

## مراقبة الإصدار

- `GET /api/health` مسار عام للتحقق من استجابة البرنامج فقط. حالة `200` تعني أن التطبيق يستجيب.
- `GET /api/health/readiness` يستخدم `Authorization: Bearer …` بقيمة `READINESS_TOKEN` خادمية منفصلة بطول 32 محرفًا على الأقل. يرد `404` عند غياب التفويض. لوحة المشغّل تستخدم الحالة الإجمالية وحالة قاعدة البيانات والبريد والتخزين والتقييد ورفع الملفات. حالة البريد تعني التهيئة. اختبر الإرسال والاستلام من حسابات staging للتحقق من التسليم.
- اضبط لايفنس ومنبهات الـreadiness بشكل مستقل قبل تغيير إصدار التطبيق. آلية المراقبة القديمة التي كانت تقرأ تبعيات `/api/health` تحتاج النقل للمسار المحمي. ارفع تنبيهًا منفصلًا لزيادة `429` و`503` ورسائل `rate_limit_unavailable` و`mail_delivery_failed`.
- ينشئ Proxy معرّف `x-request-id` لكل طلب API. تحوي سجلات التحذير رمز الحدث والمعرف فقط؛ احفظ عدادات الحالة في لوحة تشغيل خاصة. لم يُفعّل نظام تنبيه أو تجميع سجلات خارجي بهذا الفرع.
- يوجد CSP لحدود `base-uri` و`object-src` والإطارات وإرسال النماذج. يُرسل HSTS على HTTPS الإنتاجي. تتطلب سياسة سكربتات CSP أشد اختبار مصدرًا بمصدر قبل تقييد مكتبات Next والتكاملات.

## التقييد الموزع

المسارات الحساسة تستخدم `RateLimitStore`. المزوّد المحلي في الذاكرة مخصص للتطوير والاختبارات. تشغيل الإنتاج يتطلب مزوّد PostgreSQL صريحًا. عند غياب التهيئة أو فشل الاستعلام تعيد المسارات المحمية `503` و`Retry-After`. عند بلوغ حد صحيح تعيد `429` و`Retry-After`. تحفظ النافذة معرّفًا مشتقًا من نطاق العملية والـIP أو الحساب دون قيمتها النصية، ويزيد الاستعلام العداد ذريًا في قاعدة مشتركة. عند غياب IP موثوق تُستخدم حصة IP مشتركة.

على Vercel يُستخدم رأس `x-vercel-forwarded-for` المملوك للمنصة. في بيئة أخرى اضبط `RATE_LIMIT_TRUSTED_IP_HEADER` فقط عندما يزيل مدخل الشبكة المعتمد أي قيمة واردة من العميل ويحقن عنوان IP واحدًا. افحص هذا السلوك في staging قبل قبول الزيارات. [Vercel request headers](https://vercel.com/docs/headers/request-headers)

**اقتراح مخطط مستقل للمراجعة.** المقطع التالي ليس Migration مطبقة. اختبر مزوّد PostgreSQL ومهام الحذف وحدود الصلاحيات في staging قبل السماح بأي تنفيذ إنتاجي. إدخال `RATE_LIMIT_BACKEND=postgresql` قبل تهيئة الجدول يؤدي إلى رفض طلبات الدخول والعمليات الحساسة.

```sql
CREATE TABLE money_coder_rate_limit (
  bucket_key text PRIMARY KEY,
  hits integer NOT NULL CHECK (hits > 0),
  expires_at timestamptz NOT NULL
);
CREATE INDEX money_coder_rate_limit_expiry ON money_coder_rate_limit (expires_at);
```

استخدم صلاحيات القراءة والإدخال والتحديث لحساب التطبيق. اضبط مهمة حذف دورية بنطاق `expires_at` المنتهي، بصلاحية منفصلة، واختبر انقضاء النوافذ عبر عدة مثيلات. راقب استخدام الجدول، واحصر الوصول إلى معرّفات المعدلات وسجلات التدقيق.

## إعداد بيئة القبول

| الإعداد أو التبعية | إجراء التحقق |
| --- | --- |
| Git وVercel | طابق الـCommit والفرع ومعرّف المشروع قبل البناء. تعطيل النشر التلقائي للفرع موجود في الملف المحلي. راجع إعداد المشروع الفعلي قبل أي Push. |
| PostgreSQL | قاعدة staging منفصلة ببيانات اصطناعية، صلاحيات منخفضة، وتحقق من اتصال TLS. اختبارات `npm run test:db` تُشغّل قاعدة مؤقتة محلية. |
| البريد | `APP_URL` قانوني على HTTPS. اختبر تأكيد البريد والاستعادة والدعوات باستخدام صناديق اختبار؛ لا تعرض الروابط والرموز في السجلات. |
| التخزين | bucket خاص، فصل مفاتيح staging عن Production واعتماد الماسح وفحص ملفات شركتين. سجل نتيجة الحذف والكائنات اليتيمة. راجع [بوابات المستندات](./CLIENT_DELIVERY_PRIVATE_STORAGE.md). |
| الديمو | `DEMO_ONLY_DEPLOYMENT=1`، مزوّد محاكاة وPreview محمي، وفحص حزمة Vercel خارج مجلد المشروع قبل الإتاحة. |
| n8n | أمثلة محاكاة ضمن [حزمة الأتمتة](./n8n/README.md). يتطلب الإرسال الحقيقي مزودًا معتمدًا وطابورًا دائمًا. |
| متغيرات البيئة | سجّل الأسماء والمالك والنطاق فقط. أبق القيم في مدير الأسرار، مع صلاحية منفصلة لكل بيئة وإجراءات إبطال وتدوير عند الحاجة. |

## النسخ الاحتياطي والاستعادة

1. يتفق مشغّل الإنتاج والعميل على RPO وRTO والاحتفاظ قبل قبول بيانات العملاء.
2. يوثّق المشغّل صلاحيات النسخ ووقت أحدث نسخة ومكوّنات قاعدة البيانات والتخزين، ويستعيد نسخة اختبار إلى بيئة منفصلة ذات وصول محدود.
3. يتحقق المشغّل من سلامة السجلات والعضويات والتفويض والمستندات، ويقارن عينات ملفات وبصمات ومعرّفات الشركات. يختبر طلبًا من شركة ثانية.
4. يسجل المشغّل وقت الاستعادة والنتيجة والفجوات ثم يزيل نسخة الاختبار وفق سياسة الاحتفاظ. لم تُجر استعادة إنتاجية في هذا الفرع.

## الحوادث والرجوع للإصدار السابق

1. سجّل وقت الحادث ومعرّف الإصدار ومعرفات الطلبات والأثر. قيد الوصول إلى السجلات وأزل رموز الجلسات وبيانات العملاء من البلاغ.
2. أوقف العملية المتأثرة وفق صلاحيات المشغّل، واحفظ الأدلة. اطلب موافقة قبل تغيير أسرار أو إعدادات خدمة إنتاجية.
3. استرجع آخر Deployment معروف مطابقًا لمخطط قاعدة البيانات، بعد الحصول على موافقة الرجوع. تحقق من health والدخول والمعاملة المعنية والعزل. أي تغيير مخطط يحتاج خطة منفصلة.
4. سجّل الـCommit السابق والجديد وناتج فحوص ما بعد الرجوع، ثم حدّد المالك ووقت تحديث العميل. أنشئ Git tag للإصدار فقط بعد القبول والموافقة على النشر.
