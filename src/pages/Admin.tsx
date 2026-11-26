import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Crown,
  Shield,
  ShieldOff,
  Trash2,
  Trophy,
  UserCheck,
  Users,
} from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { Avatar, EmptyState, Loading, Segmented, StatCard } from "../components/ui";
import { formatDate, timeAgo } from "../lib/format";

interface Totals {
  users: number;
  matches: number;
  active24: number;
  new7: number;
  openReports: number;
  chessMatches: number;
  ludoMatches: number;
  snakeMatches: number;
  online: number;
}

interface AdminUser {
  id: string;
  username: string;
  email: string;
  avatar: string;
  xp: number;
  joined: number;
  lastSeen: number;
  banned: boolean;
  admin: boolean;
  google: boolean;
  online: boolean;
  played: number;
  wins: number;
  chessRating: number;
  ludoRating: number;
  snakeBest: number;
}

interface Report {
  id: number;
  reporterId: string;
  reporterName: string;
  targetId: string;
  targetName: string;
  reason: string;
  at: number;
}

type Tab = "overview" | "users" | "reports" | "analytics";

export default function Admin() {
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("overview");
  const [totals, setTotals] = useState<Totals | null>(null);
  const [top, setTop] = useState<{ id: string; username: string; avatar: string; xp: number; is_banned: number }[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [days, setDays] = useState<{ day: string; matches: number; signups: number }[]>([]);
  const [byGame, setByGame] = useState<{ game: string; c: number }[]>([]);
  const [avgChess, setAvgChess] = useState(1000);
  const [term, setTerm] = useState("");
  const [busy, setBusy] = useState(false);

  const isAdmin = !!user?.isAdmin;

  const loadOverview = useCallback(async () => {
    const data = await api<{ totals: Totals; top: typeof top }>("/api/admin/overview");
    setTotals(data.totals);
    setTop(data.top);
  }, []);

  const loadUsers = useCallback(async (search: string) => {
    const data = await api<{ users: AdminUser[] }>(`/api/admin/users${search ? `?q=${encodeURIComponent(search)}` : ""}`);
    setUsers(data.users);
  }, []);

  const loadReports = useCallback(async () => {
    const data = await api<{ reports: Report[] }>("/api/admin/reports");
    setReports(data.reports);
  }, []);

  const loadAnalytics = useCallback(async () => {
    const data = await api<{ days: typeof days; byGame: typeof byGame; avgChessRating: number }>("/api/admin/analytics");
    setDays(data.days);
    setByGame(data.byGame);
    setAvgChess(data.avgChessRating);
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    const run = async () => {
      try {
        if (tab === "overview") await loadOverview();
        if (tab === "users") await loadUsers(term);
        if (tab === "reports") await loadReports();
        if (tab === "analytics") await loadAnalytics();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not load admin data.");
      }
    };
    run();
  }, [tab, isAdmin, loadOverview, loadUsers, loadReports, loadAnalytics]);

  useEffect(() => {
    if (!isAdmin || tab !== "users") return;
    const timer = window.setTimeout(() => loadUsers(term).catch(() => undefined), 300);
    return () => window.clearTimeout(timer);
  }, [term, tab, isAdmin, loadUsers]);

  async function userAction(id: string, action: "ban" | "admin" | "reset", value?: boolean) {
    if (action === "reset" && !window.confirm("Reset this player's stats, XP and rating? This cannot be undone.")) return;
    setBusy(true);
    try {
      await api(`/api/admin/users/${id}/${action}`, { method: "POST", body: { value } });
      toast.success(
        action === "ban" ? (value ? "Player suspended." : "Player reinstated.") : action === "admin" ? "Admin access updated." : "Player stats reset.",
      );
      loadUsers(term);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function resolveReport(id: number) {
    try {
      await api(`/api/admin/reports/${id}`, { method: "POST" });
      setReports((prev) => prev.filter((r) => r.id !== id));
      toast.success("Report resolved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not resolve report.");
    }
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-lg">
        <div className="card card-pad text-center">
          <Shield size={28} className="mx-auto muted" />
          <h2 className="mt-3 font-display text-lg font-bold">Administrator access required</h2>
          <p className="mt-1 text-sm muted">This dashboard is only available to platform admins.</p>
          <Link to="/app" className="btn btn-outline mt-4">Back to dashboard</Link>
        </div>
      </div>
    );
  }

  const maxMatches = Math.max(1, ...days.map((d) => d.matches));

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold">Admin dashboard</h2>
        <p className="mt-1 text-sm muted">Platform health, moderation and live analytics.</p>
      </div>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "overview", label: "Overview" },
          { value: "users", label: "Users" },
          { value: "reports", label: "Reports" },
          { value: "analytics", label: "Analytics" },
        ]}
      />

      {tab === "overview" && (!totals ? (
        <Loading label="Loading overview…" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Registered users" value={totals.users} note={`${totals.new7} new this week`} />
            <StatCard label="Online now" value={totals.online} note={`${totals.active24} active last 24h`} accent="var(--success)" />
            <StatCard label="Matches played" value={totals.matches} note="All time" />
            <StatCard label="Open reports" value={totals.openReports} note="Awaiting moderation" accent={totals.openReports ? "var(--danger)" : undefined} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card card-pad">
              <h3 className="flex items-center gap-2 font-display font-semibold">
                <BarChart3 size={17} style={{ color: "var(--accent-2)" }} /> Games by type
              </h3>
              <div className="mt-4 space-y-3">
                {[
                  { key: "chess", label: "Chess", value: totals.chessMatches, color: "#8b5cf6" },
                  { key: "ludo", label: "Ludo", value: totals.ludoMatches, color: "#f59e0b" },
                  { key: "snake", label: "Snake", value: totals.snakeMatches, color: "#22d3ee" },
                ].map((game) => {
                  const pct = totals.matches ? (game.value / totals.matches) * 100 : 0;
                  return (
                    <div key={game.key}>
                      <div className="mb-1 flex justify-between text-xs">
                        <span>{game.label}</span>
                        <span className="muted">{game.value} ({pct.toFixed(0)}%)</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full" style={{ background: "var(--border)" }}>
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: game.color }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b px-5 py-3.5" style={{ borderColor: "var(--border)" }}>
                <h3 className="flex items-center gap-2 font-display font-semibold">
                  <Trophy size={16} style={{ color: "var(--warning)" }} /> Top players
                </h3>
                <span className="chip">by XP</span>
              </div>
              {top.map((player, i) => (
                <div key={player.id} className="table-row flex items-center gap-3 px-4 py-2.5">
                  <span className="w-4 text-xs font-semibold muted">{i + 1}</span>
                  <Avatar avatar={player.avatar} name={player.username} size={30} />
                  <Link to={`/app/profile/${player.id}`} className="min-w-0 flex-1 truncate text-sm hover:underline">
                    {player.username}
                  </Link>
                  {!!player.is_banned && <span className="chip" style={{ color: "var(--danger)" }}>Banned</span>}
                  <span className="text-xs muted">{player.xp} XP</span>
                </div>
              ))}
            </div>
          </div>
        </>
      ))}

      {tab === "users" && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
            <h3 className="flex items-center gap-2 font-display font-semibold">
              <Users size={16} /> User management
            </h3>
            <input
              className="input !w-auto !py-1.5 !text-xs"
              placeholder="Search username, email or ID"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b text-left text-[11px] uppercase tracking-wide muted" style={{ borderColor: "var(--border)" }}>
                  <th className="px-4 py-2.5">Player</th>
                  <th className="px-4 py-2.5">Joined</th>
                  <th className="px-4 py-2.5 text-right">Games</th>
                  <th className="px-4 py-2.5 text-right">Wins</th>
                  <th className="px-4 py-2.5 text-right">Chess</th>
                  <th className="px-4 py-2.5 text-right">Ludo</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((row) => (
                  <tr key={row.id} className="table-row">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar avatar={row.avatar} name={row.username} size={32} online={row.online} />
                        <div className="min-w-0">
                          <Link to={`/app/profile/${row.id}`} className="block truncate font-medium hover:underline">
                            {row.username}
                            {row.admin && <span className="chip ml-1 !px-1 !py-0 !text-[9px]">admin</span>}
                            {row.banned && <span className="chip ml-1 !px-1 !py-0 !text-[9px]" style={{ color: "var(--danger)" }}>banned</span>}
                          </Link>
                          <span className="text-[11px] muted">{row.email}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs muted">{formatDate(row.joined)}</td>
                    <td className="px-4 py-3 text-right">{row.played}</td>
                    <td className="px-4 py-3 text-right">{row.wins}</td>
                    <td className="px-4 py-3 text-right">{row.chessRating}</td>
                    <td className="px-4 py-3 text-right">{row.ludoRating}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button
                          className="btn btn-ghost !p-1.5"
                          title={row.banned ? "Reinstate" : "Suspend"}
                          disabled={busy || row.id === user?.id}
                          onClick={() => userAction(row.id, "ban", !row.banned)}
                        >
                          {row.banned ? <UserCheck size={15} /> : <ShieldOff size={15} />}
                        </button>
                        <button
                          className="btn btn-ghost !p-1.5"
                          title={row.admin ? "Remove admin" : "Make admin"}
                          disabled={busy || row.id === user?.id}
                          onClick={() => userAction(row.id, "admin", !row.admin)}
                        >
                          <Crown size={15} />
                        </button>
                        <button
                          className="btn btn-ghost !p-1.5"
                          title="Reset stats"
                          disabled={busy}
                          onClick={() => userAction(row.id, "reset")}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {users.length === 0 && <EmptyState title="No users found" hint="Try a different search." />}
        </div>
      )}

      {tab === "reports" && (
        <div className="card overflow-hidden">
          <div className="border-b px-5 py-3.5" style={{ borderColor: "var(--border)" }}>
            <h3 className="flex items-center gap-2 font-display font-semibold">
              <AlertTriangle size={16} style={{ color: "var(--warning)" }} /> Reported accounts
            </h3>
          </div>
          {reports.length === 0 ? (
            <EmptyState title="No open reports" hint="Reports submitted by players appear here." icon={<Shield size={24} />} />
          ) : (
            reports.map((report) => (
              <div key={report.id} className="table-row flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <Link to={`/app/profile/${report.targetId}`} className="font-semibold hover:underline">{report.targetName}</Link>
                    <span className="muted"> reported by </span>
                    {report.reporterName}
                  </p>
                  <p className="mt-0.5 break-words text-xs muted">{report.reason}</p>
                  <p className="mt-1 text-[11px] muted">{timeAgo(report.at)}</p>
                </div>
                <button className="btn btn-outline !text-xs" onClick={() => resolveReport(report.id)}>
                  Mark resolved
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "analytics" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Matches (14d)" value={days.reduce((sum, d) => sum + d.matches, 0)} />
            <StatCard label="Signups (14d)" value={days.reduce((sum, d) => sum + d.signups, 0)} />
            <StatCard label="Average chess elo" value={avgChess} accent="var(--accent-2)" />
            <StatCard label="Games tracked" value={byGame.reduce((sum, g) => sum + g.c, 0)} />
          </div>
          <div className="card card-pad">
            <h3 className="flex items-center gap-2 font-display font-semibold">
              <Activity size={17} style={{ color: "var(--accent-2)" }} /> Matches per day
            </h3>
            <div className="mt-5 flex h-44 items-end gap-1.5">
              {days.map((day) => (
                <div key={day.day} className="group flex flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-[9px] muted opacity-0 transition group-hover:opacity-100">{day.matches}</span>
                  <div
                    className="w-full rounded-t transition"
                    style={{
                      height: `${Math.max(3, (day.matches / maxMatches) * 100)}%`,
                      background: "linear-gradient(180deg, var(--accent), color-mix(in srgb, var(--accent) 40%, transparent))",
                      minHeight: 3,
                    }}
                    title={`${day.day}: ${day.matches} matches, ${day.signups} signups`}
                  />
                  <span className="text-[8px] muted">{day.day}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card card-pad">
            <h3 className="font-display font-semibold">Signups per day</h3>
            <div className="mt-3 grid grid-cols-7 gap-1.5 sm:grid-cols-14">
              {days.map((day) => (
                <div key={day.day} className="rounded-lg px-1.5 py-2 text-center" style={{ background: day.signups ? "var(--accent-soft)" : "var(--surface)" }}>
                  <p className="font-display text-sm font-semibold">{day.signups}</p>
                  <p className="text-[9px] muted">{day.day}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
