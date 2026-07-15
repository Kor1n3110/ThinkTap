import { ExternalLink, Play, Share2, Trash2, UsersRound } from "lucide-react";
import { motion } from "framer-motion";

type Props = {
  title: string;
  questions: number;
  participants: number;
  status: "Черновик" | "Опубликован";
  accent: string;
  delay: number;
  onOpen?: () => void;
  onPlay?: () => void;
  onShare?: () => void;
  onDelete?: () => void;
  deleting?: boolean;
  isSystem?: boolean;
};

export default function QuizCard({ title, questions, participants, status, accent, delay, onOpen, onPlay, onShare, onDelete, deleting = false, isSystem = false }: Props) {
  return <motion.article
    className="dashboard-glass group overflow-hidden rounded-3xl text-white"
    initial={{ opacity: 0, y: 18 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay }}
    whileHover={{ y: -5, scale: 1.02 }}
  >
    <button className="block w-full text-left" type="button" onClick={onOpen} disabled={!onOpen || deleting}>
      <div className={`h-24 bg-gradient-to-br ${accent} opacity-75`} />
      <div className="p-5">
        <div className="min-w-0">
          <h3 className="truncate font-semibold text-white">{title}</h3>
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-white/70">
            <span>{questions} вопросов</span>
            <span className="flex items-center gap-1"><UsersRound size={13} />{participants} участников</span>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2"><span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${status === "Опубликован" ? "bg-emerald-300/25 text-emerald-50" : "bg-white/15 text-white/80"}`}>{status}</span>{isSystem && <span className="inline-flex rounded-full bg-blue-200/25 px-3 py-1 text-xs font-medium text-blue-50">Базовый квиз</span>}</div>
      </div>
    </button>

    {(onOpen || onPlay || onShare || onDelete) && <div className="grid grid-cols-2 gap-2 border-t border-white/12 p-4">
      {onShare && <button className="rounded-2xl border border-violet-200/25 bg-violet-500/20 px-4 py-2.5 text-sm font-medium text-violet-50 transition hover:bg-violet-500/30" type="button" onClick={onShare} disabled={deleting}>
        <Share2 className="mr-2 inline" size={16} />Поделиться
      </button>}
      {onPlay && <button className="rounded-2xl border border-emerald-200/25 bg-emerald-500/18 px-4 py-2.5 text-sm font-medium text-emerald-50 transition hover:bg-emerald-500/28" type="button" onClick={onPlay} disabled={deleting}>
        <Play className="mr-2 inline" size={16} />Пройти
      </button>}
      {onOpen && <button className="rounded-2xl border border-white/20 bg-white/12 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/20" type="button" onClick={onOpen} disabled={deleting}>
        <ExternalLink className="mr-2 inline" size={16} />Изменить
      </button>}
      {onDelete && <button className="rounded-2xl border border-rose-200/25 bg-rose-500/18 px-4 py-2.5 text-sm font-medium text-rose-50 transition hover:bg-rose-500/28 disabled:cursor-not-allowed disabled:opacity-60" type="button" onClick={onDelete} disabled={deleting}>
        <Trash2 className="mr-2 inline" size={16} />{deleting ? "Удаляем…" : "Удалить"}
      </button>}
    </div>}
  </motion.article>;
}
