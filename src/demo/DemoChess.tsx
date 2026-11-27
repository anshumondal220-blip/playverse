import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Clock as ClockIcon } from "lucide-react";

type ClockSegmentedProps = { value: number; onChange: (v: number) => void; options: { value: string; label: string }[] };
function ClockSegmented({ value, onChange, options }: ClockSegmentedProps) {
  return (
    <Segmented value={String(value)} onChange={(v) => onChange(Number(v))} options={options} />
  );
}
import { Chess } from "chess.js";
import { ArrowLeft, Bot, Clock, Flag, RotateCcw, Swords, Trophy, Undo2 } from "lucide-react";
import { ChessBoard } from "../components/ChessBoard";
import { Avatar, Modal, Segmented } from "../components/ui";
import { chooseChessMove, type ChessDifficulty } from "../../shared/chessAI";
import { formatClock } from "../lib/format";
import OnlineGame from "./OnlineGame";
import { useAuth } from "./auth";

const CHESS_TABS: { value: "bot" | "local" | "online"; label: string }[] = [
  { value: "bot", label: "vs Computer" },
  { value: "local", label: "Pass & play" },
  { value: "online", label: "Play online" },
];

const TIMES = [
  { value: "5", label: "5 min" },
  { value: "10", label: "10 min" },
  { value: "0", label: "No clock" },
];

