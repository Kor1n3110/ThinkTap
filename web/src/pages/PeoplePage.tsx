import { FileQuestion, Menu, Search, UserMinus, UserPlus, UsersRound } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import Sidebar from "../components/dashboard/Sidebar";
import { socialService, type SocialStats, type SocialUser } from "../services/socialService";

export default function PeoplePage() {
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [people, setPeople] = useState<SocialUser[]>([]);
  const [stats, setStats] = useState<SocialStats>({ followingCount: 0, followerCount: 0 });
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const name = user?.nickname || "Пользователь";

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      void Promise.all([socialService.users(query), socialService.stats()])
        .then(([nextPeople, nextStats]) => {
          if (!active) return;
          setPeople(nextPeople);
          setStats(nextStats);
          setError("");
        })
        .catch((reason) => active && setError(reason instanceof Error ? reason.message : "Не удалось загрузить пользователей"))
        .finally(() => active && setLoading(false));
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query]);

  const toggleFollow = async (person: SocialUser) => {
    setActionId(person.id);
    setError("");
    try {
      if (person.isFollowing) await socialService.unfollow(person.id);
      else await socialService.follow(person.id);
      const following = !person.isFollowing;
      setPeople((current) => current.map((item) => item.id === person.id ? {
        ...item,
        isFollowing: following,
        followerCount: Math.max(0, item.followerCount + (following ? 1 : -1))
      } : item));
      setStats((current) => ({ ...current, followingCount: Math.max(0, current.followingCount + (following ? 1 : -1)) }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось изменить подписку");
    } finally {
      setActionId(null);
    }
  };

  return <div className="app-shell dashboard-shell min-h-screen p-4 sm:p-6">
    <div className="mx-auto grid max-w-[1680px] gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} name={name} role={user?.role} />
      <main className="min-w-0 py-2 lg:h-[calc(100vh-32px)] lg:overflow-y-auto lg:pr-2">
        <header className="flex items-start gap-4">
          <button className="dashboard-glass mt-1 grid size-11 shrink-0 place-items-center rounded-2xl text-white lg:hidden" type="button" aria-label="Открыть меню" onClick={() => setSidebarOpen(true)}><Menu /></button>
          <div className="min-w-0 flex-1"><h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Люди</h1><p className="mt-3 text-white/80">Подписывайтесь на авторов и узнавайте о новых опубликованных квизах.</p></div>
        </header>

        <section className="mt-7 grid gap-4 sm:grid-cols-2" aria-label="Статистика подписок">
          <article className="dashboard-glass rounded-3xl p-5 text-white"><UserPlus className="mb-3 text-white/75" /><strong className="block text-3xl">{stats.followingCount}</strong><span className="text-sm text-white/70">Вы подписаны</span></article>
          <article className="dashboard-glass rounded-3xl p-5 text-white"><UsersRound className="mb-3 text-white/75" /><strong className="block text-3xl">{stats.followerCount}</strong><span className="text-sm text-white/70">Ваши подписчики</span></article>
        </section>

        <label className="dashboard-glass relative mt-5 block rounded-3xl p-4">
          <span className="sr-only">Поиск людей</span>
          <Search className="absolute left-8 top-1/2 -translate-y-1/2 text-white/65" size={20} />
          <input className="h-13 w-full rounded-2xl border border-white/22 bg-white/12 py-3 pl-12 pr-4 text-white outline-none placeholder:text-white/55 focus:border-white/55" placeholder="Найти по никнейму…" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>

        {error && <p className="mt-4 rounded-2xl border border-rose-200/25 bg-rose-500/18 px-4 py-3 text-rose-50" role="alert">{error}</p>}
        {loading ? <section className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((item) => <div className="dashboard-glass h-52 animate-pulse rounded-3xl" key={item} />)}</section> : people.length ? <section className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Пользователи">
          {people.map((person, index) => <motion.article className="dashboard-glass rounded-3xl p-5 text-white" key={person.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * .04, .25) }}>
            <div className="flex items-center gap-4"><span className="grid size-14 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-200/80 to-pink-200/80 text-xl font-semibold text-[#405578]">{person.nickname.slice(0, 1).toUpperCase()}</span><div className="min-w-0"><h2 className="truncate text-lg font-semibold">{person.nickname}</h2><p className="text-sm text-white/65">{person.role === "organizer" ? "Организатор" : "Участник"}</p></div></div>
            <div className="my-5 grid grid-cols-2 gap-3 text-sm"><span className="rounded-2xl bg-white/10 p-3"><UsersRound className="mb-2" size={17} /><strong className="block">{person.followerCount}</strong><small className="text-white/65">подписчиков</small></span><span className="rounded-2xl bg-white/10 p-3"><FileQuestion className="mb-2" size={17} /><strong className="block">{person.publishedQuizCount}</strong><small className="text-white/65">квизов</small></span></div>
            <button className={`dashboard-button flex w-full items-center justify-center gap-2 ${person.isFollowing ? "border border-white/22 bg-white/14 hover:bg-white/22" : "bg-[#806aa8] hover:bg-[#9079b7]"}`} type="button" disabled={actionId === person.id} onClick={() => void toggleFollow(person)}>{person.isFollowing ? <UserMinus size={18} /> : <UserPlus size={18} />}{actionId === person.id ? "Сохраняем…" : person.isFollowing ? "Отписаться" : "Подписаться"}</button>
          </motion.article>)}
        </section> : <section className="dashboard-glass mt-5 rounded-3xl p-10 text-center text-white"><UsersRound className="mx-auto mb-4 text-white/60" size={44} /><h2 className="text-xl font-semibold">Пользователи не найдены</h2><p className="mt-2 text-white/70">Попробуйте изменить поисковый запрос.</p></section>}
      </main>
    </div>
  </div>;
}
