import {
  q,
  publicUser,
  selfUser,
  getStats,
  getAchievements,
  notify,
  type UserRow,
} from "./db";
import {
  claimChallenge,
  challengeProgress,
  dayKey,
  leaderboard,
  logSnakeScore,
  matchDetail,
  recentMatches,
  recordMatch,
  type LeaderboardPeriod,
} from "./stats";
import { requireUser } from "./auth";
import { json, fail, readJson } from "./http";
import { isOnline, onlineCount, onlineIds } from "./rooms";

function relation(a: string, b: string) {
  const row = q(
    `SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`,
  ).get(a, b, b, a) as any;
  if (!row) return { status: "none" as const, id: null as number | null, incoming: false };
  if (row.status === "accepted") return { status: "friends" as const, id: row.id, incoming: false };
  return { status: "pending" as const, id: row.id, incoming: row.addressee_id === a };
}

function friendRow(row: any, viewerId: string) {
  const user = q("SELECT * FROM users WHERE id = ?").get(row.requester_id) as UserRow | null;
  const other = row.requester_id === viewerId ? row.addressee_id : row.requester_id;
  void user;
  const otherUser = q("SELECT * FROM users WHERE id = ?").get(other) as UserRow | null;
  if (!otherUser) return null;
  const stats = getStats(otherUser.id);
  return {
    friendshipId: row.id,
    id: otherUser.id,
    username: otherUser.username,
    avatar: otherUser.avatar,
    xp: otherUser.xp,
    level: Math.max(1, Math.floor(Math.sqrt(Math.max(0, otherUser.xp) / 100)) + 1),
    online: isOnline(otherUser.id),
    lastSeen: otherUser.last_seen,
    rating: stats.chess.rating,
    wins: stats.chess.wins + stats.ludo.wins,
    incoming: row.addressee_id === viewerId,
    since: row.created_at,
  };
}

