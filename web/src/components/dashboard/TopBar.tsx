import { Menu } from "lucide-react";
import NotificationBell from "./NotificationBell";

export default function TopBar({ name, onMenu }: { name: string; onMenu: () => void }) {
  return <header className="flex items-start gap-4">
    <button className="dashboard-glass mt-1 grid size-11 shrink-0 place-items-center rounded-2xl text-white lg:hidden" type="button" aria-label="Открыть меню" onClick={onMenu}><Menu /></button>
    <div className="min-w-0 flex-1">
      <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Добро пожаловать, {name}!</h1>
      <p className="mt-3 max-w-3xl text-base leading-7 text-white/80">Создавайте квизы, приглашайте участников и проводите увлекательные игры в реальном времени.</p>
    </div>
    <NotificationBell />
  </header>;
}
