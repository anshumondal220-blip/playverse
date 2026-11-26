import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Activity,
  CalendarDays,
  Check,
  Copy,
  Crown,
  Dices,
  Flag,
  Medal,
  Pencil,
  Trophy,
  UserPlus,
  Users,
  Zap,
} from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { Avatar, EmptyState, Loading, Modal, Progress, Spinner, XpBar } from "../components/ui";
import { formatDate, timeAgo } from "../lib/format";
import { ACHIEVEMENTS } from "../../shared/constants";
import type { MatchSummary, Relation, User } from "../lib/types";

interface ProfileData {
  user: User;
  online: boolean;
  relation: Relation;
  matches: MatchSummary[];
  joined: number;
  bio: string;
}

const GAME_INFO = [
  { key: "chess", name: "Chess", icon: Crown, accent: "#8b5cf6" },
  { key: "ludo", name: "Ludo", icon: Dices, accent: "#f59e0b" },
  { key: "snake", name: "Snake", icon: Activity, accent: "#22d3ee" },
] as const;

export default function Profile() {
  const { id } = useParams();
  const { user, refresh, setUser } = useAuth();
  const toast = useToast();
  const targetId = id ?? user?.id;
  const isSelf = !id || id === user?.id;

  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState("nova");
  const [reportReason, setReportReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    if (!targetId) return;
    try {
      const result = await api<ProfileData>(`/api/users/${targetId}`);
      setData(result);
      setUsername(result.user.username);
      setBio(result.user.bio ?? "");
      setAvatar(result.user.avatar);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load profile.");
    } finally {
      setLoading(false);
    }
  }, [targetId, toast]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  async function saveProfile() {
    setSaving(true);
    try {
      const result = await api<{ user: User }>("/api/me", {
        method: "PATCH",
        body: { username, bio, avatar },
      });
      setUser(result.user);
      setEditOpen(false);
      toast.success("Profile updated.");
      load();
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }

  async function friendAction() {
    if (!data) return;
    try {
      if (data.relation.status === "pending" && data.relation.incoming) {
        await api("/api/friends/respond", { method: "POST", body: { id: data.relation.id, accept: true } });
        toast.success("Friend request accepted.");
      } else if (data.relation.status === "none") {
        const res = await api<{ status: string }>("/api/friends/request", { method: "POST", body: { userId: data.user.id } });
        toast.success(res.status === "friends" ? "You are now friends." : "Friend request sent.");
      }
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update friendship.");
    }
  }

  async function submitReport() {
    if (!data) return;
    setSaving(true);
    try {
      await api("/api/reports", { method: "POST", body: { userId: data.user.id, reason: reportReason } });
      toast.success("Report submitted for moderator review.");
      setReportOpen(false);
      setReportReason("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit report.");
    } finally {
      setSaving(false);
    }
  }

  function copyId() {
    if (!data) return;
    navigator.clipboard.writeText(data.user.id).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      },
      () => toast.error("Could not copy to clipboard."),
    );
  }

  if (loading) return <Loading label="Loading profile…" />;
  if (!data) {
    return <EmptyState title="Player not found" hint="Check the Player ID and try again." icon={<Users size={26} />} />;
  }

  const profile = data.user;
  const unlocked = new Set(profile.achievements);

  return (
    <div className="space-y-5">
      <section className="card overflow-hidden">
        <div
          className="relative grid h-24 place-items-center sm:h-28"
          style={{ background: "linear-gradient(120deg, rgba(139,92,246,0.55), rgba(34,211,238,0.35) 60%, rgba(245,158,11,0.3))" }}
        >
          {isSelf && (
            <p className="select-none text-[11px] font-semibold uppercase tracking-[0.28em] text-white/85 drop-shadow-sm">
              made by Anshu❤️
            </p>
          )}
        </div>
        <div className="px-5 pb-5">
          <div className="-mt-10 flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="rounded-full ring-4" style={{ width: 84, height: 84, ["--tw-ring-color" as any]: "var(--bg-soft)" }}>
              <Avatar avatar={profile.avatar} name={profile.username} size={84} online={data.online} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-2xl font-bold">{profile.username}</h2>
                {profile.isAdmin && <span className="chip" style={{ color: "var(--warning)" }}><Medal size={11} /> Admin</span>}
                <span className="chip" style={{ color: data.online ? "var(--success)" : "var(--muted)" }}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: data.online ? "var(--success)" : "var(--muted)" }} />
                  {data.online ? "Online" : `Last seen ${timeAgo(profile.lastSeen)}`}
                </span>
              </div>
              <button onClick={copyId} className="mt-1 flex items-center gap-1.5 font-mono text-xs muted hover:opacity-80" title="Copy Player ID">
                {profile.id} {copied ? <Check size={12} /> : <Copy size={12} />}
              </button>
              {profile.bio && <p className="mt-2 max-w-xl text-sm muted">{profile.bio}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {isSelf ? (
                <button className="btn btn-outline" onClick={() => setEditOpen(true)}>
                  <Pencil size={15} /> Edit profile
                </button>
              ) : (
                <>
                  {data.relation.status === "friends" ? (
                    <span className="btn btn-outline pointer-events-none" style={{ color: "var(--success)" }}>
                      <Check size={15} /> Friends
                    </span>
                  ) : data.relation.status === "pending" ? (
                    data.relation.incoming ? (
                      <button className="btn btn-primary" onClick={friendAction}>
                        <Check size={15} /> Accept request
                      </button>
                    ) : (
                      <span className="btn btn-outline pointer-events-none muted">Request sent</span>
                    )
                  ) : (
                    <button className="btn btn-primary" onClick={friendAction}>
                      <UserPlus size={15} /> Add friend
                    </button>
                  )}
                  <button className="btn btn-ghost" onClick={() => setReportOpen(true)} aria-label="Report player">
                    <Flag size={15} />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto]">
            <div className="max-w-md">
              <XpBar xp={profile.xp} level={profile.level} />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs muted">
              <span className="chip"><Trophy size={11} /> Rank #{profile.rank}</span>
              <span className="chip"><Zap size={11} /> {profile.xp} XP</span>
              <span className="chip"><CalendarDays size={11} /> Joined {formatDate(data.joined)}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        {GAME_INFO.map((game) => {
          const stat = profile.stats[game.key];
          return (
            <div key={game.key} className="card card-pad">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-semibold">
                  <span className="grid h-8 w-8 place-items-center rounded-lg" style={{ background: `${game.accent}1f`, color: game.accent }}>
                    <game.icon size={16} />
                  </span>
                  {game.name}
                </span>
                {game.key !== "snake" && <span className="text-xs font-semibold" style={{ color: game.accent }}>{stat.rating} elo</span>}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="stat-label">Played</p>
                  <p className="font-display font-semibold">{stat.played}</p>
                </div>
                <div>
                  <p className="stat-label">{game.key === "snake" ? "Best" : "Wins"}</p>
                  <p className="font-display font-semibold">{game.key === "snake" ? stat.bestScore : stat.wins}</p>
                </div>
                <div>
                  <p className="stat-label">Win rate</p>
                  <p className="font-display font-semibold">{game.key === "snake" ? "—" : `${stat.winRate}%`}</p>
                </div>
              </div>
              {game.key !== "snake" && <div className="mt-3"><Progress value={stat.winRate} /></div>}
            </div>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <section className="card overflow-hidden">
          <div className="border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
            <h3 className="font-display font-semibold">Match history</h3>
          </div>
          {data.matches.length === 0 ? (
            <EmptyState title="No matches yet" hint={isSelf ? "Play your first game to start building history." : "This player has not finished a match yet."} />
          ) : (
            <div>
              {data.matches.map((match) => {
                const color = match.outcome === "win" ? "var(--success)" : match.outcome === "loss" ? "var(--danger)" : "var(--warning)";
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
                      <p className="truncate text-sm capitalize">
                        {match.game} <span className="muted">· {match.mode}</span>
                        {match.game === "snake" && <span className="muted"> · score {match.score}</span>}
                      </p>
                      <p className="text-[11px] muted">
                        {timeAgo(match.playedAt)}
                        {match.opponents.length > 0 && ` · vs ${match.opponents.map((o) => o.username ?? "Computer").join(", ")}`}
                      </p>
                    </div>
                    {match.game !== "snake" && (
                      <span className="hidden text-xs sm:block" style={{ color: "var(--muted)" }}>
                        {match.ratingAfter}
                      </span>
                    )}
                    <span className="chip capitalize" style={{ color, borderColor: `color-mix(in srgb, ${color} 30%, transparent)` }}>
                      {match.outcome}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="card card-pad">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display font-semibold">Achievements</h3>
            <span className="chip">{unlocked.size}/{ACHIEVEMENTS.length}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {ACHIEVEMENTS.map((achievement) => {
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

      {isSelf && (
        <div className="flex justify-center">
          <Link to="/app/settings" className="btn btn-ghost !text-xs">Account settings</Link>
        </div>
      )}

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit profile">
        <div className="space-y-4">
          <div>
            <label className="label">Avatar</label>
            <div className="flex flex-wrap gap-2">
              <AvatarPicker value={avatar} onChange={setAvatar} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="edit-username">Username</label>
            <input id="edit-username" className="input" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={16} />
          </div>
          <div>
            <label className="label" htmlFor="edit-bio">Bio</label>
            <textarea
              id="edit-bio"
              className="input min-h-20 resize-none"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={200}
              placeholder="Tell other players about your style…"
            />
            <p className="mt-1 text-[11px] muted">{bio.length}/200</p>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-primary flex-1" onClick={saveProfile} disabled={saving}>
              {saving && <Spinner size={15} />} Save changes
            </button>
            <button className="btn btn-outline" onClick={() => setEditOpen(false)}>Cancel</button>
          </div>
        </div>
      </Modal>

      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title={`Report ${profile.username}`}>
        <p className="text-sm muted">Reports go to the moderation queue. False reports may be ignored.</p>
        <textarea
          className="input mt-3 min-h-24 resize-none"
          placeholder="Describe the issue (abuse, cheating, inappropriate chat…)"
          value={reportReason}
          onChange={(e) => setReportReason(e.target.value)}
          maxLength={500}
        />
        <div className="mt-3 flex gap-2">
          <button className="btn btn-danger flex-1" onClick={submitReport} disabled={saving || reportReason.trim().length < 5}>
            Submit report
          </button>
          <button className="btn btn-outline" onClick={() => setReportOpen(false)}>Cancel</button>
        </div>
      </Modal>
    </div>
  );
}

function AvatarPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const options = ["nova", "ember", "frost", "mint", "solar", "venom", "royal", "rose", "steel", "matrix"];
  return (
    <>
      {options.map((id) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          className={`rounded-full p-0.5 transition ${value === id ? "ring-2" : "opacity-80 hover:opacity-100"}`}
          style={{ ["--tw-ring-color" as any]: "var(--accent-2)" }}
          aria-label={`Avatar ${id}`}
        >
          <Avatar avatar={id} name={id.slice(0, 2)} size={40} />
        </button>
      ))}
    </>
  );
}
