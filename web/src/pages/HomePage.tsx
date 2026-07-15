import { motion } from "framer-motion";
import { ArrowRight, BarChart3, ChevronRight, Code2, ShieldCheck, Zap } from "lucide-react";
import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import AppPreview from "../components/AppPreview";
import Header from "../components/Header";

const features = [
  { icon: Zap, title: "В реальном времени", text: "Молниеносная синхронизация вопросов через WebSocket." },
  { icon: BarChart3, title: "Умная статистика", text: "Просматривайте историю игр, результаты и аналитику." },
  { icon: ShieldCheck, title: "Безопасность", text: "Защищённая авторизация и безопасный backend." }
];
const steps = ["Создайте квиз", "Поделитесь кодом", "Игроки подключаются", "Смотрите результаты"];

export default function HomePage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  useEffect(() => { if (!loading && user) navigate(user.role === "participant" ? "/participant" : "/dashboard", { replace: true }); }, [loading, navigate, user]);

  return <div className="app-shell">
    <div className="glow-orb -left-40 top-20 bg-blue-500" /><div className="glow-orb -right-32 top-80 bg-indigo-500 [animation-delay:-7s]" /><Header />
    <main className="relative z-10">
      <section className="mx-auto grid min-h-[720px] max-w-7xl items-center gap-14 px-5 pb-20 pt-12 sm:px-8 lg:grid-cols-[1fr_1.02fr] lg:px-10 lg:pt-6">
        <motion.div initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .65 }}>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-500/10 px-4 py-2 text-sm text-blue-300"><span className="size-1.5 rounded-full bg-blue-400 shadow-[0_0_12px_#60a5fa]" />Квизы, которые оживают</div>
          <h1 className="max-w-3xl text-5xl font-semibold leading-[1.04] tracking-[-.045em] text-white sm:text-6xl xl:text-7xl">Интерактивные квизы <span className="bg-gradient-to-r from-blue-400 to-indigo-300 bg-clip-text text-transparent">в реальном времени</span></h1>
          <p className="mt-7 max-w-xl text-lg leading-8 text-slate-400">Создавайте квизы, приглашайте участников по коду комнаты и наблюдайте, как таблица лидеров обновляется мгновенно.</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row"><Link className="blue-glow inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-blue-500 px-7 text-base font-semibold text-white transition hover:scale-[1.03] hover:bg-blue-400" to="/auth/login">Начать <ArrowRight size={18} /></Link><a className="inline-flex min-h-14 items-center justify-center rounded-2xl border border-white/12 bg-white/[.04] px-7 text-base font-semibold text-slate-200 transition hover:scale-[1.03] hover:bg-white/[.08]" href="#how-it-works">Узнать больше</a></div>
          <div className="mt-10 flex flex-wrap items-center gap-7 text-sm text-slate-500"><span><strong className="text-slate-200">2 минуты</strong> до запуска</span><span><strong className="text-slate-200">Мгновенные</strong> обновления</span><span><strong className="text-slate-200">Без установки</strong></span></div>
        </motion.div><AppPreview />
      </section>
      <section className="mx-auto max-w-7xl px-5 py-24 sm:px-8 lg:px-10"><div className="mb-12 max-w-2xl"><p className="mb-3 text-sm font-semibold uppercase tracking-[.22em] text-blue-400">Всё необходимое</p><h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Создано для увлекательных игр</h2></div><div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{features.map(({ icon: Icon, title, text }, index) => <motion.article key={title} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ delay: index * .08 }} whileHover={{ y: -7, scale: 1.01 }} className="glass rounded-3xl p-7"><span className="mb-6 grid size-12 place-items-center rounded-2xl bg-blue-500/12 text-blue-400 ring-1 ring-blue-400/20"><Icon size={23} /></span><h3 className="text-xl font-semibold text-white">{title}</h3><p className="mt-3 leading-7 text-slate-400">{text}</p></motion.article>)}</div></section>
      <section id="how-it-works" className="mx-auto max-w-7xl scroll-mt-10 px-5 py-24 sm:px-8 lg:px-10"><div className="glass rounded-[2rem] p-7 sm:p-10 lg:p-12"><div className="mb-12 text-center"><p className="mb-3 text-sm font-semibold uppercase tracking-[.22em] text-blue-400">Как это работает</p><h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">От идеи до живых результатов</h2></div><div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">{steps.map((step, index) => <div key={step} className="relative flex items-center gap-4 lg:block lg:text-center"><span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-blue-500 font-semibold text-white blue-glow lg:mx-auto lg:mb-5">{index + 1}</span><h3 className="font-semibold text-slate-100">{step}</h3>{index < steps.length - 1 && <ChevronRight className="absolute -right-4 top-3 hidden text-blue-400/40 lg:block" />}</div>)}</div></div></section>
    </main>
    <footer className="relative z-10 border-t border-white/8"><div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 px-5 py-8 text-sm text-slate-500 sm:flex-row sm:px-8 lg:px-10"><span>© 2026 ThinkTap</span><nav className="flex flex-wrap items-center justify-center gap-6"><a href="#">О проекте</a><a href="#">Конфиденциальность</a><a href="#">Условия</a><a className="flex items-center gap-2" href="https://github.com" target="_blank" rel="noreferrer"><Code2 size={16} /> GitHub</a></nav></div></footer>
  </div>;
}
