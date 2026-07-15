import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

const CODE_LENGTH = 6;

export default function VerifyCodePage() {
  const navigate = useNavigate();
  const destination = sessionStorage.getItem("thinktap.recovery.emailOrPhone") || "";
  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(""));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(59);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!destination) navigate("/auth/forgot-password", { replace: true });
  }, [destination, navigate]);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [seconds]);

  const setCodeFrom = (value: string, start = 0) => {
    const incoming = value.replace(/\D/g, "").slice(0, CODE_LENGTH - start).split("");
    setDigits((current) => {
      const next = [...current];
      incoming.forEach((digit, index) => { next[start + index] = digit; });
      return next;
    });
    inputs.current[Math.min(start + incoming.length, CODE_LENGTH - 1)]?.focus();
    setError("");
  };

  const changeDigit = (index: number, value: string) => {
    const normalized = value.replace(/\D/g, "");
    if (normalized.length > 1) return setCodeFrom(normalized, index);
    const digit = normalized.slice(-1);
    setDigits((current) => current.map((item, itemIndex) => itemIndex === index ? digit : item));
    if (digit && index < CODE_LENGTH - 1) inputs.current[index + 1]?.focus();
    setError("");
  };

  const keyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) inputs.current[index - 1]?.focus();
    if (event.key === "ArrowLeft" && index > 0) inputs.current[index - 1]?.focus();
    if (event.key === "ArrowRight" && index < CODE_LENGTH - 1) inputs.current[index + 1]?.focus();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const code = digits.join("");
    if (code.length !== CODE_LENGTH) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/verify-code", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailOrPhone: destination, code })
      });
      if (!response.ok) throw new Error();
      navigate("/auth/reset-password");
    } catch {
      setDigits(Array(CODE_LENGTH).fill(""));
      setError("Неверный код. Попробуйте ещё раз.");
      inputs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailOrPhone: destination })
      });
      if (!response.ok) throw new Error();
      setDigits(Array(CODE_LENGTH).fill(""));
      setSeconds(59);
      inputs.current[0]?.focus();
    } catch {
      setError("Не удалось отправить код. Попробуйте позже.");
    } finally {
      setLoading(false);
    }
  };

  const paste = (event: ClipboardEvent<HTMLFieldSetElement>) => {
    event.preventDefault();
    setCodeFrom(event.clipboardData.getData("text"));
  };

  return <main className="code-page">
    <section className="code-card" aria-labelledby="code-title">
      <Link className="thinktap-back code-card__back" to="/auth/forgot-password">← Назад</Link>
      <header className="code-card__header"><h1 className="code-card__title" id="code-title">Введите код</h1><p className="code-card__subtitle">Мы отправили код подтверждения<br />на {destination}</p></header>
      <form className="code-form" onSubmit={submit}>
        <fieldset className={`otp ${error ? "otp--invalid" : ""}`} onPaste={paste} disabled={loading}><legend className="sr-only">Шестизначный код подтверждения</legend>{digits.map((digit, index) => <label key={index}><span className="sr-only">Цифра {index + 1}</span><input className="otp__input" ref={(element) => { inputs.current[index] = element; }} type="text" inputMode="numeric" autoComplete={index === 0 ? "one-time-code" : "off"} maxLength={1} value={digit} autoFocus={index === 0} onChange={(event) => changeDigit(index, event.target.value)} onKeyDown={(event) => keyDown(index, event)} /></label>)}</fieldset>
        <p className="otp__error" role="alert">{error}</p>
        <button className="code-form__submit" type="submit" disabled={loading || digits.some((digit) => !digit)}>{loading ? "Проверяем…" : "Подтвердить"}</button>
      </form>
      <p className="code-card__resend"><button className="resend-button" type="button" disabled={loading || seconds > 0} onClick={() => void resend()}>{seconds > 0 ? <>Отправить код повторно через <span>00:{String(seconds).padStart(2, "0")}</span></> : "Отправить код повторно"}</button></p>
    </section>
  </main>;
}
