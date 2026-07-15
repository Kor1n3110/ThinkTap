import { Bell } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { NOTIFICATIONS_CHANGED_EVENT, socialService } from "../../services/socialService";

type Props = {
  className?: string;
  badgeClassName?: string;
};

export default function NotificationBell({ className, badgeClassName }: Props) {
  const [count, setCount] = useState(0);
  const load = useCallback(() => {
    void socialService.unreadCount().then((result) => setCount(result.count)).catch(() => setCount(0));
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 15_000);
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, load);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, load);
    };
  }, [load]);

  const label = count ? `Уведомления: ${count} непрочитанных` : "Уведомления";
  return <Link
    className={className || "dashboard-glass relative grid size-12 shrink-0 place-items-center rounded-2xl text-white transition hover:scale-105"}
    to="/notifications"
    aria-label={label}
    title={label}
  >
    <Bell size={21} />
    {count > 0 && <span className={badgeClassName || "absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[11px] font-semibold text-white"}>{count > 99 ? "99+" : count}</span>}
  </Link>;
}
