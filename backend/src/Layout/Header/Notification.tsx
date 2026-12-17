import { ShoppingBag } from "react-feather";
import { useAppSelector } from "@/Redux/Hooks";

export type NotificationItem = { id: string; message: string; isNotified: boolean; createdAt: string };
export default function Notification({ items = [] }: { items?: NotificationItem[] }) {
  const language = useAppSelector(store => store.LangReducer.i18LangStatus);
  const notifications = [...items].sort((a, b) => Number(b.isNotified) - Number(a.isNotified));
  const formatter = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  function relativeTime(value: string) {
    const stamp = /^\d+$/.test(value) ? Number(value) : Date.parse(value);
    if (!Number.isFinite(stamp)) return "—";
    const seconds = Math.trunc((stamp - Date.now()) / 1000);
    for (const [unit, interval] of [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]] as const) {
      if (Math.abs(seconds) >= interval) return formatter.format(Math.trunc(seconds / interval), unit);
    }
    return formatter.format(seconds, "second");
  }

  return <ul className="notification-dropdown onhover-show-div p-0">
    <li>{language === "ar" ? "الإشعارات" : "Notifications"} <span className="badge rounded-pill badge-primary pull-right">{notifications.length}</span></li>
    {!notifications.length && <li className="no-notification"><p>{language === "ar" ? "لا توجد إشعارات" : "No notifications available"}</p></li>}
    {notifications.map(item => <li key={item.id} className={item.isNotified ? "new-notification" : ""}>
      <h6 className="mt-0"><span><ShoppingBag /></span>{item.message}</h6>
      <p>{relativeTime(item.createdAt)}</p>
    </li>)}
  </ul>;
}
