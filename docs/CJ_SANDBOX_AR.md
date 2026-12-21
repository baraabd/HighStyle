# تجربة CJdropshipping محليًا في HighStyle

يعمل المتجر على المنفذ 3000، والإدارة وكتالوج التاجر على 3001، وواجهة API على 2024. يستخدم النظام MongoDB الموجود في HighStyle للطلبات والمخزون والتدقيق. يدير Redis وBullMQ جدولة العمل وتجديد توكن المورّد. لا تحتاج إلى PostgreSQL أو Prisma.

**وضع الاختبار فقط.** يفرض الكود `isSandbox=1` و`payType=3` عند الإنشاء، ويتحقق من علامة الاختبار عند الاستعلام. بيانات المستلم المرسلة إلى CJ اصطناعية. اتصالات الكتالوج والمصادقة والاشتراك تُجري طلبات حقيقية إلى حساب مطوّر CJ وتخضع لحصته. استخدم حسابًا مخصصًا للتطوير وعناوين بريد تجريبية. لا تستخدم بطاقات فعلية أو مفاتيح Live. لا تُفعّل الاستضافة أو النشر لتشغيل هذه التجربة.

## إعداد Windows مرة واحدة

أوقف خوادم التطوير السابقة. شغّل Docker Desktop وتحقق من تشغيل MongoDB محليًا بمجموعة نسخ `rs0` وقاعدة `highstyle_dev`. إن كان المنفذ 27017 محجوزًا، اتبع [دليل Windows](LOCAL_WINDOWS_DEVELOPMENT.md) لاستخدام 27018 داخل الحاوية وخارجها. لا تُعد تهيئة مجموعة قائمة.

من جذر نسخة حديثة من `main` في PowerShell، استخدم أوامر التثبيت التالية. يحافظ `setup:local` على ملفات البيئة الموجودة.

```powershell
npm.cmd ci
npm.cmd ci --ignore-scripts --prefix API
npm.cmd ci --prefix backend
npm.cmd ci --prefix frontend
npm.cmd run setup:local
docker compose -f compose.cj.yaml up -d
docker compose -f compose.cj.yaml ps
```

إذا احتجت إلى مشرف وبيانات تجريبية، نفّذ الأمر التالي مع تعطيل الدفع وCJ. ينشئ حساب العرض ويضيف معرّفه إلى `PLATFORM_ADMIN_IDS`. احتفظ بكلمة المرور التي تظهر عند إنشاء الحساب.

```powershell
npm.cmd run demo:local -- --confirm-local-demo
```

لاستخراج معرّف شركة حساب العرض، استبدل المنفذ إذا كانت حاويتك تعمل على 27017.

```powershell
'db.getSiblingDB("highstyle_dev").users.findOne({email:"admin@highstyle.test"},{_id:0,company:1})' | docker exec -i highstyle-dev-mongo mongosh --port 27018 --quiet
```

ضع الأحرف الـ24 داخل `ObjectId` في `CJ_COMPANY_ID`. إذا اخترت حسابًا آخر، يلزم أن يكون مشرفًا من الشركة نفسها وأن يكون معرّف المستخدم في قائمة مشرفي المنصة. جلسة العميل أو التاجر وحدها لا تتيح التحكم.

## تجربة الكتالوج دون بوابة دفع

عدّل القيم الموجودة في `API/.env` وأضف الناقص مرة واحدة. احصل على مفتاح مطوّر CJ و`openId` من استجابة المصادقة في حساب الاختبار. يُستخدم `openId` سرًا للتحقق من التوقيع. لا تضعه في الواجهة أو عنوان الإشعار أو السجلات. لا ترسل هذه القيم في المحادثات.

```dotenv
NODE_ENV=development
APP_ENV=development
PORT=2024
FRONTEND_URL=http://localhost:3000
MONGODB_ATLAS=mongodb://127.0.0.1:27018/highstyle_dev?replicaSet=rs0
GULF_ENABLED=false
PAYMENTS_ENABLED=false
STRIPE_MODE=test
LIVE_PAYMENTS_APPROVED=false
CJ_ENABLED=true
CJ_COMPANY_ID=
CJ_API_KEY=
CJ_OPEN_ID=
CJ_REFRESH_MINUTES=60
CJ_SUBSCRIBE_PRODUCTS=false
REDIS_URL=redis://127.0.0.1:6389
```

اترك `JWT_SECRET` الذي أنشأه الإعداد المحلي. لا تنسخ أي مفاتيح إلى `NEXT_PUBLIC_*`. شغّل التطبيقات والعامل من جذر المشروع.

