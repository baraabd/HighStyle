import CommonBreadcrumb from "./CommonBreadcrumb";
import { useAppSelector } from "@/Redux/Hooks";

type Props = { title: string; parent: string };
export default function Unavailable({ title, parent }: Props) {
  const language = useAppSelector(store => store.LangReducer.i18LangStatus);
  return <>
    <CommonBreadcrumb title={title} parent={parent} />
    <p role="status" className="card card-body">{language === "ar"
      ? "هذه الميزة غير متاحة في الإصدار الحالي." : "This feature is unavailable in this version."}</p>
  </>;
}
