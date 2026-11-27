// Accounts, sessions, profiles and match history for the hosted PLAYVERSE.
//
// Credentials use PBKDF2-SHA256 through WebCrypto, sessions are random tokens
// stored hashed in D1 and sent as an HttpOnly cookie. Everything the profile
// page shows is derived from `match_log`, so stats are always real numbers.
import type { D1Database, WorkerEnv } from "./d1";

const SESSION_COOKIE = "pv_session";
const SESSION_DAYS = 30;
const PBKDF2_ITERATIONS = 100_000;
const MAX_HISTORY = 40;

export interface UserRow {
  id: string;
  email: string;
  username: string;
  username_lower: string;
  password_hash: string;
  salt: string;
  avatar: string;
  bio: string;
  xp: number;
  created_at: number;
}

interface MatchRow {
  id: string;
  game: string;
  mode: string;
  outcome: string;
  opponent: string;
  score: number;
  played_at: number;
}

type GameKey = "chess" | "ludo" | "snake";
export type Outcome = "win" | "loss" | "draw" | "score";

export interface GameStats {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  bestScore: number;
}

export interface ProfilePayload {
  user: {
    id: string;
    email: string;
    username: string;
    avatar: string;
    bio: string;
    xp: number;
    level: number;
    joined: number;
  };
  stats: Record<GameKey, GameStats>;
  matches: MatchRow[];
  achievements: string[];
  totals: { played: number; wins: number; winRate: number; streak: number };
}

class AccountError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

