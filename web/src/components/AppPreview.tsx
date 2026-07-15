import { motion } from "framer-motion";
import { Radio } from "lucide-react";

const answers = ["Python", "Java", "Rust", "Go"];
const leaders = [["Анна", 950], ["Михаил", 910], ["Алексей", 870]] as const;

export default function AppPreview() {
  return <motion.div initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: .65, delay: .2 }} className="glass relative rounded-[2rem] p-4 sm:p-5">
    <div className="mb-4 flex items-center justify-between border-b border-white/10 px-2 pb-4 text-xs text-slate-400"><span className="flex items-center gap-2"><Radio size={14} className="text-emerald-400" /> Прямой эфир</span><span className="rounded-full bg-blue-500/12 px-3 py-1 text-blue-300">Комната: 847392</span></div>
    <div className="grid gap-4 lg:grid-cols-[1fr_170px]">
      <div className="rounded-2xl border border-white/60 bg-white/30 p-5"><div className="mb-4 flex items-center justify-between text-xs text-slate-400"><span>Вопрос 5/15</span><span>00:18</span></div><h3 className="mb-5 text-lg font-semibold leading-snug text-white">На каком языке создан FastAPI?</h3><div className="grid gap-2.5">{answers.map((answer, index) => <div key={answer} className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm ${index === 0 ? "border-blue-400/40 bg-blue-500/12 text-blue-100" : "border-white/60 bg-white/25 text-slate-300"}`}><span className="size-3.5 rounded-full border border-current" />{answer}</div>)}</div><div className="mt-5 flex items-center justify-between text-xs text-slate-400"><span>Ответили 12/20</span><div className="h-1.5 w-28 overflow-hidden rounded-full bg-white/45"><div className="h-full w-3/5 rounded-full bg-blue-500" /></div></div></div>
      <aside className="rounded-2xl border border-white/60 bg-white/25 p-4"><h4 className="mb-4 text-sm font-semibold text-white">Лидеры</h4><div className="space-y-3">{leaders.map(([name, score], index) => <div key={name} className="flex items-center gap-2 text-sm"><span className="grid size-6 place-items-center rounded-lg bg-white/35 text-xs text-slate-400">{index + 1}</span><span className="flex-1 text-slate-300">{name}</span><strong className="text-blue-700">{score}</strong></div>)}</div></aside>
    </div>
  </motion.div>;
}