export async function handleApi(req: Request, url: URL): Promise<Response | null> {
  const path = url.pathname;
  if (!path.startsWith("/api/") || path.startsWith("/api/auth/")) return null;

  const user = requireUser(req);
  if (!user) return fail("Not signed in.", 401);
  if (user.is_banned) return fail("This account has been suspended.", 403);

  // ---------- dashboard ----------
  if (path === "/api/dashboard" && req.method === "GET") {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const today = q(
      `SELECT COUNT(*) AS played, SUM(CASE WHEN mp.outcome = 'win' THEN 1 ELSE 0 END) AS wins
       FROM match_players mp JOIN matches m ON m.id = mp.match_id
       WHERE mp.user_id = ? AND m.ended_at >= ?`,
    ).get(user.id, start.getTime()) as any;
    const unread = (q("SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0").get(user.id) as any).c;
    const ids = onlineIds();
    const onlinePlayers = ids.length
      ? (q(
          `SELECT id, username, avatar, xp FROM users WHERE is_banned = 0 AND id IN (${ids.map(() => "?").join(",")}) LIMIT 12`,
        ).all(...ids) as any[]).map((row) => ({
          id: row.id,
          username: row.username,
          avatar: row.avatar,
          level: Math.max(1, Math.floor(Math.sqrt(Math.max(0, row.xp) / 100)) + 1),
          rating: getStats(row.id).chess.rating,
        }))
      : [];
    const friendCount = (q(
      "SELECT COUNT(*) AS c FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)",
    ).get(user.id, user.id) as any).c;
    return json({
      user: selfUser(user),
      today: { played: today.played ?? 0, wins: today.wins ?? 0, xp: (today.wins ?? 0) * 30 },
      challenges: challengeProgress(user.id),
      recent: recentMatches(user.id, 5),
      unread,
      friendCount,
      online: onlineCount(),
      onlinePlayers,
    });
  }

  // ---------- profile ----------
  if (path === "/api/me" && req.method === "PATCH") {
    const body = await readJson<{ username?: string; bio?: string; avatar?: string; theme?: string }>(req);
    if (body) {
      if (body.username != null) {
        const name = body.username.trim();
        if (!/^[a-zA-Z0-9_]{3,16}$/.test(name)) return fail("Username must be 3-16 letters, numbers or underscores.");
        const clash = q("SELECT id FROM users WHERE username_lower = ? AND id != ?").get(name.toLowerCase(), user.id);
        if (clash) return fail("That username is taken.", 409);
        q("UPDATE users SET username = ?, username_lower = ? WHERE id = ?").run(name, name.toLowerCase(), user.id);
      }
      if (body.bio != null) {
        q("UPDATE users SET bio = ? WHERE id = ?").run(String(body.bio).slice(0, 200), user.id);
      }
      if (body.avatar != null) {
        const allowed = ["nova", "ember", "frost", "mint", "solar", "venom", "royal", "rose", "steel", "matrix"];
        if (!allowed.includes(body.avatar)) return fail("Unknown avatar.");
        q("UPDATE users SET avatar = ? WHERE id = ?").run(body.avatar, user.id);
      }
      if (body.theme != null && ["dark", "light"].includes(body.theme)) {
        q("UPDATE users SET theme = ? WHERE id = ?").run(body.theme, user.id);
      }
    }
    const fresh = q("SELECT * FROM users WHERE id = ?").get(user.id) as UserRow;
    return json({ user: selfUser(fresh) });
  }

  if (path === "/api/me" && req.method === "GET") {
    const fresh = q("SELECT * FROM users WHERE id = ?").get(user.id) as UserRow;
    return json({ user: selfUser(fresh), challenges: challengeProgress(user.id) });
  }

  if (path === "/api/me/matches" && req.method === "GET") {
    return json({ matches: recentMatches(user.id, 50) });
  }

  if (path === "/api/me/password" && req.method === "POST") {
    const body = await readJson<{ current?: string; next?: string }>(req);
    if (!body?.next || body.next.length < 8) return fail("New password must be at least 8 characters.");
    if (user.password_hash) {
      if (!body.current || !(await Bun.password.verify(body.current, user.password_hash)))
        return fail("Current password is incorrect.", 401);
    }
    const hash = await Bun.password.hash(body.next, { algorithm: "argon2id" });
    q("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, user.id);
    return json({ ok: true, message: "Password updated." });
  }

  if (path.startsWith("/api/users/") && req.method === "GET") {
    const id = decodeURIComponent(path.split("/")[3] ?? "");
    const target = q("SELECT * FROM users WHERE id = ? OR username_lower = ?").get(id, id.toLowerCase()) as UserRow | null;
    if (!target) return fail("Player not found.", 404);
    return json({
      user: publicUser(target),
      online: isOnline(target.id),
      relation: relation(user.id, target.id),
      matches: recentMatches(target.id, 10),
      joined: target.created_at,
      bio: target.bio,
    });
  }

  if (path === "/api/players/search" && req.method === "GET") {
    const term = (url.searchParams.get("q") ?? "").trim();
    if (term.length < 2) return json({ players: [] });
    const like = `%${term.toLowerCase()}%`;
    const rows = q(
      `SELECT * FROM users WHERE (username_lower LIKE ? OR UPPER(id) LIKE ?) AND id != ? ORDER BY xp DESC LIMIT 12`,
    ).all(like, `%${term.toUpperCase()}%`, user.id) as UserRow[];
    return json({
      players: rows.map((r) => ({
        id: r.id,
        username: r.username,
        avatar: r.avatar,
        level: Math.max(1, Math.floor(Math.sqrt(Math.max(0, r.xp) / 100)) + 1),
        rating: getStats(r.id).chess.rating,
        online: isOnline(r.id),
        relation: relation(user.id, r.id),
      })),
    });
  }

  // ---------- friends ----------
  if (path === "/api/friends" && req.method === "GET") {
    const rows = q(
      `SELECT * FROM friendships WHERE requester_id = ? OR addressee_id = ? ORDER BY created_at DESC`,
    ).all(user.id, user.id) as any[];
    const friends = rows
      .filter((r) => r.status === "accepted")
      .map((r) => friendRow(r, user.id))
      .filter(Boolean);
    const incoming = rows
      .filter((r) => r.status === "pending" && r.addressee_id === user.id)
      .map((r) => friendRow(r, user.id))
      .filter(Boolean);
    const outgoing = rows
      .filter((r) => r.status === "pending" && r.requester_id === user.id)
      .map((r) => friendRow(r, user.id))
      .filter(Boolean);
    const recent = q(
      `SELECT DISTINCT u.id FROM match_players mp
       JOIN matches m ON m.id = mp.match_id
       JOIN match_players me ON me.match_id = m.id AND me.user_id = ?
       JOIN users u ON u.id = mp.user_id
       WHERE mp.user_id != ? AND mp.is_bot = 0
       ORDER BY m.ended_at DESC LIMIT 10`,
    ).all(user.id, user.id) as any[];
    return json({
      friends,
      incoming,
      outgoing,
      online: onlineIds(),
      recent: recent.map((r) => {
        const u = q("SELECT * FROM users WHERE id = ?").get(r.id) as UserRow;
        return { id: u.id, username: u.username, avatar: u.avatar, online: isOnline(u.id), relation: relation(user.id, u.id) };
      }),
    });
  }

  if (path === "/api/friends/request" && req.method === "POST") {
    const body = await readJson<{ userId?: string }>(req);
    const targetId = body?.userId ?? "";
    if (!targetId || targetId === user.id) return fail("Choose another player.");
    const target = q("SELECT * FROM users WHERE id = ?").get(targetId) as UserRow | null;
    if (!target) return fail("Player not found.", 404);
    const existing = relation(user.id, targetId);
    if (existing.status === "friends") return fail("You are already friends.");
    if (existing.status === "pending") {
      if (existing.incoming) {
        q("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(existing.id);
        notify(targetId, "friend", `${user.username} accepted your friend request.`, "/app/friends");
        return json({ ok: true, status: "friends" });
      }
      return fail("Friend request already sent.");
    }
    q("INSERT INTO friendships (requester_id, addressee_id, status, created_at) VALUES (?, ?, 'pending', ?)").run(
      user.id,
      targetId,
      Date.now(),
    );
    notify(targetId, "friend", `${user.username} sent you a friend request.`, "/app/friends");
    return json({ ok: true, status: "pending" });
  }

  if (path === "/api/friends/respond" && req.method === "POST") {
    const body = await readJson<{ id?: number; accept?: boolean }>(req);
    const row = q("SELECT * FROM friendships WHERE id = ? AND addressee_id = ?").get(Number(body?.id), user.id) as any;
    if (!row) return fail("Request not found.", 404);
    if (body?.accept) {
      q("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(row.id);
      notify(row.requester_id, "friend", `${user.username} accepted your friend request.`, "/app/friends");
    } else {
      q("DELETE FROM friendships WHERE id = ?").run(row.id);
    }
    return json({ ok: true });
  }

  if (path.startsWith("/api/friends/") && req.method === "DELETE") {
    const id = Number(path.split("/")[3]);
    q("DELETE FROM friendships WHERE id = ? AND (requester_id = ? OR addressee_id = ?)").run(id, user.id, user.id);
    return json({ ok: true });
  }

  // ---------- notifications ----------
  if (path === "/api/notifications" && req.method === "GET") {
    const rows = q("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40").all(user.id) as any[];
    return json({
      notifications: rows.map((n) => ({
        id: n.id,
        kind: n.kind,
        body: n.body,
        link: n.link,
        read: !!n.is_read,
        at: n.created_at,
      })),
    });
  }

  if (path === "/api/notifications/read" && req.method === "POST") {
    q("UPDATE notifications SET is_read = 1 WHERE user_id = ?").run(user.id);
    return json({ ok: true });
  }

  // ---------- reports ----------
  if (path === "/api/reports" && req.method === "POST") {
    const body = await readJson<{ userId?: string; reason?: string }>(req);
    if (!body?.userId || body.userId === user.id) return fail("Invalid report.");
    if (!body.reason || body.reason.trim().length < 5) return fail("Please describe the issue (5+ characters).");
    q("INSERT INTO reports (reporter_id, target_id, reason, created_at) VALUES (?, ?, ?, ?)").run(
      user.id,
      body.userId,
      body.reason.trim().slice(0, 500),
      Date.now(),
    );
    return json({ ok: true, message: "Report submitted. Our moderators will review it." });
  }

  // ---------- offline / vs-computer results ----------
  if (path === "/api/games/result" && req.method === "POST") {
    const body = await readJson<{
      game?: string;
      outcome?: string;
      mode?: string;
      playerCount?: number;
      detail?: Record<string, unknown>;
    }>(req);
    const game = body?.game === "ludo" ? "ludo" : body?.game === "chess" ? "chess" : null;
    const outcome = ["win", "loss", "draw"].includes(String(body?.outcome))
      ? (body!.outcome as "win" | "loss" | "draw")
      : null;
    if (!game || !outcome) return fail("Invalid result.");
    const mode = body?.mode === "local" ? "local" : "bot";
    const count = Math.min(4, Math.max(2, Number(body?.playerCount) || 2));

    const players: {
      userId: string;
      seat: number;
      outcome: "win" | "loss" | "draw";
      isBot: boolean;
      score?: number;
    }[] = [{ userId: user.id, seat: 0, outcome, isBot: false }];
    for (let i = 1; i < count; i++) {
      players.push({
        userId: `bot-local-${i}`,
        seat: i,
        isBot: true,
        outcome: outcome === "win" ? "loss" : outcome === "loss" ? "win" : "draw",
      });
    }
    const recorded = recordMatch({
      game,
      mode,
      players,
      rated: false,
      startedAt: Date.now() - 60_000,
      winnerId: outcome === "win" ? user.id : null,
      detail: body?.detail ?? {},
    });
    return json({
      ok: true,
      matchId: recorded.id,
      stats: getStats(user.id),
      achievements: getAchievements(user.id),
    });
  }

  // ---------- leaderboard ----------
  if (path === "/api/leaderboard" && req.method === "GET") {
    const game = (url.searchParams.get("game") ?? "overall") as "chess" | "ludo" | "snake" | "overall";
    const period = (url.searchParams.get("period") ?? "all") as LeaderboardPeriod;
    if (!["chess", "ludo", "snake", "overall"].includes(game)) return fail("Unknown game.");
    if (!["week", "month", "all"].includes(period)) return fail("Unknown period.");
    return json({ game, period, rows: leaderboard(game, period) });
  }

  // ---------- matches ----------
  if (path === "/api/matches" && req.method === "GET") {
    return json({ matches: recentMatches(user.id, 50) });
  }

  if (path.startsWith("/api/matches/") && req.method === "GET") {
    const detail = matchDetail(path.split("/")[3]);
    if (!detail) return fail("Match not found.", 404);
    return json({ match: detail });
  }

  // ---------- challenges ----------
  if (path === "/api/challenges" && req.method === "GET") {
    return json({ day: dayKey(), challenges: challengeProgress(user.id) });
  }

  if (path === "/api/challenges/claim" && req.method === "POST") {
    const body = await readJson<{ code?: string }>(req);
    const result = claimChallenge(user.id, String(body?.code ?? ""));
    if (!result.ok) return fail(result.error ?? "Could not claim.", 400);
    return json({ ok: true, xp: result.xp, challenges: challengeProgress(user.id) });
  }

  // ---------- snake ----------
  if (path === "/api/snake/score" && req.method === "POST") {
    const body = await readJson<{ score?: number; difficulty?: string }>(req);
    const score = Math.floor(Number(body?.score));
    if (!Number.isFinite(score) || score < 0 || score > 100000) return fail("Invalid score.");
    const difficulty = ["easy", "medium", "hard"].includes(String(body?.difficulty)) ? String(body?.difficulty) : "medium";
    q("INSERT INTO snake_scores (user_id, score, difficulty, created_at) VALUES (?, ?, ?, ?)").run(
      user.id,
      score,
      difficulty,
      Date.now(),
    );
    const result = logSnakeScore(user, score, difficulty);
    return json({
      ok: true,
      bestScore: result.bestScore,
      stats: getStats(user.id).snake,
      achievements: getAchievements(user.id),
    });
  }

  if (path === "/api/snake/scores" && req.method === "GET") {
    const mine = q("SELECT score, difficulty, created_at FROM snake_scores WHERE user_id = ? ORDER BY score DESC LIMIT 10").all(
      user.id,
    ) as any[];
    const global = q(
      `SELECT s.score, s.difficulty, s.created_at, u.username, u.avatar FROM snake_scores s
       JOIN users u ON u.id = s.user_id ORDER BY s.score DESC LIMIT 10`,
    ).all() as any[];
    return json({
      mine,
      global,
      best: getStats(user.id).snake.bestScore,
    });
  }

  // ---------- admin ----------
  if (path.startsWith("/api/admin/")) {
    if (!user.is_admin) return fail("Administrator access required.", 403);

    if (path === "/api/admin/overview" && req.method === "GET") {
      const totals = q(
        `SELECT
           (SELECT COUNT(*) FROM users) AS users,
           (SELECT COUNT(*) FROM matches) AS matches,
           (SELECT COUNT(*) FROM users WHERE last_seen > ?) AS active24,
           (SELECT COUNT(*) FROM users WHERE created_at > ?) AS new7,
           (SELECT COUNT(*) FROM reports WHERE status = 'open') AS openReports,
           (SELECT COUNT(*) FROM matches WHERE game = 'chess') AS chessMatches,
           (SELECT COUNT(*) FROM matches WHERE game = 'ludo') AS ludoMatches,
           (SELECT COUNT(*) FROM matches WHERE game = 'snake') AS snakeMatches`,
      ).get(Date.now() - 864e5, Date.now() - 7 * 864e5) as any;

      const top = q("SELECT id, username, avatar, xp, is_admin, is_banned FROM users ORDER BY xp DESC LIMIT 8").all() as any[];
      return json({
        totals: { ...totals, online: onlineCount() },
        top,
        queue: { online: onlineIds().length },
      });
    }

    if (path === "/api/admin/users" && req.method === "GET") {
      const term = (url.searchParams.get("q") ?? "").trim().toLowerCase();
      const rows = (term
        ? q(
            `SELECT * FROM users WHERE username_lower LIKE ? OR email LIKE ? OR UPPER(id) LIKE ? ORDER BY created_at DESC LIMIT 100`,
          ).all(`%${term}%`, `%${term}%`, `%${term.toUpperCase()}%`)
        : q("SELECT * FROM users ORDER BY created_at DESC LIMIT 100").all()) as UserRow[];
      return json({
        users: rows.map((r) => {
          const stats = getStats(r.id);
          return {
            id: r.id,
            username: r.username,
            email: r.email,
            avatar: r.avatar,
            xp: r.xp,
            joined: r.created_at,
            lastSeen: r.last_seen,
            banned: !!r.is_banned,
            admin: !!r.is_admin,
            google: !!r.google_sub,
            online: isOnline(r.id),
            played: stats.chess.played + stats.ludo.played + stats.snake.played,
            wins: stats.chess.wins + stats.ludo.wins,
            chessRating: stats.chess.rating,
            ludoRating: stats.ludo.rating,
            snakeBest: stats.snake.bestScore,
          };
        }),
      });
    }

    if (path === "/api/admin/reports" && req.method === "GET") {
      const rows = q(
        `SELECT r.*, rep.username AS reporter_name, tgt.username AS target_name
         FROM reports r
         LEFT JOIN users rep ON rep.id = r.reporter_id
         LEFT JOIN users tgt ON tgt.id = r.target_id
         WHERE r.status = 'open' ORDER BY r.created_at DESC`,
      ).all() as any[];
      return json({
        reports: rows.map((r) => ({
          id: r.id,
          reporterId: r.reporter_id,
          reporterName: r.reporter_name ?? "Unknown",
          targetId: r.target_id,
          targetName: r.target_name ?? "Unknown",
          reason: r.reason,
          at: r.created_at,
        })),
      });
    }

    if (path === "/api/admin/analytics" && req.method === "GET") {
      const days: { day: string; matches: number; signups: number }[] = [];
      for (let i = 13; i >= 0; i--) {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        start.setDate(start.getDate() - i);
        const end = start.getTime() + 864e5;
        const matches = (q("SELECT COUNT(*) AS c FROM matches WHERE ended_at >= ? AND ended_at < ?").get(start.getTime(), end) as any).c;
        const signups = (q("SELECT COUNT(*) AS c FROM users WHERE created_at >= ? AND created_at < ?").get(start.getTime(), end) as any).c;
        days.push({
          day: `${start.getMonth() + 1}/${start.getDate()}`,
          matches,
          signups,
        });
      }
      const byGame = q("SELECT game, COUNT(*) AS c FROM matches GROUP BY game").all() as any[];
      const ratings = q("SELECT AVG(rating) AS avgChess FROM user_stats WHERE game = 'chess'").get() as any;
      return json({ days, byGame, avgChessRating: Math.round(ratings?.avgChess ?? 1000) });
    }

    const action = path.match(/^\/api\/admin\/users\/([^/]+)\/(ban|admin|reset)$/);
    if (action && req.method === "POST") {
      const targetId = decodeURIComponent(action[1]);
      const kind = action[2];
      if (targetId === user.id && kind !== "reset") return fail("You cannot change your own admin status.");
      const target = q("SELECT * FROM users WHERE id = ?").get(targetId) as UserRow | null;
      if (!target) return fail("User not found.", 404);
      const body = await readJson<{ value?: boolean }>(req);
      if (kind === "ban") {
        q("UPDATE users SET is_banned = ? WHERE id = ?").run(body?.value ? 1 : 0, targetId);
        q("DELETE FROM sessions WHERE user_id = ?").run(targetId);
        return json({ ok: true });
      }
      if (kind === "admin") {
        q("UPDATE users SET is_admin = ? WHERE id = ?").run(body?.value ? 1 : 0, targetId);
        return json({ ok: true });
      }
      if (kind === "reset") {
        q("UPDATE user_stats SET played = 0, wins = 0, losses = 0, draws = 0, rating = 1000, best_score = 0 WHERE user_id = ?").run(
          targetId,
        );
        q("UPDATE users SET xp = 0, streak = 0, best_streak = 0 WHERE id = ?").run(targetId);
        return json({ ok: true, message: "Player statistics reset." });
      }
    }

    const resolved = path.match(/^\/api\/admin\/reports\/(\d+)$/);
    if (resolved && req.method === "POST") {
      q("UPDATE reports SET status = 'resolved', resolved_at = ? WHERE id = ?").run(Date.now(), Number(resolved[1]));
      return json({ ok: true });
    }
  }

  return fail("Not found.", 404);
}
