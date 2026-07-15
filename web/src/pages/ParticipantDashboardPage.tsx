import { Award, ClipboardPaste, Clock3, Gamepad2, LogIn, Menu, Trophy } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import Sidebar from "../components/dashboard/Sidebar";
import NotificationBell from "../components/dashboard/NotificationBell";
import { liveService, type ParticipationHistoryItem } from "../services/liveService";
import { extractRoomCode, normalizeRoomCodeInput, readRoomCodeFromClipboard } from "../utils/roomCode";

export default function ParticipantDashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [code, setCode] = useState("");
  const [history, setHistory] = useState<ParticipationHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [joinError, setJoinError] = useState("");
  const name = user?.nickname || "Участник";

  useEffect(() => {
    void liveService.participations().then(setHistory).finally(() => setLoading(false));
  }, []);

  const finished = history.filter((item) => item.status === "finished");
  const totalScore = useMemo(() => finished.reduce((sum, item) => sum + item.score, 0), [finished]);
  const bestRank = finished.length ? Math.min(...finished.map((item) => item.rank)) : 0;

  const join = (event: FormEvent) => {
    event.preventDefault();
    if (code.length === 6) navigate(`/join?code=${code}`);
  };

  const pasteRoomLink = async () => {
    try {
      setCode(await readRoomCodeFromClipboard());
      setJoinError("");
    } catch (reason) {
      setJoinError(reason instanceof Error ? reason.message : "Не удалось прочитать буфер обмена");
    }
  };

  return <div className="app-shell dashboard-shell min-h-screen p-4 sm:p-6">
    <div className="mx-auto grid max-w-[1680px] gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} name={name} role="participant" />
      <main className="min-w-0 py-2 lg:h-[calc(100vh-32px)] lg:overflow-y-auto lg:pr-2">
        <header className="flex items-start gap-4">
          <button className="dashboard-glass mt-1 grid size-11 shrink-0 place-items-center rounded-2xl text-white lg:hidden" type="button" aria-label="Открыть меню" onClick={() => setSidebarOpen(true)}><Menu /></button>
          <div className="min-w-0 flex-1"><p className="text-sm font-medium uppercase tracking-[.18em] text-white/65">Личный кабинет участника</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Добро пожаловать, {name}!</h1><p className="mt-3 text-white/80">Подключайтесь к активным квизам и следите за своими результатами.</p></div>
          <NotificationBell />
        </header>

        <motion.section className="dashboard-glass mt-8 rounded-[1.75rem] p-6 text-white sm:p-8" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
          <div className="flex items-center gap-3"><span className="grid size-12 place-items-center rounded-2xl bg-white/16"><Gamepad2 /></span><div><h2 className="text-xl font-semibold">Присоединиться к игре</h2><p className="text-sm text-white/70">Введите шестизначный код организатора.</p></div></div>
          <form className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]" onSubmit={join}>
            <label><span className="sr-only">Код или ссылка на комнату</span><input className="h-14 w-full rounded-2xl border border-white/25 bg-white/16 px-5 text-xl tracking-[.25em] text-white outline-none placeholder:text-base placeholder:tracking-normal placeholder:text-white/55 focus:border-white/60" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Код комнаты" value={code} onChange={(event) => { setCode(normalizeRoomCodeInput(event.target.value)); setJoinError(""); }} onPaste={(event) => { event.preventDefault(); const next = extractRoomCode(event.clipboardData.getData("text")); if (next) { setCode(next); setJoinError(""); } else setJoinError("Вставьте ссылку приглашения или шестизначный код."); }} /></label>
            <button className="dashboard-button flex items-center justify-center gap-2 border border-white/22 bg-white/14 px-5 hover:bg-white/22" type="button" onClick={() => void pasteRoomLink()}><ClipboardPaste size={18} />Вставить</button>
            <button className="dashboard-button flex items-center justify-center gap-2 bg-[#526f9e] px-7 hover:bg-[#607dab]" disabled={code.length !== 6}><LogIn size={19} />Войти</button>
            {joinError && <p className="text-sm text-rose-100 sm:col-span-3" role="alert">{joinError}</p>}
          </form>
        </motion.section>

        <section className="mt-6 grid gap-4 sm:grid-cols-3" aria-label="Статистика участника">
          {[{ icon: Clock3, label: "Пройдено игр", value: finished.length }, { icon: Award, label: "Всего баллов", value: totalScore }, { icon: Trophy, label: "Лучшее место", value: bestRank ? `№ ${bestRank}` : "—" }].map(({ icon: Icon, label, value }, index) => <motion.article className="dashboard-glass rounded-3xl p-5 text-white" key={label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .06 * index }}><Icon className="mb-4 text-white/75" /><strong className="block text-3xl">{value}</strong><span className="text-sm text-white/70">{label}</span></motion.article>)}
        </section>

        <section className="mt-8" aria-labelledby="recent-participations">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-2xl font-semibold text-white" id="recent-participations">Последние игры</h2><Link className="text-sm text-white/80 hover:text-white" to="/participant/history">Вся история &gt;</Link></div>
          {loading ? <div className="dashboard-glass h-44 animate-pulse rounded-3xl" /> : history.length ? <div className="grid gap-3">{history.slice(0, 4).map((item) => <article className="dashboard-glass grid gap-3 rounded-3xl p-5 text-white sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center" key={item.id}><div><h3 className="font-semibold">{item.quizTitle}</h3><p className="mt-1 text-sm text-white/65">Комната {item.code} • {new Date(item.joinedAt).toLocaleString("ru-RU")}</p></div><span>{item.score} баллов</span><span className="rounded-full bg-white/14 px-3 py-2 text-center text-sm">{item.status === "finished" ? `${item.rank}-е место` : "Игра идёт"}</span></article>)}</div> : <div className="dashboard-glass rounded-3xl p-8 text-center text-white"><p className="text-lg font-medium">Вы ещё не участвовали в квизах</p><p className="mt-2 text-white/70">Введите код комнаты, чтобы начать первую игру.</p></div>}
        </section>
      </main>
    </div>
  </div>;
}
