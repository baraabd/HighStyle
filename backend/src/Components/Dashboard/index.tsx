import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import { Row } from "reactstrap";
import LatestOrders from "./LatestOrders";
import TopDashboardCards from "./TopDashboardCards";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

export default function DashboardContainer() {
  const language = useAppSelector(store => store.LangReducer.i18LangStatus);
  const { t } = useTranslation(language);
  const ar = language === "ar";
  return <>
    <CommonBreadcrumb title={t("Dashboard")} parent={t("Dashboard")} />
    <section className="md-admin-intro" aria-label={t("Dashboard")}>
      <small>HIGHSTYLE / OPERATIONS EDIT</small>
      <h2>{ar ? "لوحة إدارة هاي ستايل" : "HighStyle Management"}</h2>
      <p>{ar ? "الإيرادات المعروضة تخص الطلبات المسددة بالدولار فقط. تظهر عملة كل طلب في الجدول." :
        "Earnings cover paid USD orders only. Each order below shows its own currency."}</p>
    </section>
    <Row><TopDashboardCards /><LatestOrders /></Row>
  </>;
}
