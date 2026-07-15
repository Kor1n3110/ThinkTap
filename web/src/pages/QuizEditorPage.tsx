import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  Download,
  ImagePlus,
  Layers3,
  LoaderCircle,
  Palette,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import QuestionCard from "../components/quiz/QuestionCard";
import { mediaUrl, quizService } from "../services/quizService";
import { blankQuestion, blankQuiz, type Category, type Question, type QuestionType, type Quiz } from "../types/quiz";

type SaveState = "saved" | "saving" | "error" | "dirty";
type Notice = { text: string; tone: "success" | "error" | "info" };
type ValidationResult = { message: string; questionIndex?: number } | null;

const QUESTION_TYPES: QuestionType[] = ["text", "single", "multiple", "boolean"];

function hydrateQuiz(data: Quiz, previous?: Quiz): Quiz {
  return {
    ...data,
    questions: data.questions.map((question, index) => ({
      ...question,
      clientId: previous?.questions[index]?.clientId || crypto.randomUUID(),
      collapsed: previous?.questions[index]?.collapsed || false,
    })),
  };
}

function portableQuiz(quiz: Quiz) {
  const { id: _id, createdBy: _createdBy, isSystem: _isSystem, ...quizData } = quiz;
  return {
    ...quizData,
    status: "draft",
    questions: quiz.questions.map(({ id: _questionId, clientId: _clientId, collapsed: _collapsed, ...question }) => ({
      ...question,
      answers: question.answers.map(({ id: _answerId, ...answer }) => answer),
    })),
  };
}

function importedQuiz(raw: unknown, categories: Category[]): Quiz {
  if (!raw || typeof raw !== "object") throw new Error("Файл не содержит квиз");
  const source = raw as Partial<Quiz>;
  if (!Array.isArray(source.questions) || !source.questions.length) throw new Error("В JSON нет вопросов");
  const defaultTime = Number.isFinite(Number(source.defaultTime)) ? Math.min(600, Math.max(5, Number(source.defaultTime))) : 30;
  const defaultPoints = Number.isFinite(Number(source.defaultPoints)) ? Math.min(100000, Math.max(0, Number(source.defaultPoints))) : 100;
  const categoryId = categories.some((category) => category.id === Number(source.categoryId)) ? Number(source.categoryId) : null;

  const questions = source.questions.map((item) => {
    const value = item as Partial<Question>;
    const type: QuestionType = QUESTION_TYPES.includes(value.type as QuestionType) ? value.type as QuestionType : "single";
    const fallback = blankQuestion(defaultTime, defaultPoints);
    const answers = Array.isArray(value.answers)
      ? value.answers.slice(0, 50).map((answer) => ({ text: String(answer?.text || "").slice(0, 500), isCorrect: Boolean(answer?.isCorrect) }))
      : fallback.answers;
    while (answers.length < 2) answers.push({ text: "", isCorrect: answers.length === 0 });
    if (type !== "multiple") {
      const firstCorrect = Math.max(0, answers.findIndex((answer) => answer.isCorrect));
      answers.forEach((answer, index) => { answer.isCorrect = index === firstCorrect; });
    }
    return {
      ...fallback,
      title: String(value.title || "").slice(0, 2000),
      type,
      image: typeof value.image === "string" ? value.image : null,
      timeLimit: Math.min(600, Math.max(5, Number(value.timeLimit) || defaultTime)),
      points: Math.min(100000, Math.max(0, Number(value.points) || defaultPoints)),
      required: value.required !== false,
      shuffleAnswers: Boolean(value.shuffleAnswers),
      fullscreenImage: Boolean(value.fullscreenImage),
      answers,
    };
  });

  return {
    ...blankQuiz(),
    title: String(source.title || "").slice(0, 160),
    description: String(source.description || "").slice(0, 4000),
    categoryId,
    newCategory: categoryId ? "" : String(source.newCategory || "").slice(0, 80),
    coverImage: typeof source.coverImage === "string" ? source.coverImage : null,
    themeColor: /^#[0-9a-f]{6}$/i.test(String(source.themeColor)) ? String(source.themeColor) : "#6f86b3",
    defaultTime,
    defaultPoints,
    status: "draft",
    questions,
  };
}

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

