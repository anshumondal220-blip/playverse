import { useEffect, useMemo, useState } from "react";
import { Dices, Flag, Loader2 } from "lucide-react";
import { LudoBoard, LUDO_HEX } from "./LudoBoard";
import { Dice } from "./Dice";
import { Avatar, EmptyState } from "./ui";
import { legalMoves, type LudoState } from "../../shared/ludo";
import type { RoomState } from "../lib/types";

export function LudoOnline({ room, send }: { room: RoomState; send: (message: any) => void }) {
  const state = room.ludo as LudoState | null;
  const [rolling, setRolling] = useState(false);
  const [shown, setShown] = useState<number | null>(null);

  useEffect(() => {
    if (state?.dice != null) {
      setShown(state.dice);
      setRolling(false);
    }
  }, [state?.dice, state?.seq]);

  const mySeat = room.youSeat;
  const isMyTurn = !!state && mySeat != null && state.turn === mySeat && state.phase !== "over";
  const movable = useMemo(() => {
    if (!state || mySeat == null || state.turn !== mySeat) return [];
    return legalMoves(state);
  }, [state, mySeat]);

  if (!state) return <EmptyState title="Waiting for the dice…" hint="The server is preparing the board." />;

  const current = state.players[state.turn];

  function roll() {
    if (!isMyTurn || state!.phase !== "roll") return;
    setRolling(true);
    window.setTimeout(() => {
      send({ t: "ludo:roll", code: room.code });
      window.setTimeout(() => setRolling(false), 900);
    }, 250);
  }

  return (
    <div className="space-y-3">
      <LudoBoard state={state} mySeat={mySeat} movable={movable} onToken={(token) => send({ t: "ludo:move", code: room.code, token })} />

      <div className="card card-pad">
        <div className="flex items-center gap-3">
          <Dice value={shown} rolling={rolling} size={56} />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] uppercase tracking-wide muted">Current turn</p>
            <p className="truncate font-display font-semibold">{current?.name ?? "—"}</p>
            <p className="text-[11px] muted">
              {state.phase === "over"
                ? "Match finished"
                : isMyTurn
                  ? state.phase === "roll"
                    ? "Roll the dice"
                    : "Tap a glowing token"
                  : "Waiting…"}
            </p>
          </div>
          <button className="btn btn-primary" onClick={roll} disabled={!isMyTurn || state.phase !== "roll" || rolling}>
            {rolling ? <Loader2 size={15} className="animate-spin" /> : <Dices size={16} />} Roll
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {state.players.map((player, index) => (
            <div
              key={player.id}
              className="rounded-lg border px-2 py-1.5"
              style={{ borderColor: state.turn === index ? LUDO_HEX[player.color] : "var(--border)", background: state.turn === index ? "var(--surface-hover)" : "var(--surface)" }}
            >
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: LUDO_HEX[player.color] }} />
                <span className="truncate text-[11px] font-medium">{player.name}</span>
              </div>
              <div className="mt-0.5 flex items-center gap-1 text-[10px] muted">
                <Avatar avatar={room.seats[index]?.avatar ?? "steel"} name={player.name} size={14} />
                {state.tokens[index].filter((p) => p === 56).length}/4 home
              </div>
            </div>
          ))}
        </div>

        {room.status === "playing" && (
          <button className="btn btn-ghost mt-2 w-full !text-xs" onClick={() => send({ t: "resign", code: room.code })}>
            <Flag size={13} /> Resign
          </button>
        )}
      </div>

      <div className="card card-pad">
        <p className="text-[10px] uppercase tracking-wide muted">Match log</p>
        <div className="mt-1 max-h-28 space-y-1 overflow-y-auto text-[11px] muted">
          {state.log.slice(-6).map((line: string, i: number) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      </div>
    </div>
  );
}