let schemaReady: Promise<unknown> | null = null;
export function ensureAccountSchema(db: D1Database): Promise<unknown> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            username TEXT NOT NULL,
            username_lower TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            avatar TEXT NOT NULL DEFAULT 'nova',
            bio TEXT NOT NULL DEFAULT '',
            xp INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
          )`,
        )
        .run();
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL
          )`,
        )
        .run();
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS match_log (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            game TEXT NOT NULL,
            mode TEXT NOT NULL,
            outcome TEXT NOT NULL,
            opponent TEXT NOT NULL DEFAULT '',
            score INTEGER NOT NULL DEFAULT 0,
            played_at INTEGER NOT NULL
          )`,
        )
        .run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_match_user ON match_log(user_id, played_at DESC)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_session_user ON sessions(user_id)").run();
    })().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

function base64(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += String.fromCharCode(byte);
  return btoa(out);
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64(new Uint8Array(digest));
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return base64(new Uint8Array(bits));
}

function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function readCookie(header: string, name: string): string | null {
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

function sessionCookie(request: Request, token: string, maxAgeSeconds: number): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

async function createSession(db: D1Database, userId: string): Promise<string> {
  const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const now = Date.now();
  await db
    .prepare("INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), userId, now, now + SESSION_DAYS * 864e5)
    .run();
  return token;
}

export async function currentUser(db: D1Database, request: Request): Promise<UserRow | null> {
  const token = readCookie(request.headers.get("cookie") ?? "", SESSION_COOKIE);
  if (!token) return null;
  const hash = await sha256(token);
  const row = await db
    .prepare("SELECT user_id AS userId, expires_at AS expiresAt FROM sessions WHERE token = ?")
    .bind(hash)
    .first<{ userId: string; expiresAt: number }>();
  if (!row || row.expiresAt < Date.now()) return null;
  const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(row.userId).first<UserRow>();
  return user ?? null;
}

function validateName(value: unknown): string {
  const name = String(value ?? "").trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new AccountError(400, "Username must be 3–16 letters, numbers or underscores.");
  return name;
}

function validateEmail(value: unknown): string {
  const email = String(value ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) {
    throw new AccountError(400, "Enter a valid email address.");
  }
  return email;
}

function validatePassword(value: unknown): string {
  const password = String(value ?? "");
  if (password.length < 8) throw new AccountError(400, "Password must be at least 8 characters.");
  if (password.length > 120) throw new AccountError(400, "Password is too long.");
  return password;
}

function levelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1);
}

export async function recordMatch(
  db: D1Database,
  userId: string,
  input: { game: GameKey; mode: string; outcome: Outcome; opponent?: string; score?: number },
): Promise<void> {
  const now = Date.now();
  const id = "M-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
  await db
    .prepare("INSERT INTO match_log (id, user_id, game, mode, outcome, opponent, score, played_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, userId, input.game, input.mode.slice(0, 16), input.outcome, (input.opponent ?? "").slice(0, 24), Math.max(0, Math.round(input.score ?? 0)), now)
    .run();

  let xp = input.outcome === "win" ? 30 : input.outcome === "draw" ? 15 : 10;
  if (input.mode === "bot" || input.mode === "local") xp = Math.round(xp * 0.5);
  if (input.game === "snake") xp = Math.max(5, Math.round((input.score ?? 0) / 50));
  await db.prepare("UPDATE users SET xp = xp + ? WHERE id = ?").bind(xp, userId).run();
}

export async function recordOnlineResult(
  db: D1Database,
  rows: { userId: string; outcome: Outcome; opponent: string; game: GameKey }[],
): Promise<void> {
  for (const row of rows) {
    if (!row.userId) continue;
    await recordMatch(db, row.userId, {
      game: row.game,
      mode: "online",
      outcome: row.outcome,
      opponent: row.opponent,
    });
  }
}

function emptyStats(): GameStats {
  return { played: 0, wins: 0, losses: 0, draws: 0, winRate: 0, bestScore: 0 };
}

export function buildProfile(user: UserRow, matches: MatchRow[]): ProfilePayload {
  const stats: Record<GameKey, GameStats> = { chess: emptyStats(), ludo: emptyStats(), snake: emptyStats() };
  for (const match of matches) {
    const key = (match.game === "chess" || match.game === "ludo" ? match.game : "snake") as GameKey;
    const stat = stats[key];
    stat.played += 1;
    if (match.outcome === "win") stat.wins += 1;
    else if (match.outcome === "loss") stat.losses += 1;
    else if (match.outcome === "draw") stat.draws += 1;
    stat.bestScore = Math.max(stat.bestScore, match.score);
  }
  for (const key of Object.keys(stats) as GameKey[]) {
    const stat = stats[key];
    stat.winRate = stat.played ? Math.round((stat.wins / stat.played) * 1000) / 10 : 0;
  }

  const played = matches.filter((m) => m.outcome !== "score").length;
  const wins = matches.filter((m) => m.outcome === "win").length;

  // Streak: best run of consecutive wins, newest first.
  let streak = 0;
  let bestStreak = 0;
  for (const match of matches) {
    if (match.outcome === "win") {
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
    } else if (match.outcome === "loss") {
      streak = 0;
    }
  }

  const achievements: string[] = [];
  const add = (code: string, ok: boolean) => ok && achievements.push(code);
  add("first_win", wins >= 1);
  add("played_10", played >= 10);
  add("played_25", played >= 25);
  add("chess_5", stats.chess.wins >= 5);
  add("ludo_5", stats.ludo.wins >= 5);
  add("snake_500", stats.snake.bestScore >= 500);
  add("snake_1500", stats.snake.bestScore >= 1500);
  add("streak_3", bestStreak >= 3);
  add("all_games", stats.chess.played > 0 && stats.ludo.played > 0 && stats.snake.played > 0);

  return {
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      avatar: user.avatar,
      bio: user.bio,
      xp: user.xp,
      level: levelFromXp(user.xp),
      joined: user.created_at,
    },
    stats,
    matches: matches.slice(0, MAX_HISTORY),
    achievements,
    totals: { played, wins, winRate: played ? Math.round((wins / played) * 1000) / 10 : 0, streak: bestStreak },
  };
}

async function profileFor(db: D1Database, user: UserRow): Promise<Response> {
  const rows = await db
    .prepare("SELECT * FROM match_log WHERE user_id = ? ORDER BY played_at DESC LIMIT 100")
    .bind(user.id)
    .all<MatchRow>();
  return json(buildProfile(user, rows.results ?? []));
}

async function readBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new AccountError(400, "Invalid request body.");
  }
}

async function register(db: D1Database, request: Request): Promise<Response> {
  const body = await readBody<{ email?: string; username?: string; password?: string }>(request);
  const email = validateEmail(body.email);
  const username = validateName(body.username);
  const password = validatePassword(body.password);

  const exists = await db.prepare("SELECT id FROM users WHERE email = ? OR username_lower = ?").bind(email, username.toLowerCase()).first();
  if (exists) throw new AccountError(409, "That email or username is already taken.");

  const salt = base64(crypto.getRandomValues(new Uint8Array(16)));
  const user: UserRow = {
    id: "U-" + crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase(),
    email,
    username,
    username_lower: username.toLowerCase(),
    password_hash: await hashPassword(password, salt),
    salt,
    avatar: "nova",
    bio: "",
    xp: 0,
    created_at: Date.now(),
  };
  await db
    .prepare(
      "INSERT INTO users (id, email, username, username_lower, password_hash, salt, avatar, bio, xp, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(user.id, user.email, user.username, user.username_lower, user.password_hash, user.salt, user.avatar, user.bio, user.xp, user.created_at)
    .run();

  const token = await createSession(db, user.id);
  return json(buildProfile(user, []), 200, { "set-cookie": sessionCookie(request, token, SESSION_DAYS * 86400) });
}

async function login(db: D1Database, request: Request): Promise<Response> {
  const body = await readBody<{ email?: string; password?: string }>(request);
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const user = await db.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<UserRow>();
  if (!user || !sameString(user.password_hash, await hashPassword(password, user.salt))) {
    throw new AccountError(401, "Email or password is incorrect.");
  }
  const token = await createSession(db, user.id);
  return json(buildProfile(user, []), 200, { "set-cookie": sessionCookie(request, token, SESSION_DAYS * 86400) });
}

async function logout(db: D1Database, request: Request): Promise<Response> {
  const token = readCookie(request.headers.get("cookie") ?? "", SESSION_COOKIE);
  if (token) await db.prepare("DELETE FROM sessions WHERE token = ?").bind(await sha256(token)).run();
  return json({ ok: true }, 200, { "set-cookie": sessionCookie(request, "", 0) });
}

async function updateProfile(db: D1Database, request: Request, user: UserRow): Promise<Response> {
  const body = await readBody<{ username?: string; avatar?: string; bio?: string }>(request);
  const username = body.username === undefined ? user.username : validateName(body.username);
  const avatar = body.avatar === undefined ? user.avatar : String(body.avatar);
  const bio = body.bio === undefined ? user.bio : String(body.bio).slice(0, 200);
  if (!/^[a-z][a-z0-9]{1,19}$/.test(avatar)) throw new AccountError(400, "Pick a valid avatar.");

  if (username.toLowerCase() !== user.username_lower) {
    const taken = await db.prepare("SELECT id FROM users WHERE username_lower = ? AND id != ?").bind(username.toLowerCase(), user.id).first();
    if (taken) throw new AccountError(409, "That username is already taken.");
  }

  await db
    .prepare("UPDATE users SET username = ?, username_lower = ?, avatar = ?, bio = ? WHERE id = ?")
    .bind(username, username.toLowerCase(), avatar, bio, user.id)
    .run();
  return profileFor(db, { ...user, username, username_lower: username.toLowerCase(), avatar, bio });
}

async function addMatch(db: D1Database, request: Request, user: UserRow): Promise<Response> {
  const body = await readBody<{ game?: string; mode?: string; outcome?: string; opponent?: string; score?: number }>(request);
  const game = body.game === "chess" || body.game === "ludo" || body.game === "snake" ? body.game : null;
  const outcome =
    body.outcome === "win" || body.outcome === "loss" || body.outcome === "draw" || body.outcome === "score" ? body.outcome : null;
  if (!game || !outcome) throw new AccountError(400, "A game and a result are required.");
  const mode = typeof body.mode === "string" ? body.mode : "bot";
  await recordMatch(db, user.id, {
    game,
    mode,
    outcome,
    opponent: typeof body.opponent === "string" ? body.opponent : "",
    score: typeof body.score === "number" ? body.score : 0,
  });
  const fresh = await db.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first<UserRow>();
  return profileFor(db, fresh ?? user);
}

export async function handleAccount(request: Request, env: WorkerEnv): Promise<Response> {
  try {
    if (!env.DB) return json({ error: "Accounts are not configured on this deployment." }, 503);
    await ensureAccountSchema(env.DB);

    const { pathname } = new URL(request.url);
    const method = request.method;

    if (pathname === "/api/auth/register" && method === "POST") return await register(env.DB, request);
    if (pathname === "/api/auth/login" && method === "POST") return await login(env.DB, request);
    if (pathname === "/api/auth/logout" && method === "POST") return await logout(env.DB, request);

    const user = await currentUser(env.DB, request);
    if (pathname === "/api/me" && method === "GET") {
      if (!user) return json({ user: null }, 401);
      return profileFor(env.DB, user);
    }
    if (pathname === "/api/me" && method === "PATCH") {
      if (!user) return json({ error: "Sign in first." }, 401);
      return await updateProfile(env.DB, request, user);
    }
    if (pathname === "/api/me/matches" && method === "POST") {
      if (!user) return json({ error: "Sign in first." }, 401);
      return await addMatch(env.DB, request, user);
    }

    return json({ error: "Not found." }, 404);
  } catch (error) {
    if (error instanceof AccountError) return json({ error: error.message }, error.status);
    console.error("account api failure", error);
    return json({ error: "Something went wrong in the account service." }, 500);
  }
}
