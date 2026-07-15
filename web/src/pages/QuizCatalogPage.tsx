import { BookOpenText, ChevronLeft, ChevronRight, Menu, Search, Shapes, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import Sidebar from "../components/dashboard/Sidebar";
import CatalogQuizCard from "../components/quiz/CatalogQuizCard";
import { liveService } from "../services/liveService";
import { quizService } from "../services/quizService";
import type { CatalogCategory, QuizCatalogResponse, QuizCatalogSort } from "../types/quiz";

const EMPTY_CATALOG: QuizCatalogResponse = { items: [], total: 0, page: 1, pageSize: 40, totalPages: 1 };

function paginationItems(page: number, pages: number): Array<number | "ellipsis"> {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1);
  const values = new Set([1, pages, page - 1, page, page + 1].filter((value) => value > 0 && value <= pages));
  const sorted = [...values].sort((a, b) => a - b);
  const result: Array<number | "ellipsis"> = [];
  sorted.forEach((value, index) => {
    if (index && value - sorted[index - 1] > 1) result.push("ellipsis");
    result.push(value);
  });
  return result;
}

async function copyText(value: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch { /* fall back for browsers without clipboard permission */ }
  }
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

export default function QuizCatalogPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [catalog, setCatalog] = useState<QuizCatalogResponse>(EMPTY_CATALOG);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [sort, setSort] = useState<QuizCatalogSort>("newest");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sharingId, setSharingId] = useState<number | null>(null);
  const name = user?.nickname || "Пользователь";

  useEffect(() => {
    void quizService.catalogCategories()
      .then(setCategories)
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Не удалось загрузить категории"));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void quizService.catalog({ search, categoryId, page, sort })
        .then((result) => { if (!cancelled) setCatalog(result); })
        .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : "Не удалось загрузить каталог"); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, search ? 320 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, categoryId, page, sort]);

  const shareQuiz = async (quizId: number) => {
    if (sharingId !== null) return;
    setSharingId(quizId);
    setError("");
    try {
      const room = await liveService.createRoom(quizId);
      await copyText(`${window.location.origin}/join?code=${room.code}`);
      navigate(`/live/${room.code}/host`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось создать комнату");
      setSharingId(null);
    }
  };

  const changeCategory = (value: number | null) => {
    setCategoryId(value);
    setPage(1);
  };

  return <div className="app-shell dashboard-shell min-h-screen p-4 sm:p-6">
    <div className="mx-auto grid max-w-[1680px] gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} name={name} role={user?.role} />
      <main className="min-w-0 py-2 lg:h-[calc(100vh-32px)] lg:overflow-y-auto lg:pr-2">
        <header className="flex items-start gap-4">
          <button className="dashboard-glass mt-1 grid size-11 shrink-0 place-items-center rounded-2xl text-white lg:hidden" type="button" aria-label="Открыть меню" onClick={() => setSidebarOpen(true)}><Menu /></button>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-3"><h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Квизы</h1><span className="rounded-full border border-white/20 bg-white/12 px-3 py-1 text-xs text-white/70">до 40 на странице</span></div><p className="mt-3 max-w-3xl text-white/80">Каталог опубликованных квизов ThinkTap. Ищите интересные темы и запускайте игры для участников.</p></div>
        </header>

        <section className="dashboard-glass mt-8 rounded-[1.75rem] p-4 sm:p-5" aria-label="Поиск и фильтры каталога">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_230px]">
            <label className="relative"><span className="sr-only">Поиск квиза по названию</span><Search className="absolute left-4 top-1/2 -translate-y-1/2 text-white/60" size={19} /><input className="h-12 w-full rounded-2xl border border-white/22 bg-white/12 pl-11 pr-11 text-white outline-none placeholder:text-white/50 focus:border-white/55" placeholder="Введите название квиза…" value={search} maxLength={120} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />{search && <button className="absolute right-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-xl text-white/65 hover:bg-white/10 hover:text-white" type="button" aria-label="Очистить поиск" onClick={() => { setSearch(""); setPage(1); }}><X size={17} /></button>}</label>
            <label><span className="sr-only">Сортировка каталога</span><select className="h-12 w-full rounded-2xl border border-white/22 bg-white/12 px-4 text-white outline-none focus:border-white/55" value={sort} onChange={(event) => { setSort(event.target.value as QuizCatalogSort); setPage(1); }}><option value="newest">Сначала новые</option><option value="popular">Сначала популярные</option><option value="questions">Больше вопросов</option><option value="title">По названию</option></select></label>
          </div>

          <div className="mt-4 flex flex-wrap gap-2" aria-label="Категории квизов">
            <button className={`quiz-category-chip ${categoryId === null ? "quiz-category-chip--active" : ""}`} type="button" onClick={() => changeCategory(null)}><Shapes size={15} />Все категории</button>
            {categories.map((category) => <button className={`quiz-category-chip ${categoryId === category.id ? "quiz-category-chip--active" : ""}`} type="button" key={category.id} onClick={() => changeCategory(category.id)}>{category.name}<span>{category.quizCount}</span></button>)}
          </div>
        </section>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-white/70"><span>Найдено квизов: <strong className="text-white">{catalog.total}</strong></span>{(search || categoryId !== null) && <button className="underline underline-offset-4 transition hover:text-white" type="button" onClick={() => { setSearch(""); changeCategory(null); }}>Сбросить фильтры</button>}</div>

        {error && <div className="dashboard-glass mt-4 rounded-2xl border-rose-200/25 p-4 text-rose-50" role="alert">{error}</div>}
        {loading ? <section className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" aria-label="Загрузка каталога">{Array.from({ length: 8 }, (_, index) => <div className="dashboard-glass h-[360px] animate-pulse rounded-[1.65rem]" key={index} />)}</section> : catalog.items.length ? <section className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" aria-label="Каталог квизов">{catalog.items.map((quiz, index) => <CatalogQuizCard quiz={quiz} index={index} sharing={sharingId === quiz.id} onShare={quiz.canHost ? () => void shareQuiz(quiz.id) : undefined} key={quiz.id} />)}</section> : <section className="dashboard-glass mt-5 grid min-h-80 place-items-center rounded-[1.75rem] p-10 text-center text-white"><div><BookOpenText className="mx-auto mb-4 text-white/60" size={46} /><h2 className="text-xl font-semibold">Квизы не найдены</h2><p className="mt-2 text-white/65">Попробуйте изменить название или выбрать другую категорию.</p><button className="quiz-secondary-button mt-5" type="button" onClick={() => { setSearch(""); changeCategory(null); }}>Показать все квизы</button></div></section>}

        {!loading && catalog.totalPages > 1 && <nav className="quiz-pagination my-7" aria-label="Страницы каталога"><button type="button" disabled={page === 1} onClick={() => setPage((current) => Math.max(1, current - 1))} aria-label="Предыдущая страница"><ChevronLeft /></button>{paginationItems(page, catalog.totalPages).map((item, index) => item === "ellipsis" ? <span key={`ellipsis-${index}`}>…</span> : <button className={page === item ? "quiz-pagination--active" : ""} type="button" key={item} onClick={() => setPage(item)}>{item}</button>)}<button type="button" disabled={page === catalog.totalPages} onClick={() => setPage((current) => Math.min(catalog.totalPages, current + 1))} aria-label="Следующая страница"><ChevronRight /></button><small>Страница {page} из {catalog.totalPages}</small></nav>}
      </main>
    </div>
  </div>;
}
