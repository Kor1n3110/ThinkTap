import { Award, ClipboardPaste, FileText, Plus, Star, UserPlus, UsersRound } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import ActionCard from "../components/dashboard/ActionCard";
import QuizCard from "../components/dashboard/QuizCard";
import Sidebar from "../components/dashboard/Sidebar";
import StatsCard from "../components/dashboard/StatsCard";
import TopBar from "../components/dashboard/TopBar";
import { quizService } from "../services/quizService";
import { liveService } from "../services/liveService";
import type { QuizSummary } from "../types/quiz";
import { extractRoomCode, normalizeRoomCodeInput, readRoomCodeFromClipboard } from "../utils/roomCode";

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [roomCode, setRoomCode] = useState("");
  const [joinMessage, setJoinMessage] = useState("");
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [quizzesLoading, setQuizzesLoading] = useState(true);
  const name = user?.nickname || "Михаил";

  useEffect(() => { void quizService.list().then(setQuizzes).finally(() => setQuizzesLoading(false)); }, []);

  const stats = [
    { icon: FileText, label: "Создано квизов", value: String(quizzes.filter((quiz) => !quiz.isSystem).length) },
    { icon: UsersRound, label: "Проведено игр", value: "0" },
    { icon: Award, label: "Всего участников", value: "0" },
    { icon: Star, label: "Средняя оценка", value: "—" }
  ];

  const shareQuiz = async (quiz: QuizSummary) => {
    try {
      const room = await liveService.createRoom(quiz.id);
      const invitationUrl = `${window.location.origin}/join?code=${room.code}`;
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(invitationUrl).catch(() => undefined);
      navigate(`/live/${room.code}/host`);
    } catch (reason) {
      setJoinMessage(reason instanceof Error ? reason.message : "Не удалось создать комнату");
    }
  };

  const pasteRoomLink = async () => {
    try {
      setRoomCode(await readRoomCodeFromClipboard());
      setJoinMessage("");
    } catch (reason) {
      setJoinMessage(reason instanceof Error ? reason.message : "Не удалось прочитать буфер обмена");
    }
  };

  return <div className="app-shell dashboard-shell min-h-screen p-4 sm:p-6">
    <div className="mx-auto grid max-w-[1680px] gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} name={name} />
      <main className="min-w-0 py-2 lg:h-[calc(100vh-32px)] lg:overflow-y-auto lg:pr-2">
        <TopBar name={name} onMenu={() => setSidebarOpen(true)} />

        <section className="mt-8 grid gap-5 md:grid-cols-2" aria-label="Быстрые действия">
          <ActionCard title="Создать квиз" description="Создайте новый квиз и добавьте вопросы." icon={Plus}>
            <Link className="dashboard-button flex w-full items-center justify-center bg-[#526f9e] hover:bg-[#607dab]" to="/quizzes/new">Создать</Link>
          </ActionCard>
          <ActionCard title="Присоединиться к игре" description="Введите код комнаты или вставьте ссылку приглашения." icon={UserPlus} delay={.08}>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
              <label>
                <span className="sr-only">Код или ссылка на комнату</span>
                <input className="h-12 w-full rounded-2xl border border-white/25 bg-white/16 px-4 text-white outline-none placeholder:text-white/55 focus:border-white/60 focus:bg-white/22" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Код комнаты" value={roomCode} onChange={(event) => { setRoomCode(normalizeRoomCodeInput(event.target.value)); setJoinMessage(""); }} onPaste={(event) => { event.preventDefault(); const next = extractRoomCode(event.clipboardData.getData("text")); if (next) { setRoomCode(next); setJoinMessage(""); } else setJoinMessage("Вставьте ссылку приглашения или шестизначный код."); }} />
              </label>
              <button className="dashboard-button flex items-center justify-center gap-2 border border-white/22 bg-white/14 px-4 hover:bg-white/22" type="button" onClick={() => void pasteRoomLink()}><ClipboardPaste size={17} />Вставить</button>
              <button className="dashboard-button bg-[#806aa8] px-6 hover:bg-[#9079b7]" type="button" disabled={roomCode.length !== 6} onClick={() => navigate(`/join?code=${roomCode}`)}>Присоединиться</button>
            </div>
            {joinMessage && <p className="mt-3 text-sm text-white/75">{joinMessage}</p>}
          </ActionCard>
        </section>

        <section className="mt-9" aria-labelledby="quizzes-title">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-2xl font-semibold text-white" id="quizzes-title">Мои квизы</h2>
            <Link className="text-sm text-white/80 transition hover:text-white" to="/quizzes">Смотреть все &gt;</Link>
          </div>
          {quizzesLoading ? <div className="quiz-panel rounded-3xl p-8 text-center">Загрузка квизов…</div> : quizzes.length ? <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {quizzes.slice(0, 3).map((quiz, index) => <QuizCard key={quiz.id} title={quiz.title} questions={quiz.questionCount} participants={quiz.participantCount} status={quiz.status === "published" ? "Опубликован" : "Черновик"} accent={index % 2 ? "from-violet-300/70 to-pink-300/70" : "from-blue-300/70 to-violet-300/70"} delay={.12 + index * .07} isSystem={quiz.isSystem} onShare={quiz.status === "published" ? () => void shareQuiz(quiz) : undefined} onPlay={() => navigate(`/quizzes/${quiz.id}/play`)} onOpen={quiz.isSystem ? undefined : () => navigate(`/quizzes/${quiz.id}/edit`)} />)}
          </div> : <div className="quiz-panel rounded-3xl p-8 text-center"><p>У вас пока нет квизов.</p></div>}
        </section>

        <motion.section className="dashboard-glass mt-9 rounded-[1.75rem] p-6 text-white sm:p-7" aria-labelledby="stats-title" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .3 }}>
          <h2 className="mb-5 text-xl font-semibold text-white" id="stats-title">Ваша статистика</h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{stats.map((stat) => <StatsCard key={stat.label} {...stat} />)}</div>
        </motion.section>
      </main>
    </div>
  </div>;
}
