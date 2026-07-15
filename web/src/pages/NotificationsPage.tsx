import { Bell, Check, CheckCheck, FileQuestion, Gamepad2, Menu } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import Sidebar from "../components/dashboard/Sidebar";
import { announceNotificationsChanged, socialService, type AppNotification } from "../services/socialService";

function notificationDate(value: string) {
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  return new Date(normalized).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" });
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [action, setAction] = useState(false);
  const name = user?.nickname || "Пользователь";

  useEffect(() => {
    void socialService.notifications()
      .then(setNotifications)
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Не удалось загрузить уведомления"))
      .finally(() => setLoading(false));
  }, []);

  const markRead = async (notification: AppNotification) => {
    if (notification.isRead) return;
    try {
      await socialService.markRead(notification.id);
      setNotifications((current) => current.map((item) => item.id === notification.id ? { ...item, isRead: true } : item));
      announceNotificationsChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось обновить уведомление");
    }
  };

  const markAllRead = async () => {
    setAction(true);
    try {
      await socialService.markAllRead();
      setNotifications((current) => current.map((item) => ({ ...item, isRead: true })));
      announceNotificationsChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось обновить уведомления");
    } finally {
      setAction(false);
    }
  };

  const unread = notifications.filter((item) => !item.isRead).length;
  return <div className="app-shell dashboard-shell min-h-screen p-4 sm:p-6">
    <div className="mx-auto grid max-w-[1680px] gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} name={name} role={user?.role} />
      <main className="min-w-0 py-2 lg:h-[calc(100vh-32px)] lg:overflow-y-auto lg:pr-2">
        <header className="flex flex-wrap items-start gap-4">
          <button className="dashboard-glass mt-1 grid size-11 shrink-0 place-items-center rounded-2xl text-white lg:hidden" type="button" aria-label="Открыть меню" onClick={() => setSidebarOpen(true)}><Menu /></button>
          <div className="min-w-0 flex-1"><h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Уведомления</h1><p className="mt-3 text-white/80">Новые квизы авторов и результаты прохождения ваших квизов.</p></div>
          {unread > 0 && <button className="dashboard-button flex items-center gap-2 border border-white/22 bg-white/14 px-5 hover:bg-white/22" type="button" disabled={action} onClick={() => void markAllRead()}><CheckCheck size={18} />Прочитать все</button>}
        </header>

        {error && <p className="mt-5 rounded-2xl border border-rose-200/25 bg-rose-500/18 px-4 py-3 text-rose-50" role="alert">{error}</p>}
        {loading ? <div className="dashboard-glass mt-7 h-56 animate-pulse rounded-3xl" /> : notifications.length ? <section className="mt-7 grid gap-3" aria-label="Список уведомлений">
          {notifications.map((notification, index) => {
            const Icon = notification.type === "quiz_published" ? FileQuestion : Gamepad2;
            return <motion.article className={`dashboard-glass grid gap-4 rounded-3xl p-5 text-white sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center ${notification.isRead ? "opacity-75" : "border-white/40 bg-white/18"}`} key={notification.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: notification.isRead ? .75 : 1, y: 0 }} transition={{ delay: Math.min(index * .035, .25) }}>
              <span className={`grid size-12 place-items-center rounded-2xl ${notification.type === "quiz_published" ? "bg-violet-300/20" : "bg-emerald-300/20"}`}><Icon /></span>
              <div><p className="font-medium leading-6">{notification.message}</p><time className="mt-1 block text-xs text-white/60" dateTime={notification.createdAt}>{notificationDate(notification.createdAt)}</time></div>
              {!notification.isRead ? <button className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-sm transition hover:bg-white/20" type="button" onClick={() => void markRead(notification)}><Check className="mr-1 inline" size={15} />Прочитано</button> : <span className="text-xs text-white/55">Прочитано</span>}
            </motion.article>;
          })}
        </section> : <section className="dashboard-glass mt-7 grid min-h-72 place-items-center rounded-3xl p-10 text-center text-white"><div><Bell className="mx-auto mb-4 text-white/60" size={46} /><h2 className="text-xl font-semibold">Пока уведомлений нет</h2><p className="mt-2 text-white/70">Подпишитесь на авторов — новые события появятся здесь.</p></div></section>}
      </main>
    </div>
  </div>;
}