export default function QuizEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const importRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const [quiz, setQuiz] = useState<Quiz>(blankQuiz);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(Boolean(id));
  const [deleting, setDeleting] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>(id ? "saved" : "dirty");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [customCategory, setCustomCategory] = useState(false);

  useEffect(() => {
    void quizService.categories()
      .then(setCategories)
      .catch((error) => setNotice({ text: error instanceof Error ? error.message : "Не удалось загрузить категории", tone: "error" }));
    if (!id) return;
    const quizId = Number(id);
    if (!Number.isInteger(quizId) || quizId < 1) {
      setNotice({ text: "Некорректный идентификатор квиза", tone: "error" });
      setLoading(false);
      return;
    }
    void quizService.get(quizId)
      .then((data) => {
        if (data.isSystem) return navigate(`/quizzes/${data.id}/play`, { replace: true });
        setQuiz(hydrateQuiz(data));
        setCustomCategory(Boolean(data.newCategory));
        setSaveState("saved");
      })
      .catch((error) => setNotice({ text: error instanceof Error ? error.message : "Не удалось загрузить квиз", tone: "error" }))
      .finally(() => setLoading(false));
  }, [id, navigate]);

  const change = (next: Quiz | ((current: Quiz) => Quiz)) => {
    setQuiz(next);
    setSaveState("dirty");
    setNotice(null);
  };

  const validate = (): ValidationResult => {
    if (!quiz.title.trim()) return { message: "Введите название квиза" };
    if (!/^#[0-9a-f]{6}$/i.test(quiz.themeColor)) return { message: "Введите цвет темы в формате #RRGGBB" };
    if (quiz.defaultTime < 5 || quiz.defaultTime > 600) return { message: "Время по умолчанию должно быть от 5 до 600 секунд" };
    if (quiz.defaultPoints < 0 || quiz.defaultPoints > 100000) return { message: "Баллы по умолчанию должны быть от 0 до 100000" };
    if (!quiz.questions.length) return { message: "Добавьте минимум один вопрос" };
    for (const [index, question] of quiz.questions.entries()) {
      if (!question.title.trim()) return { message: `Заполните текст вопроса №${index + 1}`, questionIndex: index };
      if (question.answers.length < 2) return { message: `Добавьте минимум два ответа в вопросе №${index + 1}`, questionIndex: index };
      if (question.answers.some((answer) => !answer.text.trim())) return { message: `Заполните пустые варианты в вопросе №${index + 1}`, questionIndex: index };
      const correctCount = question.answers.filter((answer) => answer.isCorrect).length;
      if (!correctCount) return { message: `Выберите правильный ответ в вопросе №${index + 1}`, questionIndex: index };
      if (question.type !== "multiple" && correctCount !== 1) return { message: `В вопросе №${index + 1} должен быть один правильный ответ`, questionIndex: index };
      if (question.type === "boolean" && question.answers.length !== 2) return { message: `Вопрос №${index + 1} должен содержать два варианта`, questionIndex: index };
      if (question.timeLimit < 5 || question.timeLimit > 600) return { message: `Проверьте время в вопросе №${index + 1}`, questionIndex: index };
    }
    return null;
  };

  const revealQuestion = (index: number) => {
    setSearch("");
    setFilter("all");
    setPage(Math.floor(index / pageSize) + 1);
    setQuiz((current) => ({ ...current, questions: current.questions.map((question, questionIndex) => questionIndex === index ? { ...question, collapsed: false } : question) }));
    setSaveState("dirty");
    window.setTimeout(() => document.querySelector(`[data-question-index="${index}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
  };

  const save = async (status: Quiz["status"] = quiz.status, silent = false) => {
    if (savingRef.current || deleting) return false;
    const validation = validate();
    if (validation) {
      if (!silent) {
        setNotice({ text: validation.message, tone: "error" });
        if (validation.questionIndex !== undefined) revealQuestion(validation.questionIndex);
      }
      return false;
    }

    savingRef.current = true;
    setSaveState("saving");
    try {
      const payload: Quiz = { ...quiz, status };
      const saved = quiz.id ? await quizService.update(quiz.id, payload) : await quizService.create(payload);
      setQuiz((current) => hydrateQuiz(saved, current));
      setSaveState("saved");
      if (!quiz.id) navigate(`/quizzes/${saved.id}/edit`, { replace: true });
      if (!silent) setNotice({ text: status === "published" ? "Квиз опубликован и готов к запуску" : "Черновик сохранён", tone: "success" });
      return true;
    } catch (error) {
      setSaveState("error");
      setNotice({ text: error instanceof Error ? error.message : "Ошибка сохранения", tone: "error" });
      return false;
    } finally {
      savingRef.current = false;
    }
  };

  const deleteCurrentQuiz = async () => {
    if (!quiz.id || deleting) return;
    setDeleting(true);
    setNotice(null);
    try {
      await quizService.remove(quiz.id);
      navigate("/quizzes", { replace: true });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Не удалось удалить квиз", tone: "error" });
      setDeleting(false);
      setDeleteDialog(false);
    }
  };

  useEffect(() => {
    if (saveState !== "dirty" || deleting) return;
    const timer = window.setTimeout(() => { void save(quiz.status, true); }, 5000);
    return () => window.clearTimeout(timer);
  }, [saveState, quiz, deleting]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (saveState === "dirty" || saveState === "saving" || deleting) event.preventDefault();
    };
    const keyboardSave = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        document.getElementById("quiz-save-draft")?.click();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("keydown", keyboardSave);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("keydown", keyboardSave);
    };
  }, [saveState, deleting]);

  const filtered = useMemo(() => quiz.questions.map((question, index) => ({ q: question, index })).filter(({ q }) => {
    const matchesSearch = q.title.toLocaleLowerCase("ru-RU").includes(search.trim().toLocaleLowerCase("ru-RU"));
    const matchesFilter = filter === "all" || filter === "image" && Boolean(q.image) || filter === "no-image" && !q.image || filter === "required" && q.required;
    return matchesSearch && matchesFilter;
  }), [quiz.questions, search, filter]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const completion = useMemo(() => {
    const total = 1 + quiz.questions.length * 3;
    const completed = Number(Boolean(quiz.title.trim())) + quiz.questions.reduce((sum, question) => sum
      + Number(Boolean(question.title.trim()))
      + Number(question.answers.length >= 2 && question.answers.every((answer) => answer.text.trim()))
      + Number(question.answers.some((answer) => answer.isCorrect)), 0);
    return Math.round(completed / total * 100);
  }, [quiz]);

  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);

  const updateQuestion = (index: number, question: Question) => change((current) => ({ ...current, questions: current.questions.map((item, itemIndex) => itemIndex === index ? question : item) }));
  const move = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= quiz.questions.length || to >= quiz.questions.length) return;
    change((current) => {
      const questions = [...current.questions];
      const [item] = questions.splice(from, 1);
      questions.splice(to, 0, item);
      return { ...current, questions };
    });
  };

  const addQuestion = () => {
    const newIndex = quiz.questions.length;
    setSearch("");
    setFilter("all");
    setPage(Math.floor(newIndex / pageSize) + 1);
    change((current) => ({ ...current, questions: [...current.questions, blankQuestion(current.defaultTime, current.defaultPoints)] }));
    window.setTimeout(() => document.querySelector(`[data-question-index="${newIndex}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
  };

  const copyQuestion = (question: Question, index: number) => {
    const copy = structuredClone(question);
    copy.id = undefined;
    copy.clientId = crypto.randomUUID();
    copy.collapsed = false;
    copy.answers.forEach((answer) => { answer.id = undefined; });
    change((current) => {
      const questions = [...current.questions];
      questions.splice(index + 1, 0, copy);
      return { ...current, questions };
    });
    setNotice({ text: `Вопрос №${index + 1} скопирован`, tone: "success" });
  };

  const uploadCover = async (file?: File) => {
    if (!file || coverUploading) return;
    setCoverUploading(true);
    try {
      const { path } = await quizService.upload(file);
      change((current) => ({ ...current, coverImage: path }));
      setNotice({ text: "Обложка загружена", tone: "success" });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Ошибка загрузки обложки", tone: "error" });
    } finally {
      setCoverUploading(false);
      if (coverRef.current) coverRef.current.value = "";
    }
  };

  const importJson = async (file?: File) => {
    if (!file) return;
    try {
      const parsed = importedQuiz(JSON.parse(await file.text()), categories);
      change(parsed);
      setCustomCategory(Boolean(parsed.newCategory));
      setPage(1);
      setSearch("");
      setFilter("all");
      setNotice({ text: "Квиз импортирован. Проверьте его и сохраните как новый.", tone: "success" });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Некорректный JSON-файл", tone: "error" });
    } finally {
      if (importRef.current) importRef.current.value = "";
    }
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(portableQuiz(quiz), null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${quiz.title.trim().replace(/[\\/:*?"<>|]+/g, "-") || "thinktap-quiz"}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    setNotice({ text: "JSON-файл квиза подготовлен", tone: "success" });
  };

  const applyDefaults = () => {
    change((current) => ({ ...current, questions: current.questions.map((question) => ({ ...question, timeLimit: current.defaultTime, points: current.defaultPoints })) }));
    setNotice({ text: "Время и баллы применены ко всем вопросам", tone: "success" });
  };

  const controlsDisabled = deleting || saveState === "saving";
  const saveText = deleting ? "Удаляем квиз…" : saveState === "saving" ? "Сохраняем изменения…" : saveState === "error" ? "Ошибка сохранения" : saveState === "dirty" ? "Есть несохранённые изменения" : "Все изменения сохранены";
  const SaveIcon = saveState === "saving" ? LoaderCircle : saveState === "error" ? AlertCircle : saveState === "dirty" ? Save : Check;

  if (loading) return <div className="app-shell grid min-h-screen place-items-center text-white"><div className="text-center"><LoaderCircle className="mx-auto mb-4 animate-spin" size={34} /><p>Загрузка редактора…</p></div></div>;

  return <main className="app-shell quiz-editor quiz-builder min-h-screen p-3 text-white sm:p-5 lg:p-6">
    <div className="mx-auto max-w-[1840px]">
      <header className="quiz-builder-header mb-5 flex flex-wrap items-center gap-3 rounded-[1.65rem] p-3 sm:p-4">
        <Link className="quiz-icon-button" to="/quizzes" aria-label="Вернуться к моим квизам"><ArrowLeft /></Link>
        <div className="min-w-[220px] flex-1">
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold text-white sm:text-2xl">{quiz.id ? "Редактор квиза" : "Новый квиз"}</h1><span className={`quiz-status-pill quiz-status-pill--${quiz.status}`}>{quiz.status === "published" ? "Опубликован" : "Черновик"}</span></div>
          <p className={`quiz-save-state quiz-save-state--${saveState}`}><SaveIcon className={saveState === "saving" ? "animate-spin" : ""} size={14} />{saveText}<span className="hidden sm:inline"> • автосохранение через 5 секунд</span></p>
        </div>
        <button className="quiz-secondary-button" type="button" onClick={() => importRef.current?.click()} disabled={controlsDisabled}><Upload size={17} />Импорт</button>
        <input ref={importRef} className="hidden" type="file" accept="application/json,.json" onChange={(event) => void importJson(event.target.files?.[0])} />
        <button className="quiz-secondary-button" type="button" onClick={exportJson} disabled={deleting}><Download size={17} />Экспорт</button>
        <button id="quiz-save-draft" className="quiz-secondary-button" type="button" onClick={() => void save(quiz.status)} disabled={controlsDisabled}><Save size={17} />Сохранить</button>
        <button className="quiz-publish-button" type="button" onClick={() => void save("published")} disabled={controlsDisabled}>{saveState === "saving" ? <LoaderCircle className="animate-spin" size={18} /> : <Sparkles size={18} />}Опубликовать</button>
      </header>

      {notice && <div className={`quiz-notice quiz-notice--${notice.tone} mb-4`} role={notice.tone === "error" ? "alert" : "status"}><span>{notice.text}</span><button type="button" aria-label="Закрыть сообщение" onClick={() => setNotice(null)}><X size={18} /></button></div>}

      <div className="grid gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
        <aside className="space-y-4 xl:sticky xl:top-5 xl:max-h-[calc(100vh-40px)] xl:overflow-y-auto xl:pr-1">
          <section className="quiz-panel rounded-[1.75rem] p-5">
            <div className="quiz-section-heading"><div><span>Основное</span><h2>Информация о квизе</h2></div><Palette /></div>
            <div className="mt-5 space-y-4">
              <label className="quiz-label">Название квиза <span className="text-rose-100">*</span><input className="quiz-input" required maxLength={160} placeholder="Например, Тайны космоса" value={quiz.title} onChange={(event) => change({ ...quiz, title: event.target.value })} disabled={controlsDisabled} /><small>{quiz.title.length} / 160</small></label>
              <label className="quiz-label">Короткое описание<textarea className="quiz-input min-h-24 resize-y" maxLength={4000} placeholder="О чём этот квиз и кому он подойдёт?" value={quiz.description} onChange={(event) => change({ ...quiz, description: event.target.value })} disabled={controlsDisabled} /></label>
              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white/10 p-1" role="group" aria-label="Способ выбора категории">
                <button className={`quiz-segment ${!customCategory ? "quiz-segment--active" : ""}`} type="button" disabled={controlsDisabled} onClick={() => { setCustomCategory(false); change({ ...quiz, newCategory: "" }); }}>Из списка</button>
                <button className={`quiz-segment ${customCategory ? "quiz-segment--active" : ""}`} type="button" disabled={controlsDisabled} onClick={() => { setCustomCategory(true); change({ ...quiz, categoryId: null }); }}>Новая</button>
              </div>
              {customCategory ? <label className="quiz-label">Новая категория<input className="quiz-input" maxLength={80} placeholder="Например, География" value={quiz.newCategory || ""} onChange={(event) => change({ ...quiz, newCategory: event.target.value, categoryId: null })} disabled={controlsDisabled} /></label> : <label className="quiz-label">Категория<select className="quiz-input" value={quiz.categoryId || ""} onChange={(event) => change({ ...quiz, categoryId: event.target.value ? Number(event.target.value) : null, newCategory: "" })} disabled={controlsDisabled}><option value="">Без категории</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>}
              <label className="quiz-label">Цвет темы<div className="quiz-color-field"><input type="color" value={quiz.themeColor} onChange={(event) => change({ ...quiz, themeColor: event.target.value })} disabled={controlsDisabled} /><input className="quiz-input" value={quiz.themeColor} maxLength={7} pattern="^#[0-9a-fA-F]{6}$" onChange={(event) => change({ ...quiz, themeColor: event.target.value })} disabled={controlsDisabled} /></div></label>
            </div>
          </section>

          <section className="quiz-panel rounded-[1.75rem] p-5">
            <div className="quiz-section-heading"><div><span>Оформление</span><h2>Обложка квиза</h2></div><ImagePlus /></div>
            <button className={`quiz-cover ${quiz.coverImage ? "quiz-cover--filled" : ""}`} type="button" onClick={() => coverRef.current?.click()} disabled={coverUploading || controlsDisabled}>
              {quiz.coverImage ? <><img src={mediaUrl(quiz.coverImage)} alt="Обложка квиза" /><span className="quiz-cover-overlay"><ImagePlus size={20} />Заменить изображение</span></> : <span><ImagePlus size={28} /><strong>Загрузить обложку</strong><small>PNG, JPG или WEBP • до 5 МБ</small></span>}
              {coverUploading && <span className="quiz-cover-loading"><LoaderCircle className="animate-spin" />Загрузка…</span>}
            </button>
            <input ref={coverRef} className="hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void uploadCover(event.target.files?.[0])} />
            {quiz.coverImage && <button className="mt-3 flex items-center gap-2 text-sm text-white/70 transition hover:text-white" type="button" disabled={controlsDisabled} onClick={() => change({ ...quiz, coverImage: null })}><Trash2 size={15} />Удалить обложку</button>}
          </section>

          <section className="quiz-panel rounded-[1.75rem] p-5">
            <div className="quiz-section-heading"><div><span>По умолчанию</span><h2>Настройки вопросов</h2></div><Layers3 /></div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <label className="quiz-small-field">Время, секунд<input type="number" min="5" max="600" value={quiz.defaultTime} onChange={(event) => change({ ...quiz, defaultTime: Math.min(600, Math.max(5, Number(event.target.value))) })} disabled={controlsDisabled} /></label>
              <label className="quiz-small-field">Баллы<input type="number" min="0" max="100000" value={quiz.defaultPoints} onChange={(event) => change({ ...quiz, defaultPoints: Math.min(100000, Math.max(0, Number(event.target.value))) })} disabled={controlsDisabled} /></label>
            </div>
            <button className="quiz-secondary-button mt-3 w-full" type="button" onClick={applyDefaults} disabled={controlsDisabled}>Применить ко всем вопросам</button>
            <div className="quiz-completion mt-5"><div className="flex items-center justify-between"><span>Готовность квиза</span><strong>{completion}%</strong></div><div><span style={{ width: `${completion}%` }} /></div></div>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center"><div className="quiz-mini-stat"><dt>Вопросов</dt><dd>{quiz.questions.length}</dd></div><div className="quiz-mini-stat"><dt>Время</dt><dd>{Math.round(quiz.questions.reduce((sum, question) => sum + question.timeLimit, 0) / 60)} мин</dd></div><div className="quiz-mini-stat"><dt>Баллов</dt><dd>{quiz.questions.reduce((sum, question) => sum + question.points, 0)}</dd></div></dl>
            {quiz.status === "published" && <button className="quiz-secondary-button mt-4 w-full" type="button" onClick={() => void save("draft")} disabled={controlsDisabled}>Вернуть в черновики</button>}
            {quiz.id && <button className="quiz-danger-button mt-5 w-full" type="button" onClick={() => setDeleteDialog(true)} disabled={controlsDisabled}><Trash2 size={17} />Удалить квиз</button>}
          </section>
        </aside>

        <section className="min-w-0">
          <div className="quiz-panel quiz-toolbar mb-4 rounded-[1.75rem] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs uppercase tracking-[.16em] text-white/55">Конструктор</p><h2 className="mt-1 text-xl font-semibold">Вопросы <span className="text-white/55">{quiz.questions.length}</span></h2></div><div className="flex flex-wrap gap-2"><button className="quiz-secondary-button" type="button" disabled={controlsDisabled} onClick={() => change((current) => ({ ...current, questions: current.questions.map((question) => ({ ...question, collapsed: !current.questions.every((item) => item.collapsed) })) }))}><ChevronsDownUp size={17} />{quiz.questions.every((question) => question.collapsed) ? "Развернуть все" : "Свернуть все"}</button><button className="quiz-publish-button" type="button" disabled={controlsDisabled} onClick={addQuestion}><Plus size={18} />Добавить вопрос</button></div></div>
            <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_220px_135px]">
              <label className="quiz-search"><Search size={18} /><span className="sr-only">Поиск по вопросам</span><input placeholder="Найти вопрос по тексту…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} disabled={deleting} />{search && <button type="button" aria-label="Очистить поиск" onClick={() => setSearch("")}><X size={16} /></button>}</label>
              <label><span className="sr-only">Фильтр вопросов</span><select className="quiz-input" value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }} disabled={deleting}><option value="all">Все вопросы</option><option value="image">С изображением</option><option value="no-image">Без изображения</option><option value="required">Обязательные</option></select></label>
              <label><span className="sr-only">Вопросов на странице</span><select className="quiz-input" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} disabled={deleting}>{[5, 10, 20, 50, 100].map((size) => <option key={size} value={size}>{size} на стр.</option>)}</select></label>
            </div>
          </div>

          <div className="space-y-4">
            {visible.map(({ q, index }) => <QuestionCard key={q.clientId} question={q} index={index} totalQuestions={quiz.questions.length} disabled={controlsDisabled} onChange={(next) => updateQuestion(index, next)} onCopy={() => copyQuestion(q, index)} onDelete={() => change((current) => ({ ...current, questions: current.questions.filter((_, itemIndex) => itemIndex !== index) }))} onDrop={move} />)}
            {!visible.length && <div className="quiz-panel rounded-[1.75rem] p-12 text-center"><Search className="mx-auto mb-4 text-white/55" size={34} /><h3 className="text-lg font-semibold">Вопросы не найдены</h3><p className="mt-2 text-sm text-white/65">Измените поиск или фильтр.</p><button className="quiz-secondary-button mt-5" type="button" onClick={() => { setSearch(""); setFilter("all"); }}>Сбросить фильтры</button></div>}
          </div>
          <button className="quiz-add-button mt-4" type="button" onClick={addQuestion} disabled={controlsDisabled}><Plus />Добавить следующий вопрос</button>

          {filtered.length > 0 && <nav className="quiz-pagination mt-5" aria-label="Пагинация вопросов"><button type="button" disabled={page === 1} onClick={() => setPage((current) => Math.max(1, current - 1))} aria-label="Предыдущая страница"><ChevronLeft /></button>{paginationItems(page, pages).map((item, index) => item === "ellipsis" ? <span key={`ellipsis-${index}`}>…</span> : <button className={page === item ? "quiz-pagination--active" : ""} type="button" key={item} onClick={() => setPage(item)}>{item}</button>)}<button type="button" disabled={page === pages} onClick={() => setPage((current) => Math.min(pages, current + 1))} aria-label="Следующая страница"><ChevronRight /></button><small>{filtered.length} вопросов</small></nav>}
        </section>
      </div>
    </div>

    {deleteDialog && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeleteDialog(false); }}><section className="quiz-panel w-full max-w-md rounded-[1.75rem] p-6 text-white" role="dialog" aria-modal="true" aria-labelledby="delete-quiz-title"><div className="grid size-12 place-items-center rounded-2xl bg-rose-400/20 text-rose-100"><Trash2 /></div><h2 className="mt-5 text-xl font-semibold" id="delete-quiz-title">Удалить «{quiz.title || "Без названия"}»?</h2><p className="mt-2 text-sm leading-6 text-white/70">Квиз, вопросы и связанные данные будут удалены без возможности восстановления.</p><div className="mt-6 grid grid-cols-2 gap-3"><button className="quiz-secondary-button" type="button" onClick={() => setDeleteDialog(false)} disabled={deleting}>Отмена</button><button className="quiz-danger-button" type="button" onClick={() => void deleteCurrentQuiz()} disabled={deleting}>{deleting ? <LoaderCircle className="animate-spin" size={18} /> : <Trash2 size={18} />}{deleting ? "Удаляем…" : "Удалить"}</button></div></section></div>}
  </main>;
}
