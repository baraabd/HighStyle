import { useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "react-feather";
import { useTranslation } from "@/app/i18n/client";
import { useAppSelector } from "@/Redux/Hooks";

export function usePagination() {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  function setSize(size: number) {
    setLimit(size);
    setPage(1);
  }
  return { page, limit, setPage, setSize };
}

type Props = ReturnType<typeof usePagination> & { count?: number };

export default function Pagination({ count = 0, page, limit, setPage, setSize }: Props) {
  const language = useAppSelector(store => store.LangReducer.i18LangStatus);
  const { t } = useTranslation(language);
  const arabic = language === "ar";
  const last = Math.max(1, Math.ceil(count / limit));
  const controls = [
    { label: arabic ? "الصفحة الأولى" : "First page", target: 1, Icon: arabic ? ChevronsRight : ChevronsLeft },
    { label: arabic ? "الصفحة السابقة" : "Previous page", target: page - 1, Icon: arabic ? ChevronRight : ChevronLeft },
    { label: arabic ? "الصفحة التالية" : "Next page", target: page + 1, Icon: arabic ? ChevronLeft : ChevronRight },
    { label: arabic ? "الصفحة الأخيرة" : "Last page", target: last, Icon: arabic ? ChevronsLeft : ChevronsRight },
  ];
  return <nav className="md-pager" aria-label={arabic ? "صفحات الجدول" : "Table pages"}>
    <label>{t("rowsPerPage")}
      <select value={limit} onChange={event => setSize(Number(event.currentTarget.value))}>
        {[5, 10, 25, 50].map(n => <option key={n}>{n}</option>)}
      </select>
    </label>
    <output><bdi>{count && page <= last ? (page - 1) * limit + 1 : 0}–{page <= last ? Math.min(page * limit, count) : 0}</bdi> {arabic ? "من" : "of"} {count}</output>
    <div>{controls.map(({ label, target, Icon }) =>
      <button key={label} type="button" aria-label={label} disabled={target < 1 || target === page || target > last}
        onClick={() => setPage(target)}><Icon aria-hidden size={18}/></button>)}</div>
  </nav>;
}
