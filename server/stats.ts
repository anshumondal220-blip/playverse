import { db, q, getStats, notify, type UserRow } from "./db";
import { ACHIEVEMENT_MAP, levelFromXp } from "../shared/constants";

export type Outcome = "win" | "loss" | "draw" | "score";

export interface MatchPlayerInput {
  userId: string;
  seat: number;
  outcome: Outcome;
  isBot?: boolean;
  score?: number;
}

export interface MatchInput {
  game: "chess" | "ludo" | "snake";
  mode: "online" | "bot" | "local" | "solo";
  roomCode?: string | null;
  players: MatchPlayerInput[];
  rated?: boolean;
  startedAt: number;
  detail?: Record<string, unknown>;
  winnerId?: string | null;
}

function eloNewRating(rating: number, expectedScore: number, actual: number): number {
  const K = 24;
  const delta = Math.round(K * (actual - expectedScore));
  const clamped = Math.max(-40, Math.min(40, delta));
  return Math.max(100, rating + clamped);
}

export function recordMatch(input: MatchInput) {
  const endedAt = Date.now();
  const id = "M-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
  const humans = input.players.filter((p) => !p.isBot);
  const rated = !!input.rated && humans.length >= 2;

  const ratingsBefore = new Map<string, number>();
  for (const p of humans) {
    const stats = getStats(p.userId);
    ratingsBefore.set(p.userId, stats[input.game]?.rating ?? 1000);
  }

  const ratingAfter = new Map<string, { before: number; after: number }>();
  if (rated) {
    for (const p of humans) {
      const before = ratingsBefore.get(p.userId) ?? 1000;
      let expectedSum = 0;
      let actualSum = 0;
      let opponents = 0;
      for (const o of humans) {
        if (o.userId === p.userId) continue;
        const or = ratingsBefore.get(o.userId) ?? 1000;
        expectedSum += 1 / (1 + Math.pow(10, (or - before) / 400));
        actualSum += p.outcome === "win" ? 1 : p.outcome === "draw" ? 0.5 : 0;
        opponents++;
      }
      const expected = opponents ? expectedSum / opponents : 0.5;
      const actual = opponents ? actualSum / opponents : 0.5;
      ratingAfter.set(p.userId, { before, after: eloNewRating(before, expected, actual) });
    }
  } else {
    for (const p of humans) {
      const before = ratingsBefore.get(p.userId) ?? 1000;
      ratingAfter.set(p.userId, { before, after: before });
    }
  }

  const insertMatch = db.transaction(() => {
    q(
      `INSERT INTO matches (id, game, mode, room_code, player_count, winner_id, result, rated, started_at, ended_at, duration)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.game,
      input.mode,
      input.roomCode ?? null,
      input.players.length,
      input.winnerId ?? null,
      JSON.stringify(input.detail ?? {}),
      rated ? 1 : 0,
      input.startedAt,
      endedAt,
      Math.max(0, Math.round((endedAt - input.startedAt) / 1000)),
    );

    for (const p of input.players) {
      const r = ratingAfter.get(p.userId);
      q(
        `INSERT INTO match_players (match_id, user_id, seat, outcome, rating_before, rating_after, score, is_bot)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, p.userId, p.seat, p.outcome, r?.before ?? 1000, r?.after ?? 1000, p.score ?? 0, p.isBot ? 1 : 0);

      if (p.isBot) continue;

      const stats = getStats(p.userId)[input.game];
      const wins = stats.wins + (p.outcome === "win" ? 1 : 0);
      const losses = stats.losses + (p.outcome === "loss" ? 1 : 0);
      const draws = stats.draws + (p.outcome === "draw" ? 1 : 0);
      const bestScore = Math.max(stats.bestScore, p.score ?? 0);

      q(
        `UPDATE user_stats SET played = played + 1, wins = ?, losses = ?, draws = ?, rating = ?, best_score = ?
         WHERE user_id = ? AND game = ?`,
      ).run(wins, losses, draws, r?.after ?? stats.rating, bestScore, p.userId, input.game);

      const user = q("SELECT * FROM users WHERE id = ?").get(p.userId) as UserRow | null;
      if (!user) continue;

      let xpGain = p.outcome === "win" ? 30 : p.outcome === "draw" ? 15 : 10;
      if (input.mode === "bot" || input.mode === "local") xpGain = Math.round(xpGain * 0.5);

      let streak = user.streak;
      if (p.outcome === "win") streak += 1;
      else if (p.outcome === "loss") streak = 0;

      q("UPDATE users SET xp = xp + ?, streak = ?, best_streak = MAX(best_streak, ?) WHERE id = ?").run(
        xpGain,
        streak,
        streak,
        p.userId,
      );
    }
  });

  insertMatch();

  for (const p of humans) {
    checkAchievements(p.userId);
  }

  return {
    id,
    rated,
    ratings: Object.fromEntries([...ratingAfter.entries()].map(([k, v]) => [k, v])),
  };
}

