import { Menu, Moon, Save, ShieldCheck } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import Sidebar from "../components/dashboard/Sidebar";

const STORAGE_KEY = "thinktap.settings";

type Settings = {
  emailNotifications: boolean;
  autosave: boolean;
  compactCards: boolean;
};

const defaultSettings: Settings = { emailNotifications: true, autosave: true, compactCards: false };

export default function SettingsPage() {
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [message, setMessage] = useState("");
  const name = user?.nickname || "Михаил";

  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try { setSettings({ ...defaultSettings, ...JSON.parse(raw) }); } catch { localStorage.removeItem(STORAGE_KEY); }
    }
  }, []);

  const update = (key: keyof Settings, value: boolean) => {
    setSettings((current) => ({ ...current, [key]: value }));
    setMessage("");
  };

  const save = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    setMessage("Настройки сохранены локально.");
  };

  return <div className="app-shell dashboard-shell min-h-screen p-4 sm:p-6">
    <div className="mx-auto grid max-w-[1680px] gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} name={name} role={user?.role} />
      <main className="min-w-0 py-2 lg:h-[calc(100vh-32px)] lg:overflow-y-auto lg:pr-2">
        <header className="flex items-start gap-4">
          <button className="dashboard-glass mt-1 grid size-11 shrink-0 place-items-center rounded-2xl text-white lg:hidden" type="button" aria-label="Открыть меню" onClick={() => setSidebarOpen(true)}><Menu /></button>
          <div><h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Настройки</h1><p className="mt-3 text-white/80">Управляйте поведением интерфейса ThinkTap.</p></div>
        </header>

        <motion.section className="dashboard-glass mt-8 rounded-[1.75rem] p-7 text-white" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
          <div className="mb-6 flex items-center gap-3"><Moon className="text-white/75" /><h2 className="text-xl font-semibold">Интерфейс и уведомления</h2></div>
          <div className="grid gap-3">
            <label className="flex items-center justify-between gap-4 rounded-2xl border border-white/18 bg-white/10 p-4">
              <span><strong className="block">Email-уведомления</strong><small className="text-white/65">Получать сообщения о важных событиях.</small></span>
              <input type="checkbox" checked={settings.emailNotifications} onChange={(event) => update("emailNotifications", event.target.checked)} />
            </label>
            <label className="flex items-center justify-between gap-4 rounded-2xl border border-white/18 bg-white/10 p-4">
              <span><strong className="block">Автосохранение квизов</strong><small className="text-white/65">Сохранять изменения редактора автоматически.</small></span>
              <input type="checkbox" checked={settings.autosave} onChange={(event) => update("autosave", event.target.checked)} />
            </label>
            <label className="flex items-center justify-between gap-4 rounded-2xl border border-white/18 bg-white/10 p-4">
              <span><strong className="block">Компактные карточки</strong><small className="text-white/65">Показывать больше информации на одном экране.</small></span>
              <input type="checkbox" checked={settings.compactCards} onChange={(event) => update("compactCards", event.target.checked)} />
            </label>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button className="dashboard-button flex items-center gap-2 bg-[#526f9e] px-6 hover:bg-[#607dab]" type="button" onClick={save}><Save size={18} />Сохранить</button>
            {message && <p className="text-sm text-white/75">{message}</p>}
          </div>
        </motion.section>

        <section className="dashboard-glass mt-5 rounded-[1.75rem] p-6 text-white">
          <ShieldCheck className="mb-3 text-white/75" />
          <h2 className="text-lg font-semibold">Безопасность</h2>
          <p className="mt-2 text-white/70">Выход из аккаунта очищает JWT, refresh token, localStorage и sessionStorage.</p>
        </section>
      </main>
    </div>
  </div>;
}
