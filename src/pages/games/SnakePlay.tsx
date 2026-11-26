import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  ChevronRight,
  Link2,
  Loader2,
  Play,
  Search,
  Trophy,
  Users,
  X,
  Zap,
} from "lucide-react";
import { SnakeGame } from "../../components/SnakeGame";
import { Segmented } from "../../components/ui";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useSocket } from "../../lib/socket";
import { useRoomCreate } from "../../lib/useRoomCreate";
import { useToast } from "../../lib/toast";
import type { Difficulty } from "../../../shared/constants";

interface ScoreRow {
  score: number;
  difficulty: string;
  created_at: number;
  username?: string;
  avatar?: string;
}

export default function SnakePlay() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { send, subscribe } = useSocket();
  const createRoom = useRoomCreate();

  const [mode, setMode] = useState<"arena" | "solo">("arena");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [best, setBest] = useState(0);
  const [mine, setMine] = useState<ScoreRow[]>([]);
  const [global, setGlobal] = useState<ScoreRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [queued, setQueued] = useState(false);
  const [queueWaiting, setQueueWaiting] = useState(0);
  const [joinCode, setJoinCode] = useState("");

  const loadScores = useCallback(async () => {
    try {
      const data = await api<{ mine: ScoreRow[]; global: ScoreRow[]; best: number }>("/api/snake/scores");
      setMine(data.mine);
      setGlobal(data.global);
      setBest(data.best);
    } catch {
      /* scores are non-critical */
    }
  }, []);

  useEffect(() => {
    loadScores();
  }, [loadScores]);

  useEffect(() => {
    return subscribe((message) => {
      if (message.t === "queue" && message.game === "snake") {
        setQueued(true);
        setQueueWaiting(Number(message.waiting) || 0);
      }
      if (message.t === "queueleft") {
        setQueued(false);
        setQueueWaiting(0);
      }
    });
  }, [subscribe]);

  async function handleGameOver(score: number) {
    setSaving(true);
    try {
      const result = await api<{ bestScore: number }>("/api/snake/score", {
        method: "POST",
        body: { score, difficulty },
      });
      setBest(result.bestScore);
      toast.success(`Run saved — ${score} points.`);
      loadScores();
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your score.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold">Snake</h2>
          <p className="mt-1 text-sm muted">
            A live 4-player arena, or a solo high-score run.
          </p>
        </div>
        <Segmented
          value={mode}
          onChange={(value) => setMode(value as "arena" | "solo")}
          options={[
            { value: "arena", label: "4-player arena" },
            { value: "solo", label: "Solo run" },
          ]}
        />
      </div>

      {mode === "solo" ? (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs muted">Classic arcade rules — eat, grow, and don't hit the walls or yourself.</p>
            <Segmented
              value={difficulty}
              onChange={(v) => setDifficulty(v as Difficulty)}
              options={[
                { value: "easy", label: "Easy" },
                { value: "medium", label: "Medium" },
                { value: "hard", label: "Hard" },
              ]}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="card card-pad">
              <SnakeGame key={difficulty} difficulty={difficulty} bestScore={best} onGameOver={handleGameOver} />
              {saving && <p className="mt-2 text-center text-[11px] muted">Saving score…</p>}
            </div>

            <aside className="space-y-3">
              <div className="card card-pad">
                <h3 className="flex items-center gap-2 font-display font-semibold">
                  <Trophy size={16} style={{ color: "var(--warning)" }} /> Your high score
                </h3>
                <p className="mt-2 font-display text-3xl font-bold" style={{ color: "var(--accent-2)" }}>{best}</p>
                <p className="text-xs muted">Highest single run, saved to your profile.</p>
                <div className="mt-3 space-y-1.5">
                  {mine.slice(0, 5).map((row, i) => (
                    <div key={i} className="flex items-center justify-between text-xs">
                      <span className="muted capitalize">{row.difficulty} · {new Date(row.created_at).toLocaleDateString()}</span>
                      <span className="font-semibold">{row.score}</span>
                    </div>
                  ))}
                  {mine.length === 0 && <p className="text-xs muted">No runs yet. Your first score will appear here.</p>}
                </div>
              </div>

              <div className="card card-pad">
                <h3 className="flex items-center gap-2 font-display font-semibold">
                  <Zap size={16} style={{ color: "var(--accent-2)" }} /> Global top runs
                </h3>
                <div className="mt-2 space-y-2">
                  {global.slice(0, 6).map((row, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs">
                      <span className="w-4 text-center font-semibold muted">{i + 1}</span>
                      <span className="flex-1 truncate">{row.username ?? "Player"}</span>
                      <span className="font-semibold">{row.score}</span>
                    </div>
                  ))}
                  {global.length === 0 && <p className="text-xs muted">No scores yet — be the first on the board.</p>}
                </div>
              </div>

              <div className="card card-pad">
                <h3 className="flex items-center gap-2 font-display font-semibold">
                  <Activity size={16} style={{ color: "#a78bfa" }} /> How to play
                </h3>
                <ul className="mt-2 space-y-1.5 text-xs muted">
                  <li className="flex gap-1.5"><ChevronRight size={13} className="mt-0.5 shrink-0" /> Arrow keys / WASD on desktop.</li>
                  <li className="flex gap-1.5"><ChevronRight size={13} className="mt-0.5 shrink-0" /> Swipe or use the on-screen pad on mobile.</li>
                  <li className="flex gap-1.5"><ChevronRight size={13} className="mt-0.5 shrink-0" /> Space pauses, R restarts.</li>
                  <li className="flex gap-1.5"><ChevronRight size={13} className="mt-0.5 shrink-0" /> Speed increases every 5 apples. Hard scores double.</li>
                </ul>
              </div>
            </aside>
          </div>
        </>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card card-pad md:col-span-2">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl" style={{ background: "#22d3ee1f", color: "#22d3ee" }}>
                <Users size={19} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="font-display font-semibold">4-player Snake arena</h3>
                <p className="mt-1 text-sm muted">
                  Four snakes on one board. Eat apples, cut rivals off and be the last one alive. Every match scores
                  on the Snake leaderboard.
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="chip"><Activity size={11} /> 4 players</span>
              <span className="chip">Last snake alive wins</span>
              <span className="chip">+10 points per apple</span>
            </div>
          </div>

          <div className="card card-pad">
            <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: "#8b5cf61f", color: "#a78bfa" }}>
              <Search size={18} />
            </span>
            <h3 className="mt-3 font-display font-semibold">Quick match</h3>
            <p className="mt-1 text-sm muted">
              Join the arena queue. If the arena isn't full within a few seconds, bots take the empty seats.
            </p>
            {queued ? (
              <>
                <div className="mt-4 flex items-center gap-2 rounded-xl border px-3 py-2 text-sm" style={{ borderColor: "var(--border)" }}>
                  <Loader2 size={15} className="animate-spin" /> Waiting in the arena queue… {queueWaiting}/4 ready
                </div>
                <button
                  className="btn btn-ghost mt-2 w-full !text-xs"
                  onClick={() => {
                    send({ t: "queue:leave" });
                    setQueued(false);
                    setQueueWaiting(0);
                  }}
                >
                  <X size={13} /> Cancel
                </button>
              </>
            ) : (
              <button
                className="btn btn-primary mt-4 w-full"
                onClick={() => {
                  send({ t: "queue", game: "snake" });
                  setQueued(true);
                }}
              >
                <Play size={16} /> Enter arena
              </button>
            )}
          </div>

          <div className="card card-pad">
            <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: "#22d3ee1f", color: "#22d3ee" }}>
              <Link2 size={18} />
            </span>
            <h3 className="mt-3 font-display font-semibold">Private room</h3>
            <p className="mt-1 text-sm muted">Open a 4-seat arena, share the code, and bots fill any empty seats when you start.</p>
            <button className="btn btn-primary mt-4 w-full" onClick={() => createRoom("snake", {})}>
              <Users size={16} /> Create 4-player room
            </button>
          </div>

          <div className="card card-pad md:col-span-2">
            <h3 className="font-display font-semibold">Join with a code</h3>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                className="input font-mono uppercase tracking-[0.3em]"
                placeholder="ABC123"
                maxLength={6}
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
              />
              <button
                className="btn btn-outline sm:w-40"
                onClick={() => {
                  const code = joinCode.trim().toUpperCase();
                  if (code.length < 4) return toast.error("Enter the 6-character room code.");
                  navigate(`/app/room/${code}`);
                }}
              >
                Join arena
              </button>
            </div>
          </div>

          <div className="card card-pad md:col-span-2">
            <h3 className="flex items-center gap-2 font-display font-semibold">
              <Trophy size={16} style={{ color: "var(--warning)" }} /> Your Snake record
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div>
                <p className="text-xs uppercase tracking-wide muted">Best single run</p>
                <p className="font-display text-2xl font-bold" style={{ color: "var(--accent-2)" }}>{best}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide muted">Arena matches</p>
                <p className="font-display text-2xl font-bold">{mine.filter((row) => row.difficulty === "multiplayer").length}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide muted">Global top run</p>
                <p className="font-display text-2xl font-bold">{global[0]?.score ?? 0}</p>
              </div>
            </div>
            <div className="mt-3 space-y-1.5">
              {mine.slice(0, 5).map((row, i) => (
                <div key={i} className="flex items-center justify-between text-xs">
                  <span className="muted capitalize">
                    {row.difficulty === "multiplayer" ? "4-player arena" : `${row.difficulty} solo`} · {new Date(row.created_at).toLocaleDateString()}
                  </span>
                  <span className="font-semibold">{row.score}</span>
                </div>
              ))}
              {mine.length === 0 && <p className="text-xs muted">No runs yet — your first score will appear here.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
