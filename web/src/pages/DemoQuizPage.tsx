import { motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Clock3,
  Flag,
  LogOut,
  Menu,
  RotateCcw,
  Sparkles,
  Trophy
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import Sidebar from "../components/dashboard/Sidebar";
import NotificationBell from "../components/dashboard/NotificationBell";
import { mediaUrl, quizService } from "../services/quizService";
import type { QuestionType } from "../types/quiz";

type DemoAnswer = {
  id: string;
  text: string;
};

type DemoQuestion = {
  id: number;
  text: string;
  points: number;
  category: string;
  answers: DemoAnswer[];
  correctAnswerId?: string;
  correctAnswerIds?: string[];
  type?: QuestionType;
  image?: string | null;
};

type PlayQuizInfo = {
  title: string;
  status: string;
  category: string;
  coverImage?: string | null;
};

const demoQuiz: PlayQuizInfo = {
  title: "История России",
  status: "Демо",
  category: "История"
};

const demoQuestions: DemoQuestion[] = [
  {
    id: 1,
    text: "Кто считается основателем Древнерусского государства?",
    points: 2,
    category: "История",
    answers: [
      { id: "a", text: "Рюрик" },
      { id: "b", text: "Ярослав Мудрый" },
      { id: "c", text: "Владимир Мономах" },
      { id: "d", text: "Иван Калита" }
    ],
    correctAnswerId: "a"
  },
  {
    id: 2,
    text: "В каком году произошло Крещение Руси?",
    points: 2,
    category: "История",
    answers: [
      { id: "a", text: "862" },
      { id: "b", text: "988" },
      { id: "c", text: "1147" },
      { id: "d", text: "1240" }
    ],
    correctAnswerId: "b"
  },
  {
    id: 3,
    text: "В каком году началась Великая Отечественная война?",
    points: 2,
    category: "История",
    answers: [
      { id: "a", text: "1939" },
      { id: "b", text: "1941" },
      { id: "c", text: "1943" },
      { id: "d", text: "1945" }
    ],
    correctAnswerId: "b"
  },
  {
    id: 4,
    text: "Как назывался первый русский печатный букварь?",
    points: 3,
    category: "История",
    answers: [
      { id: "a", text: "Азбука" },
      { id: "b", text: "Апостол" },
      { id: "c", text: "Домострой" },
      { id: "d", text: "Летописец" }
    ],
    correctAnswerId: "a"
  },
  {
    id: 5,
    text: "Кто основал Санкт-Петербург?",
    points: 2,
    category: "История",
    answers: [
      { id: "a", text: "Иван Грозный" },
      { id: "b", text: "Екатерина II" },
      { id: "c", text: "Пётр I" },
      { id: "d", text: "Александр I" }
    ],
    correctAnswerId: "c"
  },
  {
    id: 6,
    text: "В каком году состоялась Бородинская битва?",
    points: 3,
    category: "История",
    answers: [
      { id: "a", text: "1709" },
      { id: "b", text: "1812" },
      { id: "c", text: "1825" },
      { id: "d", text: "1853" }
    ],
    correctAnswerId: "b"
  },
  {
    id: 7,
    text: "Какой город был столицей России до Санкт-Петербурга?",
    points: 2,
    category: "История",
    answers: [
      { id: "a", text: "Москва" },
      { id: "b", text: "Киев" },
      { id: "c", text: "Новгород" },
      { id: "d", text: "Владимир" }
    ],
    correctAnswerId: "a"
  },
  {
    id: 8,
    text: "Кто был первым русским императором?",
    points: 2,
    category: "История",
    answers: [
      { id: "a", text: "Алексей Михайлович" },
      { id: "b", text: "Пётр I" },
      { id: "c", text: "Николай I" },
      { id: "d", text: "Александр II" }
    ],
    correctAnswerId: "b"
  },
  {
    id: 9,
    text: "В каком году был запущен первый искусственный спутник Земли?",
    points: 3,
    category: "История",
    answers: [
      { id: "a", text: "1945" },
      { id: "b", text: "1957" },
      { id: "c", text: "1961" },
      { id: "d", text: "1969" }
    ],
    correctAnswerId: "b"
  },
  {
    id: 10,
    text: "Кто стал первым человеком в мировой истории, совершившим полёт в космос?",
    points: 3,
    category: "История",
    answers: [
      { id: "a", text: "Алексей Леонов" },
      { id: "b", text: "Сергей Королёв" },
      { id: "c", text: "Юрий Гагарин" },
      { id: "d", text: "Герман Титов" }
    ],
    correctAnswerId: "c"
  }
];

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export default function DemoQuizPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { id } = useParams();
  const isDemo = !id;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [quizInfo, setQuizInfo] = useState<PlayQuizInfo>(demoQuiz);
  const [questions, setQuestions] = useState<DemoQuestion[]>(isDemo ? demoQuestions : []);
  const [loading, setLoading] = useState(!isDemo);
  const [loadError, setLoadError] = useState("");
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string[]>>({});
  const [skippedQuestions, setSkippedQuestions] = useState<Set<number>>(new Set());
  const [elapsedTime, setElapsedTime] = useState(0);
  const [isFinished, setIsFinished] = useState(false);

  const name = user?.nickname || "Михаил";
  const currentQuestion = questions[currentQuestionIndex];
  const answeredCount = Object.values(selectedAnswers).filter((answer) => answer.some((value) => value.trim())).length;
  const visitedProgress = isFinished
    ? 100
    : Math.round(((currentQuestionIndex + 1) / Math.max(questions.length, 1)) * 100);

  const isCorrect = (question: DemoQuestion) => {
    const selected = selectedAnswers[question.id] ?? [];
    if (question.type === "text") {
      const expected = question.answers.find((answer) => (
        (question.correctAnswerIds ?? [question.correctAnswerId]).includes(answer.id)
      ))?.text.trim().toLocaleLowerCase("ru");
      return Boolean(expected && selected[0]?.trim().toLocaleLowerCase("ru") === expected);
    }
    const correct = (question.correctAnswerIds ?? [question.correctAnswerId]).filter(Boolean) as string[];
    return selected.length === correct.length && correct.every((answerId) => selected.includes(answerId));
  };

  const score = useMemo(
    () => questions.reduce((total, question) => (
      isCorrect(question) ? total + question.points : total
    ), 0),
    [questions, selectedAnswers]
  );

  const correctAnswers = useMemo(
    () => questions.filter(isCorrect).length,
    [questions, selectedAnswers]
  );

  const maxScore = useMemo(
    () => questions.reduce((total, question) => total + question.points, 0),
    [questions]
  );

  useEffect(() => {
    if (isDemo) {
      setQuizInfo(demoQuiz);
      setQuestions(demoQuestions);
      setLoading(false);
      setLoadError("");
      return;
    }

    const quizId = Number(id);
    if (!Number.isInteger(quizId) || quizId <= 0) {
      setLoadError("Некорректный идентификатор квиза.");
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError("");
    void quizService.get(quizId).then((quiz) => {
      if (cancelled) return;
      const loadedQuestions: DemoQuestion[] = quiz.questions.map((question, questionIndex) => {
        const questionId = question.id ?? questionIndex + 1;
        const answers = question.answers.map((answer, answerIndex) => ({
          id: String(answer.id ?? `${questionId}-${answerIndex}`),
          text: answer.text
        }));
        const correctAnswerIds = question.answers.flatMap((answer, answerIndex) => (
          answer.isCorrect ? [String(answer.id ?? `${questionId}-${answerIndex}`)] : []
        ));
        return {
          id: questionId,
          text: question.title,
          points: question.points,
          category: quiz.categoryName || "Без категории",
          answers,
          correctAnswerIds,
          type: question.type,
          image: question.image
        };
      });
      if (!loadedQuestions.length) throw new Error("В квизе пока нет вопросов.");
      setQuizInfo({
        title: quiz.title,
        status: quiz.status === "published" ? "Опубликован" : "Черновик",
        category: quiz.categoryName || "Без категории",
        coverImage: quiz.coverImage
      });
      setQuestions(loadedQuestions);
      setCurrentQuestionIndex(0);
      setSelectedAnswers({});
      setSkippedQuestions(new Set());
      setElapsedTime(0);
      setIsFinished(false);
    }).catch((reason) => {
      if (!cancelled) setLoadError(reason instanceof Error ? reason.message : "Не удалось загрузить квиз.");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [id, isDemo]);

  useEffect(() => {
    if (loading || loadError || isFinished) return;
    const timer = window.setInterval(() => setElapsedTime((time) => time + 1), 1000);
    return () => window.clearInterval(timer);
  }, [isFinished, loadError, loading]);

  const selectAnswer = (answerId: string) => {
    if (!currentQuestion) return;
    setSelectedAnswers((answers) => {
      if (currentQuestion.type === "multiple") {
        const current = answers[currentQuestion.id] ?? [];
        const next = current.includes(answerId)
          ? current.filter((idToKeep) => idToKeep !== answerId)
          : [...current, answerId];
        return { ...answers, [currentQuestion.id]: next };
      }
      return { ...answers, [currentQuestion.id]: [answerId] };
    });
    setSkippedQuestions((skipped) => {
      const next = new Set(skipped);
      next.delete(currentQuestion.id);
      return next;
    });
  };

  const enterTextAnswer = (value: string) => {
    if (!currentQuestion) return;
    setSelectedAnswers((answers) => ({ ...answers, [currentQuestion.id]: [value] }));
    setSkippedQuestions((skipped) => {
      const next = new Set(skipped);
      next.delete(currentQuestion.id);
      return next;
    });
  };

  const moveForward = () => {
    if (currentQuestionIndex === questions.length - 1) {
      setIsFinished(true);
      return;
    }
    setCurrentQuestionIndex((index) => index + 1);
  };

  const skipQuestion = () => {
    if (!currentQuestion) return;
    if (!selectedAnswers[currentQuestion.id]?.some((answer) => answer.trim())) {
      setSkippedQuestions((skipped) => new Set(skipped).add(currentQuestion.id));
    }
    moveForward();
  };

  const restartQuiz = () => {
    setCurrentQuestionIndex(0);
    setSelectedAnswers({});
    setSkippedQuestions(new Set());
    setElapsedTime(0);
    setIsFinished(false);
  };

  if (loading || loadError || !currentQuestion) {
    return (
      <div className="app-shell grid min-h-screen place-items-center p-6">
        <section className="quiz-play-glass w-full max-w-xl rounded-[28px] p-10 text-center text-white">
          {loading ? (
            <>
              <div className="mx-auto size-10 animate-spin rounded-full border-4 border-white/25 border-t-white" />
              <h1 className="mt-5 text-2xl font-semibold">Загружаем квиз…</h1>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-semibold">Не удалось открыть квиз</h1>
              <p className="mt-3 text-white/75">{loadError || "В квизе пока нет вопросов."}</p>
              <Link className="quiz-play-primary mt-6 px-6" to="/quizzes">Вернуться к квизам</Link>
            </>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="app-shell dashboard-shell quiz-play-shell h-screen overflow-hidden p-4 sm:p-6">
      <div className="mx-auto grid h-full max-w-[1680px] gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} name={name} />

        <main className="quiz-play-main min-w-0 overflow-y-auto overflow-x-hidden py-2 lg:h-[calc(100vh-32px)] lg:pr-2">
          <header className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                className="dashboard-glass grid size-11 shrink-0 place-items-center rounded-2xl text-white lg:hidden"
                type="button"
                aria-label="Открыть меню"
                onClick={() => setSidebarOpen(true)}
              >
                <Menu size={21} />
              </button>
              <Link className="quiz-play-back" to="/quizzes">
                <ArrowLeft size={20} />
                Назад к квизам
              </Link>
            </div>
            <NotificationBell className="quiz-play-notifications" />
          </header>

          <motion.section
            className="quiz-play-glass quiz-play-overview"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="quiz-play-cover" aria-hidden="true">
              {quizInfo.coverImage
                ? <img src={mediaUrl(quizInfo.coverImage)} alt="" />
                : <Sparkles size={34} />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <h1>{quizInfo.title}</h1>
                <span className="quiz-play-status">{quizInfo.status}</span>
              </div>
              <p>{questions.length} вопросов • {quizInfo.category}</p>
              <div className="quiz-play-progress" aria-label={`Пройдено ${visitedProgress}%`}>
                <span style={{ width: `${visitedProgress}%` }} />
              </div>
            </div>
            <button className="quiz-play-exit" type="button" onClick={() => navigate("/quizzes")}>
              <LogOut size={18} />
              Выйти из квиза
            </button>
          </motion.section>

          <div className="quiz-play-layout">
            <section className="min-w-0">
              {isFinished ? (
                <motion.article
                  className="quiz-play-glass quiz-result-card"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                >
                  <span className="quiz-result-icon"><Trophy size={42} /></span>
                  <p className="quiz-result-kicker">{isDemo ? "Результат демо-квиза" : `Результат: ${quizInfo.title}`}</p>
                  <h2>Квиз завершён</h2>
                  <p className="quiz-result-subtitle">Вы прошли все вопросы. Результаты рассчитаны для текущего прохождения.</p>

                  <div className="quiz-result-stats">
                    <div><strong>{correctAnswers} из {questions.length}</strong><span>Правильных ответов</span></div>
                    <div><strong>{score} из {maxScore}</strong><span>Набрано баллов</span></div>
                    <div><strong>{Math.round((correctAnswers / questions.length) * 100)}%</strong><span>Точность</span></div>
                    <div><strong>{formatTime(elapsedTime)}</strong><span>Время прохождения</span></div>
                  </div>

                  <div className="quiz-result-actions">
                    <button className="quiz-play-primary" type="button" onClick={() => navigate("/dashboard")}>
                      Вернуться в меню
                    </button>
                    <button className="quiz-play-secondary" type="button" onClick={restartQuiz}>
                      <RotateCcw size={18} />
                      Пройти ещё раз
                    </button>
                  </div>
                </motion.article>
              ) : (
                <motion.article
                  className="quiz-play-glass quiz-question-card"
                  key={currentQuestion.id}
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <div className="quiz-question-meta">
                    <span>Вопрос {currentQuestionIndex + 1} из {questions.length}</span>
                    <span className="quiz-points-badge">{currentQuestion.points} балла</span>
                  </div>
                  <h2>{currentQuestion.text}</h2>

                  {currentQuestion.image && <img className="quiz-question-image" src={mediaUrl(currentQuestion.image)} alt="Иллюстрация к вопросу" />}

                  {currentQuestion.type === "text" ? (
                    <label className="quiz-text-answer">
                      <span>Ваш ответ</span>
                      <input
                        type="text"
                        value={selectedAnswers[currentQuestion.id]?.[0] ?? ""}
                        placeholder="Введите ответ"
                        autoComplete="off"
                        onChange={(event) => enterTextAnswer(event.target.value)}
                      />
                    </label>
                  ) : (
                    <div className="quiz-answer-list" role={currentQuestion.type === "multiple" ? "group" : "radiogroup"} aria-label="Варианты ответа">
                      {currentQuestion.answers.map((answer, index) => {
                        const selected = selectedAnswers[currentQuestion.id]?.includes(answer.id) ?? false;
                        return (
                          <button
                            className={`quiz-answer ${selected ? "quiz-answer--selected" : ""}`}
                            type="button"
                            role={currentQuestion.type === "multiple" ? "checkbox" : "radio"}
                            aria-checked={selected}
                            key={answer.id}
                            onClick={() => selectAnswer(answer.id)}
                          >
                            <span className="quiz-answer-letter">{String.fromCharCode(1040 + index)}</span>
                            <span className="quiz-answer-text">{answer.text}</span>
                            <span className={`quiz-answer-radio ${currentQuestion.type === "multiple" ? "quiz-answer-radio--square" : ""}`}>{selected && <Check size={15} strokeWidth={3} />}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="quiz-question-actions">
                    <button
                      className="quiz-play-primary"
                      type="button"
                      disabled={!selectedAnswers[currentQuestion.id]?.some((answer) => answer.trim())}
                      onClick={moveForward}
                    >
                      {currentQuestionIndex === questions.length - 1 ? "Завершить" : "Далее"}
                    </button>
                    <button className="quiz-play-secondary" type="button" onClick={skipQuestion}>
                      <Flag size={18} />
                      Пропустить
                    </button>
                  </div>
                </motion.article>
              )}
            </section>

            <aside className="quiz-play-aside" aria-label="Состояние квиза">
              <section className="quiz-play-glass quiz-side-card">
                <h2>Ваш прогресс</h2>
                <div className="quiz-progress-summary">
                  <div
                    className="quiz-progress-circle"
                    style={{ "--progress": `${visitedProgress * 3.6}deg` } as React.CSSProperties}
                  >
                    <span>{visitedProgress}%</span>
                  </div>
                  <div>
                    <strong>{Math.min(currentQuestionIndex + 1, questions.length)} из {questions.length} вопросов</strong>
                    <span>{score} баллов</span>
                    <small>Лучший результат: 0%</small>
                  </div>
                </div>
              </section>

              <section className="quiz-play-glass quiz-side-card">
                <h2>Навигация по вопросам</h2>
                <div className="quiz-question-grid">
                  {questions.map((question, index) => {
                    const answered = selectedAnswers[question.id]?.some((answer) => answer.trim()) ?? false;
                    const skipped = skippedQuestions.has(question.id);
                    const current = !isFinished && index === currentQuestionIndex;
                    const state = answered ? "answered" : skipped ? "skipped" : "unanswered";
                    return (
                      <button
                        className={`quiz-nav-number quiz-nav-number--${state} ${current ? "quiz-nav-number--current" : ""}`}
                        type="button"
                        key={question.id}
                        aria-label={`Перейти к вопросу ${index + 1}`}
                        aria-current={current ? "step" : undefined}
                        onClick={() => {
                          setCurrentQuestionIndex(index);
                          setIsFinished(false);
                        }}
                      >
                        {index + 1}
                      </button>
                    );
                  })}
                </div>
                <div className="quiz-nav-legend">
                  <span><i className="answered" />Отвечен</span>
                  <span><i className="current" />Текущий</span>
                  <span><i />Не отвечен</span>
                </div>
              </section>

              <section className="quiz-play-glass quiz-side-card">
                <h2>Время</h2>
                <div className="quiz-time-row">
                  <span className="quiz-time-icon"><Clock3 size={22} /></span>
                  <div><strong>{formatTime(elapsedTime)}</strong><span>Общее время</span></div>
                </div>
                <div className="quiz-time-average">
                  <span>Среднее время на вопрос</span>
                  <strong>{formatTime(Math.floor(elapsedTime / Math.max(1, answeredCount + skippedQuestions.size)))}</strong>
                </div>
              </section>
            </aside>
          </div>
        </main>
      </div>
    </div>
  );
}
