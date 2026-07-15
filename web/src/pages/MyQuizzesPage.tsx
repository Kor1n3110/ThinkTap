import { ArrowDownUp, FileQuestion, Menu, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import QuizCard from "../components/dashboard/QuizCard";
import Sidebar from "../components/dashboard/Sidebar";
import { quizService } from "../services/quizService";
import { liveService } from "../services/liveService";
import type { QuizSummary } from "../types/quiz";

type StatusFilter = "all" | "draft" | "published";
type SortMode = "updated" | "title" | "questions";

export default function MyQuizzesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [startingId, setStartingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<SortMode>("updated");
  const name = user?.nickname || "Михаил";

  const loadQuizzes = async () => {
    setLoading(true);
    setError("");
    try {
      setQuizzes(await quizService.list());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось загрузить квизы");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadQuizzes(); }, []);

  const deleteQuiz = async (quiz: QuizSummary) => {
    const confirmed = window.confirm(`Удалить квиз «${quiz.title}»? Это действие нельзя отменить.`);
    if (!confirmed) return;

    setDeletingId(quiz.id);
    setError("");
    setMessage("");

    try {
      await quizService.remove(quiz.id);
      setQuizzes((current) => current.filter((item) => item.id !== quiz.id));
      setMessage(`Квиз «${quiz.title}» удалён.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось удалить квиз");
    } finally {
      setDeletingId(null);
    }
  };

  const shareQuiz = async (quiz: QuizSummary) => {
    setStartingId(quiz.id); setError(""); setMessage("");
    try {
      const room = await liveService.createRoom(quiz.id);
      const invitationUrl = `${window.location.origin}/join?code=${room.code}`;
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(invitationUrl).catch(() => undefined);
      navigate(`/live/${room.code}/host`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось создать комнату");
    } finally { setStartingId(null); }
  };

  const visible = useMemo(() => quizzes.filter((quiz) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || quiz.title.toLowerCase().includes(query) || quiz.description.toLowerCase().includes(query) || quiz.categoryName?.toLowerCase().includes(query);
    return matchesSearch && (status === "all" || quiz.status === status);
  }).sort((a, b) => sort === "title" ? a.title.localeCompare(b.title, "ru") : sort === "questions" ? b.questionCount - a.questionCount : new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()), [quizzes, search, status, sort]);

  return <div className="app-shell dashboard-shell min-h-screen p-4 sm:p-6">
    <div className="mx-auto grid max-w-[1680px] gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} name={name} />
      <main className="min-w-0 py-2 lg:h-[calc(100vh-32px)] lg:overflow-y-auto lg:pr-2">
        <header className="flex items-start gap-4">
          <button className="dashboard-glass mt-1 grid size-11 shrink-0 place-items-center rounded-2xl text-white lg:hidden" type="button" aria-label="Открыть меню" onClick={() => setSidebarOpen(true)}><Menu /></button>
          <div><h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Мои квизы</h1><p className="mt-3 text-white/80">Ваши квизы и базовая коллекция ThinkTap. Базовыми квизами можно делиться и проходить их, но нельзя изменять.</p></div>
        </header>

        <section className="dashboard-glass mt-8 grid gap-3 rounded-[1.75rem] p-4 md:grid-cols-[minmax(0,1fr)_auto_auto]" aria-label="Фильтры квизов">
          <label className="relative"><span className="sr-only">Поиск</span><Search className="absolute left-4 top-1/2 -translate-y-1/2 text-white/65" size={19} /><input className="h-12 w-full rounded-2xl border border-white/22 bg-white/12 pl-11 pr-4 text-white outline-none placeholder:text-white/55 focus:border-white/55" placeholder="Найти квиз…" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <label><span className="sr-only">Статус</span><select className="h-12 rounded-2xl border border-white/22 bg-white/12 px-4 text-white outline-none" value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)}><option value="all">Все статусы</option><option value="published">Опубликованные</option><option value="draft">Черновики</option></select></label>
          <label className="relative"><ArrowDownUp className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/65" size={17} /><span className="sr-only">Сортировка</span><select className="h-12 rounded-2xl border border-white/22 bg-white/12 pl-11 pr-4 text-white outline-none" value={sort} onChange={(event) => setSort(event.target.value as SortMode)}><option value="updated">Сначала новые</option><option value="title">По названию</option><option value="questions">По числу вопросов</option></select></label>
        </section>

        <div className="mt-5 flex items-center justify-between text-sm text-white/75">
          <span>Найдено: {visible.length}</span>
          {(search || status !== "all") && <button className="underline underline-offset-4" type="button" onClick={() => { setSearch(""); setStatus("all"); }}>Сбросить фильтры</button>}
        </div>
        {message && <div className="mt-4 rounded-2xl border border-emerald-200/25 bg-emerald-500/18 px-4 py-3 text-sm text-emerald-50">{message}</div>}

        {loading ? <section className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-label="Загрузка">{[1, 2, 3].map((item) => <div className="dashboard-glass h-64 animate-pulse rounded-3xl" key={item} />)}</section> : error ? <section className="dashboard-glass mt-5 rounded-3xl p-10 text-center text-white" role="alert">{error}</section> : visible.length ? <section className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-label="Список квизов">{visible.map((quiz, index) => <QuizCard key={quiz.id} title={quiz.title} questions={quiz.questionCount} participants={quiz.participantCount} status={quiz.status === "published" ? "Опубликован" : "Черновик"} accent={index % 3 === 0 ? "from-blue-300/70 to-violet-300/70" : index % 3 === 1 ? "from-violet-300/70 to-pink-300/70" : "from-pink-300/70 to-orange-200/70"} delay={Math.min(index * .04, .3)} isSystem={quiz.isSystem} onShare={quiz.status === "published" ? () => void shareQuiz(quiz) : undefined} onPlay={() => navigate(`/quizzes/${quiz.id}/play`)} onOpen={quiz.isSystem ? undefined : () => navigate(`/quizzes/${quiz.id}/edit`)} onDelete={quiz.isSystem ? undefined : () => void deleteQuiz(quiz)} deleting={deletingId === quiz.id || startingId === quiz.id} />)}</section> : <section className="dashboard-glass mt-5 grid min-h-72 place-items-center rounded-[1.75rem] p-10 text-center text-white"><div><FileQuestion className="mx-auto mb-4 text-white/65" size={44} /><h2 className="text-xl font-semibold">Квизы не найдены</h2><p className="mt-2 text-white/70">Здесь появятся существующие квизы, подходящие под выбранные фильтры.</p></div></section>}
      </main>
    </div>
  </div>;
}
