import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizeIdentity(value: string) {
  return value.includes("@") ? value.replace(/\s/g, "").toLowerCase() : value.trim();
}

function isValidIdentity(value: string) {
  const normalized = normalizeIdentity(value);
  if (normalized.includes("@")) return EMAIL_PATTERN.test(normalized);
  return /^[\d\s+()-]+$/.test(normalized) && normalized.replace(/\D/g, "").length >= 10;
}

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [identity, setIdentity] = useState(() => sessionStorage.getItem("thinktap.recovery.emailOrPhone") || "");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const valid = useMemo(() => isValidIdentity(identity), [identity]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return setError("Введите корректный email или номер телефона.");
    setLoading(true);
    setError("");
    const normalized = normalizeIdentity(identity);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailOrPhone: normalized })
      });
      if (!response.ok) throw new Error();
      sessionStorage.setItem("thinktap.recovery.emailOrPhone", normalized);
      navigate("/auth/verify-code");
    } catch {
      setError("Не удалось отправить запрос. Попробуйте позже.");
    } finally {
      setLoading(false);
    }
  };

  return <main className="auth-page auth-page--recovery">
    <section className="auth-welcome"><Link className="auth-welcome__brand" to="/"><img src="/assets/images/thinktap-logo.png" alt="ThinkTap" /></Link><h1 className="auth-welcome__title">Восстановление<br />пароля</h1></section>
    <section className="thinktap-auth-card thinktap-auth-card--recovery">
      <Link className="thinktap-back" to="/auth/login">← Назад</Link>
      <header className="thinktap-auth-card__header thinktap-recovery-header"><h2 className="thinktap-auth-card__title">Восстановление пароля</h2><p className="thinktap-auth-card__subtitle">Введите email или номер телефона,<br />указанный при регистрации</p></header>
      <form className="thinktap-auth-form" onSubmit={submit} noValidate><label className="thinktap-field"><span className="sr-only">Email или номер телефона</span><img src="/assets/icons/email.png" alt="" /><input type="text" required autoComplete="username" placeholder="Email или номер телефона" value={identity} disabled={loading} aria-invalid={Boolean(error)} onFocus={() => setError("")} onChange={(event) => { setIdentity(event.target.value); sessionStorage.setItem("thinktap.recovery.emailOrPhone", event.target.value); setError(""); }} /></label><p className="thinktap-recovery-hint">Мы отправим вам код для сброса пароля</p>{error && <p className="thinktap-form-error" role="alert">{error}</p>}<button className="thinktap-submit" type="submit" disabled={loading || !valid}>{loading ? "Отправляем…" : "Отправить"}</button></form>
    </section>
  </main>;
}