export function logSnakeScore(user: UserRow, score: number, difficulty: string) {
  const id = "M-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
  const now = Date.now();
  q(
    `INSERT INTO matches (id, game, mode, room_code, player_count, winner_id, result, rated, started_at, ended_at, duration)
     VALUES (?, 'snake', 'solo', NULL, 1, ?, ?, 0, ?, ?, 0)`,
  ).run(id, user.id, JSON.stringify({ score, difficulty }), now, now);
  q(
    `INSERT INTO match_players (match_id, user_id, seat, outcome, rating_before, rating_after, score, is_bot)
     VALUES (?, ?, 0, 'score', ?, ?, ?, 0)`,
  ).run(id, user.id, 1000, 1000, score);
  q("INSERT INTO snake_scores (user_id, score, difficulty, created_at) VALUES (?, ?, ?, ?)").run(
    user.id,
    score,
    difficulty,
    now,
  );
  q(
    `UPDATE user_stats SET played = played + 1, best_score = MAX(best_score, ?) WHERE user_id = ? AND game = 'snake'`,
  ).run(score, user.id);
  q("UPDATE users SET xp = xp + ? WHERE id = ?").run(Math.max(5, Math.round(score / 50)), user.id);
  checkAchievements(user.id);
  return { id, bestScore: getStats(user.id).snake.bestScore };
}

export function unlock(userId: string, code: string) {
  const exists = q("SELECT 1 FROM achievements WHERE user_id = ? AND code = ?").get(userId, code);
  if (exists) return false;
  const def = ACHIEVEMENT_MAP[code];
  q("INSERT INTO achievements (user_id, code, unlocked_at) VALUES (?, ?, ?)").run(userId, code, Date.now());
  if (def) {
    q("UPDATE users SET xp = xp + ? WHERE id = ?").run(def.xp, userId);
    notify(userId, "achievement", `Achievement unlocked: ${def.name} ${def.emoji}`, "/app/profile");
  }
  return true;
}

export function checkAchievements(userId: string) {
  const stats = getStats(userId);
  const totals = (q(
    "SELECT SUM(played) AS played, SUM(wins) AS wins FROM user_stats WHERE user_id = ?",
  ).get(userId) as any) ?? { played: 0, wins: 0 };
  const user = q("SELECT * FROM users WHERE id = ?").get(userId) as UserRow | null;
  if (!user) return;

  if ((totals.wins ?? 0) >= 1) unlock(userId, "first_win");
  if ((totals.played ?? 0) >= 10) unlock(userId, "played_10");
  if ((totals.played ?? 0) >= 25) unlock(userId, "played_25");
  if (stats.chess.wins >= 5) unlock(userId, "chess_5");
  if (stats.chess.rating >= 1400) unlock(userId, "chess_1400");
  if (stats.ludo.wins >= 5) unlock(userId, "ludo_5");
  if (stats.snake.bestScore >= 500) unlock(userId, "snake_500");
  if (stats.snake.bestScore >= 1500) unlock(userId, "snake_1500");
  if (user.best_streak >= 3) unlock(userId, "streak_3");
  const friends = (q(
    "SELECT COUNT(*) AS c FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)",
  ).get(userId, userId) as any).c;
  if (friends >= 3) unlock(userId, "friends_3");
  if (stats.chess.played > 0 && stats.ludo.played > 0 && stats.snake.played > 0) unlock(userId, "all_games");
  void levelFromXp;
}

