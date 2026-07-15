import { Check, Crown, LogOut, Send, UsersRound, Wifi, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { connectLiveSocket, liveService, type LiveRoomState } from "../services/liveService";
import { mediaUrl } from "../services/quizService";

function remainingSeconds(state: LiveRoomState | null, now: number) {
  if (!state?.question || !state.questionStartedAt) return 0;
  return Math.max(0, state.question.timeLimit - Math.floor((now - new Date(state.questionStartedAt).getTime()) / 1000));
}

export default function LiveParticipantPage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState<LiveRoomState | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [textAnswer, setTextAnswer] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [now, setNow] = useState(Date.now());
  const remaining = remainingSeconds(state, now);

  useEffect(() => {
    if (!liveService.hasParticipantToken(code)) { navigate(`/join?code=${code}`, { replace: true }); return; }
    let active = true;
    void liveService.participantState(code).then((next) => { if (active) { setState(next); setSubmitted(Boolean(next.participantAnswered)); } }).catch(() => { liveService.clearParticipantToken(code); navigate(`/join?code=${code}`, { replace: true }); }).finally(() => active && setLoading(false));
    const disconnect = connectLiveSocket(code, "participant", (next) => {
      setState((previous) => {
        if (previous?.question?.id !== next.question?.id) { setSelectedIds([]); setTextAnswer(""); setError(""); }
        return next;
      });
      setSubmitted(Boolean(next.participantAnswered));
    }, setConnected);
    return () => { active = false; disconnect(); };
  }, [code, navigate]);

  useEffect(() => {
    if (state?.status !== "active") return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [state?.status, state?.question?.id]);

  const toggle = (answerId: number) => {
    if (!state?.question || submitted) return;
    setError("");
    if (state.question.type === "multiple") setSelectedIds((current) => current.includes(answerId) ? current.filter((id) => id !== answerId) : [...current, answerId]);
    else setSelectedIds([answerId]);
  };

  const sendAnswer = async () => {
    if (!state?.question || submitted) return;
    setSending(true); setError("");
    try {
      await liveService.answer(code, selectedIds, textAnswer);
      setSubmitted(true);
      setState(await liveService.participantState(code));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось отправить ответ"); }
    finally { setSending(false); }
  };

  if (loading) return <main className="app-shell live-center-page"><div className="live-loader" /></main>;
  if (!state) return null;

  const canSubmit = !submitted && remaining > 0 && (state.question?.type === "text" ? Boolean(textAnswer.trim()) : selectedIds.length > 0);
  const answeredCount = state.participant?.answeredCount ?? 0;
  const answeredPercent = state.questionCount ? answeredCount / state.questionCount * 100 : 0;

  return <main className="app-shell live-page live-participant-page p-4 sm:p-6">
    <header className="live-topbar">
      <strong className="live-brand">ThinkTap.</strong>
      <div className={`live-connection ${connected ? "is-online" : ""}`}>{connected ? <Wifi size={16} /> : <WifiOff size={16} />}{connected ? "В сети" : "Соединение…"}</div>
    </header>

    <div className="live-participant-layout">
      <section className="live-glass-card live-player-card">
        {state.status === "waiting" && <div className="live-waiting"><span className="live-large-icon"><UsersRound size={40} /></span><p className="live-eyebrow">Комната {state.code}</p><h1>Ожидаем запуска</h1><p className="live-muted">Организатор скоро начнёт квиз «{state.quizTitle}».</p><strong>{state.participantCount} участников подключено</strong></div>}

        {state.status === "active" && state.question && <>
          <div className="live-question-meta"><span>Текущий вопрос: {state.currentQuestionIndex + 1}</span><span className={remaining <= 5 ? "is-danger" : ""}>{remaining} сек.</span></div>
          <div className="live-answer-progress live-participant-progress" aria-label={`Отвечено ${answeredCount} из ${state.questionCount} вопросов`}>
            <span>Ваш прогресс: отвечено {answeredCount} из {state.questionCount}</span>
            <div><i style={{ width: `${answeredPercent}%` }} /></div>
          </div>
          <h1 className="live-player-question">{state.question.title}</h1>
          {state.question.image && <img className="live-question-image" src={mediaUrl(state.question.image)} alt="Иллюстрация к вопросу" />}
          {submitted ? <div className="live-answer-accepted"><Check size={32} /><h2>Ответ принят</h2><p>Ожидайте следующий вопрос. Баллы появятся в таблице лидеров.</p></div> : state.question.type === "text" ? <label className="live-text-answer">Ваш ответ<input autoFocus maxLength={500} value={textAnswer} placeholder="Введите ответ" onChange={(event) => { setTextAnswer(event.target.value); setError(""); }} /></label> : <div className="live-player-answers">{state.question.answers.map((answer, index) => { const selected = selectedIds.includes(answer.id); return <button className={selected ? "is-selected" : ""} type="button" role={state.question?.type === "multiple" ? "checkbox" : "radio"} aria-checked={selected} key={answer.id} onClick={() => toggle(answer.id)}><span>{String.fromCharCode(1040 + index)}</span><strong>{answer.text}</strong><i>{selected && <Check size={15} />}</i></button>; })}</div>}
          {error && <p className="live-error" role="alert">{error}</p>}
          {!submitted && <button className="live-primary-button live-submit-answer" type="button" disabled={!canSubmit || sending} onClick={() => void sendAnswer()}><Send size={19} />{sending ? "Отправляем…" : remaining > 0 ? "Ответить" : "Время истекло"}</button>}
        </>}

        {state.status === "finished" && <div className="live-finished"><Crown size={58} /><p className="live-eyebrow">Игра завершена</p><h1>Ваш результат: {state.participant?.score ?? 0}</h1><p>Ответов отправлено: {state.participant?.answeredCount ?? 0}</p><Link className="live-primary-button" to="/"><LogOut size={18} />На главную</Link></div>}
      </section>

      <aside className="live-glass-card live-leaderboard">
        <div className="live-section-title"><Crown size={21} /><h2>Лидеры</h2></div>
        <ol>{state.leaderboard.slice(0, 10).map((entry) => <li className={entry.id === state.participant?.id ? "is-me" : ""} key={entry.id}><span className="live-rank">{entry.rank}</span><strong>{entry.nickname}</strong><span>{entry.score}</span></li>)}</ol>
      </aside>
    </div>
  </main>;
}
