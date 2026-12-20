import Link from "next/link";
import { ArrowUpRight } from "react-feather";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import LatestOrders from "./LatestOrders";
import TopDashboardCards from "./TopDashboardCards";
import OperationsBoard from "../Operations/OperationsBoard";
import styles from "../Operations/workspace.module.css";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

export default function DashboardContainer() {
  const language = useAppSelector(store => store.LangReducer.i18LangStatus);
  const { t } = useTranslation(language);
  const ar = language === "ar";
  return <div dir={ar ? "rtl" : "ltr"} className={styles.workspace}>
    <CommonBreadcrumb title={t("Dashboard")} parent={t("Dashboard")} />
    <header className={styles.hero}>
      <div>
        <small dir="ltr">HIGHSTYLE / OPERATIONS</small>
        <h1>{ar ? "لوحة الإدارة" : "Store operations"}</h1>
        <p>{ar ? "تابع مراحل الدفع والطلبات التي تحتاج إلى بديل." :
          "Monitor payment steps and orders that need a replacement."}</p>
      </div>
      <Link href={"/" + language + "/merchant"}>{ar ? "محرر المنتجات" : "Product studio"}<ArrowUpRight size={17} /></Link>
    </header>
    <OperationsBoard arabic={ar} />
    <h2 className={styles.heading}>{ar ? "المبيعات وأحدث الطلبات" : "Sales and recent orders"}</h2>
    <p>{ar ? "الإيرادات للطلبات المسددة بالدولار فقط. تظهر عملة كل طلب في الجدول." :
      "Revenue includes paid USD orders only. Each order shows its own currency."}</p>
    <div className="row"><TopDashboardCards /><LatestOrders /></div>
  </div>;
}
