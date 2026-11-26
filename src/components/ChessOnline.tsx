import { useMemo } from "react";
import { Flag, Loader2 } from "lucide-react";
import { ChessBoard } from "./ChessBoard";
import { Avatar, EmptyState } from "./ui";
import { formatClock } from "../lib/format";
import type { RoomState } from "../lib/types";

export function ChessOnline({
  room,
  send,
}: {
  room: RoomState;
  send: (message: any) => void;
}) {
  const chess = room.chess;
  const youSeat = room.youSeat;
  const myColor: "w" | "b" = youSeat === 1 ? "b" : "w";
  const seats = useMemo(() => [...room.seats].sort((a, b) => a.seat - b.seat), [room.seats]);
  const myTurn = chess?.turn === myColor && room.status === "playing";
  const opponent = seats.find((s) => s.seat !== youSeat);

  if (!chess) return <EmptyState title="Waiting for the board…" hint="The server is preparing this match." />;

  return (
    <div className="space-y-2">
      <PlayerStrip
        seat={opponent}
        color={myColor === "w" ? "b" : "w"}
        clock={chess.clocks ? chess.clocks[myColor === "w" ? "b" : "w"] : null}
        active={chess.turn !== myColor && room.status === "playing"}
      />

      <ChessBoard
        fen={chess.fen}
        orientation={myColor}
        interactive={!!myTurn}
        onMove={(from, to, promotion) => send({ t: "move", code: room.code, from, to, promotion })}
        lastMove={chess.lastMove}
      />

      <PlayerStrip
        seat={seats.find((s) => s.seat === youSeat)}
        color={myColor}
        clock={chess.clocks ? chess.clocks[myColor] : null}
        active={!!myTurn}
        you
      />

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <span className="chip">
          {myTurn ? <Loader2 size={11} className="animate-spin" /> : null}
          {room.status === "finished"
            ? "Match finished"
            : myTurn
              ? "Your move"
              : `${opponent?.name ?? "Opponent"} is thinking`}
        </span>
        {chess.inCheck && room.status === "playing" && (
          <span className="chip" style={{ color: "var(--danger)" }}>Check!</span>
        )}
        {room.status === "playing" && (
          <button
            className="btn btn-ghost ml-auto !text-xs"
            onClick={() => send({ t: "resign", code: room.code })}
          >
            <Flag size={13} /> Resign
          </button>
        )}
      </div>
    </div>
  );
}

function PlayerStrip({
  seat,
  color,
  clock,
  active,
  you,
}: {
  seat?: RoomState["seats"][number];
  color: "w" | "b";
  clock: number | null;
  active: boolean;
  you?: boolean;
}) {
  return (
    <div
      className="flex items-center gap-3 rounded-xl border px-3 py-2"
      style={{ borderColor: active ? "var(--accent)" : "var(--border)", background: active ? "var(--accent-soft)" : "var(--surface)" }}
    >
      {seat ? (
        <Avatar avatar={seat.avatar} name={seat.name} size={30} online={seat.connected} />
      ) : (
        <span className="h-[30px] w-[30px] rounded-full" style={{ background: "var(--border)" }} />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {seat?.name ?? "Waiting…"} {you && <span className="chip !ml-1 !px-1.5 !py-0 !text-[9px]">you</span>}
        </p>
        <p className="text-[11px] muted">
          {color === "w" ? "White" : "Black"}
          {seat ? ` · ${seat.rating} elo` : ""}
        </p>
      </div>
      {clock != null && (
        <span
          className="rounded-lg px-2 py-1 font-mono text-sm font-semibold"
          style={{ background: active ? "var(--accent)" : "var(--surface-strong)", color: active ? "#fff" : "var(--text)", border: "1px solid var(--border)" }}
        >
          {formatClock(clock)}
        </span>
      )}
    </div>
  );
}