```powershell
npm.cmd run dev:cj
```

في نافذة ثانية تحقّق من جاهزية قاعدة البيانات ومن ظهور نبض أدوار التنفيذ والإشعارات والمراقبة. لا يعني نبض العامل أن مفتاح المورّد صالح. أول مزامنة تختبر المصادقة.

```powershell
Invoke-RestMethod http://127.0.0.1:2024/health/ready
Invoke-RestMethod http://127.0.0.1:2024/health/cj
```

1. سجّل الدخول من [صفحة الإدارة](http://localhost:3001/auth/login) وافتح [عمليات CJ](http://localhost:3001/ar/sales/cj).
2. اختر بلد المستودع من ألمانيا أو بولندا أو إسبانيا أو فرنسا أو إيطاليا، ثم اختر الرائج أو اكتب كلمة بحث. يراجع النظام المستودعات النشطة قبل البحث. قد تكون النتيجة فارغة حسب الحساب والبلد والمخزون.
3. اختر نسبة الزيادة على التكلفة، ثم زامن صفحة واحدة. عند زيادة 30% على تكلفة 10 دولارات يكون سعر المنتج 13 دولارًا. هذا السعر لا يتضمن تكلفة الشحن الفعلية أو حساب ضريبة تجارية. راقب نتيجة المهمة وعدد المتغيرات المستوردة.
4. افحص [كتالوج التاجر](http://localhost:3001/ar/merchant) و[متجر العميل](http://localhost:3000/ar/shop). لكل خيار معرّف `vid` ومخزون مستقل حسب بلد الشحن. بلد المستودع لا يثبت بلد التصنيع. كرر المزامنة للتحقق من التحديث دون نسخ إضافية.

## تفعيل Stripe Test

ثبّت [Stripe CLI](https://docs.stripe.com/stripe-cli) وسجّل الدخول إلى حساب الاختبار. أوقف خادم التطوير مؤقتًا وابدأ تحويل الأحداث في نافذة مستقلة.

```powershell
stripe login
stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired,charge.refunded,charge.dispute.created --forward-to http://127.0.0.1:2024/webhook
```

حدّث `API/.env` بالمفتاح السري الاختباري `sk_test_…` أو مفتاح مقيّد بصلاحيات الاختبار اللازمة، وسر التوقيع `whsec_…` الذي تعرضه CLI لهذه الجلسة. اترك `LIVE_PAYMENTS_APPROVED=false` و`STRIPE_MODE=test`. أعد تشغيل `npm.cmd run dev:cj`.

```dotenv
PAYMENTS_ENABLED=true
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
```

1. استخدم حساب عميل مسجّلًا لتجربة التتبع والمرتجعات. اختر منتجات CJ من بلد شحن واحد، بحد أقصى 20 متغيرًا مختلفًا. افصل المنتجات المحلية ومشتريات المستودعات الأخرى. اختر وجهة اختبار في SE أو DE أو PL أو ES أو FR أو IT. الدفع بالبطاقة الاختبارية فقط.
2. افتح Stripe Checkout من السلة واستخدم [وسيلة اختبار Stripe](https://docs.stripe.com/testing). تحقق من أن العودة إلى المتجر وحدها لا تؤكد الدفع. لا يستطيع حدث CLI عشوائي إنشاء طلب لأنه لا يطابق جلسة وطلبًا ومبلغًا محفوظة.
3. بعد الحدث الموقّع وتثبيت الدفع، يختار العامل أقل عرض شحن متاح للتجربة. راقب سجل الإرسال في الإدارة. عند غياب عرض مناسب، راجع الطلب قبل أي إجراء. لا تكرر الدفع لتصحيح مشكلة شحن.
4. حاكِ دفع المورّد، ثم أضف رقمًا اصطناعيًا مثل `HS1234567890` وتدرّج عبر التجهيز والشحن والتسليم. وجود الرقم وحده لا يثبت الشحن. تحقق من كل تحديث في حساب العميل قبل إغلاق الطلب.
5. اختبر إرجاع سطر خلال 14 يومًا من تسجيل التسليم وفق سياسة التجربة. يمكن تقديم طلب واحد لكل سطر، مع تحديد الكمية. العيب أو الصنف الخاطئ يتطلب وصفًا ورابط إثبات HTTPS. استخدم روابط اختبار دون معلومات شخصية. لا يعمل النظام كمضيف لصور الإثبات.
6. راجع الطلب من تبويب المرتجعات. الرفض يتطلب سببًا. الموافقة تضع استرداد Stripe الاختباري في الطابور ويحسب الخادم المبلغ من سعر السطر المسجل. انتظر تسوية الاسترداد قبل اعتماد سطر آخر. متابعة مطالبة المورد يدوية. لا تُنشأ بوليصة حقيقية أو مطالبة نزاع مالية في CJ.

## إشعارات CJ وSlack الاختيارية

تعمل محاكاة الإجراءات السابقة دون نفق. لا تُعرّض المنفذ 2024 كله للإنترنت. إذا احتجت إشعارات خارجية، استخدم نطاق اختبار تملكه ونفقًا مسمّى مع قصر التوجيه على المسارات التالية. هذا مثال لملف `%USERPROFILE%\.cloudflared\config.yml` بعد إنشاء النفق وإعداد DNS بشكل مستقل. استبدل القيم واحذف مسار Slack عند عدم استخدامه.

```yaml
tunnel: <TUNNEL_UUID>
credentials-file: 'C:\Users\<USER>\.cloudflared\<TUNNEL_UUID>.json'
ingress:
  - hostname: hooks-dev.example.com
    path: ^/api/webhooks/cj$
    service: http://127.0.0.1:2024
  - hostname: hooks-dev.example.com
    path: ^/api/webhooks/slack/interactions$
    service: http://127.0.0.1:2024
  - service: http_status:404
```

نفّذ `cloudflared tunnel ingress validate` وراجع نتيجة `cloudflared tunnel ingress rule https://hooks-dev.example.com/graphql` لتتأكد من مطابقتها لقاعدة 404. لا تشغّل النفق خلال الاختبارات المعزولة. عند تشغيله بشكل منفصل، سجّل رابط HTTPS لمسار CJ في لوحة المطوّر، وحافظ على نص الطلب وترويسة `sign` دون تحويل. الإشعارات تقبل فقط توقيع HMAC-SHA256 المشفّر بترميز Base64. لا تسجّل جسم الطلب الخام.

- لاشتراكات تغييرات المنتجات والمخزون، يفعّل `CJ_SUBSCRIBE_PRODUCTS=true` كتابة اشتراكات منتجات الشركة المستوردة في حساب CJ. يرسل النظام `subscribeAll=false` ومعرّفات محددة بحد 100 في الدفعة ويجدد بعد 25 يومًا. تحقّق من أثر ذلك على حسابك أولًا. إعادة القيمة إلى `false` توقف التجديد دون إلغاء الاشتراكات السابقة فورًا.
- للتنبيهات فقط، ضع `SLACK_WEBHOOK_URL` الخاص بقناة اختبار. يؤدي تشغيله إلى إرسال رسائل فعلية عند التغيير أو التراكم. بعد عشر مهام منتظرة ومؤجلة إجمالًا، تُرسل بطاقة بمهلة تهدئة 15 دقيقة. لكل قرار إيقاف أو استئناف بطاقة مستقلة تحمل معرّف التدقيق والمشرف دون نص السبب.
- للأزرار، فعّل التفاعل في تطبيق Slack الخاص بالاختبار وحدّد مسار `/api/webhooks/slack/interactions`. أضف `SLACK_SIGNING_SECRET` و`SLACK_BOT_TOKEN` و`SLACK_TEAM_ID` و`SLACK_CHANNEL_ID` و`SLACK_ALLOWED_ADMIN_IDS` مفصولة بفواصل للمشرفين فقط. لا تُقبل قائمة فارغة. يُشترط توقيع صالح خلال خمس دقائق وتأكيد السبب في نافذة مرتبطة بالمشرف وإصدار حالة الإيقاف.

## التشغيل والاستعادة

- تتلقى واجهة API إشعارات Stripe على `/webhook`. يُحفظ دليل الدفع ومهمة التنفيذ في معاملة واحدة. يرد مسار CJ بعد تثبيت معرّفات الإشعار في MongoDB. يُستخدم معرّف الحدث أو بصمة المحتوى عند غيابه. لا تحمل رسائل Redis عنوان العميل أو بيانات بطاقته.
- يستخدم العامل طابوري `cj-fulfillment` و`cj-webhooks`. يُستعاد العمل من `cj_tasks` إذا تعذّر النشر أو فُقدت مهمة في Redis. إعداد الحاوية المحلية يستخدم AOF و`noeviction`. احمِ قرص Redis لأنه يحتفظ بتوكنات مؤقتة. يُقيّد الاتصال بـ CJ إلى طلب واحد تقريبًا في الثانية لكل مفتاح مع قفل تجديد مشترك. مزامنة صفحة كاملة قد تستغرق عدة ثوانٍ أو أكثر حسب الحصة وعدد المنتجات.
- يجمع النظام تحديثات المخزون المنتظرة للمنتج نفسه. تعيد الإشعارات قراءة المصدر الموثوق، مع مراجعات دورية للطلبات كل ساعتين وتحديث احتياطي للمخزون كل 60 دقيقة افتراضيًا. يختفي المخزون الذي تجاوز ضعف فترة التحديث. يمكن ضبط `CJ_REFRESH_MINUTES` من 1 إلى 1440 مع مراعاة حصة الحساب.
- لإيقاف إنشاء طلبات جديدة، استخدم زر الإيقاف في الإدارة وأدخل السبب. يبقى استقبال المدفوعات وتحديث الشحن واسترداد الأموال فعالًا. يتأجل التنفيذ دقيقة دون استهلاك المحاولات. لا يمكن سحب طلب خرج بالفعل. يُحفظ القرار في MongoDB حتى بعد إعادة تشغيل Redis.
- عند 429 أو فشل مؤقت قابل للتكرار، يتدرج الانتظار حتى خمس محاولات. إذا انقطع الاتصال بعد الإرسال، راجع `RECONCILING` ثم `REVIEW` عبر مرجع `HS-<orderId>`. لا تُنشئ طلبًا ثانيًا. لا تُعدّل سجلات الدفع أو التدقيق أو هوية المورد يدويًا. راجع `cj_fulfillments` و`cj_tasks` وسجلات Stripe وCJ معًا قبل استئناف العمل.
- للتشغيل المفصول بعد بناء API، توجد أدوار `npm.cmd run worker:cj -- fulfillment` و`npm.cmd run worker:cj -- webhooks` و`npm.cmd run worker:cj -- monitor`. يشغّل `dev:cj` الأدوار الثلاثة في عامل منفصل عن خادم API. لا يلزم تشغيلها مرة ثانية.
- لإنهاء التجربة أوقف العمليات بـ Ctrl+C، وأوقف أي نفق ومستمع Stripe. أعد `PAYMENTS_ENABLED=false` و`CJ_ENABLED=false` وعطّل اشتراكات CJ وتنبيهات Slack. نفّذ `docker compose -f compose.cj.yaml stop` ثم `npm.cmd run dev:local`. لا تحذف قواعد البيانات أو مجلد Redis لمعالجة الأعطال.

## التحقق دون حسابات خارجية

اتبع [تعليمات الاختبار المعزول](LOCAL_ONLY_WORKFLOW.md) لضبط مسارات MongoDB وأدوات النسخ والاستعادة وChrome وتحرير المنفذ 27017. لا تستخدم قاعدة تطوير قائمة للاختبار. إذا توفر لديك ملف تشغيل محلي موثوق لـ Redis، مرّر مساره المطلق في `REDIS_SERVER_BIN` لتشغيل اختبار BullMQ الإضافي على منفذ مؤقت.

```powershell
npm.cmd run test:isolated -- test:readiness
npm.cmd run test:isolated -- all
```

تغطي هذه الاختبارات عقود الموردين باستجابات محاكاة. يلزم اختبار منفصل ببيانات مطوّر حقيقية للتحقق من الحصص والمستودعات الفعلية، ووصول الإشعارات عبر النفق، وإتمام Stripe Test مع الحساب المقصود. لا يشكل نجاح الاختبارات المحلية إذنًا بالدفع الحي أو شهادة امتثال ضريبي أو اعتمادًا للإنتاج.

## مراجع العقود

- [كتالوج CJ](https://developers.cjdropshipping.com/en/api/api2/api/product.html) و[بيئة الطلبات التجريبية](https://developers.cjdropshipping.com/en/api/start/sandbox.html)
- [توقيع CJ](https://developers.cjdropshipping.com/en/api/start/webhook.html) و[الاشتراكات](https://developers.cjdropshipping.com/en/api/api2/api/webhook.html) و[حصص الاستخدام](https://developers.cjdropshipping.com/en/api/api2/standard/points.html)
- [تأكيد Stripe Checkout](https://docs.stripe.com/checkout/fulfillment) و[التحقق من إشعارات Stripe](https://docs.stripe.com/webhooks)
- [توقيع Slack](https://docs.slack.dev/authentication/verifying-requests-from-slack/) و[توجيه Cloudflare](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/local-management/configuration-file/)
