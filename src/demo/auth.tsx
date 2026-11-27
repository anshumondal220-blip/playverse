import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

export interface ProfileUser {
  id: string;
  email: string;
  username: string;
  avatar: string;
  bio: string;
  xp: number;
  level: number;
  joined: number;
}

export interface GameStatsBlock {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  bestScore: number;
}

export interface MatchEntry {
  id: string;
  game: "chess" | "ludo" | "snake";
  mode: string;
  outcome: "win" | "loss" | "draw" | "score";
  opponent: string;
  score: number;
  played_at: number;
}

export interface ProfileData {
  user: ProfileUser;
  stats: { chess: GameStatsBlock; ludo: GameStatsBlock; snake: GameStatsBlock };
  matches: MatchEntry[];
  achievements: string[];
  totals: { played: number; wins: number; winRate: number; streak: number };
}

export interface MatchInput {
  game: "chess" | "ludo" | "snake";
  mode: "bot" | "local" | "solo";
  outcome: "win" | "loss" | "draw" | "score";
  opponent?: string;
  score?: number;
}

interface AuthApi {
  profile: ProfileData | null;
  loading: boolean;
  refresh: () => Promise<ProfileData | null>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  update: (patch: { username?: string; avatar?: string; bio?: string }) => Promise<void>;
  recordMatch: (input: MatchInput) => void;
}

const AuthContext = createContext<AuthApi | null>(null);

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...(init?.headers as Record<string, string>) },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
  return data as T;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const profileRef = useRef<ProfileData | null>(null);
  profileRef.current = profile;

  const refresh = useCallback(async () => {
    try {
      const data = await apiJson<ProfileData>("/api/me");
      setProfile(data);
      return data;
    } catch {
      setProfile(null);
      return null;
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    await apiJson("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    await refresh();
  }, [refresh]);

  const register = useCallback(async (email: string, username: string, password: string) => {
    await apiJson("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, username, password }),
    });
    await refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await apiJson("/api/auth/logout", { method: "POST" });
    } finally {
      setProfile(null);
    }
  }, []);

  const update = useCallback(async (patch: { username?: string; avatar?: string; bio?: string }) => {
    const data = await apiJson<ProfileData>("/api/me", { method: "PATCH", body: JSON.stringify(patch) });
    setProfile(data);
  }, []);

  // Fire-and-forget: offline results should never block the game UI.
  const recordMatch = useCallback((input: MatchInput) => {
    if (!profileRef.current) return;
    void apiJson<ProfileData>("/api/me/matches", { method: "POST", body: JSON.stringify(input) })
      .then((data) => setProfile(data))
      .catch(() => undefined);
  }, []);

  const value = useMemo<AuthApi>(
    () => ({ profile, loading, refresh, login, register, logout, update, recordMatch }),
    [profile, loading, refresh, login, register, logout, update, recordMatch],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
