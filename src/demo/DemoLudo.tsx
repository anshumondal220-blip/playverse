import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, Bot, Dices, Flag, Play, RotateCcw, Trophy } from "lucide-react";
import { LudoBoard, LUDO_HEX } from "../components/LudoBoard";
import { Dice } from "../components/Dice";
import { Avatar, Modal, Segmented } from "../components/ui";
import type { Difficulty } from "../../shared/constants";
import { applyMove, chooseBotToken, createLudoState, legalMoves, ludoSeating, rollDice, startLudo, type LudoState } from "../../shared/ludo";
import OnlineGame from "./OnlineGame";
import { useAuth } from "./auth";

const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

const LUDO_TABS: { value: "bot" | "online"; label: string }[] = [
  { value: "bot", label: "vs Computer" },
  { value: "online", label: "Play online" },
];

export default function DemoLudo() {
  const [searchParams] = useSearchParams();
  const { profile, recordMatch } = useAuth();
  const [tab, setTab] = useState<"bot" | "online">(searchParams.get("join") ? "online" : "bot");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [state, setState] = useState<LudoState | null>(null);
  const [rolling, setRolling] = useState(false);
  const [diceShown, setDiceShown] = useState<number | null>(null);
  const [result, setResult] = useState<{ winnerName: string; outcome: "win" | "loss" } | null>(null);
  const [screen, setScreen] = useState<"lobby" | "game">("lobby");
  const recordedRef = useRef(false);
  const rollTimer = useRef<number | null>(null);
  const difficultyRef = useRef<Difficulty>("medium");
  difficultyRef.current = difficulty;

  const bots = 3;
  const mySeat = 0;
  const isMyTurn = !!state && state.turn === mySeat && state.phase !== "over";
  const movable = useMemo(() => {
    if (!state || state.turn !== mySeat) return [];
    return legalMoves(state);
  }, [state, mySeat]);

  useEffect(() => () => { if (rollTimer.current) window.clearTimeout(rollTimer.current); }, []);

  function rollMyDice() {
    if (!state || state.turn !== mySeat || state.phase !== "roll" || rolling) return;
    setRolling(true);
    rollTimer.current = window.setTimeout(() => {
      setState((prev) => {
        if (!prev || prev.turn !== mySeat || prev.phase !== "roll") return prev;
        return rollDice(prev);
      });
      setRolling(false);
    }, 450);
  }

  function pickToken(token: number) {
    setState((prev) => {
      if (!prev || prev.turn !== mySeat || prev.phase !== "move") return prev;
      if (!legalMoves(prev).includes(token)) return prev;
      return applyMove(prev, token);
    });
  }

  function startGame() {
    if (rollTimer.current) window.clearTimeout(rollTimer.current);
    setRolling(false);
    const colors = ludoSeating(4);
    const me = { id: "me", name: "You", color: colors[0], isBot: false };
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
          const token = difficultyRef.current === "easy" ? moves[Math.floor(Math.random() * moves.length)] : chooseBotToken(prev);
          return applyMove(prev, token);
        });
      }, 750);
      return () => window.clearTimeout(timer);
    }
  }, [state?.seq, state?.phase, state?.turn, screen, state]);

  useEffect(() => { if (state?.dice != null) setDiceShown(state.dice); }, [state?.dice]);

  useEffect(() => {
    if (!state || state.phase !== "over" || state.winnerSeat == null) return;
    const winnerSeat = state.winnerSeat;
    setResult({
      winnerName: state.players[winnerSeat]?.name ?? "Player",
      outcome: winnerSeat === mySeat ? "win" : "loss",
    });
  }, [state?.phase, state?.winnerSeat]);

  useEffect(() => {
    if (!state || state.phase !== "over" || state.winnerSeat == null || recordedRef.current) return;
    if (!profile) return;
    recordedRef.current = true;
    recordMatch({
      game: "ludo",
      mode: "bot",
      outcome: state.winnerSeat === mySeat ? "win" : "loss",
      opponent: state.players[state.winnerSeat]?.name ?? "Computer",
    });
  }, [state?.phase, state?.winnerSeat, profile, recordMatch]);

  const current = state?.players[state?.turn];

  if (tab === "online") {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-2xl font-bold">Ludo online</h2>
          <p className="mt-1 text-sm muted">Host a table for 2–4 friends, share the code, and race to bring all four tokens home.</p>
        </div>
        <Segmented value={tab} onChange={setTab} options={LUDO_TABS} />
        <OnlineGame game="ludo" />
      </div>
    );
  }

  if (screen === "game" && state) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button className="btn btn-ghost !text-xs" onClick={() => setScreen("lobby")}>
            <ArrowLeft size={14} /> Back to home
          </button>
          <span className="chip"><Bot size={11} /> 4 players · {difficulty}</span>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="mx-auto w-full max-w-[560px]">
            <LudoBoard state={state} mySeat={mySeat} movable={movable} onToken={pickToken} />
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
                        : "Opponent's turn"}
                  </p>
                </div>
              </div>
              <button
                className="btn btn-primary mt-3 w-full"
                onClick={rollMyDice}
                disabled={!isMyTurn || state.phase !== "roll" || rolling}
              >
                {rolling ? <RotateCcw size={15} className="animate-spin" /> : <Dices size={16} />}
                Roll
              </button>
              <p className="mt-2 text-[11px] leading-relaxed muted">
                Roll a 6 to release a token from base. Landing on a rival token on an unsafe square sends it back to base; safe squares protect you.
              </p>
            </div>

            <div className="card card-pad">
              <h3 className="font-display font-semibold">Players</h3>
              <div className="mt-2 space-y-2">
                {state.players.map((player) => (
                  <div key={player.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
                    <span className="h-3 w-3 rounded-full" style={{ background: LUDO_HEX[player.color] }} />
                    <Avatar avatar={player.isBot ? "steel" : "nova"} name={player.name} size={26} />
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
                {state.log.slice(-8).map((line, i) => <p key={i}>{line}</p>)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button className="btn btn-outline" onClick={startGame}><RotateCcw size={14} /> New game</button>
              {!!result && <button className="btn btn-outline" onClick={startGame}>Rematch</button>}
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
              <button className="btn btn-primary" onClick={startGame}><RotateCcw size={15} /> Rematch</button>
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

      <Segmented value={tab} onChange={setTab} options={LUDO_TABS} />

      <div className="card card-pad grid gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <h3 className="font-display font-semibold">Game options</h3>
          <div className="space-y-4">
            <div>
              <label className="label">Players</label>
              <div className="chip"><span aria-hidden>4</span> players — you + 3 bots</div>
            </div>
            <div>
              <label className="label">Computer difficulty</label>
              <Segmented value={difficulty} onChange={(v) => setDifficulty(v as Difficulty)} options={DIFFICULTIES.map((d) => ({ value: d, label: d[0].toUpperCase() + d.slice(1) }))} />
            </div>
          </div>
          <button className="btn btn-primary mt-5 w-full !py-3" onClick={startGame}><Play size={17} /> Start game</button>
          <p className="mt-2 text-[11px] muted">You play red and move first. 3 computer opponents join the board.</p>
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
              <span key={color} className="chip capitalize"><span className="h-2 w-2 rounded-full" style={{ background: LUDO_HEX[color] }} /> {color}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