export default function DemoChess() {
  const [searchParams] = useSearchParams();
  const { profile, recordMatch } = useAuth();
  const [tab, setTab] = useState<"bot" | "local" | "online">(searchParams.get("join") ? "online" : "bot");
  const [screen, setScreen] = useState<"lobby" | "game">("lobby");
  const [difficulty, setDifficulty] = useState<ChessDifficulty>("medium");
  const [colorChoice, setColorChoice] = useState<"w" | "b" | "random">("w");
  const [minutes, setMinutes] = useState(10);
  const [result, setResult] = useState<{ winner: "w" | "b" | null; reason: string; outcome: "win" | "loss" | "draw" } | null>(null);

  const chessRef = useRef(new Chess());
  const [fen, setFen] = useState(chessRef.current.fen());
  const [history, setHistory] = useState<{ san: string; color: "w" | "b" }[]>([]);
  const [playerColor, setPlayerColor] = useState<"w" | "b">("w");
  const [clocks, setClocks] = useState({ w: 600_000, b: 600_000 });
  const [timed, setTimed] = useState(true);
  const [active, setActive] = useState(false);
  const [thinking, setThinking] = useState(false);
  const playerColorRef = useRef<"w" | "b">("w");
  const difficultyRef = useRef<ChessDifficulty>("medium");
  difficultyRef.current = difficulty;
  const endedRef = useRef(false);
  const activeRef = useRef(false);
  const clocksRef = useRef({ w: 600_000, b: 600_000 });
  const minutesRef = useRef(10);
  const setModeRef = useRef<"bot" | "local">("bot");

  const turn = useMemo(() => new Chess(fen).turn(), [fen]);
  const myTurn = turn === playerColor;
  const turnRef = useRef<"w" | "b">("w");
  turnRef.current = turn;
  const opponentName = `Computer (${difficulty})`;

  const finish = (winner: "w" | "b" | null, reason: string) => {
    if (endedRef.current) return;
    endedRef.current = true;
    activeRef.current = false;
    setActive(false);
    setThinking(false);
    const outcome = winner === null ? "draw" : winner === playerColorRef.current ? "win" : "loss";
    setResult({ winner, reason, outcome });
    if (profile && setModeRef.current === "bot") {
      recordMatch({ game: "chess", mode: "bot", outcome, opponent: `Computer (${difficultyRef.current})` });
    }
  };

  const evaluateEnd = () => {
    const chess = chessRef.current;
    if (!chess.isGameOver()) return false;
    if (chess.isCheckmate()) finish(chess.turn() === "w" ? "b" : "w", "checkmate");
    else if (chess.isStalemate()) finish(null, "stalemate");
    else if (chess.isInsufficientMaterial()) finish(null, "insufficient material");
    else if (chess.isThreefoldRepetition()) finish(null, "threefold repetition");
    else if (chess.isDraw()) finish(null, "50-move rule");
    return true;
  };

  const botMove = () => {
    setThinking(true);
    window.setTimeout(() => {
      if (!activeRef.current) { setThinking(false); return; }
      const chess = chessRef.current;
      if (chess.isGameOver()) { setThinking(false); evaluateEnd(); return; }
      const best = chooseChessMove(chess.fen(), difficultyRef.current);
      if (best) {
        try {
          const move = chess.move({ from: best.from, to: best.to, promotion: (best.promotion as any) ?? "q" });
          setFen(chess.fen());
          setHistory((prev) => [...prev, { san: move.san, color: move.color }]);
        } catch { /* ignore */ }
      }
      setThinking(false);
      evaluateEnd();
    }, 450);
  };

  const handleMove = (from: string, to: string, promotion?: string) => {
    if (!active || result) return;
    const chess = chessRef.current;
    try {
      const move = chess.move({ from, to, promotion: (promotion as any) ?? "q" });
      if (!move) return;
      setFen(chess.fen());
      setHistory((prev) => [...prev, { san: move.san, color: move.color }]);
      if (evaluateEnd()) return;
      if (tab === "bot" && chess.turn() !== playerColor) botMove();
    } catch {
      // illegal
    }
  };

  const startGame = (nextMode: "bot" | "local") => {
    const chosen = colorChoice === "random" ? (Math.random() < 0.5 ? "w" : "b") : colorChoice;
    chessRef.current = new Chess();
    playerColorRef.current = nextMode === "local" ? "w" : chosen;
    minutesRef.current = minutes;
    setModeRef.current = nextMode;
    endedRef.current = false;
    setPlayerColor(playerColorRef.current);
    setFen(chessRef.current.fen());
    setHistory([]);
    setResult(null);
    const clockMs = minutes * 60_000;
    clocksRef.current = { w: clockMs, b: clockMs };
    setClocks(clocksRef.current);
    setTimed(clockMs > 0);
    turnRef.current = "w";
    activeRef.current = true;
    setActive(true);
    setScreen("game");
    if (nextMode === "bot" && playerColorRef.current === "b") botMove();
  };

  const undo = () => {
    if (!active || result) return;
    const chess = chessRef.current;
    for (let i = 0; i < 2; i++) chess.undo();
    setFen(chess.fen());
    setHistory((prev) => prev.slice(0, Math.max(0, prev.length - 2)));
  };

  useEffect(() => {
    if (!active || result || !timed) return;
    let last = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      const elapsed = now - last;
      last = now;
      const side = turnRef.current;
      const next = Math.max(0, clocksRef.current[side] - elapsed);
      clocksRef.current = { ...clocksRef.current, [side]: next };
      setClocks(clocksRef.current);
      if (next === 0) finish(side === "w" ? "b" : "w", "timeout");
    }, 200);
    return () => window.clearInterval(timer);
  }, [active, result, timed, turn]);

  const resign = () => { if (active) finish(playerColorRef.current === "w" ? "b" : "w", "resignation"); };

  // Leaving an unfinished game stops the clock and never records a result.
  const leaveGame = () => {
    endedRef.current = true;
    activeRef.current = false;
    setActive(false);
    setThinking(false);
    setScreen("lobby");
  };

  if (tab === "online") {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-2xl font-bold">Chess online</h2>
          <p className="mt-1 text-sm muted">Create a room, share the link, and play a friend live from two devices.</p>
        </div>
        <Segmented value={tab} onChange={setTab} options={CHESS_TABS} />
        <OnlineGame game="chess" />
      </div>
    );
  }

        if (screen === "game" && (active || result)) {
    const topColor = playerColor === "w" ? "b" : "w";
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button className="btn btn-ghost !text-xs" onClick={leaveGame}>
            <ArrowLeft size={14} /> Back to home
          </button>
          <span className="chip"><Bot size={11} /> vs Computer</span>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="mx-auto w-full max-w-[600px]">
            <div className="flex items-center gap-3 rounded-xl border px-3 py-2" style={{ borderColor: "var(--border)" }}>
              <Avatar avatar="steel" name={opponentName} size={32} />
              <div>
                <p className="text-sm font-semibold">{opponentName}</p>
                <p className="text-[11px] muted">{topColor === "w" ? "White" : "Black"} · to move</p>
              </div>
              {timed && (
                <div className="rounded-lg px-2.5 py-1 font-mono text-sm font-semibold" style={{ background: "var(--surface-strong)", border: "1px solid var(--border)" }}>
                  {formatClock(clocks[topColor])}
                </div>
              )}
            </div>
            <div className="my-2.5">
              <ChessBoard fen={fen} orientation={playerColor} interactive={active && !result && myTurn} onMove={handleMove} />
            </div>
            <div className="flex items-center gap-3">
              {timed && (
                <div className="rounded-xl border px-3 py-2" style={{ borderColor: "var(--border)" }}>
                  <p className="text-[10px] uppercase tracking-wider muted">Your clock</p>
                  <p className="font-display text-lg font-bold leading-none">{formatClock(clocks[playerColor])}</p>
                </div>
              )}
              <div className="ml-auto flex gap-2">
                <button className="btn btn-outline !p-2.5" onClick={undo} disabled={!history.length || !!result}><Undo2 size={15} /></button>
                <button className="btn btn-danger !p-2.5" onClick={resign} disabled={!active || !!result}><Flag size={15} /></button>
              </div>
            </div>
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
              <button className="btn btn-outline w-full" onClick={leaveGame}><RotateCcw size={15} /> New game</button>
            </div>
            <p className="px-1 text-[11px] leading-relaxed muted">
              Undo works offline, including taking back the computer's reply. Rated online matches lock every move once played.
            </p>
          </aside>
        </div>

        <Modal open={!!result} onClose={leaveGame} title={result?.outcome === "win" ? "Victory!" : result?.outcome === "loss" ? "Defeat" : "Draw"}>
          <div className="text-center">
            <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-2xl" style={{ background: "var(--accent-soft)" }}>
              <Trophy size={28} style={{ color: result?.outcome === "win" ? "var(--success)" : "var(--muted)" }} />
            </div>
            <p className="font-display text-lg font-bold">{result?.outcome === "win" ? "You won the game" : result?.outcome === "loss" ? "You lost this one" : "The game is drawn"}</p>
            <p className="mt-1 text-sm muted capitalize">by {result?.reason}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button className="btn btn-primary" onClick={() => startGame(tab)}><RotateCcw size={15} /> Rematch</button>
              <button className="btn btn-outline" onClick={leaveGame}>Lobby</button>
            </div>
          </div>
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

      <Segmented value={tab} onChange={setTab} options={CHESS_TABS} />

      {tab === "bot" && (
        <div className="card card-pad mt-5 grid gap-4 md:grid-cols-2">
          <div className="space-y-4">
            <div>
              <h3 className="font-display font-semibold">Game options</h3>
              <div className="space-y-4">
                <div>
                  <label className="label">Difficulty</label>
                  <Segmented value={difficulty} onChange={(v) => setDifficulty(v as ChessDifficulty)} options={[ { value: "easy", label: "Easy" }, { value: "medium", label: "Medium" }, { value: "hard", label: "Hard" } ]} />
                </div>
                <div>
                  <label className="label">Play as</label>
                  <Segmented value={colorChoice} onChange={(v) => setColorChoice(v as "w" | "b" | "random")} options={[ { value: "w", label: "White" }, { value: "b", label: "Black" }, { value: "random", label: "Random" } ]} />
                </div>
                <div>
                  <label className="label">Clock</label>
                  <ClockSegmented value={minutes} onChange={setMinutes} options={TIMES} />
                </div>
              </div>
              <button className="btn btn-primary mt-5 w-full !py-3" onClick={() => startGame("bot")}><Swords size={17} /> Start game</button>
            </div>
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

      {tab === "local" && (
        <div className="card card-pad grid gap-4 md:grid-cols-2">
          <div className="space-y-4">
            <h3 className="font-display font-semibold">Game options</h3>
            <div className="space-y-4">
              <div>
                <label className="label">Difficulty</label>
                <Segmented value={difficulty} onChange={(v) => setDifficulty(v as ChessDifficulty)} options={[ { value: "easy", label: "Easy" }, { value: "medium", label: "Medium" }, { value: "hard", label: "Hard" } ]} />
              </div>
              <div>
                <label className="label">Clock</label>
                <ClockSegmented value={minutes} onChange={setMinutes} options={TIMES} />
              </div>
            </div>
            <button className="btn btn-primary mt-5 w-full !py-3" onClick={() => startGame("local")}><Swords size={17} /> Start game</button>
          </div>
          <div className="card card-pad">
            <h3 className="font-display font-semibold">How it works</h3>
            <ul className="mt-3 space-y-2.5 text-sm muted">
              <li className="flex gap-2"><Clock size={16} className="mt-0.5 shrink-0" /> Each side gets {minutes ? `${minutes} minutes` : "no clock"}; run out and you lose on time.</li>
              <li className="flex gap-2"><Trophy size={16} className="mt-0.5 shrink-0" /> Checkmate, stalemate, insufficient material and repetition are detected automatically.</li>
              <li className="flex gap-2"><Undo2 size={16} className="mt-0.5 shrink-0" /> Take back any move — the computer's reply included.</li>
              <li className="flex gap-2"><Flag size={16} className="mt-0.5 shrink-0" /> Resign any time.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
