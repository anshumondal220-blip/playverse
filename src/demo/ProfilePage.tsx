import { useEffect, useState } from "react";
import { Activity, CalendarDays, Crown, Dices, LogOut, Pencil, Trophy, UserPlus, Zap } from "lucide-react";
import { Avatar, EmptyState, Modal, Spinner, XpBar } from "../components/ui";
import { ACHIEVEMENTS } from "../../shared/constants";
import { formatDate, timeAgo } from "../lib/format";
import { useToast } from "../lib/toast";
import { useAuth, type MatchEntry } from "./auth";
import AuthScreen from "./AuthScreen";

const GAMES = [
  { key: "chess", name: "Chess", icon: Crown, accent: "#8b5cf6" },
  { key: "ludo", name: "Ludo", icon: Dices, accent: "#f59e0b" },
  { key: "snake", name: "Snake", icon: Activity, accent: "#22d3ee" },
] as const;

const SHOWCASE = ACHIEVEMENTS.filter((achievement) => achievement.code !== "friends_3" && achievement.code !== "chess_1400");

const AVATAR_OPTIONS = ["nova", "ember", "frost", "mint", "solar", "venom", "royal", "rose", "steel", "matrix"];

function outcomeColor(outcome: MatchEntry["outcome"]): string {
  if (outcome === "win") return "var(--success)";
  if (outcome === "loss") return "var(--danger)";
  if (outcome === "draw") return "var(--warning)";
  return "var(--accent-2)";
}

