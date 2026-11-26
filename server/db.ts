import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";

mkdirSync("data", { recursive: true });
export const db = new Database("data/playverse.db", { create: true });

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  google_sub TEXT UNIQUE,
  username TEXT NOT NULL,
  username_lower TEXT UNIQUE NOT NULL,
  avatar TEXT NOT NULL DEFAULT 'nova',
  bio TEXT NOT NULL DEFAULT '',
  is_admin INTEGER NOT NULL DEFAULT 0,
  is_banned INTEGER NOT NULL DEFAULT 0,
  xp INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  theme TEXT NOT NULL DEFAULT 'dark',
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_stats (
  user_id TEXT NOT NULL,
  game TEXT NOT NULL,
  played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  rating INTEGER NOT NULL DEFAULT 1000,
  best_score INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, game)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  game TEXT NOT NULL,
  mode TEXT NOT NULL,
  room_code TEXT,
  player_count INTEGER NOT NULL,
  winner_id TEXT,
  result TEXT NOT NULL,
  rated INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL,
  duration INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS match_players (
  match_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  seat INTEGER NOT NULL,
  outcome TEXT NOT NULL,
  rating_before INTEGER NOT NULL DEFAULT 1000,
  rating_after INTEGER NOT NULL DEFAULT 1000,
  score INTEGER NOT NULL DEFAULT 0,
  is_bot INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, user_id, seat)
);
CREATE INDEX IF NOT EXISTS idx_match_players_user ON match_players(user_id);

CREATE TABLE IF NOT EXISTS friendships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_id TEXT NOT NULL,
  addressee_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  UNIQUE (requester_id, addressee_id)
);
CREATE INDEX IF NOT EXISTS idx_friend_addressee ON friendships(addressee_id);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);

CREATE TABLE IF NOT EXISTS achievements (
  user_id TEXT NOT NULL,
  code TEXT NOT NULL,
  unlocked_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, code)
);

CREATE TABLE IF NOT EXISTS claimed_challenges (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  code TEXT NOT NULL,
  claimed_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, day, code)
);

CREATE TABLE IF NOT EXISTS snake_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  score INTEGER NOT NULL,
  difficulty TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_snake_scores_score ON snake_scores(score DESC);
`);

export const q = (sql: string) => db.query(sql) as any;

export type UserRow = {
  id: string;
  email: string;
  password_hash: string | null;
  google_sub: string | null;
  username: string;
  username_lower: string;
  avatar: string;
  bio: string;
  is_admin: number;
  is_banned: number;
  xp: number;
  streak: number;
  best_streak: number;
  theme: string;
  created_at: number;
  last_seen: number;
};

export type GameStats = {
  game: string;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  rating: number;
  bestScore: number;
  winRate: number;
};

export function genPlayerId(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 50; attempt++) {
    let id = "PV-";
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    for (const b of bytes) id += alphabet[b % alphabet.length];
    if (!q("SELECT 1 FROM users WHERE id = ?").get(id)) return id;
  }
  return "PV-" + Date.now().toString(36).toUpperCase().slice(-6);
}

export function ensureStats(userId: string) {
  for (const game of ["chess", "ludo", "snake"]) {
    q("INSERT OR IGNORE INTO user_stats (user_id, game, rating) VALUES (?, ?, 1000)").run(userId, game);
  }
}

export function getStats(userId: string): Record<string, GameStats> {
  ensureStats(userId);
  const rows = q("SELECT * FROM user_stats WHERE user_id = ?").all(userId) as any[];
  const out: Record<string, GameStats> = {};
  for (const game of ["chess", "ludo", "snake"]) {
    const row = rows.find((r) => r.game === game);
    const played = row?.played ?? 0;
    const wins = row?.wins ?? 0;
    out[game] = {
      game,
      played,
      wins,
      losses: row?.losses ?? 0,
      draws: row?.draws ?? 0,
      rating: row?.rating ?? 1000,
      bestScore: row?.best_score ?? 0,
      winRate: played ? Math.round((wins / played) * 1000) / 10 : 0,
    };
  }
  return out;
}

export function getAchievements(userId: string): string[] {
  return (q("SELECT code FROM achievements WHERE user_id = ? ORDER BY unlocked_at ASC").all(userId) as any[]).map(
    (r) => r.code,
  );
}

export function rankOf(userId: string): number {
  const row = q("SELECT COUNT(*) + 1 AS rank FROM users WHERE xp > (SELECT xp FROM users WHERE id = ?)").get(
    userId,
  ) as any;
  return row?.rank ?? 1;
}

export function publicUser(user: UserRow) {
  const stats = getStats(user.id);
  const totalPlayed = stats.chess.played + stats.ludo.played + stats.snake.played;
  const totalWins = stats.chess.wins + stats.ludo.wins;
  const decided = stats.chess.played + stats.ludo.played;
  return {
    id: user.id,
    username: user.username,
    avatar: user.avatar,
    bio: user.bio,
    xp: user.xp,
    level: Math.max(1, Math.floor(Math.sqrt(Math.max(0, user.xp) / 100)) + 1),
    isAdmin: !!user.is_admin,
    theme: user.theme,
    createdAt: user.created_at,
    lastSeen: user.last_seen,
    stats,
    totals: {
      played: totalPlayed,
      wins: totalWins,
      losses: stats.chess.losses + stats.ludo.losses + stats.snake.losses,
      winRate: decided ? Math.round((totalWins / decided) * 1000) / 10 : 0,
    },
    rank: rankOf(user.id),
    achievements: getAchievements(user.id),
    bestStreak: user.best_streak,
  };
}

export function selfUser(user: UserRow) {
  return { ...publicUser(user), email: user.email, hasPassword: !!user.password_hash, hasGoogle: !!user.google_sub };
}

export function notify(userId: string, kind: string, body: string, link?: string) {
  q("INSERT INTO notifications (user_id, kind, body, link, created_at) VALUES (?, ?, ?, ?, ?)").run(
    userId,
    kind,
    body,
    link ?? null,
    Date.now(),
  );
}

export function touch(userId: string) {
  q("UPDATE users SET last_seen = ? WHERE id = ?").run(Date.now(), userId);
}
