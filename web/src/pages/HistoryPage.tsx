import {
  CalendarClock,
  Eye,
  FileQuestion,
  Menu,
  Search,
  Trophy,
  UsersRound,
  X,
} from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import Sidebar from "../components/dashboard/Sidebar";
import {
  liveService,
  type GameHistoryDetails,
  type GameHistoryItem,
  type GameHistoryStats,
} from "../services/liveService";

const EMPTY_STATS: GameHistoryStats = {
  playedGames: 0,
  activeGames: 0,
  totalParticipants: 0,
  bestScore: 0,
};

const statusText: Record<GameHistoryItem["status"], string> = {
  waiting: "Ожидает запуска",
  active: "Идёт сейчас",
  finished: "Завершена",
};

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" });
}

function formatDuration(startedAt: string | null, finishedAt: string | null) {
  if (!startedAt || !finishedAt) return "—";
  const seconds = Math.max(0, Math.round((new Date(finishedAt).getTime() - new Date(startedAt).getTime()) / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function HistoryPage() {
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [games, setGames] = useState<GameHistoryItem[]>([]);
  const [stats, setStats] = useState<GameHistoryStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | GameHistoryItem["status"]>("all");
  const [selectedGame, setSelectedGame] = useState<GameHistoryDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  const name = user?.nickname || "Организатор";

  useEffect(() => {
    Promise.all([liveService.history(), liveService.historyStats()])
      .then(([items, summary]) => {
        setGames(items);
        setStats(summary);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Не удалось загрузить историю"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedGame) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedGame(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selectedGame]);

  const filteredGames = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("ru-RU");
    return games.filter((game) => {
      const matchesStatus = status === "all" || game.status === status;
      const matchesSearch = !query
        || game.quizTitle.toLocaleLowerCase("ru-RU").includes(query)
        || game.code.includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [games, search, status]);

  const openDetails = async (game: GameHistoryItem) => {
    setDetailsLoading(true);
    setDetailsError("");
    try {
      setSelectedGame(await liveService.historyDetails(game.id));
    } catch (reason) {
      setDetailsError(reason instanceof Error ? reason.message : "Не удалось загрузить результаты игры");
    } finally {
      setDetailsLoading(false);
    }
  };

  return <div className="app-shell dashboard-shell min-h-screen p-4 sm:p-6">
    <div className="mx-auto grid max-w-[1680px] gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} name={name} />
      <main className="min-w-0 py-2 lg:h-[calc(100vh-32px)] lg:overflow-y-auto lg:pr-2">
        <header className="flex items-start gap-4">
          <button className="dashboard-glass mt-1 grid size-11 shrink-0 place-items-center rounded-2xl text-white lg:hidden" type="button" aria-label="Открыть меню" onClick={() => setSidebarOpen(true)}><Menu /></button>
          <div><h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">История игр</h1><p className="mt-3 text-white/80">Проведённые квизы, участники и итоговые результаты.</p></div>
        </header>

        <section className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Статистика игр">
          {[
            { icon: CalendarClock, value: stats.playedGames, label: "сыграно игр" },
            { icon: UsersRound, value: stats.totalParticipants, label: "участников сыграло" },
            { icon: Trophy, value: stats.bestScore, label: "лучший счёт" },
            { icon: FileQuestion, value: stats.activeGames, label: "активных комнат" },
          ].map((item, index) => <motion.article className="dashboard-glass rounded-3xl p-6 text-white" key={item.label} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * .06 }}><item.icon className="mb-4 text-white/75" /><strong className="block text-3xl">{item.value}</strong><span className="text-white/70">{item.label}</span></motion.article>)}
        </section>

        <section className="dashboard-glass mt-6 grid gap-3 rounded-3xl p-4 sm:grid-cols-[minmax(0,1fr)_220px]" aria-label="Фильтры истории">
          <label className="flex min-h-12 items-center gap-3 rounded-2xl border border-white/20 bg-white/10 px-4 text-white focus-within:border-white/50">
            <Search className="shrink-0 text-white/65" size={19} />
            <span className="sr-only">Поиск по названию или коду комнаты</span>
            <input className="w-full bg-transparent outline-none placeholder:text-white/55" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Название квиза или код комнаты" />
          </label>
          <label>
            <span className="sr-only">Статус игры</span>
            <select className="min-h-12 w-full rounded-2xl border border-white/20 bg-white/15 px-4 text-white outline-none focus:border-white/50" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
              <option className="text-slate-900" value="all">Все игры</option>
              <option className="text-slate-900" value="finished">Завершённые</option>
              <option className="text-slate-900" value="active">Активные</option>
              <option className="text-slate-900" value="waiting">Ожидают запуска</option>
            </select>
          </label>
        </section>

        {detailsError && <p className="dashboard-glass mt-4 rounded-2xl p-4 text-rose-50" role="alert">{detailsError}</p>}
        {loading ? <div className="dashboard-glass mt-6 h-72 animate-pulse rounded-[1.75rem]" /> : error ? <section className="dashboard-glass mt-6 rounded-[1.75rem] p-8 text-center text-white" role="alert">{error}</section> : filteredGames.length ? <section className="mt-6 grid gap-4" aria-label="Список игр">{filteredGames.map((game, index) => <motion.article className="dashboard-glass grid gap-4 rounded-3xl p-5 text-white md:grid-cols-[minmax(0,1fr)_auto_auto_auto] md:items-center" key={game.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * .04, .25) }}>
          <div><h2 className="font-semibold">{game.quizTitle}</h2><p className="mt-1 text-sm text-white/65">Комната {game.code} • {formatDate(game.startedAt || game.createdAt)}</p></div>
          <span className="text-sm">{game.participantCount} участн.</span>
          <span className="text-sm">Лучший счёт: {game.topScore ?? 0}</span>
          <div className="flex items-center justify-end gap-2">
            {game.status !== "finished" && <Link className="quiz-secondary-button" to={`/live/${game.code}/host`}>Открыть</Link>}
            <button className="quiz-secondary-button inline-flex items-center gap-2" type="button" disabled={detailsLoading} onClick={() => void openDetails(game)}><Eye size={17} />Результаты</button>
          </div>
          <span className={`text-xs md:col-start-1 ${game.status === "finished" ? "text-emerald-100" : game.status === "active" ? "text-amber-100" : "text-white/65"}`}>{statusText[game.status]}</span>
        </motion.article>)}</section> : <motion.section className="dashboard-glass mt-6 grid min-h-80 place-items-center rounded-[1.75rem] p-10 text-center text-white" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}><div><FileQuestion className="mx-auto mb-4 text-white/65" size={46} /><h2 className="text-xl font-semibold">{games.length ? "Игры не найдены" : "История пока пуста"}</h2><p className="mt-2 max-w-xl text-white/70">{games.length ? "Измените поисковый запрос или выбранный статус." : "Запустите опубликованный квиз, и результаты появятся здесь автоматически."}</p></div></motion.section>}
      </main>
    </div>

    {selectedGame && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setSelectedGame(null); }}>
      <section className="dashboard-glass my-auto w-full max-w-3xl rounded-[2rem] border border-white/25 p-5 text-white shadow-2xl sm:p-7" role="dialog" aria-modal="true" aria-labelledby="game-results-title">
        <header className="flex items-start justify-between gap-4"><div><p className="text-sm text-white/65">Комната {selectedGame.code}</p><h2 className="mt-1 text-2xl font-semibold" id="game-results-title">{selectedGame.quizTitle}</h2></div><button className="grid size-10 place-items-center rounded-xl bg-white/10 transition hover:bg-white/20" type="button" aria-label="Закрыть результаты" onClick={() => setSelectedGame(null)}><X /></button></header>
        <dl className="mt-5 grid gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-white/10 p-4"><dt className="text-xs text-white/60">Статус</dt><dd className="mt-1 font-medium">{statusText[selectedGame.status]}</dd></div>
          <div className="rounded-2xl bg-white/10 p-4"><dt className="text-xs text-white/60">Сыграло</dt><dd className="mt-1 font-medium">{selectedGame.participantCount}</dd></div>
          <div className="rounded-2xl bg-white/10 p-4"><dt className="text-xs text-white/60">Лучший счёт</dt><dd className="mt-1 font-medium">{selectedGame.topScore ?? 0}</dd></div>
          <div className="rounded-2xl bg-white/10 p-4"><dt className="text-xs text-white/60">Длительность</dt><dd className="mt-1 font-medium">{formatDuration(selectedGame.startedAt, selectedGame.finishedAt)}</dd></div>
        </dl>
        <div className="mt-6 flex items-center justify-between gap-4"><h3 className="text-lg font-semibold">Таблица лидеров</h3><span className="text-sm text-white/60">{selectedGame.questionCount} вопросов • максимум {selectedGame.maxScore} баллов</span></div>
        {selectedGame.leaderboard.length ? <ol className="mt-3 grid max-h-80 gap-2 overflow-y-auto pr-1">{selectedGame.leaderboard.map((player) => <li className="grid grid-cols-[40px_minmax(0,1fr)_auto_auto] items-center gap-3 rounded-2xl bg-white/10 px-4 py-3" key={player.id}><strong className="text-center">{player.rank}</strong><span className="truncate">{player.nickname}</span><span className="text-sm text-white/65">{player.answeredCount} ответов</span><strong>{player.score}</strong></li>)}</ol> : <p className="mt-3 rounded-2xl bg-white/10 p-6 text-center text-white/65">К этой игре никто не подключался.</p>}
      </section>
    </div>}
  </div>;
}