// ---------- Daily challenges ----------

export interface ChallengeDef {
  code: string;
  title: string;
  target: number;
  xp: number;
  metric: "matches" | "wins" | "chess_matches" | "ludo_matches" | "snake_high" | "chess_wins" | "ludo_wins";
}

const CHALLENGE_POOL: ChallengeDef[] = [
  { code: "play3", title: "Play 3 matches", target: 3, xp: 60, metric: "matches" },
  { code: "win2", title: "Win 2 matches", target: 2, xp: 80, metric: "wins" },
  { code: "chess1", title: "Play a chess match", target: 1, xp: 40, metric: "chess_matches" },
  { code: "ludo1", title: "Play a Ludo match", target: 1, xp: 40, metric: "ludo_matches" },
  { code: "snake400", title: "Score 400 in Snake", target: 400, xp: 50, metric: "snake_high" },
  { code: "chess_win", title: "Win a chess match", target: 1, xp: 70, metric: "chess_wins" },
  { code: "ludo_win", title: "Win a Ludo match", target: 1, xp: 70, metric: "ludo_wins" },
];

export function dayKey(ts = Date.now()): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function todayChallenges(): ChallengeDef[] {
  const day = dayKey();
  let seed = 0;
  for (const ch of day) seed = (seed * 31 + ch.charCodeAt(0)) % 100003;
  const offset = seed % CHALLENGE_POOL.length;
  return [0, 3, 5].map((step) => CHALLENGE_POOL[(offset + step) % CHALLENGE_POOL.length]);
}

export function challengeProgress(userId: string) {
  const day = todayChallenges();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const since = start.getTime();

  const rows = q(
    `SELECT m.game, mp.outcome FROM match_players mp JOIN matches m ON m.id = mp.match_id
     WHERE mp.user_id = ? AND mp.is_bot = 0 AND m.ended_at >= ?`,
  ).all(userId, since) as any[];
  const snakeBest = (q(
    "SELECT MAX(score) AS best FROM snake_scores WHERE user_id = ? AND created_at >= ?",
  ).get(userId, since) as any)?.best ?? 0;

  const claimed = new Set(
    (q("SELECT code FROM claimed_challenges WHERE user_id = ? AND day = ?").all(userId, dayKey()) as any[]).map(
      (r) => r.code,
    ),
  );

  return day.map((c) => {
    const byGame = (game: string) => rows.filter((r) => r.game === game);
    let progress = 0;
    switch (c.metric) {
      case "matches":
        progress = rows.length;
        break;
      case "wins":
        progress = rows.filter((r) => r.outcome === "win").length;
        break;
      case "chess_matches":
        progress = byGame("chess").length;
        break;
      case "ludo_matches":
        progress = byGame("ludo").length;
        break;
      case "chess_wins":
        progress = byGame("chess").filter((r) => r.outcome === "win").length;
        break;
      case "ludo_wins":
        progress = byGame("ludo").filter((r) => r.outcome === "win").length;
        break;
      case "snake_high":
        progress = snakeBest;
        break;
    }
    return {
      ...c,
      progress: Math.min(progress, c.target),
      done: progress >= c.target,
      claimed: claimed.has(c.code),
    };
  });
}

export function claimChallenge(userId: string, code: string) {
  const challenge = challengeProgress(userId).find((c) => c.code === code);
  if (!challenge) return { ok: false, error: "This challenge is not active today." };
  if (!challenge.done) return { ok: false, error: "Challenge is not complete yet." };
  if (challenge.claimed) return { ok: false, error: "Reward already claimed." };
  q("INSERT INTO claimed_challenges (user_id, day, code, claimed_at) VALUES (?, ?, ?, ?)").run(
    userId,
    dayKey(),
    code,
    Date.now(),
  );
  q("UPDATE users SET xp = xp + ? WHERE id = ?").run(challenge.xp, userId);
  notify(userId, "challenge", `Daily challenge complete: ${challenge.title} (+${challenge.xp} XP)`, "/app");
  return { ok: true, xp: challenge.xp };
}

