import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Check,
  Crown,
  Dices,
  Flame,
  Gift,
  Swords,
  Target,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { useToast } from "../lib/toast";
import { Avatar, EmptyState, Loading, Progress, StatCard, XpBar } from "../components/ui";
import { timeAgo } from "../lib/format";
import type { Challenge, Friend, MatchSummary, User } from "../lib/types";

interface DashboardData {
  user: User;
  today: { played: number; wins: number; xp: number };
  challenges: Challenge[];
  recent: MatchSummary[];
  unread: number;
  friendCount: number;
  online: number;
  onlinePlayers: { id: string; username: string; avatar: string; level: number; rating: number }[];
}

const GAME_TILES = [
  {
    key: "chess",
    name: "Chess",
    to: "/app/play/chess",
    icon: Crown,
    accent: "#8b5cf6",
    text: "Ranked, clocks, AI or a friend's room code.",
  },
  {
    key: "ludo",
    name: "Ludo",
    to: "/app/play/ludo",
    icon: Dices,
    accent: "#f59e0b",
    text: "4 players, real dice, captures and safe squares.",
  },
  {
    key: "snake",
    name: "Snake",
    to: "/app/play/snake",
    icon: Activity,
    accent: "#22d3ee",
    text: "4-player online arena, or a solo high-score run.",
  },
] as const;

function outcomeBadge(outcome: string) {
  if (outcome === "win") return { label: "Win", color: "var(--success)" };
  if (outcome === "loss") return { label: "Loss", color: "var(--danger)" };
  if (outcome === "draw") return { label: "Draw", color: "var(--warning)" };
  return { label: "Played", color: "var(--muted)" };
}

