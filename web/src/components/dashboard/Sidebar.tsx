import { AnimatePresence, motion } from "framer-motion";
import { Bell, BookOpenText, ChevronDown, Clock3, Home, ListChecks, Plus, Settings, UserRound, UsersRound, X, Zap } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import type { UserRole } from "../../auth/AuthContext";

const organizerItems = [
  { label: "Главная", icon: Home, to: "/dashboard" },
  { label: "Квизы", icon: BookOpenText, to: "/catalog" },
  { label: "Мои квизы", icon: ListChecks, to: "/quizzes" },
  { label: "Создать квиз", icon: Plus, to: "/quizzes/new" },
  { label: "История", icon: Clock3, to: "/history" },
  { label: "Люди", icon: UsersRound, to: "/people" },
  { label: "Уведомления", icon: Bell, to: "/notifications" },
  { label: "Профиль", icon: UserRound, to: "/profile" },
  { label: "Настройки", icon: Settings, to: "/settings" }
];

const participantItems = [
  { label: "Главная", icon: Home, to: "/participant" },
  { label: "Квизы", icon: BookOpenText, to: "/catalog" },
  { label: "Присоединиться", icon: Plus, to: "/join" },
  { label: "История участия", icon: Clock3, to: "/participant/history" },
  { label: "Люди", icon: UsersRound, to: "/people" },
  { label: "Уведомления", icon: Bell, to: "/notifications" },
  { label: "Профиль", icon: UserRound, to: "/profile" },
  { label: "Настройки", icon: Settings, to: "/settings" }
];

type SidebarProps = { open: boolean; onClose: () => void; name: string; role?: UserRole };

function SidebarContent({ onClose, name, role = "organizer" }: Omit<SidebarProps, "open">) {
  const location = useLocation();
  const items = role === "participant" ? participantItems : organizerItems;
  const homePath = role === "participant" ? "/participant" : "/dashboard";

  return <aside className="dashboard-glass flex h-full flex-col rounded-[1.75rem] p-5 text-white">
    <div className="mb-8 flex items-center justify-between">
      <Link className="flex items-center gap-2.5 text-xl font-bold text-white" to={homePath} onClick={onClose}>
        <span className="grid size-10 place-items-center rounded-xl bg-white/20"><Zap size={22} fill="currentColor" /></span>
        ThinkTap
      </Link>
      <button className="grid size-10 place-items-center rounded-xl bg-white/10 lg:hidden" type="button" aria-label="Закрыть меню" onClick={onClose}>
        <X size={20} />
      </button>
    </div>

    <nav className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1" aria-label="Главное меню">
      {items.map(({ label, icon: Icon, to }) => {
        const active = to === homePath ? location.pathname === to : location.pathname.startsWith(to);
        const className = `flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-sm font-medium transition duration-300 ${active ? "bg-white/24 shadow-[0_10px_30px_rgba(255,255,255,.1)]" : "hover:translate-x-1 hover:bg-white/14"}`;
        return <Link key={label} className={className} to={to} onClick={onClose}><Icon size={20} />{label}</Link>;
      })}
    </nav>

    <Link className="mt-4 flex items-center gap-3 rounded-2xl border border-white/20 bg-white/12 p-3 text-left transition hover:bg-white/20" to="/profile" onClick={onClose}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-200/80 to-pink-200/80 font-semibold text-[#405578]">{name.slice(0, 1).toUpperCase()}</span>
      <span className="min-w-0 flex-1"><strong className="block truncate text-sm text-white">{name}</strong><small className="text-white/70">{role === "participant" ? "Участник" : "Организатор"}</small></span>
      <ChevronDown size={17} />
    </Link>
  </aside>;
}

export default function Sidebar({ open, onClose, name, role = "organizer" }: SidebarProps) {
  return <>
    <div className="hidden h-[calc(100vh-32px)] lg:block"><SidebarContent onClose={onClose} name={name} role={role} /></div>
    <AnimatePresence>
      {open && <>
        <motion.button className="fixed inset-0 z-40 bg-[#203b5d]/30 backdrop-blur-sm lg:hidden" aria-label="Закрыть меню" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
        <motion.div className="fixed bottom-4 left-4 top-4 z-50 w-[min(290px,calc(100vw-32px))] lg:hidden" initial={{ x: -330 }} animate={{ x: 0 }} exit={{ x: -330 }} transition={{ type: "spring", damping: 28, stiffness: 280 }}>
          <SidebarContent onClose={onClose} name={name} role={role} />
        </motion.div>
      </>}
    </AnimatePresence>
  </>;
}