// ---------- Leaderboard ----------

export type LeaderboardPeriod = "week" | "month" | "all";

export function leaderboard(game: "chess" | "ludo" | "snake" | "overall", period: LeaderboardPeriod) {
  const since = period === "week" ? Date.now() - 7 * 864e5 : period === "month" ? Date.now() - 30 * 864e5 : 0;

  if (game === "snake") {
    const rows = q(
      `SELECT u.id, u.username, u.avatar, u.xp, MAX(s.score) AS best, COUNT(s.id) AS played
       FROM snake_scores s JOIN users u ON u.id = s.user_id
       WHERE s.created_at >= ? AND u.is_banned = 0
       GROUP BY u.id ORDER BY best DESC LIMIT 50`,
    ).all(since) as any[];
    return rows.map((r, i) => ({
      rank: i + 1,
      id: r.id,
      username: r.username,
      avatar: r.avatar,
      xp: r.xp,
      wins: 0,
      played: r.played,
      winRate: 0,
      rating: r.best,
      bestScore: r.best,
    }));
  }

  const gameFilter = game === "overall" ? "" : "AND m.game = ?";
  const params: any[] = [since];
  if (game !== "overall") params.push(game);

  const rows = q(
    `SELECT u.id, u.username, u.avatar, u.xp,
            SUM(CASE WHEN mp.outcome = 'win' THEN 1 ELSE 0 END) AS wins,
            SUM(CASE WHEN mp.outcome IN ('win','loss','draw') THEN 1 ELSE 0 END) AS played
     FROM match_players mp
     JOIN matches m ON m.id = mp.match_id
     JOIN users u ON u.id = mp.user_id
     WHERE m.ended_at >= ? AND mp.is_bot = 0 AND u.is_banned = 0 ${gameFilter}
     GROUP BY u.id
     HAVING played > 0
     ORDER BY wins DESC, played ASC, u.xp DESC
     LIMIT 50`,
  ).all(...params) as any[];

  if (game === "overall" && !rows.length) return [];

  return rows.map((r, i) => {
    const stats = game === "overall" ? null : getStats(r.id)[game];
    return {
      rank: i + 1,
      id: r.id,
      username: r.username,
      avatar: r.avatar,
      xp: r.xp,
      wins: r.wins,
      played: r.played,
      winRate: r.played ? Math.round((r.wins / r.played) * 1000) / 10 : 0,
      rating: stats ? stats.rating : null,
      bestScore: stats ? stats.bestScore : null,
    };
  });
}

export function recentMatches(userId: string, limit = 10) {
  const rows = q(
    `SELECT m.*, mp.outcome, mp.rating_before, mp.rating_after, mp.score
     FROM match_players mp JOIN matches m ON m.id = mp.match_id
     WHERE mp.user_id = ? ORDER BY m.ended_at DESC LIMIT ?`,
  ).all(userId, limit) as any[];

  return rows.map((m) => {
    const opponents = q(
      `SELECT u.id, u.username, u.avatar, mp.is_bot, mp.outcome FROM match_players mp
       LEFT JOIN users u ON u.id = mp.user_id
       WHERE mp.match_id = ? AND mp.user_id != ?`,
    ).all(m.id, userId) as any[];
    return {
      id: m.id,
      game: m.game,
      mode: m.mode,
      winnerId: m.winner_id,
      outcome: m.outcome,
      score: m.score,
      ratingBefore: m.rating_before,
      ratingAfter: m.rating_after,
      playedAt: m.ended_at,
      duration: m.duration,
      result: safeJson(m.result),
      opponents,
    };
  });
}

export function matchDetail(matchId: string) {
  const m = q("SELECT * FROM matches WHERE id = ?").get(matchId) as any;
  if (!m) return null;
  const players = q(
    `SELECT mp.*, u.username, u.avatar FROM match_players mp
     LEFT JOIN users u ON u.id = mp.user_id WHERE mp.match_id = ? ORDER BY mp.seat ASC`,
  ).all(matchId) as any[];
  return { ...m, result: safeJson(m.result), players };
}

export function safeJson(value: string | null) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
