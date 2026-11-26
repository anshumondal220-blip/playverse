import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, Crown, Dices, Medal, Trophy } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { Avatar, EmptyState, Loading, Segmented } from "../components/ui";

type GameFilter = "overall" | "chess" | "ludo" | "snake";
type Period = "week" | "month" | "all";

interface Row {
  rank: number;
  id: string;
  username: string;
  avatar: string;
  xp: number;
  wins: number;
  played: number;
  winRate: number;
  rating: number | null;
  bestScore: number | null;
}

const MEDALS = ["#fbbf24", "#cbd5e1", "#d97706"];

export default function Leaderboard() {
  const { user } = useAuth();
  const toast = useToast();
  const [game, setGame] = useState<GameFilter>("overall");
  const [period, setPeriod] = useState<Period>("all");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api<{ rows: Row[] }>(`/api/leaderboard?game=${game}&period=${period}`)
      .then((data) => {
        if (!cancelled) setRows(data.rows);
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Could not load leaderboard."))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [game, period, toast]);

  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold">Global leaderboard</h2>
          <p className="mt-1 text-sm muted">Ranked from real match results — no simulated players.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Segmented
            value={period}
            onChange={setPeriod}
            options={[
              { value: "week", label: "Weekly" },
              { value: "month", label: "Monthly" },
              { value: "all", label: "All time" },
            ]}
          />
        </div>
      </div>

      <Segmented
        value={game}
        onChange={setGame}
        options={[
          { value: "overall", label: "Overall" },
          { value: "chess", label: "Chess" },
          { value: "ludo", label: "Ludo" },
          { value: "snake", label: "Snake" },
        ]}
      />

      {loading ? (
        <Loading label="Ranking players…" />
      ) : rows.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No results for this period"
            hint="Play a few matches and the ladder will fill up with real results."
            icon={<Trophy size={26} />}
          />
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {podium.map((row, index) => (
              <Link
                key={row.id}
                to={`/app/profile/${row.id}`}
                className={`card card-pad relative overflow-hidden text-center transition hover:-translate-y-0.5 animate-fade-up delay-${index + 1} ${
                  index === 0 ? "sm:order-2 sm:scale-[1.03]" : index === 1 ? "sm:order-1" : "sm:order-3"
                }`}
                style={{ borderColor: `${MEDALS[index]}44` }}
              >
                <div className="absolute inset-x-0 top-0 h-1" style={{ background: MEDALS[index] }} />
                <div className="mx-auto mb-2 w-fit">
                  <Avatar avatar={row.avatar} name={row.username} size={index === 0 ? 68 : 56} />
                </div>
                <p className="flex items-center justify-center gap-1.5 font-display font-bold">
                  <Medal size={16} style={{ color: MEDALS[index] }} /> {row.username}
                </p>
                <p className="mt-0.5 font-mono text-[11px] muted">{row.id}</p>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg py-1.5" style={{ background: "var(--surface)" }}>
                    <p className="text-[10px] uppercase muted">Wins</p>
                    <p className="font-semibold">{row.wins}</p>
                  </div>
                  <div className="rounded-lg py-1.5" style={{ background: "var(--surface)" }}>
                    <p className="text-[10px] uppercase muted">{game === "snake" ? "Best" : "Win rate"}</p>
                    <p className="font-semibold">{game === "snake" ? row.bestScore ?? 0 : `${row.winRate}%`}</p>
                  </div>
                </div>
                <p className="mt-2 text-[11px] muted">{row.xp} XP</p>
              </Link>
            ))}
          </div>

          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b text-left text-[11px] uppercase tracking-wide muted" style={{ borderColor: "var(--border)" }}>
                    <th className="px-4 py-3">Rank</th>
                    <th className="px-4 py-3">Player</th>
                    <th className="px-4 py-3">Player ID</th>
                    <th className="px-4 py-3 text-right">Wins</th>
                    <th className="px-4 py-3 text-right">Played</th>
                    <th className="px-4 py-3 text-right">{game === "snake" ? "Best score" : "Win rate"}</th>
                    <th className="px-4 py-3 text-right">XP</th>
                  </tr>
                </thead>
                <tbody>
                  {rest.map((row) => (
                    <tr
                      key={row.id}
                      className="table-row"
                      style={row.id === user?.id ? { background: "var(--accent-soft)" } : undefined}
                    >
                      <td className="px-4 py-3 font-display font-semibold">{row.rank}</td>
                      <td className="px-4 py-3">
                        <Link to={`/app/profile/${row.id}`} className="flex items-center gap-2.5 hover:underline">
                          <Avatar avatar={row.avatar} name={row.username} size={30} />
                          <span className="font-medium">{row.username}</span>
                          {row.id === user?.id && <span className="chip !px-1.5 !py-0 !text-[9px]">you</span>}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] muted">{row.id}</td>
                      <td className="px-4 py-3 text-right">{row.wins}</td>
                      <td className="px-4 py-3 text-right muted">{row.played}</td>
                      <td className="px-4 py-3 text-right">{game === "snake" ? row.bestScore ?? 0 : `${row.winRate}%`}</td>
                      <td className="px-4 py-3 text-right muted">{row.xp}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { key: "chess", icon: Crown, label: "Chess ladder", accent: "#8b5cf6" },
          { key: "ludo", icon: Dices, label: "Ludo ladder", accent: "#f59e0b" },
          { key: "snake", icon: Activity, label: "Snake high scores", accent: "#22d3ee" },
        ].map((item) => (
          <button
            key={item.key}
            onClick={() => setGame(item.key as GameFilter)}
            className="card card-pad flex items-center gap-3 text-left transition hover:-translate-y-0.5"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: `${item.accent}1f`, color: item.accent }}>
              <item.icon size={18} />
            </span>
            <span>
              <span className="block text-sm font-semibold">{item.label}</span>
              <span className="text-xs muted">View ranking</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
