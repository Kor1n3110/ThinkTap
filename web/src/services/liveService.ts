import { accessToken, authorizedFetch } from "./apiClient";

export type LiveQuestion = {
  id: number;
  title: string;
  type: "text" | "single" | "multiple" | "boolean";
  image: string | null;
  timeLimit: number;
  points: number;
  order: number;
  answers: Array<{ id: number; text: string; order: number }>;
};

export type LeaderboardEntry = {
  id: number;
  rank: number;
  nickname: string;
  score: number;
  answeredCount: number;
};

export type LiveRoomState = {
  code: string;
  status: "waiting" | "active" | "finished";
  quizId: number;
  quizTitle: string;
  coverImage: string | null;
  questionCount: number;
  currentQuestionIndex: number;
  questionStartedAt: string | null;
  question: LiveQuestion | null;
  participantCount: number;
  answeredCurrent: number;
  participantAnswered?: boolean;
  participant?: { id: number; nickname: string; score: number; answeredCount: number };
  leaderboard: LeaderboardEntry[];
};

export type GameHistoryItem = {
  id: number;
  code: string;
  status: "waiting" | "active" | "finished";
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  quizTitle: string;
  participantCount: number;
  topScore: number | null;
};

export type GameHistoryStats = {
  playedGames: number;
  activeGames: number;
  totalParticipants: number;
  bestScore: number;
};

export type GameHistoryDetails = GameHistoryItem & {
  questionCount: number;
  maxScore: number;
  leaderboard: LeaderboardEntry[];
};

export type ParticipationHistoryItem = {
  id: number;
  code: string;
  status: "waiting" | "active" | "finished";
  joinedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  quizTitle: string;
  score: number;
  maxScore: number;
  answeredCount: number;
  questionCount: number;
  participantCount: number;
  rank: number;
};

export type ParticipationDetails = {
  id: number;
  code: string;
  status: "finished";
  quizTitle: string;
  score: number;
  answeredCount: number;
  finishedAt: string;
  answers: Array<{
    questionOrder: number;
    question: string;
    points: number;
    pointsAwarded: number | null;
    isCorrect: number | null;
    responseMs: number | null;
    textAnswer: string | null;
    selectedAnswerIds: string | null;
  }>;
};

export type ParticipationHistoryStats = {
  playedGames: number;
  bestScore: number;
  totalScore: number;
  answeredQuestions: number;
};

const participantKey = (code: string) => `thinktap.live.${code}.participantToken`;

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

export const liveService = {
  createRoom: (quizId: number) => request<LiveRoomState>("/api/live/rooms", { method: "POST", body: JSON.stringify({ quizId }) }),
  joinRoom: (code: string, nickname: string) => request<{ participantToken: string; state: LiveRoomState }>("/api/live/rooms/join", { method: "POST", body: JSON.stringify({ code, nickname }) }),
  hostState: (code: string) => request<LiveRoomState>(`/api/live/rooms/${code}/host`),
  participantState: (code: string) => request<LiveRoomState>(`/api/live/rooms/${code}/participant`, { headers: { "X-Participant-Token": sessionStorage.getItem(participantKey(code)) || "" } }),
  start: (code: string) => request<{ status: string }>(`/api/live/rooms/${code}/start`, { method: "POST" }),
  next: (code: string) => request<{ status: string }>(`/api/live/rooms/${code}/next`, { method: "POST" }),
  finish: (code: string) => request<{ status: string }>(`/api/live/rooms/${code}/finish`, { method: "POST" }),
  answer: (code: string, answerIds: number[], textAnswer?: string) => request<{ accepted: boolean }>(`/api/live/rooms/${code}/answer`, {
    method: "POST",
    headers: { "X-Participant-Token": sessionStorage.getItem(participantKey(code)) || "" },
    body: JSON.stringify({ answerIds, textAnswer: textAnswer || null })
  }),
  history: () => request<GameHistoryItem[]>("/api/live/history"),
  historyStats: () => request<GameHistoryStats>("/api/live/history/stats"),
  historyDetails: (id: number) => request<GameHistoryDetails>(`/api/live/history/${id}`),
  participations: () => request<ParticipationHistoryItem[]>("/api/live/participations"),
  participationStats: () => request<ParticipationHistoryStats>("/api/live/participations/stats"),
  participationDetails: (id: number) => request<ParticipationDetails>(`/api/live/participations/${id}`),
  saveParticipantToken: (code: string, token: string) => sessionStorage.setItem(participantKey(code), token),
  hasParticipantToken: (code: string) => Boolean(sessionStorage.getItem(participantKey(code))),
  clearParticipantToken: (code: string) => sessionStorage.removeItem(participantKey(code))
};

type SocketRole = "host" | "participant";

export function connectLiveSocket(
  code: string,
  role: SocketRole,
  onState: (state: LiveRoomState) => void,
  onConnection?: (connected: boolean) => void
) {
  let stopped = false;
  let socket: WebSocket | null = null;
  let retryTimer = 0;
  let pingTimer = 0;

  const connect = () => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(`${protocol}//${window.location.host}/ws/live/${code}`);
    socket.addEventListener("open", () => {
      const credential = role === "host"
        ? { role, accessToken: accessToken() || "" }
        : { role, participantToken: sessionStorage.getItem(participantKey(code)) || "" };
      socket?.send(JSON.stringify(credential));
      onConnection?.(true);
      window.clearInterval(pingTimer);
      pingTimer = window.setInterval(() => {
        if (socket?.readyState === WebSocket.OPEN) socket.send("ping");
      }, 20_000);
    });
    socket.addEventListener("message", (event) => {
      if (event.data === "pong") return;
      try {
        const message = JSON.parse(event.data) as { type?: string; state?: LiveRoomState };
        if (message.type === "state" && message.state) onState(message.state);
      } catch { /* ignore malformed server messages */ }
    });
    socket.addEventListener("close", () => {
      onConnection?.(false);
      window.clearInterval(pingTimer);
      if (!stopped) retryTimer = window.setTimeout(connect, 1500);
    });
    socket.addEventListener("error", () => socket?.close());
  };

  connect();
  return () => {
    stopped = true;
    window.clearTimeout(retryTimer);
    window.clearInterval(pingTimer);
    socket?.close();
  };
}
