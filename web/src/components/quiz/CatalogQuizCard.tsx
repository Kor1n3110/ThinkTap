import { BookOpenText, Share2, Sparkles, UserRound, UsersRound } from "lucide-react";
import { motion } from "framer-motion";
import { mediaUrl } from "../../services/quizService";
import type { QuizCatalogItem } from "../../types/quiz";

type Props = {
  quiz: QuizCatalogItem;
  index: number;
  sharing?: boolean;
  onShare?: () => void;
};

export default function CatalogQuizCard({ quiz, index, sharing = false, onShare }: Props) {
  return <motion.article
    className="dashboard-glass group flex min-h-[360px] flex-col overflow-hidden rounded-[1.65rem] text-white"
    initial={{ opacity: 0, y: 18 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay: Math.min(index * .025, .25) }}
    whileHover={{ y: -5, scale: 1.012 }}
  >
    <div className="relative h-36 overflow-hidden" style={{ background: `linear-gradient(135deg, ${quiz.themeColor}, rgba(219,170,205,.82))` }}>
      {quiz.coverImage
        ? <img className="h-full w-full object-cover transition duration-500 group-hover:scale-105" src={mediaUrl(quiz.coverImage)} alt={`Обложка квиза «${quiz.title}»`} />
        : <Sparkles className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-white/75" size={42} />}
      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#31476b]/65 to-transparent" />
      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
        <span className="max-w-[70%] truncate rounded-full border border-white/25 bg-[#31476b]/45 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">{quiz.categoryName || "Без категории"}</span>
        {quiz.isSystem && <span className="rounded-full border border-white/25 bg-white/18 px-3 py-1 text-xs font-medium backdrop-blur-md">Базовый</span>}
      </div>
    </div>

    <div className="flex flex-1 flex-col p-5">
      <h2 className="line-clamp-2 text-lg font-semibold leading-snug">{quiz.title}</h2>
      <p className="mt-2 line-clamp-3 min-h-[60px] text-sm leading-5 text-white/68">{quiz.description || "Автор пока не добавил описание этого квиза."}</p>
      <div className="mt-4 flex items-center gap-2 text-xs text-white/65"><UserRound size={14} /><span className="truncate">{quiz.authorName}</span></div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <span className="flex items-center gap-2 rounded-xl bg-white/9 px-3 py-2 text-xs text-white/75"><BookOpenText size={15} />{quiz.questionCount} вопросов</span>
        <span className="flex items-center gap-2 rounded-xl bg-white/9 px-3 py-2 text-xs text-white/75"><UsersRound size={15} />{quiz.participantCount} прохожд.</span>
      </div>
    </div>

    <footer className="border-t border-white/12 p-4">
      {onShare ? <button className="quiz-publish-button w-full" type="button" onClick={onShare} disabled={sharing}><Share2 size={17} />{sharing ? "Создаём комнату…" : "Поделиться и запустить"}</button> : <p className="py-2 text-center text-xs text-white/55">Присоединение к игре — по коду комнаты</p>}
    </footer>
  </motion.article>;
}
