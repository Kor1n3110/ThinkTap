import { authorizedFetch } from "./apiClient";

export type SocialUser = {
  id: number;
  nickname: string;
  role: "organizer" | "participant";
  isFollowing: boolean;
  followerCount: number;
  publishedQuizCount: number;
};

export type SocialStats = {
  followingCount: number;
  followerCount: number;
};

export type AppNotification = {
  id: number;
  type: "quiz_published" | "quiz_completed";
  message: string;
  isRead: boolean;
  createdAt: string;
  quizId: number | null;
  actorNickname: string | null;
};

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await authorizedFetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init.headers as Record<string, string> | undefined || {}) }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail || "Ошибка запроса");
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}

export const NOTIFICATIONS_CHANGED_EVENT = "thinktap:notifications-changed";

export function announceNotificationsChanged() {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}

export const socialService = {
  users: (query = "") => request<SocialUser[]>(`/api/social/users?query=${encodeURIComponent(query)}`),
  stats: () => request<SocialStats>("/api/social/stats"),
  follow: (userId: number) => request<{ following: boolean }>(`/api/social/users/${userId}/follow`, { method: "POST" }),
  unfollow: (userId: number) => request<void>(`/api/social/users/${userId}/follow`, { method: "DELETE" }),
  notifications: () => request<AppNotification[]>("/api/notifications"),
  unreadCount: () => request<{ count: number }>("/api/notifications/unread-count"),
  markRead: (notificationId: number) => request<{ isRead: boolean }>(`/api/notifications/${notificationId}/read`, { method: "PATCH" }),
  markAllRead: () => request<{ updated: number }>("/api/notifications/read-all", { method: "POST" })
};