export default function ProfilePage() {
  const { profile, loading, refresh, logout, update } = useAuth();
  const toast = useToast();
  const [editOpen, setEditOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState("nova");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!profile) return;
    setUsername(profile.user.username);
    setBio(profile.user.bio);
    setAvatar(profile.user.avatar);
  }, [profile]);

  if (loading && !profile) {
    return (
      <div className="flex items-center justify-center gap-3 py-20 text-sm muted">
        <Spinner /> Loading your profile…
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-2xl font-bold">Your profile</h2>
          <p className="mt-1 text-sm muted">Sign in to keep your stats, history and online seat across devices.</p>
        </div>
        <AuthScreen />
      </div>
    );
  }

  const { user, stats, matches, achievements, totals } = profile;
  const unlocked = new Set(achievements);

  async function save() {
    setSaving(true);
    try {
      await update({ username: username.trim(), avatar, bio: bio.trim() });
      setEditOpen(false);
      toast.success("Profile updated.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  }

  async function signOut() {
    await logout();
    toast.info("Signed out.");
  }

  return (
    <div className="space-y-5">
      <section className="card overflow-hidden">
        <div
          className="relative grid h-24 place-items-center sm:h-28"
          style={{ background: "linear-gradient(120deg, rgba(139,92,246,0.55), rgba(34,211,238,0.35) 60%, rgba(245,158,11,0.3))" }}
        >
          <p className="select-none text-[11px] font-semibold uppercase tracking-[0.28em] text-white/85 drop-shadow-sm">made by Anshu❤️</p>
        </div>
        <div className="px-5 pb-5">
          <div className="-mt-10 flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="rounded-full ring-4" style={{ width: 84, height: 84, ["--tw-ring-color" as never]: "var(--bg-soft)" }}>
              <Avatar avatar={user.avatar} name={user.username} size={84} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-2xl font-bold">{user.username}</h2>
                <span className="chip" style={{ color: "var(--accent-2)" }}>LV {user.level}</span>
                <span className="chip"><Zap size={11} /> {user.xp} XP</span>
              </div>
              <p className="mt-1 text-xs muted">{user.email}</p>
              {user.bio && <p className="mt-2 max-w-xl text-sm muted">{user.bio}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-outline" onClick={() => setEditOpen(true)}>
                <Pencil size={15} /> Edit profile
              </button>
              <button className="btn btn-ghost" onClick={signOut}>
                <LogOut size={15} /> Sign out
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto]">
            <div className="max-w-md">
              <XpBar xp={user.xp} level={user.level} />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs muted">
              <span className="chip"><Trophy size={11} /> {totals.wins} wins</span>
              <span className="chip"><CalendarDays size={11} /> Joined {formatDate(user.joined)}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        {GAMES.map((game) => {
          const stat = stats[game.key];
          return (
            <div key={game.key} className="card card-pad">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-semibold">
                  <span className="grid h-8 w-8 place-items-center rounded-lg" style={{ background: `${game.accent}1f`, color: game.accent }}>
                    <game.icon size={16} />
                  </span>
                  {game.name}
                </span>
                <span className="text-xs font-semibold" style={{ color: game.accent }}>
                  {game.key === "snake" ? `${stat.bestScore} best` : `${stat.winRate}% win`}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="stat-label">Played</p>
                  <p className="font-display font-semibold">{stat.played}</p>
                </div>
                <div>
                  <p className="stat-label">{game.key === "snake" ? "Runs" : "Wins"}</p>
                  <p className="font-display font-semibold">{game.key === "snake" ? stat.played : stat.wins}</p>
                </div>
                <div>
                  <p className="stat-label">{game.key === "snake" ? "Best" : "Losses"}</p>
                  <p className="font-display font-semibold">{game.key === "snake" ? stat.bestScore : stat.losses}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
            <h3 className="font-display font-semibold">Match history</h3>
            <span className="chip">{matches.length}</span>
          </div>
          {matches.length === 0 ? (
            <EmptyState title="No matches yet" hint="Play a game of Chess, Ludo or Snake and your results will show up here." />
          ) : (
            <div>
              {matches.map((match) => (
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
                    <p className="truncate text-sm capitalize">
                      {match.game} <span className="muted">· {match.mode}</span>
                      {match.game === "snake" && <span className="muted"> · score {match.score}</span>}
                    </p>
                    <p className="text-[11px] muted">
                      {timeAgo(match.played_at)}
                      {match.opponent && ` · vs ${match.opponent}`}
                    </p>
                  </div>
                  <span
                    className="chip capitalize"
                    style={{ color: outcomeColor(match.outcome), borderColor: `color-mix(in srgb, ${outcomeColor(match.outcome)} 30%, transparent)` }}
                  >
                    {match.outcome === "score" ? "run" : match.outcome}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card card-pad">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display font-semibold">Achievements</h3>
            <span className="chip">{unlocked.size}/{SHOWCASE.length}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {SHOWCASE.map((achievement) => {
              const got = unlocked.has(achievement.code);
              return (
                <div
                  key={achievement.code}
                  title={`${achievement.name} — ${achievement.desc}`}
                  className="rounded-xl border p-2.5 transition"
                  style={{
                    borderColor: got ? "var(--accent-soft)" : "var(--border)",
                    background: got ? "var(--accent-soft)" : "var(--surface)",
                    opacity: got ? 1 : 0.45,
                  }}
                >
                  <p className="text-lg leading-none">{achievement.emoji}</p>
                  <p className="mt-1.5 text-xs font-semibold leading-tight">{achievement.name}</p>
                  <p className="mt-0.5 text-[10px] leading-tight muted">{achievement.desc}</p>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit profile">
        <div className="space-y-4">
          <div>
            <label className="label">Avatar</label>
            <div className="flex flex-wrap gap-2">
              {AVATAR_OPTIONS.map((id) => (
                <button
                  key={id}
                  onClick={() => setAvatar(id)}
                  className={`rounded-full p-0.5 transition ${avatar === id ? "ring-2" : "opacity-80 hover:opacity-100"}`}
                  style={{ ["--tw-ring-color" as never]: "var(--accent-2)" }}
                  aria-label={`Avatar ${id}`}
                >
                  <Avatar avatar={id} name={id.slice(0, 2)} size={40} />
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="profile-username">Username</label>
            <input id="profile-username" className="input" value={username} onChange={(event) => setUsername(event.target.value)} maxLength={16} />
          </div>
          <div>
            <label className="label" htmlFor="profile-bio">Bio</label>
            <textarea
              id="profile-bio"
              className="input min-h-20 resize-none"
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              maxLength={200}
              placeholder="Tell other players about your style…"
            />
            <p className="mt-1 text-[11px] muted">{bio.length}/200</p>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-primary flex-1" onClick={save} disabled={saving}>
              {saving ? <Spinner size={15} /> : <UserPlus size={15} />} Save changes
            </button>
            <button className="btn btn-outline" onClick={() => setEditOpen(false)}>Cancel</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
