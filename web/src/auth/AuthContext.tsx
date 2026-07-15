import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { SESSION_EXPIRED_EVENT } from "../services/apiClient";

export type UserRole = "organizer" | "participant";
export type User = {
  nickname: string;
  identity: string;
  identityType: "email" | "phone";
  phone: string | null;
  email: string | null;
  role: UserRole;
};

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  refresh: () => Promise<User | null>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const ACCESS_TOKEN_KEY = "thinktap.accessToken";

async function requestCurrentUser(accessToken: string): Promise<User> {
  const response = await fetch("/api/auth/me", {
    credentials: "include",
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!response.ok) throw new Error("Unauthenticated");
  return response.json() as Promise<User>;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      let accessToken = sessionStorage.getItem(ACCESS_TOKEN_KEY);
      let currentUser: User | null = null;
      if (accessToken) {
        try {
          currentUser = await requestCurrentUser(accessToken);
        } catch {
          accessToken = null;
        }
      }
      if (!accessToken) {
        const refreshResponse = await fetch("/api/auth/refresh", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" } });
        if (!refreshResponse.ok) throw new Error("Unauthenticated");
        const refreshed = await refreshResponse.json() as { accessToken: string };
        accessToken = refreshed.accessToken;
        sessionStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
        currentUser = await requestCurrentUser(accessToken);
      }
      if (!currentUser) throw new Error("Unauthenticated");
      setUser(currentUser);
      return currentUser;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const expire = () => setUser(null);
    window.addEventListener(SESSION_EXPIRED_EVENT, expire);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expire);
  }, []);

  const logout = useCallback(async () => {
    try {
      const accessToken = sessionStorage.getItem(ACCESS_TOKEN_KEY);
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) }
      });
    } finally {
      localStorage.clear();
      sessionStorage.clear();
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({ user, loading, refresh, logout }), [user, loading, refresh, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
