import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

type AuthLayoutProps = {
  mode: "login" | "register";
  title: string;
  subtitle: ReactNode;
  children: ReactNode;
};

export default function AuthLayout({ mode, title, subtitle, children }: AuthLayoutProps) {
  const register = mode === "register";
  return <main className={`auth-page ${register ? "auth-page--register" : ""}`}>
    <motion.section className="auth-welcome" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: .5 }}>
      {register && <Link className="auth-welcome__brand" to="/"><img src="/assets/images/thinktap-logo.png" alt="ThinkTap" /></Link>}
      <h1 className="auth-welcome__title">{register ? <>Создайте<br />аккаунт</> : <>Добро<br />пожаловать!</>}</h1>
      <p className="auth-welcome__text">{register ? <>Запускайте квизы, приглашайте<br />участников и отслеживайте<br />результаты в реальном времени</> : <>Войдите в свой аккаунт,<br />чтобы продолжить</>}</p>
    </motion.section>
    <motion.section className={`thinktap-auth-card ${register ? "thinktap-auth-card--register" : ""}`} initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: .5 }}>
      <header className="thinktap-auth-card__header">
        {!register && <Link className="thinktap-auth-card__brand" to="/"><img src="/assets/images/thinktap-logo.png" alt="ThinkTap" /></Link>}
        <h2 className="thinktap-auth-card__title">{title}</h2>
        <p className="thinktap-auth-card__subtitle">{subtitle}</p>
      </header>
      {children}
    </motion.section>
  </main>;
}
