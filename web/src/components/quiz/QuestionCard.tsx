import {
  Asterisk,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  Copy,
  GripVertical,
  ImagePlus,
  LoaderCircle,
  Maximize2,
  Plus,
  Shuffle,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { mediaUrl, quizService } from "../../services/quizService";
import type { Question, QuestionType } from "../../types/quiz";

type Props = {
  question: Question;
  index: number;
  totalQuestions: number;
  disabled?: boolean;
  onChange: (question: Question) => void;
  onCopy: () => void;
  onDelete: () => void;
  onDrop: (from: number, to: number) => void;
};

const types: Array<[QuestionType, string]> = [
  ["single", "Один правильный вариант"],
  ["multiple", "Несколько правильных вариантов"],
  ["boolean", "Верно / Неверно"],
  ["text", "Текстовый ответ"],
];

const typeLabels: Record<QuestionType, string> = {
  single: "Один ответ",
  multiple: "Несколько ответов",
  boolean: "Верно / Неверно",
  text: "Текст",
};

export default function QuestionCard({ question, index, totalQuestions, disabled = false, onChange, onCopy, onDelete, onDrop }: Props) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const set = <K extends keyof Question>(key: K, value: Question[K]) => onChange({ ...question, [key]: value });

  const upload = async (file?: File) => {
    if (!file || uploading) return;
    setUploading(true);
    setUploadError("");
    try {
      set("image", (await quizService.upload(file)).path);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Не удалось загрузить изображение");
    } finally {
      setUploading(false);
    }
  };

  const setType = (type: QuestionType) => {
    const answers = type === "boolean"
      ? [{ text: "Верно", isCorrect: true }, { text: "Неверно", isCorrect: false }]
      : question.answers.map((answer, answerIndex) => ({ ...answer, isCorrect: type === "multiple" ? answer.isCorrect : answerIndex === Math.max(0, question.answers.findIndex((item) => item.isCorrect)) }));
    onChange({ ...question, type, answers });
  };

  const toggleCorrect = (answerIndex: number) => {
    set("answers", question.answers.map((answer, indexValue) => ({
      ...answer,
      isCorrect: question.type === "multiple"
        ? (indexValue === answerIndex ? !answer.isCorrect : answer.isCorrect)
        : indexValue === answerIndex,
    })));
  };

  const completed = Boolean(question.title.trim())
    && question.answers.length >= 2
    && question.answers.every((answer) => answer.text.trim())
    && question.answers.some((answer) => answer.isCorrect);

  return <article
    className={`quiz-panel quiz-builder-question rounded-[1.75rem] ${question.collapsed ? "quiz-builder-question--collapsed" : ""}`}
    data-question-index={index}
    onDragOver={(event) => { if (!disabled) event.preventDefault(); }}
    onDrop={(event) => {
      const source = event.dataTransfer.getData("question-index");
      if (!disabled && source !== "") onDrop(Number(source), index);
    }}
  >
    <header className="quiz-question-header">
      <span className="quiz-question-number">{String(index + 1).padStart(2, "0")}</span>
      <button
        className="quiz-drag-handle"
        type="button"
        draggable={!disabled}
        disabled={disabled}
        title="Перетащить вопрос"
        aria-label={`Перетащить вопрос №${index + 1}`}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("question-index", String(index));
        }}
      ><GripVertical /></button>
      <button className="min-w-0 flex-1 text-left" type="button" onClick={() => set("collapsed", !question.collapsed)}>
        <span className="flex flex-wrap items-center gap-2"><strong className="truncate text-white">{question.title.trim() || `Вопрос №${index + 1}`}</strong><span className="quiz-type-pill">{typeLabels[question.type]}</span>{completed && <span className="quiz-ready-pill"><Check size={12} />Готов</span>}</span>
        {question.collapsed && <small className="mt-1 block text-white/55">{question.answers.length} вариантов • {question.timeLimit} сек. • {question.points} баллов</small>}
      </button>
      <div className="flex items-center gap-1">
        <button className="quiz-icon-button" type="button" title="Дублировать вопрос" aria-label="Дублировать вопрос" onClick={onCopy} disabled={disabled}><Copy size={17} /></button>
        <button className="quiz-icon-button quiz-icon-button--danger" type="button" title={totalQuestions <= 1 ? "В квизе должен остаться один вопрос" : "Удалить вопрос"} aria-label="Удалить вопрос" onClick={onDelete} disabled={disabled || totalQuestions <= 1}><Trash2 size={17} /></button>
        <button className="quiz-icon-button" type="button" aria-label={question.collapsed ? "Развернуть вопрос" : "Свернуть вопрос"} onClick={() => set("collapsed", !question.collapsed)}>{question.collapsed ? <ChevronDown size={19} /> : <ChevronUp size={19} />}</button>
      </div>
    </header>

    {!question.collapsed && <div className="quiz-question-body">
      <label className="quiz-label"><span>Текст вопроса <b className="text-rose-100">*</b></span><textarea className="quiz-input min-h-28 resize-y text-base" required maxLength={2000} placeholder="Сформулируйте вопрос понятно и однозначно" value={question.title} onChange={(event) => set("title", event.target.value)} disabled={disabled} /><small>{question.title.length} / 2000</small></label>

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
        <label className="quiz-label"><span>Тип вопроса</span><select className="quiz-input" value={question.type} onChange={(event) => setType(event.target.value as QuestionType)} disabled={disabled}>{types.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className={`quiz-upload self-end ${uploading ? "pointer-events-none opacity-70" : ""}`}>{uploading ? <LoaderCircle className="animate-spin" size={18} /> : <ImagePlus size={18} />}{uploading ? "Загружаем…" : question.image ? "Заменить изображение" : "Добавить изображение"}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled || uploading} onChange={(event) => void upload(event.target.files?.[0])} /></label>
      </div>
      {uploadError && <p className="rounded-xl bg-rose-400/20 px-3 py-2 text-sm text-rose-50" role="alert">{uploadError}</p>}

      {question.image && <div className="quiz-question-preview"><img src={mediaUrl(question.image)} alt="Превью вопроса" /><button type="button" aria-label="Удалить изображение вопроса" onClick={() => set("image", null)} disabled={disabled}><X size={17} /></button></div>}

      <fieldset>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><legend className="font-semibold text-white">Варианты ответа</legend><p className="mt-1 text-xs text-white/60">{question.type === "multiple" ? "Отметьте все правильные варианты." : question.type === "text" ? "Укажите один образец правильного текстового ответа." : "Отметьте один правильный вариант."}</p></div><span className="text-xs text-white/55">{question.answers.length} из 50</span></div>
        <div className="space-y-2">
          {question.answers.map((answer, answerIndex) => <div className={`quiz-answer-editor ${answer.isCorrect ? "quiz-answer-editor--correct" : ""}`} key={answer.id || `${question.clientId}-${answerIndex}`}>
            <button className={`quiz-correct-control ${question.type === "multiple" ? "quiz-correct-control--square" : ""}`} type="button" aria-label={answer.isCorrect ? "Убрать отметку правильного ответа" : "Отметить правильным"} aria-pressed={answer.isCorrect} onClick={() => toggleCorrect(answerIndex)} disabled={disabled}>{answer.isCorrect && <Check size={15} />}</button>
            <span className="quiz-answer-index">{String.fromCharCode(65 + answerIndex)}</span>
            <input required maxLength={500} placeholder={`Вариант ответа ${answerIndex + 1}`} value={answer.text} onChange={(event) => set("answers", question.answers.map((item, itemIndex) => itemIndex === answerIndex ? { ...item, text: event.target.value } : item))} disabled={disabled} />
            <button className="quiz-answer-delete" type="button" aria-label={`Удалить вариант ${answerIndex + 1}`} disabled={disabled || question.answers.length <= 2 || question.type === "boolean"} onClick={() => set("answers", question.answers.filter((_, itemIndex) => itemIndex !== answerIndex))}><Trash2 size={16} /></button>
          </div>)}
        </div>
        {question.type !== "boolean" && <button className="quiz-secondary-button mt-3" type="button" disabled={disabled || question.answers.length >= 50} onClick={() => set("answers", [...question.answers, { text: "", isCorrect: false }])}><Plus size={17} />Добавить вариант</button>}
      </fieldset>

      <div className="quiz-question-settings">
        <label className="quiz-setting-number"><Clock3 /><span>Время ответа<small>от 5 до 600 сек.</small></span><input type="number" min="5" max="600" value={question.timeLimit} onChange={(event) => set("timeLimit", Math.min(600, Math.max(5, Number(event.target.value))))} disabled={disabled} /></label>
        <label className="quiz-setting-number"><Award /><span>Баллы<small>за правильный ответ</small></span><input type="number" min="0" max="100000" value={question.points} onChange={(event) => set("points", Math.min(100000, Math.max(0, Number(event.target.value))))} disabled={disabled} /></label>
        <div className="quiz-toggle-list">
          <label className="quiz-toggle"><span><Asterisk />Обязательный вопрос</span><input type="checkbox" checked={question.required} onChange={(event) => set("required", event.target.checked)} disabled={disabled} /><i /></label>
          <label className="quiz-toggle"><span><Shuffle />Перемешивать ответы</span><input type="checkbox" checked={question.shuffleAnswers} onChange={(event) => set("shuffleAnswers", event.target.checked)} disabled={disabled || question.type === "text"} /><i /></label>
          <label className="quiz-toggle"><span><Maximize2 />Изображение во весь экран</span><input type="checkbox" checked={question.fullscreenImage} onChange={(event) => set("fullscreenImage", event.target.checked)} disabled={disabled || !question.image} /><i /></label>
        </div>
      </div>
    </div>}
  </article>;
}