export default function Dashboard() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [data, setData] = useState<DashboardData | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState<string | null>(null);

  async function load() {
    try {
      const [dash, fr] = await Promise.all([
        api<DashboardData>("/api/dashboard"),
        api<{ friends: Friend[] }>("/api/friends"),
      ]);
      setData(dash);
      setFriends(fr.friends);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load your dashboard.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    if (params.get("welcome")) {
      toast.success("Signed in with Google. Welcome to PLAYVERSE!");
      navigate("/app", { replace: true });
    }
  }, []);

  async function claim(code: string) {
    setClaiming(code);
    try {
      const result = await api<{ xp: number; challenges: Challenge[] }>("/api/challenges/claim", {
        method: "POST",
        body: { code },
      });
      toast.success(`Challenge complete! +${result.xp} XP`);
      setData((prev) => (prev ? { ...prev, challenges: result.challenges } : prev));
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not claim challenge.");
    } finally {
      setClaiming(null);
    }
  }

  if (loading || !data || !user) return <Loading label="Loading your dashboard…" />;

  const onlineFriends = friends.filter((f) => f.online);
  const stats = data.user.stats;

  return (
    <div className="space-y-5">
      <section className="card relative overflow-hidden p-5 sm:p-6 animate-fade-up">
        <div className="absolute inset-0 -z-10" style={{ background: "linear-gradient(120deg, rgba(139,92,246,0.16), transparent 55%, rgba(34,211,238,0.10))" }} />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <Avatar avatar={user.avatar} name={user.username} size={64} online />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-bold sm:text-2xl">
                Welcome back, {user.username}
              </h2>
              <span className="chip" style={{ color: "var(--accent-2)" }}>
                <Zap size={11} /> {user.xp} XP
              </span>
            </div>
            <p className="mt-1 text-sm muted">
              Player ID <span className="font-mono text-[13px]" style={{ color: "var(--text)" }}>{user.id}</span> · Global rank #{user.rank}
            </p>
            <div className="mt-3 max-w-sm">
              <XpBar xp={user.xp} level={user.level} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/app/play/chess" className="btn btn-primary">
              <Swords size={16} /> Play a match
            </Link>
            <Link to="/app/friends" className="btn btn-outline">
              <Users size={16} /> Friends {onlineFriends.length ? `(${onlineFriends.length} online)` : ""}
            </Link>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Games played" value={data.user.totals.played} note={`${data.today.played} today`} />
        <StatCard label="Total wins" value={data.user.totals.wins} note={`${data.today.wins} today`} accent="var(--success)" />
        <StatCard label="Win rate" value={`${data.user.totals.winRate}%`} note="Chess + Ludo" />
        <StatCard
          label="Global rank"
          value={`#${user.rank}`}
          note={`${data.online} player${data.online === 1 ? "" : "s"} online`}
          accent="var(--accent-2)"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-5">
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">Available games</h3>
              <Link to="/app/leaderboard" className="text-xs font-medium muted hover:underline">
                Leaderboards
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {GAME_TILES.map((game) => {
                const stat = stats[game.key];
                return (
                  <Link
                    key={game.key}
                    to={game.to}
                    className="card card-pad group transition hover:-translate-y-0.5"
                    style={{ borderColor: `${game.accent}30` }}
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: `${game.accent}1f`, color: game.accent }}>
                        <game.icon size={19} />
                      </span>
                      <ArrowRight size={15} className="muted transition group-hover:translate-x-0.5" />
                    </div>
                    <p className="font-display font-bold">{game.name}</p>
                    <p className="mt-1 text-xs leading-relaxed muted">{game.text}</p>
                    <div className="mt-3 flex items-center gap-2 text-[11px] muted">
                      {game.key === "snake" ? (
                        <span>Best {stat?.bestScore ?? 0}</span>
                      ) : (
                        <>
                          <span style={{ color: game.accent }}>{stat?.rating ?? 1000} elo</span>
                          <span>·</span>
                          <span>{stat?.wins ?? 0}W / {stat?.losses ?? 0}L</span>
                        </>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
              <h3 className="font-display font-semibold">Recent matches</h3>
              <Link to="/app/profile" className="text-xs muted hover:underline">
                Full history
              </Link>
            </div>
            {data.recent.length === 0 ? (
              <EmptyState
                title="No matches yet"
                hint="Play your first game — results and ratings will show up here."
                icon={<Swords size={26} />}
              />
            ) : (
              <div>
                {data.recent.map((match) => {
                  const badge = outcomeBadge(match.outcome);
                  const opponent = match.opponents[0];
                  return (
                    <div key={match.id} className="table-row flex items-center gap-3 px-4 py-3">
                      <span
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg"
                        style={{
                          background: match.game === "chess" ? "#8b5cf61f" : match.game === "ludo" ? "#f59e0b1f" : "#22d3ee1f",
                          color: match.game === "chess" ? "#a78bfa" : match.game === "ludo" ? "#fbbf24" : "#22d3ee",
                        }}
                      >
                        {match.game === "chess" ? <Crown size={16} /> : match.game === "ludo" ? <Dices size={16} /> : <Activity size={16} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium capitalize">
                          {match.game}
                          <span className="muted"> vs </span>
                          {opponent?.username ?? (match.game === "snake" ? "Solo run" : "Computer")}
                        </p>
                        <p className="text-[11px] muted">
                          {timeAgo(match.playedAt)} · {match.mode}
                          {match.game === "snake" ? ` · score ${match.score}` : ""}
                        </p>
                      </div>
                      {match.game !== "snake" && match.ratingAfter !== match.ratingBefore && (
                        <span className="hidden text-xs sm:block" style={{ color: match.ratingAfter > match.ratingBefore ? "var(--success)" : "var(--danger)" }}>
                          {match.ratingAfter > match.ratingBefore ? "+" : ""}
                          {match.ratingAfter - match.ratingBefore}
                        </span>
                      )}
                      <span className="chip" style={{ color: badge.color, borderColor: `color-mix(in srgb, ${badge.color} 30%, transparent)` }}>
                        {badge.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="space-y-5">
          <section className="card card-pad">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-display font-semibold">
                <Target size={17} style={{ color: "var(--accent-2)" }} /> Daily challenges
              </h3>
              <span className="chip"><Gift size={11} /> Resets daily</span>
            </div>
            <div className="space-y-3">
              {data.challenges.map((challenge) => (
                <div key={challenge.code} className="rounded-xl border p-3" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium">{challenge.title}</p>
                    <span className="chip shrink-0">+{challenge.xp} XP</span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Progress value={challenge.progress} max={challenge.target} />
                    <span className="text-[11px] muted">
                      {challenge.progress}/{challenge.target}
                    </span>
                  </div>
                  {challenge.claimed ? (
                    <p className="mt-2 flex items-center gap-1 text-[11px]" style={{ color: "var(--success)" }}>
                      <Check size={12} /> Reward claimed
                    </p>
                  ) : challenge.done ? (
                    <button
                      className="btn btn-primary mt-2 w-full !py-1.5 !text-xs"
                      onClick={() => claim(challenge.code)}
                      disabled={claiming === challenge.code}
                    >
                      {claiming === challenge.code ? "Claiming…" : "Claim reward"}
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
              <h3 className="flex items-center gap-2 font-display font-semibold">
                <span className="h-2 w-2 rounded-full" style={{ background: "var(--success)" }} /> Players online
              </h3>
              <span className="chip">{data.onlinePlayers.length}</span>
            </div>
            {data.onlinePlayers.length === 0 ? (
              <p className="px-5 py-4 text-sm muted">Nobody else is online right now — invite a friend!</p>
            ) : (
              <div>
                {data.onlinePlayers.map((player) => (
                  <Link key={player.id} to={`/app/profile/${player.id}`} className="table-row flex items-center gap-3 px-4 py-2.5">
                    <Avatar avatar={player.avatar} name={player.username} size={30} online />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {player.username} {player.id === user.id && <span className="muted">(you)</span>}
                      </p>
                      <p className="text-[11px] muted">Level {player.level} · {player.rating} elo</p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
              <h3 className="flex items-center gap-2 font-display font-semibold">
                <Users size={17} style={{ color: "var(--accent-2)" }} /> Friends
              </h3>
              <Link to="/app/friends" className="text-xs muted hover:underline">
                Manage
              </Link>
            </div>
            {friends.length === 0 ? (
              <EmptyState title="No friends yet" hint="Search by username or Player ID to build your squad." icon={<Users size={24} />} />
            ) : (
              <div>
                {friends.slice(0, 5).map((friend) => (
                  <Link key={friend.id} to={`/app/profile/${friend.id}`} className="table-row flex items-center gap-3 px-4 py-2.5">
                    <Avatar avatar={friend.avatar} name={friend.username} size={34} online={friend.online} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{friend.username}</p>
                      <p className="text-[11px] muted">{friend.online ? "In the arena" : `Last seen ${timeAgo(friend.lastSeen)}`}</p>
                    </div>
                    <span className="text-[11px] muted">{friend.rating}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="card card-pad">
            <h3 className="flex items-center gap-2 font-display font-semibold">
              <Trophy size={17} style={{ color: "var(--warning)" }} /> Your ladder
            </h3>
            <div className="mt-3 space-y-3">
              {(["chess", "ludo"] as const).map((game) => (
                <div key={game}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="capitalize">{game} rating</span>
                    <span className="font-semibold" style={{ color: "var(--accent-2)" }}>{stats[game]?.rating ?? 1000}</span>
                  </div>
                  <Progress value={Math.min(100, ((stats[game]?.rating ?? 1000) - 800) / 12)} />
                </div>
              ))}
              <div className="flex items-center justify-between rounded-xl px-3 py-2 text-xs" style={{ background: "var(--surface)" }}>
                <span className="flex items-center gap-1.5 muted"><Flame size={13} /> Best win streak</span>
                <span className="font-semibold">{data.user.bestStreak}</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
