import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Chess } from "chess.js";
import { ArrowLeft, Bot, Clock, Crown, Flag, Link2, Loader2, RotateCcw, Search, Swords, Trophy, Users, Undo2, X } from "lucide-react";
import { ChessBoard } from "../../components/ChessBoard";
import { Avatar, Modal, Segmented } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { useToast } from "../../lib/toast";
import { useSocket } from "../../lib/socket";
import { api } from "../../lib/api";
import { useRoomCreate } from "../../lib/useRoomCreate";
import { chooseChessMove, type ChessDifficulty } from "../../../shared/chessAI";
import { formatClock } from "../../lib/format";

type Mode = "bot" | "local";
type Tab = "online" | "bot" | "local";

interface ResultState {
  winner: "w" | "b" | null;
  reason: string;
  outcome: "win" | "loss" | "draw";
}

const TIMES = [
  { value: 5, label: "5 min" },
  { value: 10, label: "10 min" },
  { value: 0, label: "No clock" },
];

export default function ChessPlay() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { send, subscribe } = useSocket();
  const createRoom = useRoomCreate();

  const [tab, setTab] = useState<Tab>("bot");
  const [screen, setScreen] = useState<"lobby" | "game">("lobby");
  const [mode, setMode] = useState<Mode>("bot");
  const [difficulty, setDifficulty] = useState<ChessDifficulty>("medium");
  const [colorChoice, setColorChoice] = useState<"w" | "b" | "random">("w");
  const [minutes, setMinutes] = useState(10);
  const [joinCode, setJoinCode] = useState("");
  const [queued, setQueued] = useState(false);

  const chessRef = useRef(new Chess());
  const [fen, setFen] = useState(chessRef.current.fen());
  const [history, setHistory] = useState<{ san: string; color: "w" | "b" }[]>([]);
  const [playerColor, setPlayerColor] = useState<"w" | "b">("w");
  const [clocks, setClocks] = useState({ w: 600_000, b: 600_000 });
  const [active, setActive] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [result, setResult] = useState<ResultState | null>(null);

  const playerColorRef = useRef<"w" | "b">("w");
  const modeRef = useRef<Mode>("bot");
  const activeRef = useRef(false);
  const recordedRef = useRef(false);
  const endedRef = useRef(false);
  const minutesRef = useRef(10);
  const difficultyRef = useRef<ChessDifficulty>("medium");
  difficultyRef.current = difficulty;

  const turn = useMemo(() => new Chess(fen).turn(), [fen]);
  const myTurn = mode === "local" || turn === playerColor;

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  // Online matchmaking
  useEffect(() => {
    return subscribe((message) => {
      if (message.t === "queue") setQueued(true);
      if (message.t === "queueleft") setQueued(false);
      if (message.t === "error" && queued) {
        setQueued(false);
        toast.error(message.message);
      }
    });
  }, [subscribe, toast, queued]);

  // Clock
  useEffect(() => {
    if (!active || result || minutesRef.current === 0) return;
    const timer = window.setInterval(() => {
      const currentTurn = chessRef.current.turn();
      setClocks((prev) => ({ ...prev, [currentTurn]: Math.max(0, prev[currentTurn] - 250) }));
    }, 250);
    return () => window.clearInterval(timer);
  }, [active, result]);

  useEffect(() => {
    if (!active || result || minutesRef.current === 0) return;
    if (clocks[chessRef.current.turn()] <= 0) {
      finish(chessRef.current.turn() === "w" ? "b" : "w", "timeout");
    }
  }, [clocks, active, result]);

  const finish = (winner: "w" | "b" | null, reason: string) => {
    if (endedRef.current) return;
    endedRef.current = true;
    activeRef.current = false;
    setActive(false);
    setThinking(false);
    const outcome: ResultState["outcome"] =
      winner === null ? "draw" : winner === playerColorRef.current ? "win" : "loss";
    setResult({ winner, reason, outcome });
    if (!recordedRef.current) {
      recordedRef.current = true;
      api("/api/games/result", {
        method: "POST",
        body: { game: "chess", outcome, mode: modeRef.current, playerCount: 2, detail: { reason } },
      })
        .then(() => refresh())
        .catch(() => toast.error("Your result could not be saved to your stats."));
    }
  };

  const evaluateEnd = () => {
    const chess = chessRef.current;
    if (!chess.isGameOver()) return false;
    if (chess.isCheckmate()) {
      finish(chess.turn() === "w" ? "b" : "w", "checkmate");
    } else if (chess.isStalemate()) finish(null, "stalemate");
    else if (chess.isInsufficientMaterial()) finish(null, "insufficient material");
    else if (chess.isThreefoldRepetition()) finish(null, "threefold repetition");
    else if (chess.isDraw()) finish(null, "50-move rule");
    else finish(null, "game over");
    return true;
  };

  const botMove = () => {
    setThinking(true);
    window.setTimeout(() => {
      if (!activeRef.current) {
        setThinking(false);
        return;
      }
      const chess = chessRef.current;
      if (chess.isGameOver()) {
        setThinking(false);
        evaluateEnd();
        return;
      }
      const best = chooseChessMove(chess.fen(), difficultyRef.current);
      if (best) {
        try {
          const move = chess.move({ from: best.from, to: best.to, promotion: (best.promotion as any) ?? "q" });
          setFen(chess.fen());
          setHistory((prev) => [...prev, { san: move.san, color: move.color }]);
        } catch {
          /* ignore */
        }
      }
      setThinking(false);
      evaluateEnd();
    }, 450);
  };

  function handleMove(from: string, to: string, promotion?: string) {
    if (!active || result) return;
    if (mode === "bot" && chessRef.current.turn() !== playerColor) return;
    try {
      const move = chessRef.current.move({ from, to, promotion: (promotion as any) ?? "q" });
      if (!move) return;
      setFen(chessRef.current.fen());
      setHistory((prev) => [...prev, { san: move.san, color: move.color }]);
      if (evaluateEnd()) return;
      if (mode === "bot" && chessRef.current.turn() !== playerColorRef.current) botMove();
    } catch {
      toast.error("That move is not legal.");
    }
  }

  function startGame(nextMode: Mode) {
    const chosen = colorChoice === "random" ? (Math.random() < 0.5 ? "w" : "b") : colorChoice;
    chessRef.current = new Chess();
    playerColorRef.current = nextMode === "local" ? "w" : chosen;
    modeRef.current = nextMode;
    minutesRef.current = minutes;
    recordedRef.current = false;
    endedRef.current = false;
    activeRef.current = true;
    setMode(nextMode);
    setPlayerColor(playerColorRef.current);
    setFen(chessRef.current.fen());
    setHistory([]);
    setResult(null);
    setClocks({ w: minutes * 60_000, b: minutes * 60_000 });
    setActive(true);
    setThinking(false);
    setScreen("game");
    if (nextMode === "bot" && playerColorRef.current === "b") {
      window.setTimeout(() => {
        if (activeRef.current) botMove();
      }, 500);
    }
  }

  function undo() {
    if (!active || result) return;
    const chess = chessRef.current;
    const remove = mode === "bot" ? 2 : 1;
    for (let i = 0; i < remove; i++) chess.undo();
    setFen(chess.fen());
    setHistory((prev) => prev.slice(0, Math.max(0, prev.length - remove)));
  }

  function resign() {
    if (!active) return;
    finish(playerColorRef.current === "w" ? "b" : "w", "resignation");
  }

  async function joinRoom() {
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) return toast.error("Enter the 6-character room code.");
    navigate(`/app/room/${code}`);
  }

  if (screen === "game") {
    const opponentName = mode === "bot" ? `Computer (${difficulty})` : "Player 2";
    const topColor = playerColor === "w" ? "b" : "w";
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button className="btn btn-ghost !text-xs" onClick={() => setScreen("lobby")}>
            <ArrowLeft size={14} /> Back to lobby
          </button>
          <span className="chip">
            {mode === "bot" ? <Bot size={11} /> : <Users size={11} />}
            {mode === "bot" ? "vs Computer" : "Pass & play"}
          </span>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="mx-auto w-full max-w-[600px]">
            <PlayerStrip
              name={mode === "bot" ? opponentName : "Player 2"}
              avatar={mode === "bot" ? "steel" : "ember"}
              color={topColor}
              clock={minutesRef.current ? clocks[topColor] : null}
              active={active && turn === topColor}
              thinking={mode === "bot" && thinking && turn === topColor}
            />
            <div className="my-2.5">
              <ChessBoard
                fen={fen}
                orientation={playerColor}
                interactive={active && !result && myTurn}
                onMove={handleMove}
              />
            </div>
            <PlayerStrip
              name={mode === "local" ? `${user?.username} (Player 1)` : user?.username ?? "You"}
              avatar={user?.avatar ?? "nova"}
              color={playerColor}
              clock={minutesRef.current ? clocks[playerColor] : null}
              active={active && turn === playerColor}
              you
            />
          </div>

          <aside className="space-y-3">
            <div className="card card-pad">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-semibold">Moves</h3>
                <span className="chip">{history.length}</span>
              </div>
              <div className="mt-2 max-h-56 overflow-y-auto rounded-lg p-2 font-mono text-xs" style={{ background: "var(--surface)" }}>
                {history.length === 0 && <p className="p-2 muted">No moves yet.</p>}
                {Array.from({ length: Math.ceil(history.length / 2) }).map((_, i) => (
                  <div key={i} className="grid grid-cols-[28px_1fr_1fr] gap-2 px-1 py-0.5">
                    <span className="muted">{i + 1}.</span>
                    <span>{history[i * 2]?.san ?? ""}</span>
                    <span>{history[i * 2 + 1]?.san ?? ""}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="card card-pad space-y-2">
              <button className="btn btn-outline w-full" onClick={undo} disabled={!history.length || !!result || !active}>
                <Undo2 size={15} /> Undo move
              </button>
              <button className="btn btn-danger w-full" onClick={resign} disabled={!active || !!result}>
                <Flag size={15} /> Resign
              </button>
              <button className="btn btn-ghost w-full" onClick={() => setScreen("lobby")}>
                <RotateCcw size={15} /> New game
              </button>
            </div>
            <p className="px-1 text-[11px] leading-relaxed muted">
              Undo is available for offline games only. Rated online matches lock every move once played.
            </p>
          </aside>
        </div>

        <Modal open={!!result} onClose={() => setScreen("lobby")} title={result?.outcome === "win" ? "Victory!" : result?.outcome === "loss" ? "Defeat" : "Draw"}>
          {result && (
            <div className="text-center">
              <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-2xl" style={{ background: "var(--accent-soft)" }}>
                <Trophy size={28} style={{ color: result.outcome === "win" ? "var(--success)" : "var(--muted)" }} />
              </div>
              <p className="font-display text-lg font-bold">
                {result.outcome === "win" ? "You won the game" : result.outcome === "loss" ? "You lost this one" : "The game is drawn"}
              </p>
              <p className="mt-1 text-sm muted capitalize">by {result.reason}</p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button className="btn btn-primary" onClick={() => startGame(mode)}>
                  <RotateCcw size={15} /> Rematch
                </button>
                <button className="btn btn-outline" onClick={() => setScreen("lobby")}>
                  Lobby
                </button>
              </div>
            </div>
          )}
        </Modal>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold">Chess</h2>
        <p className="mt-1 text-sm muted">Full rules with checks, checkmate, draws, castling and en passant handled by the engine.</p>
      </div>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "online", label: "Play online" },
          { value: "bot", label: "vs Computer" },
          { value: "local", label: "Pass & play" },
        ]}
      />

      {tab === "online" && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card card-pad">
            <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: "#8b5cf61f", color: "#a78bfa" }}>
              <Search size={18} />
            </span>
            <h3 className="mt-3 font-display font-semibold">Quick match</h3>
            <p className="mt-1 text-sm muted">Get paired with the next player in the rated queue. 10 minute clock.</p>
            {queued ? (
              <div className="mt-4">
                <div className="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm" style={{ borderColor: "var(--border)" }}>
                  <Loader2 size={15} className="animate-spin" /> Searching for an opponent…
                </div>
                <button
                  className="btn btn-ghost mt-2 w-full !text-xs"
                  onClick={() => {
                    send({ t: "queue:leave" });
                    setQueued(false);
                  }}
                >
                  <X size={13} /> Cancel
                </button>
              </div>
            ) : (
              <button
                className="btn btn-primary mt-4 w-full"
                onClick={() => {
                  send({ t: "queue", game: "chess" });
                  setQueued(true);
                }}
              >
                <Swords size={16} /> Find opponent
              </button>
            )}
            <p className="mt-2 text-[11px] muted">Opponents may not be online — the queue waits for a real player.</p>
          </div>

          <div className="card card-pad">
            <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: "#22d3ee1f", color: "#22d3ee" }}>
              <Link2 size={18} />
            </span>
            <h3 className="mt-3 font-display font-semibold">Private room</h3>
            <p className="mt-1 text-sm muted">Create a code and share it with a friend.</p>
            <div className="mt-3">
              <label className="label">Clock</label>
              <Segmented value={String(minutes)} onChange={(v) => setMinutes(Number(v))} options={TIMES.map((t) => ({ value: String(t.value), label: t.label }))} />
            </div>
            <button
              className="btn btn-primary mt-3 w-full"
              onClick={() => createRoom("chess", { timeControl: minutes, maxPlayers: 2 })}
            >
              <Crown size={16} /> Create room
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
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
              <button className="btn btn-outline sm:w-40" onClick={joinRoom}>
                Join room
              </button>
            </div>
          </div>
        </div>
      )}

      {tab !== "online" && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card card-pad">
            <h3 className="font-display font-semibold">Game options</h3>
            <div className="mt-4 space-y-4">
              <div>
                <label className="label">Difficulty</label>
                <Segmented
                  value={difficulty}
                  onChange={(v) => setDifficulty(v as ChessDifficulty)}
                  options={[
                    { value: "easy", label: "Easy" },
                    { value: "medium", label: "Medium" },
                    { value: "hard", label: "Hard" },
                  ]}
                />
              </div>
              {tab === "bot" && (
                <div>
                  <label className="label">Play as</label>
                  <Segmented
                    value={colorChoice}
                    onChange={(v) => setColorChoice(v as "w" | "b" | "random")}
                    options={[
                      { value: "w", label: "White" },
                      { value: "b", label: "Black" },
                      { value: "random", label: "Random" },
                    ]}
                  />
                </div>
              )}
              <div>
                <label className="label">Clock</label>
                <Segmented value={String(minutes)} onChange={(v) => setMinutes(Number(v))} options={TIMES.map((t) => ({ value: String(t.value), label: t.label }))} />
              </div>
            </div>
            <button className="btn btn-primary mt-5 w-full !py-3" onClick={() => startGame(tab === "bot" ? "bot" : "local")}>
              <Swords size={17} /> Start game
            </button>
          </div>

          <div className="card card-pad">
            <h3 className="font-display font-semibold">How it works</h3>
            <ul className="mt-3 space-y-2.5 text-sm muted">
              <li className="flex gap-2"><Clock size={16} className="mt-0.5 shrink-0" /> Each side gets {minutes ? `${minutes} minutes` : "no clock"}; run out and you lose on time.</li>
              <li className="flex gap-2"><Trophy size={16} className="mt-0.5 shrink-0" /> Checkmate, stalemate, insufficient material and repetition are detected automatically.</li>
              <li className="flex gap-2"><Bot size={16} className="mt-0.5 shrink-0" /> The computer uses alpha-beta search — Easy is random-ish, Hard searches three plies.</li>
              <li className="flex gap-2"><Undo2 size={16} className="mt-0.5 shrink-0" /> Undo is enabled offline, including taking back the computer's reply.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function PlayerStrip({
  name,
  avatar,
  color,
  clock,
  active,
  you,
  thinking,
}: {
  name: string;
  avatar: string;
  color: "w" | "b";
  clock: number | null;
  active: boolean;
  you?: boolean;
  thinking?: boolean;
}) {
  return (
    <div
      className="flex items-center gap-3 rounded-xl border px-3 py-2 transition"
      style={{ borderColor: active ? "var(--accent)" : "var(--border)", background: active ? "var(--accent-soft)" : "var(--surface)" }}
    >
      <Avatar avatar={avatar} name={name} size={32} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {name} {you && <span className="chip !ml-1 !px-1.5 !py-0 !text-[9px]">you</span>}
        </p>
        <p className="text-[11px] muted">
          {color === "w" ? "White" : "Black"} {thinking ? "· thinking…" : active ? "· to move" : ""}
        </p>
      </div>
      {clock != null && (
        <div
          className="rounded-lg px-2.5 py-1 font-mono text-sm font-semibold"
          style={{
            background: active ? "var(--accent)" : "var(--surface-strong)",
            color: active ? "#fff" : "var(--text)",
            border: "1px solid var(--border)",
          }}
        >
          {formatClock(clock)}
        </div>
      )}
    </div>
  );
}
