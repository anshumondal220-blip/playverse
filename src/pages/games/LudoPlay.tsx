import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Bot,
  Dices,
  Flag,
  Link2,
  Loader2,
  Play,
  RotateCcw,
  Search,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { LudoBoard, LUDO_HEX } from "../../components/LudoBoard";
import { Dice } from "../../components/Dice";
import { Avatar, Modal, Segmented } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { useToast } from "../../lib/toast";
import { useSocket } from "../../lib/socket";
import { api } from "../../lib/api";
import { useRoomCreate } from "../../lib/useRoomCreate";
import type { Difficulty } from "../../../shared/constants";
import {
  applyMove,
  chooseBotToken,
  createLudoState,
  legalMoves,
  ludoSeating,
  rollDice,
  startLudo,
  type LudoState,
} from "../../../shared/ludo";

export default function LudoPlay() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { send, subscribe } = useSocket();
  const createRoom = useRoomCreate();

  const [tab, setTab] = useState<"online" | "bot">("bot");
  const [screen, setScreen] = useState<"lobby" | "game">("lobby");
  // Ludo on PLAYVERSE is always a 4-player board.
  const playerCount = 4;
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [state, setState] = useState<LudoState | null>(null);
  const [rolling, setRolling] = useState(false);
  const [diceShown, setDiceShown] = useState<number | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [queued, setQueued] = useState(false);
  const [result, setResult] = useState<{ winnerName: string; outcome: "win" | "loss" } | null>(null);
  const recordedRef = useRef(false);
  const difficultyRef = useRef<Difficulty>("medium");
  difficultyRef.current = difficulty;

  useEffect(() => {
    return subscribe((message) => {
      if (message.t === "queue") setQueued(true);
      if (message.t === "queueleft") setQueued(false);
    });
  }, [subscribe]);

  const bots = 3;
  const mySeat = 0;
  const isMyTurn = !!state && state.turn === mySeat && state.phase !== "over";
  const movable = useMemo(() => {
    if (!state || state.turn !== mySeat) return [];
    return legalMoves(state);
  }, [state, mySeat]);

  function startGame() {
    const colors = ludoSeating(4);
    const me = {
      id: user?.id ?? "me",
      name: user?.username ?? "You",
      color: colors[0],
      isBot: false,
    };
    const computerPlayers = Array.from({ length: bots }).map((_, i) => ({
      id: `bot-local-${i + 1}`,
      name: ["Nova Bot", "Pixel Bot", "Byte Bot"][i % 3],
      color: colors[i + 1],
      isBot: true,
      difficulty: difficultyRef.current,
    }));
    const fresh = startLudo(createLudoState([me, ...computerPlayers]));
    recordedRef.current = false;
    setState(fresh);
    setDiceShown(null);
    setResult(null);
    setScreen("game");
  }

  // Bot turns
  useEffect(() => {
    if (!state || state.phase === "over" || screen !== "game") return;
    const current = state.players[state.turn];
    if (!current?.isBot) return;

    if (state.phase === "roll") {
      setRolling(true);
      const timer = window.setTimeout(() => {
        setRolling(false);
        setState((prev) => {
          if (!prev || prev.phase !== "roll") return prev;
          return rollDice(prev);
        });
      }, 650);
      return () => window.clearTimeout(timer);
    }

    if (state.phase === "move") {
      const timer = window.setTimeout(() => {
        setState((prev) => {
          if (!prev || prev.phase !== "move") return prev;
          const moves = legalMoves(prev);
          if (!moves.length) return prev;
          const token =
            difficultyRef.current === "easy" ? moves[Math.floor(Math.random() * moves.length)] : chooseBotToken(prev);
          return applyMove(prev, token);
        });
      }, 750);
      return () => window.clearTimeout(timer);
    }
  }, [state?.seq, state?.phase, state?.turn, screen, state]);

  useEffect(() => {
    if (state?.dice != null) setDiceShown(state.dice);
  }, [state?.dice]);

  // Winner + persistence
  useEffect(() => {
    if (!state || state.phase !== "over" || !state.winnerSeat && state.winnerSeat !== 0) return;
    const winnerSeat = state.winnerSeat ?? 0;
    const outcome: "win" | "loss" = winnerSeat === mySeat ? "win" : "loss";
    setResult({ winnerName: state.players[winnerSeat]?.name ?? "Player", outcome });
    if (!recordedRef.current) {
      recordedRef.current = true;
      api("/api/games/result", {
        method: "POST",
        body: {
          game: "ludo",
          outcome,
          mode: "bot",
          playerCount,
          detail: { winnerSeat },
        },
      })
        .then(() => refresh())
        .catch(() => toast.error("Your result could not be saved."));
    }
  }, [state?.phase, state?.winnerSeat]);

  function humanRoll() {
    if (!state || state.phase !== "roll" || !isMyTurn || rolling) return;
    setRolling(true);
    window.setTimeout(() => {
      setRolling(false);
      setState((prev) => {
        if (!prev || prev.phase !== "roll") return prev;
        return rollDice(prev);
      });
    }, 550);
  }

  function humanMove(token: number) {
    if (!state || !isMyTurn) return;
    setState((prev) => (prev ? applyMove(prev, token) : prev));
  }

  function resign() {
    if (!state) return;
    const winnerSeat = state.players.findIndex((p) => p.isBot);
    setState({
      ...state,
      phase: "over",
      winnerSeat: winnerSeat === -1 ? 0 : winnerSeat,
      winner: winnerSeat === -1 ? user?.id ?? null : state.players[winnerSeat]?.id ?? null,
      log: [...state.log, "You resigned the match."],
    });
  }

  if (screen === "game" && state) {
    const current = state.players[state.turn];
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button className="btn btn-ghost !text-xs" onClick={() => setScreen("lobby")}>
            <ArrowLeft size={14} /> Back to lobby
          </button>
          <span className="chip">
            <Bot size={11} /> {playerCount} players · {difficulty}
          </span>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="mx-auto w-full max-w-[560px]">
            <LudoBoard state={state} mySeat={mySeat} movable={movable} onToken={humanMove} />
          </div>

          <aside className="space-y-3">
            <div className="card card-pad">
              <div className="flex items-center gap-3">
                <Dice value={diceShown} rolling={rolling} size={62} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs uppercase tracking-wide muted">Turn</p>
                  <p className="truncate font-display font-semibold">{current?.name ?? "—"}</p>
                  <p className="text-[11px] muted">
                    {rolling
                      ? "Rolling…"
                      : isMyTurn
                        ? state.phase === "roll"
                          ? "Roll the dice"
                          : "Pick a glowing token"
                        : "Waiting for opponent"}
                  </p>
                </div>
              </div>
              <button className="btn btn-primary mt-3 w-full" onClick={humanRoll} disabled={!isMyTurn || state.phase !== "roll" || rolling}>
                {rolling ? <Loader2 size={15} className="animate-spin" /> : <Dices size={16} />}
                {isMyTurn ? "Roll dice" : "Opponent's turn"}
              </button>
              <p className="mt-2 text-[11px] leading-relaxed muted">
                Roll a 6 to bring a token out. Landing on an opponent sends it back to base; safe squares protect you.
              </p>
            </div>

            <div className="card card-pad">
              <h3 className="font-display font-semibold">Players</h3>
              <div className="mt-2 space-y-2">
                {state.players.map((player) => (
                  <div
                    key={player.id}
                    className="flex items-center gap-2.5 rounded-lg px-2 py-1.5"
                    style={{ background: state.turn === state.players.indexOf(player) ? "var(--surface-hover)" : undefined }}
                  >
                    <span className="h-3 w-3 rounded-full" style={{ background: LUDO_HEX[player.color] }} />
                    <Avatar avatar={player.isBot ? "steel" : user?.avatar ?? "nova"} name={player.name} size={26} />
                    <span className="min-w-0 flex-1 truncate text-sm">{player.name}</span>
                    <span className="text-[11px] muted">
                      {state.tokens[state.players.indexOf(player)].filter((p) => p === 56).length}/4 home
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="card card-pad">
              <h3 className="font-display font-semibold">Match log</h3>
              <div className="mt-2 max-h-40 space-y-1 overflow-y-auto text-[11px] muted">
                {state.log.slice(-8).map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button className="btn btn-outline" onClick={startGame}>
                <RotateCcw size={14} /> Restart
              </button>
              <button className="btn btn-danger" onClick={resign} disabled={state.phase === "over"}>
                <Flag size={14} /> Resign
              </button>
            </div>
          </aside>
        </div>

        <Modal open={!!result} onClose={() => setScreen("lobby")} title={result?.outcome === "win" ? "You win! 🏆" : "Match over"}>
          <div className="text-center">
            <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-2xl" style={{ background: "var(--accent-soft)" }}>
              <Trophy size={28} style={{ color: result?.outcome === "win" ? "var(--success)" : "var(--muted)" }} />
            </div>
            <p className="font-display text-lg font-bold">{result?.winnerName} finished all four tokens</p>
            <p className="mt-1 text-sm muted">{result?.outcome === "win" ? "Result saved to your profile." : "Better luck next roll."}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button className="btn btn-primary" onClick={startGame}>
                <RotateCcw size={15} /> Rematch
              </button>
              <button className="btn btn-outline" onClick={() => setScreen("lobby")}>Lobby</button>
            </div>
          </div>
        </Modal>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold">Ludo</h2>
        <p className="mt-1 text-sm muted">Always 4 players. Roll a six, race the board, capture rivals and bring all four tokens home.</p>
      </div>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "online", label: "Play online" },
          { value: "bot", label: "vs Computer" },
        ]}
      />

      {tab === "online" ? (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card card-pad">
            <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: "#f59e0b1f", color: "#fbbf24" }}>
              <Search size={18} />
            </span>
            <h3 className="mt-3 font-display font-semibold">Quick match</h3>
            <p className="mt-1 text-sm muted">Four-seat Ludo against other players. Empty seats are filled with bots after a few seconds.</p>
            {queued ? (
              <>
                <div className="mt-4 flex items-center gap-2 rounded-xl border px-3 py-2 text-sm" style={{ borderColor: "var(--border)" }}>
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
              </>
            ) : (
              <button
                className="btn btn-primary mt-4 w-full"
                onClick={() => {
                  send({ t: "queue", game: "ludo" });
                  setQueued(true);
                }}
              >
                <Users size={16} /> Find opponent
              </button>
            )}
          </div>

          <div className="card card-pad">
            <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: "#22d3ee1f", color: "#22d3ee" }}>
              <Link2 size={18} />
            </span>
            <h3 className="mt-3 font-display font-semibold">Private room</h3>
            <p className="mt-1 text-sm muted">Open a 4-seat room, share the code and fill empty seats with bots.</p>
            <button className="btn btn-primary mt-3 w-full" onClick={() => createRoom("ludo", { maxPlayers: 4 })}>
              <Dices size={16} /> Create 4-player room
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
              <button
                className="btn btn-outline sm:w-40"
                onClick={() => {
                  const code = joinCode.trim().toUpperCase();
                  if (code.length < 4) return toast.error("Enter the 6-character room code.");
                  navigate(`/app/room/${code}`);
                }}
              >
                Join room
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card card-pad">
            <h3 className="font-display font-semibold">Game options</h3>
            <div className="mt-4 space-y-4">
              <div>
                <label className="label">Players</label>
                <div className="chip"><Users size={11} /> 4 players — you + 3 bots</div>
              </div>
              <div>
                <label className="label">Computer difficulty</label>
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
            </div>
            <button className="btn btn-primary mt-5 w-full !py-3" onClick={startGame}>
              <Play size={17} /> Start game
            </button>
            <p className="mt-2 text-[11px] muted">You play red and move first. {bots} computer opponent{bots > 1 ? "s" : ""} join the board.</p>
          </div>

          <div className="card card-pad">
            <h3 className="font-display font-semibold">Rules in 20 seconds</h3>
            <ul className="mt-3 space-y-2 text-sm muted">
              <li>• Roll a 6 to release a token from your base.</li>
              <li>• Rolling a 6, capturing, or bringing a token home earns another roll.</li>
              <li>• Land exactly on a rival token on an unsafe square and it goes back to base.</li>
              <li>• Star and coloured start squares are safe.</li>
              <li>• First player to walk all four tokens into the centre wins.</li>
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              {(["red", "green", "yellow", "blue"] as const).map((color) => (
                <span key={color} className="chip capitalize">
                  <span className="h-2 w-2 rounded-full" style={{ background: LUDO_HEX[color] }} /> {color}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
