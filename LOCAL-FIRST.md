# HighStyle × MAISON — التطوير المحلي الإضافي

**الحالة: شيفرة مرشحة للاختبار، وليست إصدارًا إنتاجيًا معتمدًا.**

تعتمد هذه الإضافة على `baraabd/HighStyle` عند commit
`00758cff87b4149d2a46c51d7b21f07ac4a10eb0` (رأس PR #19).
لا تنقل ملفات HighStyle الحالية ولا تستبدل قواعد بياناتها أو أنظمة الشراء والدفع.
الحزمة المرفقة في المحادثة **overlay** تضاف إلى نسخة المستودع، وليست نسخة كاملة منه.

## المعمارية وحدود الملكية

| المسار | المسؤولية |
|---|---|
| `frontend/` | متجر HighStyle الحالي — Next.js، كما هو |
| `backend/` | إدارة HighStyle الحالية — Next.js، كما هي |
| `API/` | GraphQL/Express/MongoDB الحالي، مصدر الكتالوج والشراء والمخزون |
| `apps/storefront/` | واجهة Concierge/طلب خاص جديدة — Vite/React؛ كتالوج العرض التجريبي ليس بديل كتالوج HighStyle |
| `apps/admin/` | إدارة خدمة Concierge واستديو التاجر الجديد |
| `apps/api/` | NestJS/Express5: طلبات وعروض وقياسات ومسودات AI وإشعارات؛ منفصل عن API القديم |
| `packages/database/` | Prisma/PostgreSQL لبيانات الخدمة الجديدة فقط |
| `packages/contracts/` | عقود Zod مشتركة |
| `packages/domain/` | قواعد المال بالوحدات الصغرى، التشفير، انتقالات الحالة |

التكامل يستخدم جلسة HighStyle الحقيقية عبر مسار قراءة فقط
`GET /integrations/maison/session`. لا يوجد نسخ لكلمات المرور، ولا تحويل كل مدير شركة
إلى مدير منصة. صلاحية ADMIN تتطلب allowlist القديمة، وصلاحية التاجر تتطلب إذن إضافة
منتجات فعليًا. لا تُربط هويات متطابقة بالبريد تلقائيًا دون تحقق.

## لا نشر سحابي تلقائي

ملفات `vercel.json` في الجذر و`frontend` و`backend` والتطبيقات الجديدة تضبط
`git.deploymentEnabled=false`. لا تتضمن هذه الإضافة استدعاء Railway أو Vercel.
سير `ci.yml` الجديد يدوي ويطلب runner محليًا بالوسم `highstyle-local`.
تبقى ملفات CI القديمة محفوظة؛ لا يعني هذا تعطيل الاشتراكات أو حذف الخدمات أو التخزين
أو إلغاء الرسوم الشهرية. راجع حسابات الاستضافة منفصلًا، ولا تحذف وحدات التخزين قبل
النسخ الاحتياطي. لا تعِد توصيل الفرع الجديد بالنشر التلقائي أثناء الاختبار.

## المتطلبات

Git، Docker Desktop مع Compose v2، Node.js `24.21.0`، وpnpm `10.32.1`.
تبقى تطبيقات HighStyle القديمة مثبتة عبر `npm ci` وملفات قفلها الخاصة.
حزم pnpm الجديدة لا تشمل المجلدات القديمة. لم يُنتج `pnpm-lock.yaml` في بيئة الإنشاء؛
يجب أن تُنجز أول عملية تثبيت محليًا وتراجع ملف القفل وتدقيق الاعتماديات قبل اعتماد أي بناء.

```powershell
node --version
npm install --global pnpm@10.32.1
pnpm --version
docker compose version
```

## تنزيل الشيفرة والعمل في فرع مستقل

عند استخدام فرع GitHub الذي يحتوي الإضافة، استخدم `git fetch` ثم `git switch` إليه.
لا تستخدم `git reset --hard` ولا تستبدل تغييرات محلية غير محفوظة.
عند استخدام حزمة overlay، اتبع `APPLY-OVERLAY.md`؛ يرفض المثبت أي رأس مختلف أو
تعارض أو تعديل محلي، ويحفظ النسخ الاحتياطية قبل نسخ الملفات.

## تشغيل HighStyle الحالي

من جذر المستودع:

```powershell
npm run setup:local
npm run doctor:local
```

اتبع دليل `docs/LOCAL_WINDOWS_DEVELOPMENT.md` الحالي لإعداد MongoDB والـ Admin.
لا توجد كلمة مرور افتراضية، ولا يُنشأ حساب Admin عام بهذه الإضافة.
شغّل API والمتجر والإدارة القديمة في نوافذ منفصلة وفق scripts الموجودة بها:

```powershell
npm start --prefix API
npm run dev --prefix frontend
npm run dev --prefix backend -- -p 3001
```

## تشغيل الخدمات الجديدة

```powershell
npm run maison:setup
npm run maison:doctor
npm run maison:infra
npm run maison:install
npm run maison:db
npm run maison:dev
```

`maison:setup` ينشئ `.env.maison.local` بأسرار عشوائية ولا يستبدل الملف إن كان موجودًا.
لا تُرسل محتواه إلى GitHub أو المحادثة. لا يقرأ هذا المسار أسرار الإنتاج.
الجداول الجديدة تُنشأ في قاعدة `maison_local` فقط؛ لا يوجد `db push --force-reset`.
تشغيل البنية لأول مرة يبني MinIO وعميل mc من مصدر مثبت الإصدار، ويحتاج إنترنت وGo
داخل مراحل Docker. الخدمة المجتمعية مؤرشفة؛ لا تعتمدها للإنتاج دون مراجعة صيانة/أمان
وترخيص، أو استبدل تنفيذ التخزين بخدمة S3 مدعومة دون تغيير العقود.

| الواجهة | العنوان المحلي |
|---|---|
| HighStyle Store | `http://localhost:3000` |
| HighStyle Admin | `http://localhost:3001` |
| HighStyle GraphQL | `http://localhost:2024/graphql` |
| Concierge | `http://localhost:5173` |
| إدارة Concierge | `http://localhost:5174/admin/` |
| استديو التاجر | `http://localhost:5174/admin/merchant` |
| Nest API | `http://localhost:4100/api/v1` |
| Mailpit (OTP والبريد التجريبي) | `http://localhost:58025` |
| MinIO Console | `http://localhost:59001` |

للدخول المحلي إلى الخدمة الجديدة، قيم seed الافتراضية هي
`admin@highstyle.local` و`atelier@highstyle.local`، مع رموز OTP في Mailpit.
يمكن تغيير البريدين في ملف البيئة قبل seed؛ لا توجد كلمة مرور ثابتة.
Seed يرفض قواعد غير محلية، ويُستخدم للحسابات التجريبية فقط.

لتفعيل الربط الحقيقي بعد تشغيل API القديم، اضبط في الملف المحلي فقط:

```dotenv
HIGHSTYLE_BRIDGE_ENABLED=true
HIGHSTYLE_API_ORIGIN=http://127.0.0.1:2024
```

أعد تشغيل الخدمة الجديدة، وسجّل الدخول في HighStyle Admin باستخدام `localhost`
ثم افتح الاستديو باستخدام `localhost` أيضًا واضغط «ربط جلسة HighStyle».
الجلسة HttpOnly لا تُنسخ إلى localStorage. استخدام 127.0.0.1 في المتصفح على تطبيق
وlocalhost على الآخر لن يشارك الكوكي؛ استخدم hostname واحدًا في المتصفح.
حساب تاجر seeded منفصل لا يملك تلقائيًا الحق في نشر منتج إلى كتالوج HighStyle.

## مسار إنشاء منتج التاجر

ارفع صورة مملوكة للجلسة → إنشاء مسودة → مراجعة المواصفات → تأكيد حقائق المنتج → نشر صريح.
يُرفع الملف مؤقتًا عبر presigned URL ثم يُتحقق من ترويسة الصورة وحجمها ومحتواها؛
تعاد صياغته WebP لتجريد EXIF وتخزينه بمفتاح نهائي لا يمكن للمتصفح الكتابة فوقه.
تُمرر الصورة المتحققة فقط إلى AI أو GraphQL upload القديم.

النشر الحالي للمنتجات `READY_TO_SHIP` فقط، عبر mutation `createPhysicalProduct`
الحالية، مع فئات الشركة وصلاحياتها ومخزونها الإجمالي. أنواع الاستيراد والتفصيل تستخدم
مسار الطلبات والعروض؛ لا تُحشر في checkout الجاهز. لا يوجد مخزون ذري حسب المقاس
واللون حتى الآن. يستخدم النشر SKU ثابتًا ومصالحة بعد انقطاع الرد؛ تبقى الحالة
`PUBLISHING` عند الغموض بدل إعادة إرسال عملية إنشاء قد تكرر المنتج.

## AI والرسائل والتكاليف

الافتراضي `AI_MODE=rules` و`PAID_INTEGRATIONS_ENABLED=false`؛ تعمل مسودات قواعد
محلية دون OpenAI. مسار OpenAI متوفر في الشيفرة لكنه يحتاج مفتاحًا وموافقة صريحة محليًا.
لا توجد استدعاءات مدفوعة ضمن الاختبارات. WhatsApp معطل افتراضيًا، والبريد يذهب إلى
Mailpit. لا تضع مفاتيح Meta/Green/OpenAI في أي متغير `VITE_`.

## الخصوصية والطلبات

الطول والوزن والقياسات اختيارية لخدمة التفصيل فقط، وتخزن مشفرة. مشاركة ملخص الطلب
للمشاغل اختيارية ومغلقة افتراضيًا. المشغل غير المختار لا يحصل على الصورة أو القياسات
أو عروض منافسيه. يشاهد مقدم الخدمة المختار التفاصيل المصرح بها.
النطاق الجغرافي يدعم المحافظات السورية ونص منطقة لدول أخرى؛ هذا لا يثبت توفر شحن
أو استيراد أو مدفوعات في كل دولة.

## المال محاكاة محلية فقط

`FINANCE_MODE=simulation` مع بيئة غير إنتاجية؛ الأرصدة تجريبية ولا تمثل أموالًا حقيقية
أو حساب ضمان مرخصًا. ترفض العمليات المالية التشغيل في `NODE_ENV=production`.
لا تفعّل `PAYMENTS_ENABLED` في HighStyle القديم لمجرد تشغيل هذه الإضافة.

## التحقق المحلي المطلوب قبل المراجعة والدمج

```powershell
npm run maison:check
npm run maison:test
npm run maison:build
pnpm --filter @maison/storefront exec playwright install chromium
npm run maison:acceptance
npm run test:local
npm run test:api
```

اختبارات API القديمة التي تحتاج MongoDB تتطلب إعداد اختبارها المعزول كما في المستودع.
اختبارات القبول الجديدة تستخدم PostgreSQL/Redis منفصلين محليًا واسم قاعدة `maison_test`.
Jest وSupertest لا تعني تشغيل Stripe الحقيقي؛ Playwright يحتوي أيضًا على سيناريوهات
ببيانات fixture، ويجب إضافة UAT شامل لنفس البناء قبل الإنتاج.
لا تستخدم self-hosted runner على PR غير موثوق أو على جهاز يحتوي أسرار إنتاج.

أوقف الخدمات دون حذف البيانات:

```powershell
npm run maison:stop
```

يتوفر Nginx محلي اختياري في `infra/nginx/local.conf` للتشغيل على المضيف ذاته عند 8080؛
لا تتطلب دورة Vite المحلية هذا البروكسي. ملفات الإنتاج هي مرشح بناء فقط، وتحتاج TLS،
أسرارًا محمية، نسخًا احتياطية مجربة، وخدمات PostgreSQL/Redis/S3 مدعومة ومراجعة أمان.
