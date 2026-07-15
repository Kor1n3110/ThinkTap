import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import type { UserRole } from "../auth/AuthContext";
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

export default function RegisterPage() {
  const [nickname, setNickname] = useState("");
  const [identity, setIdentity] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [terms, setTerms] = useState(false);
  const [role, setRole] = useState<UserRole>("participant");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { refresh } = useAuth();
  const navigate = useNavigate();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!terms) return setError("Примите условия, чтобы продолжить");
    if (password !== confirmation) return setError("Пароли не совпадают");

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: nickname.trim(), emailOrPhone: identity.trim(), password, passwordConfirmation: confirmation, acceptedTerms: terms, role })
      });
      const result = await readJsonSafely(response);

      if (!response.ok) throw new Error(result.detail || "Не удалось зарегистрироваться");
      if (!result.accessToken) throw new Error("Сервер не вернул токен доступа");

      sessionStorage.setItem("thinktap.accessToken", result.accessToken);
      const currentUser = await refresh();
      navigate(currentUser?.role === "participant" ? "/participant" : "/dashboard", { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось зарегистрироваться");
    } finally {
      setLoading(false);
    }
  };

  const passwordField = (label: string, value: string, update: (value: string) => void) => <label className="thinktap-field">
    <span className="sr-only">{label}</span>
    <img src="/assets/icons/lock.png" alt="" />
    <input type={showPassword ? "text" : "password"} required minLength={12} autoComplete="new-password" placeholder={label} value={value} onChange={(event) => { update(event.target.value); setError(""); }} />
    <button className="password-toggle" type="button" aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"} aria-pressed={showPassword} onClick={() => setShowPassword((current) => !current)}><span /></button>
  </label>;

  return <AuthLayout mode="register" title="Регистрация" subtitle="Создайте аккаунт">
    <form className="thinktap-auth-form thinktap-auth-form--register" onSubmit={submit}>
      <fieldset className="grid grid-cols-2 gap-2 rounded-2xl border border-white/30 bg-white/15 p-1.5">
        <legend className="sr-only">Тип аккаунта</legend>
        <button className={`rounded-xl px-3 py-2 text-sm transition ${role === "participant" ? "bg-white/75 text-[#294467] shadow-sm" : "text-[#294467]/75 hover:bg-white/30"}`} type="button" onClick={() => setRole("participant")}>Участник</button>
        <button className={`rounded-xl px-3 py-2 text-sm transition ${role === "organizer" ? "bg-white/75 text-[#294467] shadow-sm" : "text-[#294467]/75 hover:bg-white/30"}`} type="button" onClick={() => setRole("organizer")}>Организатор</button>
      </fieldset>
      <label className="thinktap-field"><span className="sr-only">Никнейм</span><img src="/assets/icons/account.png" alt="" /><input type="text" required minLength={2} maxLength={40} autoComplete="nickname" placeholder="Придумайте никнейм" value={nickname} onChange={(event) => { setNickname(event.target.value); setError(""); }} /></label>
      <label className="thinktap-field"><span className="sr-only">Email или номер телефона</span><img src="/assets/icons/email.png" alt="" /><input type="text" required autoComplete="email" placeholder="Email или номер телефона" value={identity} onChange={(event) => { setIdentity(event.target.value); setError(""); }} /></label>
      {passwordField("Придумайте пароль", password, setPassword)}
      {passwordField("Подтвердите пароль", confirmation, setConfirmation)}

      <label className="thinktap-checkbox thinktap-checkbox--terms">
        <input type="checkbox" required checked={terms} onChange={(event) => { setTerms(event.target.checked); setError(""); }} />
        <span className="thinktap-checkbox__box" />
        <span>Я согласен с <a className="thinktap-link" href="#terms">условиями использования</a> и <a className="thinktap-link" href="#privacy">политикой конфиденциальности</a></span>
      </label>

      {error && <p className="thinktap-form-error" role="alert">{error}</p>}
      <button className="thinktap-submit" type="submit" disabled={loading || !terms}>{loading ? "Создаём аккаунт…" : "Зарегистрироваться"}</button>
    </form>

    <div className="thinktap-divider"><span>или продолжить с</span></div>
    <div className="thinktap-social" aria-label="Регистрация через социальную сеть">
      {["apple", "google", "vk"].map((provider) => <button key={provider} type="button" aria-label={`Продолжить через ${provider}`}><img src={`/assets/icons/${provider}.png`} alt="" /></button>)}
    </div>
    <footer className="thinktap-auth-card__footer">Есть аккаунт? <Link className="thinktap-link" to="/auth/login">Войти</Link></footer>
  </AuthLayout>;
}
