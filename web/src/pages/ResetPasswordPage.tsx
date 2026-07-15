import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 12) return setError("Пароль должен содержать не менее 12 символов.");
    if (password !== confirmation) return setError("Пароли не совпадают.");
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: password, passwordConfirmation: confirmation })
      });
      if (!response.ok) throw new Error();
      sessionStorage.removeItem("thinktap.recovery.emailOrPhone");
      setSuccess("Пароль успешно изменён. Переходим ко входу…");
      window.setTimeout(() => navigate("/auth/login", { replace: true }), 1200);
    } catch {
      setError("Сессия восстановления истекла. Запросите новый код.");
    } finally {
      setLoading(false);
    }
  };

  const field = (label: string, value: string, update: (value: string) => void) => <label className="thinktap-field"><span className="sr-only">{label}</span><img src="/assets/icons/lock.png" alt="" /><input type={showPassword ? "text" : "password"} required minLength={12} autoComplete="new-password" placeholder={label} value={value} disabled={loading || Boolean(success)} onChange={(event) => { update(event.target.value); setError(""); }} /><button className="password-toggle" type="button" aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"} onClick={() => setShowPassword((current) => !current)}><span /></button></label>;

  return <main className="auth-page auth-page--recovery">
    <section className="auth-welcome"><Link className="auth-welcome__brand" to="/"><img src="/assets/images/thinktap-logo.png" alt="ThinkTap" /></Link><h1 className="auth-welcome__title">Новый<br />пароль</h1></section>
    <section className="thinktap-auth-card thinktap-auth-card--recovery thinktap-auth-card--reset">
      <Link className="thinktap-back" to="/auth/forgot-password">← Назад</Link>
      <header className="thinktap-auth-card__header thinktap-recovery-header"><h2 className="thinktap-auth-card__title">Установите новый пароль</h2><p className="thinktap-auth-card__subtitle">Используйте не менее 12 символов</p></header>
      <form className="thinktap-auth-form" onSubmit={submit}>{field("Новый пароль", password, setPassword)}{field("Подтвердите новый пароль", confirmation, setConfirmation)}{error && <p className="thinktap-form-error" role="alert">{error}</p>}{success && <p className="thinktap-status" role="status">{success}</p>}<button className="thinktap-submit" type="submit" disabled={loading || Boolean(success) || password.length < 12 || confirmation.length < 12}>{loading ? "Сохраняем…" : "Изменить пароль"}</button></form>
    </section>
  </main>;
}
