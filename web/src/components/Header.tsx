import { AnimatePresence, motion } from "framer-motion";
import { Menu, X, Zap } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

export default function Header() {
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    setOpen(false);
    navigate("/", { replace: true });
  };

  const cabinetPath = user?.role === "participant" ? "/participant" : "/dashboard";
  const links = user ? <><Link to={cabinetPath}>Личный кабинет</Link><Link to="/profile">Профиль</Link><button type="button" onClick={handleLogout}>Выйти</button></> : <><Link to="/auth/login">Войти</Link><Link className="rounded-xl bg-blue-500 px-5 py-2.5 font-semibold text-white blue-glow" to="/auth/register">Регистрация</Link></>;

  return <header className="relative z-40 mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-6 sm:px-8 lg:px-10">
    <Link className="flex items-center gap-2.5 text-xl font-bold tracking-tight text-white" to={user ? cabinetPath : "/"}><span className="grid size-10 place-items-center rounded-xl bg-blue-500/15 text-blue-400 ring-1 ring-blue-400/25"><Zap size={22} fill="currentColor" /></span>ThinkTap</Link>
    <nav className="hidden items-center gap-7 text-sm font-medium text-slate-300 md:flex [&_a]:transition-colors [&_a:hover]:text-white [&_button]:transition-colors [&_button:hover]:text-white">{links}</nav>
    <button className="grid size-11 place-items-center rounded-xl border border-white/10 bg-white/5 text-slate-200 md:hidden" type="button" aria-label="Открыть меню" aria-expanded={open} onClick={() => setOpen((value) => !value)}>{open ? <X /> : <Menu />}</button>
    <AnimatePresence>{open && <motion.nav initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="glass absolute left-5 right-5 top-20 flex flex-col gap-4 rounded-2xl p-5 text-slate-200 md:hidden [&_a]:rounded-xl [&_a]:px-4 [&_a]:py-3 [&_button]:rounded-xl [&_button]:px-4 [&_button]:py-3 [&_button]:text-left">{links}</motion.nav>}</AnimatePresence>
  </header>;
}
