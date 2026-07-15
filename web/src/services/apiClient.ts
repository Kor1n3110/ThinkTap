const ACCESS_TOKEN_KEY = "thinktap.accessToken";
export const SESSION_EXPIRED_EVENT = "thinktap:session-expired";
let refreshPromise: Promise<string> | null = null;

export function accessToken() {
  return sessionStorage.getItem(ACCESS_TOKEN_KEY);
}

export async function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" }
    }).then(async (response) => {
      if (!response.ok) throw new Error("Сессия истекла. Войдите снова.");
      const result = await response.json() as { accessToken: string };
      sessionStorage.setItem(ACCESS_TOKEN_KEY, result.accessToken);
      return result.accessToken;
    }).finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

function withAuthorization(init: RequestInit, token: string | null): RequestInit {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return { ...init, credentials: "include", headers };
}

export async function authorizedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  let response = await fetch(url, withAuthorization(init, accessToken()));
  if (response.status !== 401 || url === "/api/auth/refresh") return response;
  try {
    const token = await refreshAccessToken();
    response = await fetch(url, withAuthorization(init, token));
  } catch {
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
  return response;
}
