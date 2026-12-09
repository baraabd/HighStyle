# تطبيق الحزمة على HighStyle دون فقدان الشيفرة الحالية

هذه الحزمة إضافة وليست مستودعًا كاملًا. تحتاج نسخة HighStyle عند رأس PR #19:
`00758cff87b4149d2a46c51d7b21f07ac4a10eb0`.

احفظ أعمالك المحلية أولًا. للحصول على نسخة اختبار مستقلة لا تغيّر مجلدك الحالي:

```powershell
git clone https://github.com/baraabd/HighStyle.git C:\HighStyle-LocalTest
cd C:\HighStyle-LocalTest
git fetch origin feature/maison-s02-merchant-tenant-catalog-20261209
git switch -c local/maison-concierge 00758cff87b4149d2a46c51d7b21f07ac4a10eb0
```

فك الحزمة في مجلد منفصل، مثل `C:\HighStyle-local-update`، ثم شغّل الفحص دون نسخ:

```powershell
node C:\HighStyle-local-update\scripts\maison\apply-overlay.mjs --target C:\HighStyle-LocalTest
```

بعد مراجعة النتائج والمصدر، طبّق الإضافة:

```powershell
node C:\HighStyle-local-update\scripts\maison\apply-overlay.mjs --target C:\HighStyle-LocalTest --apply
cd C:\HighStyle-LocalTest
git diff --stat
npm run maison:check
```

يرفض المثبت رأسًا مختلفًا، أو تعديلات غير محفوظة، أو ملفات متعارضة، أو روابط رمزية،
أو ملفات لا تطابق SHA256. لا يحذف قواعد بيانات أو أسرارًا. تحفظ نسخ الملفات المعدلة
في `.local/maison-backup-*`. لا يشغّل Git push أو نشرًا. راجع `LOCAL-FIRST.md` للتشغيل.

إذا كان الفرع من GitHub يحتوي هذه الإضافة بالفعل، فلا تستخدم المثبت؛ انتقل إلى الفرع
الموجود وشغّل أوامر الإعداد. لا تنسخ overlay فوق نسخة أحدث؛ راجع الفرق وحل التداخل أولًا.
