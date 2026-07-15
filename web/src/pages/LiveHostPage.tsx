import { ArrowLeft, CheckCircle2, Clipboard, Crown, Play, Radio, SkipForward, Square, UsersRound, Wifi, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { connectLiveSocket, liveService, type LiveRoomState } from "../services/liveService";
import { mediaUrl } from "../services/quizService";

function useRemainingTime(state: LiveRoomState | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (state?.status !== "active") return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [state?.status, state?.question?.id]);
  if (!state?.question || !state.questionStartedAt) return 0;
  return Math.max(0, state.question.timeLimit - Math.floor((now - new Date(state.questionStartedAt).getTime()) / 1000));
}

export default function LiveHostPage() {
  const { code = "" } = useParams();
  const [state, setState] = useState<LiveRoomState | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState("");
  const [connected, setConnected] = useState(false);
  const [copied, setCopied] = useState(false);
  const remaining = useRemainingTime(state);

  useEffect(() => {
    let active = true;
    void liveService.hostState(code).then((next) => active && setState(next)).catch((reason) => active && setError(reason instanceof Error ? reason.message : "Комната не найдена")).finally(() => active && setLoading(false));
    const disconnect = connectLiveSocket(code, "host", (next) => setState(next), setConnected);
    return () => { active = false; disconnect(); };
  }, [code]);

  const run = async (name: string, operation: () => Promise<unknown>) => {
    setAction(name); setError("");
    try { await operation(); setState(await liveService.hostState(code)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Ошибка управления игрой"); }
    finally { setAction(""); }
  };

  const copyLink = async () => {
    const invitationUrl = `${window.location.origin}/join?code=${code}`;
    try {
      await navigator.clipboard.writeText(invitationUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Не удалось скопировать ссылку. Скопируйте адрес из строки браузера.");
    }
  };

  if (loading) return <main className="app-shell live-center-page"><div className="live-loader" /></main>;
  if (error && !state) return <main className="app-shell live-center-page p-5"><section className="live-glass-card live-message-card"><h1>Не удалось открыть комнату</h1><p>{error}</p><Link className="live-primary-button" to="/quizzes">К моим квизам</Link></section></main>;

  return <main className="app-shell live-page p-4 sm:p-6">
    <header className="live-topbar">
      <Link className="live-back-link" to="/quizzes"><ArrowLeft size={19} />К квизам</Link>
      <div className={`live-connection ${connected ? "is-online" : ""}`}>{connected ? <Wifi size={16} /> : <WifiOff size={16} />}{connected ? "В сети" : "Переподключение…"}</div>
    </header>

    {state && <div className="live-host-layout">
      <section className="live-glass-card live-stage">
        <div className="live-stage-heading">
          <div><p className="live-eyebrow">Панель ведущего</p><h1>{state.quizTitle}</h1></div>
          <span className={`live-status live-status--${state.status}`}>{state.status === "waiting" ? "Ожидание" : state.status === "active" ? "Идёт игра" : "Завершено"}</span>
        </div>

        {state.status === "waiting" && <div className="live-lobby">
          <p>Код комнаты</p><strong>{state.code}</strong>
          <button className="live-secondary-button" type="button" onClick={() => void copyLink()}><Clipboard size={18} />{copied ? "Ссылка скопирована" : "Скопировать ссылку"}</button>
          <div className="live-lobby-count"><UsersRound />Подключено: {state.participantCount}</div>
          <button className="live-primary-button" type="button" disabled={action === "start" || state.participantCount === 0} onClick={() => void run("start", () => liveService.start(code))}><Play size={19} />{action === "start" ? "Запускаем…" : "Начать квиз"}</button>
        </div>}

        {state.status === "active" && state.question && <div className="live-current-question">
          <div className="live-question-meta"><span>Вопрос {state.currentQuestionIndex + 1} из {state.questionCount}</span><span className={remaining <= 5 ? "is-danger" : ""}>{remaining} сек.</span></div>
          <h2>{state.question.title}</h2>
          {state.question.image && <img src={mediaUrl(state.question.image)} alt="Иллюстрация к вопросу" />}
          {state.question.type !== "text" && <div className="live-host-answers">{state.question.answers.map((answer, index) => <div key={answer.id}><span>{String.fromCharCode(1040 + index)}</span>{answer.text}</div>)}</div>}
          {state.question.type === "text" && <div className="live-text-placeholder">Участники вводят текстовый ответ</div>}
          <div className="live-answer-progress"><span>Ответили {state.answeredCurrent} из {state.participantCount}</span><div><i style={{ width: `${state.participantCount ? state.answeredCurrent / state.participantCount * 100 : 0}%` }} /></div></div>
          <div className="live-host-actions">
            <button className="live-primary-button" type="button" disabled={Boolean(action)} onClick={() => void run("next", () => liveService.next(code))}><SkipForward size={19} />{state.currentQuestionIndex + 1 >= state.questionCount ? "Показать результаты" : "Следующий вопрос"}</button>
            <button className="live-danger-button" type="button" disabled={Boolean(action)} onClick={() => void run("finish", () => liveService.finish(code))}><Square size={17} />Завершить</button>
          </div>
        </div>}

        {state.status === "finished" && <div className="live-finished"><CheckCircle2 size={58} /><h2>Квиз завершён</h2><p>Результаты сохранены в истории.</p><Link className="live-primary-button" to="/history">Открыть историю</Link></div>}
        {error && <p className="live-error" role="alert">{error}</p>}
      </section>

      <aside className="live-glass-card live-leaderboard">
        <div className="live-section-title"><Crown size={21} /><h2>Таблица лидеров</h2></div>
        {!state.leaderboard.length ? <p className="live-muted">Участники появятся здесь после подключения.</p> : <ol>{state.leaderboard.map((entry) => <li key={entry.id}><span className="live-rank">{entry.rank}</span><strong>{entry.nickname}</strong><span>{entry.score}</span></li>)}</ol>}
        <div className="live-room-summary"><Radio size={18} /><span>Комната {state.code}</span></div>
      </aside>
    </div>}
  </main>;
}
