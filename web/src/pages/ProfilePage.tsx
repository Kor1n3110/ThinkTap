import { CheckCircle2, KeyRound, LoaderCircle, Mail, Menu, Phone, Save, ShieldCheck, UserRound } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useAuth } from "../auth/AuthContext";
import Sidebar from "../components/dashboard/Sidebar";
import { profileService } from "../services/profileService";

export default function ProfilePage() {
  const { user, refresh } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [nickname, setNickname] = useState(user?.nickname || "");
  const [email, setEmail] = useState(user?.email || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const name = user?.nickname || "Пользователь";
  const isPhoneAccount = user?.identityType === "phone";

  useEffect(() => {
    if (!user) return;
    setNickname(user.nickname);
    setEmail(user.email || "");
  }, [user]);

  const emailChanged = useMemo(() => (
    isPhoneAccount && email.trim().toLocaleLowerCase("ru-RU") !== (user?.email || "").toLocaleLowerCase("ru-RU")
  ), [email, isPhoneAccount, user?.email]);
  const nicknameChanged = nickname.trim() !== (user?.nickname || "");
  const hasChanges = nicknameChanged || emailChanged;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    const normalizedNickname = nickname.trim();
    if (!/^[\p{L}\p{N}_.-]{2,40}$/u.test(normalizedNickname)) {
      setError("Никнейм должен содержать от 2 до 40 букв, цифр или символов _ . -");
      return;
    }
    if (isPhoneAccount && emailChanged) {
      if (!email.trim()) {
        setError(user?.email ? "Привязанный email нельзя удалить" : "Введите email для привязки");
        return;
      }
      if (!currentPassword) {
        setError("Введите текущий пароль для подтверждения привязки email");
        return;
      }
    }
    if (!hasChanges) {
      setSuccess("Изменений для сохранения нет");
      return;
    }

    setSaving(true);
    try {
      const updated = await profileService.update({
        ...(nicknameChanged ? { nickname: normalizedNickname } : {}),
        ...(isPhoneAccount && emailChanged ? { email: email.trim().toLowerCase(), currentPassword } : {}),
      });
      setNickname(updated.nickname);
      setEmail(updated.email || "");
      setCurrentPassword("");
      await refresh();
      setSuccess(emailChanged ? "Профиль обновлён, email успешно привязан" : "Никнейм успешно изменён");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось обновить профиль");
    } finally {
      setSaving(false);
    }
  };

  return <div className="app-shell dashboard-shell min-h-screen p-4 sm:p-6">
    <div className="mx-auto grid max-w-[1680px] gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} name={name} role={user?.role} />
      <main className="min-w-0 py-2 lg:h-[calc(100vh-32px)] lg:overflow-y-auto lg:pr-2">
        <header className="flex items-start gap-4">
          <button className="dashboard-glass mt-1 grid size-11 shrink-0 place-items-center rounded-2xl text-white lg:hidden" type="button" aria-label="Открыть меню" onClick={() => setSidebarOpen(true)}><Menu /></button>
          <div><h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Профиль</h1><p className="mt-3 text-white/80">Личные данные и способы входа в аккаунт.</p></div>
        </header>

        <div className="mt-8 grid gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
          <motion.section className="dashboard-glass rounded-[1.75rem] p-6 text-white sm:p-7" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <div className="flex flex-wrap items-center gap-5">
              <div className="grid size-20 place-items-center rounded-full bg-gradient-to-br from-blue-200/80 to-pink-200/80 text-3xl font-semibold text-[#405578]">{name.slice(0, 1).toUpperCase()}</div>
              <div><h2 className="text-2xl font-semibold">{name}</h2><p className="mt-1 text-white/70">{user?.role === "participant" ? "Участник" : "Организатор"} ThinkTap</p></div>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <article className="rounded-2xl border border-white/18 bg-white/10 p-5"><UserRound className="mb-3 text-white/75" /><p className="text-sm text-white/60">Никнейм</p><strong className="mt-1 block break-words">{user?.nickname}</strong></article>
              {user?.phone && <article className="rounded-2xl border border-white/18 bg-white/10 p-5"><Phone className="mb-3 text-white/75" /><p className="text-sm text-white/60">Номер телефона</p><strong className="mt-1 block break-words">{user.phone}</strong></article>}
              <article className="rounded-2xl border border-white/18 bg-white/10 p-5"><Mail className="mb-3 text-white/75" /><p className="text-sm text-white/60">Email</p><strong className="mt-1 block break-words">{user?.email || "Не привязан"}</strong></article>
              <article className="rounded-2xl border border-white/18 bg-white/10 p-5"><ShieldCheck className="mb-3 text-white/75" /><p className="text-sm text-white/60">Защита</p><strong className="mt-1 block">JWT-сессия и защищённая cookie</strong></article>
            </div>
          </motion.section>

          <motion.section className="dashboard-glass h-fit rounded-[1.75rem] p-6 text-white sm:p-7" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .07 }}>
            <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl bg-white/12"><UserRound /></span><div><h2 className="text-xl font-semibold">Редактирование</h2><p className="mt-1 text-xs text-white/60">Изменения сохраняются в вашем аккаунте</p></div></div>

            <form className="mt-6 space-y-5" onSubmit={(event) => void submit(event)} noValidate>
              <label className="quiz-label"><span>Никнейм</span><input className="quiz-input" type="text" required minLength={2} maxLength={40} autoComplete="nickname" value={nickname} onChange={(event) => { setNickname(event.target.value); setError(""); setSuccess(""); }} disabled={saving} /><small>Буквы, цифры, точка, дефис и подчёркивание</small></label>

              {isPhoneAccount ? <>
                <label className="quiz-label"><span>{user?.email ? "Привязанный email" : "Добавить email"}</span><input className="quiz-input" type="email" maxLength={100} placeholder="name@example.com" autoComplete="email" value={email} onChange={(event) => { setEmail(event.target.value); setCurrentPassword(""); setError(""); setSuccess(""); }} disabled={saving} /><small>Email можно использовать для входа и восстановления пароля</small></label>
                {emailChanged && email.trim() && <label className="quiz-label"><span>Текущий пароль</span><div className="relative"><KeyRound className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#71829a]" size={18} /><input className="quiz-input pl-11" type="password" required minLength={6} maxLength={128} autoComplete="current-password" placeholder="Подтвердите изменение" value={currentPassword} onChange={(event) => { setCurrentPassword(event.target.value); setError(""); }} disabled={saving} /></div></label>}
              </> : <div className="rounded-2xl border border-white/16 bg-white/8 p-4"><div className="flex items-center gap-2 text-sm font-medium"><Mail size={17} />Основной email</div><p className="mt-2 break-all text-sm text-white/65">{user?.email || user?.identity}</p></div>}

              {error && <p className="rounded-2xl border border-rose-200/20 bg-rose-500/18 px-4 py-3 text-sm text-rose-50" role="alert">{error}</p>}
              {success && <p className="flex items-center gap-2 rounded-2xl border border-emerald-200/20 bg-emerald-500/18 px-4 py-3 text-sm text-emerald-50" role="status"><CheckCircle2 size={18} />{success}</p>}

              <button className="quiz-publish-button w-full" type="submit" disabled={saving || !hasChanges}>{saving ? <LoaderCircle className="animate-spin" size={18} /> : <Save size={18} />}{saving ? "Сохраняем…" : "Сохранить изменения"}</button>
            </form>
          </motion.section>
        </div>
      </main>
    </div>
  </div>;
}
