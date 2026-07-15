import { CheckCircle2, ChevronDown, ChevronUp, CircleX, Clock3, ListChecks, Menu, Star, Trophy } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import Sidebar from "../components/dashboard/Sidebar";
import { liveService, type ParticipationDetails, type ParticipationHistoryItem, type ParticipationHistoryStats } from "../services/liveService";

const EMPTY_STATS: ParticipationHistoryStats = {
  playedGames: 0,
  bestScore: 0,
  totalScore: 0,
  answeredQuestions: 0,
};

export default function ParticipantHistoryPage() {
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [history, setHistory] = useState<ParticipationHistoryItem[]>([]);
  const [stats, setStats] = useState<ParticipationHistoryStats>(EMPTY_STATS);
  const [details, setDetails] = useState<Record<number, ParticipationDetails>>({});
  const [expanded, setExpanded] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const name = user?.nickname || "Участник";

  useEffect(() => {
    void Promise.all([liveService.participations(), liveService.participationStats()])
      .then(([items, summary]) => {
        setHistory(items);
        setStats(summary);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Не удалось загрузить историю"))
      .finally(() => setLoading(false));
  }, []);

  const toggle = async (item: ParticipationHistoryItem) => {
    if (item.status !== "finished") return;
    if (expanded === item.id) return setExpanded(null);
    setExpanded(item.id);
    if (!details[item.id]) {
      try {
        const result = await liveService.participationDetails(item.id);
        setDetails((current) => ({ ...current, [item.id]: result }));
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Не удалось загрузить результат");
      }
    }
  };

  return <div className="app-shell dashboard-shell min-h-screen p-4 sm:p-6">
    <div className="mx-auto grid max-w-[1680px] gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} name={name} role="participant" />
      <main className="min-w-0 py-2 lg:h-[calc(100vh-32px)] lg:overflow-y-auto lg:pr-2">
        <header className="flex items-start gap-4"><button className="dashboard-glass mt-1 grid size-11 shrink-0 place-items-center rounded-2xl text-white lg:hidden" type="button" aria-label="Открыть меню" onClick={() => setSidebarOpen(true)}><Menu /></button><div><h1 className="text-3xl font-semibold text-white sm:text-4xl">История игр</h1><p className="mt-3 text-white/80">Ваши игры, места, баллы и ответы на вопросы.</p></div></header>
        <section className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Статистика участия">
          {[
            { icon: Clock3, value: stats.playedGames, label: "сыграно игр" },
            { icon: Trophy, value: stats.bestScore, label: "лучший счёт" },
            { icon: Star, value: stats.totalScore, label: "баллов набрано" },
            { icon: ListChecks, value: stats.answeredQuestions, label: "вопросов отвечено" },
          ].map((item, index) => <motion.article className="dashboard-glass rounded-3xl p-5 text-white" key={item.label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * .05 }}><item.icon className="mb-3 text-white/70" size={22} /><strong className="block text-3xl">{item.value}</strong><span className="text-sm text-white/70">{item.label}</span></motion.article>)}
        </section>
        {error && <p className="dashboard-glass mt-5 rounded-2xl p-4 text-white" role="alert">{error}</p>}
        {loading ? <div className="dashboard-glass mt-8 h-72 animate-pulse rounded-[1.75rem]" /> : history.length ? <section className="mt-8 grid gap-4">{history.map((item, index) => <motion.article className="dashboard-glass overflow-hidden rounded-3xl text-white" key={item.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * .04, .25) }}>
          <button className="grid w-full gap-4 p-5 text-left sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-center" type="button" disabled={item.status !== "finished"} onClick={() => void toggle(item)}>
            <div><h2 className="font-semibold">{item.quizTitle}</h2><p className="mt-1 text-sm text-white/65">Комната {item.code} • {new Date(item.joinedAt).toLocaleString("ru-RU")}</p></div>
            <span className="flex items-center gap-2"><Trophy size={17} />{item.status === "finished" ? `${item.rank} из ${item.participantCount}` : "Игра идёт"}</span>
            <span>{item.score} / {item.maxScore} баллов</span>
            {item.status === "finished" ? (expanded === item.id ? <ChevronUp /> : <ChevronDown />) : <Clock3 />}
          </button>
          {expanded === item.id && <div className="border-t border-white/15 p-5"><h3 className="mb-3 font-semibold">Ответы</h3>{details[item.id] ? <div className="grid gap-2">{details[item.id].answers.map((answer) => <div className="flex items-start gap-3 rounded-2xl bg-white/10 p-4" key={answer.questionOrder}>{answer.isCorrect ? <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-200" /> : <CircleX className="mt-0.5 shrink-0 text-rose-200" />}<div><p>{answer.questionOrder + 1}. {answer.question}</p><small className="text-white/65">{answer.isCorrect ? "Верно" : answer.isCorrect === 0 ? "Неверно" : "Нет ответа"} • {answer.pointsAwarded || 0} из {answer.points} баллов</small></div></div>)}</div> : <p className="text-white/65">Загружаем подробности…</p>}</div>}
        </motion.article>)}</section> : <section className="dashboard-glass mt-8 grid min-h-72 place-items-center rounded-[1.75rem] p-8 text-center text-white"><div><Clock3 className="mx-auto mb-4 text-white/65" size={44} /><h2 className="text-xl font-semibold">История пока пуста</h2><p className="mt-2 text-white/70">После участия в игре результат появится здесь автоматически.</p></div></section>}
      </main>
    </div>
  </div>;
}
