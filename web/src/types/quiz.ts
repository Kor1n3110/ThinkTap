export type QuestionType = "text" | "single" | "multiple" | "boolean";
export type Answer = { id?: number; text: string; isCorrect: boolean; order?: number };
export type Question = { id?: number; clientId: string; title: string; type: QuestionType; image: string | null; timeLimit: number; points: number; required: boolean; shuffleAnswers: boolean; fullscreenImage: boolean; collapsed?: boolean; answers: Answer[] };
export type Quiz = { id?: number; title: string; description: string; categoryId: number | null; categoryName?: string; newCategory?: string; coverImage: string | null; themeColor: string; defaultTime: number; defaultPoints: number; status: "draft" | "published"; createdBy?: number | null; isSystem?: boolean; questions: Question[] };
export type Category = { id: number; name: string };
export type QuizSummary = { id: number; title: string; description: string; coverImage: string | null; status: "draft" | "published"; updatedAt: string; categoryName?: string; questionCount: number; participantCount: number; isSystem: boolean };
export type CatalogCategory = { id: number; name: string; quizCount: number };
export type QuizCatalogItem = {
  id: number;
  title: string;
  description: string;
  coverImage: string | null;
  themeColor: string;
  updatedAt: string;
  isSystem: boolean;
  categoryId: number | null;
  categoryName: string | null;
  authorName: string;
  questionCount: number;
  participantCount: number;
  canHost: boolean;
};
export type QuizCatalogResponse = { items: QuizCatalogItem[]; total: number; page: number; pageSize: number; totalPages: number };
export type QuizCatalogSort = "newest" | "popular" | "questions" | "title";

export const blankQuestion = (time = 30, points = 100): Question => ({ clientId: crypto.randomUUID(), title: "", type: "single", image: null, timeLimit: time, points, required: true, shuffleAnswers: false, fullscreenImage: false, answers: [{ text: "", isCorrect: true }, { text: "", isCorrect: false }] });
export const blankQuiz = (): Quiz => ({ title: "", description: "", categoryId: null, coverImage: null, themeColor: "#6f86b3", defaultTime: 30, defaultPoints: 100, status: "draft", questions: [blankQuestion()] });
