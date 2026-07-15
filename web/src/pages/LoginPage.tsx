import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import AuthLayout from "../components/AuthLayout";

type AuthResponse = {
  accessToken?: string;
  detail?: string;
};

async function readJsonSafely(response: Response): Promise<AuthResponse> {
  const text = await response.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text) as AuthResponse;
  } catch {
    return { detail: "Сервер вернул некорректный ответ. Попробуйте ещё раз." };
  }
}

export default function LoginPage() {
  const [identity, setIdentity] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailOrPhone: identity.trim(), password, remember })
      });
      const result = await readJsonSafely(response);

      if (!response.ok) throw new Error(result.detail || "Не удалось войти");
      if (!result.accessToken) throw new Error("Сервер не вернул токен доступа");

      sessionStorage.setItem("thinktap.accessToken", result.accessToken);
      const currentUser = await refresh();
      const requestedPath = (location.state as { from?: string } | null)?.from;
      navigate(requestedPath || (currentUser?.role === "participant" ? "/participant" : "/dashboard"), { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось войти");
    } finally {
      setLoading(false);
    }
  };

  return <AuthLayout mode="login" title="Вход в аккаунт" subtitle={<>Введите данные для<br />входа</>}>
    <form className="thinktap-auth-form" onSubmit={submit}>
      <label className="thinktap-field">
        <span className="sr-only">Email или номер телефона</span>
        <img src="/assets/icons/email.png" alt="" />
        <input type="text" autoComplete="username" required placeholder="Email или номер телефона" value={identity} onChange={(event) => { setIdentity(event.target.value); setError(""); }} />
      </label>

      <label className="thinktap-field">
        <span className="sr-only">Пароль</span>
        <img src="/assets/icons/lock.png" alt="" />
        <input type={showPassword ? "text" : "password"} autoComplete="current-password" required minLength={6} placeholder="Пароль" value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }} />
        <button className="password-toggle" type="button" aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"} aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)}><span /></button>
      </label>

      <div className="thinktap-auth-options">
        <label className="thinktap-checkbox"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /><span className="thinktap-checkbox__box" /><span>Запомнить меня</span></label>
        <Link className="thinktap-link" to="/auth/forgot-password">Забыли пароль?</Link>
      </div>

      {error && <p className="thinktap-form-error" role="alert">{error}</p>}
      <button className="thinktap-submit" type="submit" disabled={loading}>{loading ? "Входим…" : "Войти"}</button>
    </form>

    <div className="thinktap-divider"><span>или продолжить с</span></div>
    <div className="thinktap-social" aria-label="Вход через социальную сеть">
      {["apple", "google", "vk"].map((provider) => <button key={provider} type="button" aria-label={`Войти через ${provider}`}><img src={`/assets/icons/${provider}.png`} alt="" /></button>)}
    </div>
    <footer className="thinktap-auth-card__footer">Нет аккаунта? <Link className="thinktap-link" to="/auth/register">Зарегистрируйтесь</Link></footer>
  </AuthLayout>;
}
