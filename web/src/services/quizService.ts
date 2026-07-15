import type { CatalogCategory, Category, Quiz, QuizCatalogResponse, QuizCatalogSort, QuizSummary } from "../types/quiz";
import { authorizedFetch } from "./apiClient";

function errorMessage(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => item && typeof item === "object" && "msg" in item ? String(item.msg) : "")
      .filter(Boolean);
    if (messages.length) return messages.join(". ");
  }
  return fallback;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await authorizedFetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers as Record<string, string> | undefined || {}) }
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(errorMessage(body.detail, "Ошибка запроса"));
  }

  return response.status === 204 ? undefined as T : response.json();
}

export function mediaUrl(path: string | null | undefined): string {
  if (!path) return "";
  if (/^(blob:|data:|https?:\/\/)/i.test(path)) return path;
  return path.startsWith("/") ? path : `/${path}`;
}

export const quizService = {
  catalogCategories: () => request<CatalogCategory[]>("/api/catalog/categories"),
  catalog: ({ search = "", categoryId = null, page = 1, sort = "newest" }: { search?: string; categoryId?: number | null; page?: number; sort?: QuizCatalogSort } = {}) => {
    const query = new URLSearchParams({ page: String(page), pageSize: "40", sort });
    if (search.trim()) query.set("q", search.trim());
    if (categoryId) query.set("categoryId", String(categoryId));
    return request<QuizCatalogResponse>(`/api/catalog/quizzes?${query.toString()}`);
  },
  categories: () => request<Category[]>("/api/categories"),
  list: () => request<QuizSummary[]>("/api/quizzes"),
  get: (id: number) => request<Quiz>(`/api/quizzes/${id}`),
  create: (quiz: Quiz) => request<Quiz>("/api/quizzes", { method: "POST", body: JSON.stringify(quiz) }),
  update: (id: number, quiz: Quiz) => request<Quiz>(`/api/quizzes/${id}`, { method: "PUT", body: JSON.stringify(quiz) }),
  remove: (id: number) => request<void>(`/api/quizzes/${id}`, { method: "DELETE" }),
  upload: async (file: File) => {
    const response = await authorizedFetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": file.type },
      body: file
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(errorMessage(body.detail, "Ошибка загрузки"));
    }
    return response.json() as Promise<{ path: string }>;
  }
};
