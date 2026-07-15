import { ArrowLeft, ClipboardPaste, LogIn, UsersRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { liveService } from "../services/liveService";
import { useAuth } from "../auth/AuthContext";
import { extractRoomCode, normalizeRoomCodeInput, readRoomCodeFromClipboard } from "../utils/roomCode";

export default function JoinRoomPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [code, setCode] = useState((params.get("code") || "").replace(/\D/g, "").slice(0, 6));
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    if (user) setNickname(user.nickname);
  }, [user]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (code.length !== 6 || nickname.trim().length < 2) return;
    setLoading(true);
    setError("");
    try {
      const result = await liveService.joinRoom(code, nickname.trim());
      liveService.saveParticipantToken(code, result.participantToken);
      navigate(`/live/${code}/play`, { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось войти в комнату");
    } finally {
      setLoading(false);
    }
  };

  const pasteRoomLink = async () => {
    try {
      setCode(await readRoomCodeFromClipboard());
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось прочитать буфер обмена");
    }
  };

  return <main className="app-shell live-center-page p-5">
    <section className="live-glass-card live-join-card">
      <Link className="live-back-link" to="/"><ArrowLeft size={19} />На главную</Link>
      <span className="live-large-icon"><UsersRound size={38} /></span>
      <p className="live-eyebrow">ThinkTap Live</p>
      <h1>Присоединиться к игре</h1>
      <p className="live-muted">Введите код или вставьте ссылку приглашения и подтвердите имя участника.</p>
      <form className="live-join-form" onSubmit={submit}>
        <label>Код комнаты
          <span className="live-code-paste"><input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={code} onChange={(event) => { setCode(normalizeRoomCodeInput(event.target.value)); setError(""); }} onPaste={(event) => { event.preventDefault(); const next = extractRoomCode(event.clipboardData.getData("text")); if (next) { setCode(next); setError(""); } else setError("Вставьте ссылку приглашения или шестизначный код."); }} /><button type="button" onClick={() => void pasteRoomLink()} aria-label="Вставить ссылку из буфера обмена"><ClipboardPaste size={18} />Вставить</button></span>
        </label>
        <label>Ваше имя
          <input autoComplete="nickname" maxLength={32} placeholder="Например, Анна" value={nickname} readOnly={Boolean(user)} onChange={(event) => { setNickname(event.target.value); setError(""); }} />
        </label>
        {error && <p className="live-error" role="alert">{error}</p>}
        <button className="live-primary-button" type="submit" disabled={loading || code.length !== 6 || nickname.trim().length < 2}>
          <LogIn size={19} />{loading ? "Подключаемся…" : "Войти в комнату"}
        </button>
      </form>
    </section>
  </main>;
}
