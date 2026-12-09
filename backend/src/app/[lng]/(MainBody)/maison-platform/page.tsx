import type { Metadata } from "next";
import { MAISON_PORTALS } from "@/maison/portalRegistry";
import styles from "./portal.module.css";

export const metadata: Metadata = {
  title: "HighStyle | Maison Integration Workspace",
  robots: { index: false, follow: false },
};

/** The previews are links to UX references, never authenticated merchant tools. */
export default function MaisonPlatformPage() {
  return (
    <main className={styles.root} lang="ar" dir="rtl">
      <div className={styles.kicker}>HIGHSTYLE / MAISON INTEGRATION</div>
      <h1 className={styles.heading}>مركز تكامل MAISON DAMAS</h1>
      <p className={styles.description}>
        مساحة لعرض المراجع البصرية الخارجية. قاعدة بيانات HighStyle وجلساتها وصلاحياتها
        مستقلة عن هذه المعاينات إلى أن تُجتاز اختبارات التكامل والأمان.
      </p>
      <div className={styles.notice} role="status">
        جميع الروابط أدناه معاينات تصميم غير موصولة بخدمات HighStyle الإنتاجية.
        لا تدخل بيانات عملاء أو مدفوعات أو كلمات مرور في هذه المعاينات.
      </div>
      <div className={styles.grid}>
        {MAISON_PORTALS.map((portal) => (
          <section className={styles.card} key={portal.id}>
            <span className={styles.status}>معاينة تصميم — غير متصل</span>
            <h2>{portal.titleAr}</h2>
            <p>{portal.titleEn}</p>
            <a href={portal.previewUrl} target="_blank" rel="noopener noreferrer" aria-label={`فتح ${portal.titleAr} في تبويب جديد`}>
              فتح المعاينة <span aria-hidden="true">↗</span>
            </a>
          </section>
        ))}
      </div>
      <p className={styles.footer}>
        لإدارة المنتجات الفعلية استخدم صفحة الاستديو الداخلي في HighStyle، حيث تُطبق صلاحيات GraphQL الحالية.
      </p>
    </main>
  );
}

