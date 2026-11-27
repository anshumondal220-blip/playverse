import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Copy,
  Crown,
  Dices,
  Flag,
  LogOut,
  Play,
  RotateCcw,
  Swords,
  Trophy,
  Users,
  WifiOff,
} from "lucide-react";
import { ChessBoard } from "../components/ChessBoard";
import { LudoBoard, LUDO_HEX } from "../components/LudoBoard";
import { Dice } from "../components/Dice";
import { Avatar, Modal, Spinner } from "../components/ui";
import { formatClock } from "../lib/format";
import { useToast } from "../lib/toast";
import { useAuth } from "./auth";
import { AVATAR_IDS } from "../../shared/constants";
import { legalMoves } from "../../shared/ludo";
import {
  roomLink,
  seatColor,
  type OnlineGame as OnlineGameKind,
  type RoomAction,
  type RoomView,
  type Session,
} from "../../shared/online";

const NAME_KEY = "pv_demo_name";
const POLL_MS = 1200;

function sessionKey(game: OnlineGameKind): string {
  return `pv_online_${game}`;
}

function readSession(game: OnlineGameKind): Session | null {
  try {
    const raw = localStorage.getItem(sessionKey(game));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    return parsed?.code && parsed?.token ? (parsed as Session) : null;
  } catch {
    return null;
  }
}

function avatarFor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_IDS[hash % AVATAR_IDS.length];
}

export default function OnlineGame({ game }: { game: OnlineGameKind }) {
  const toast = useToast();
  const { profile } = useAuth();
  const account = profile?.user ?? null;
  const [searchParams] = useSearchParams();
  const [session, setSession] = useState<Session | null>(() => readSession(game));
  const [room, setRoom] = useState<RoomView | null>(null);
  const [joinCode, setJoinCode] = useState(() => (searchParams.get("join") ?? "").toUpperCase().slice(0, 5));
  const [playersWanted, setPlayersWanted] = useState<"2" | "3" | "4">("4");
  const [busy, setBusy] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const displayName = account?.username ?? "Player";
  const avatar = useMemo(() => account?.avatar ?? avatarFor(displayName), [account?.avatar, displayName]);

  // Opening a fresh invite link should take precedence over a room we sat in before.
  useEffect(() => {
    const invite = (searchParams.get("join") ?? "").toUpperCase();
    if (!invite) return;
    if (session && session.code !== invite) {
      try {
        localStorage.removeItem(sessionKey(game));
      } catch {
        /* ignore */
      }
      setSession(null);
      setRoom(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signedIn = session;
  useEffect(() => {
    if (!signedIn) {
      setRoom(null);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const res = await fetch(`/api/online/room?code=${encodeURIComponent(signedIn.code)}`, {
          headers: { "x-room-token": signedIn.token },
          cache: "no-store",
        });
        const data = (await res.json().catch(() => ({}))) as RoomView & { error?: string };
        if (cancelled) return;
        if (!res.ok) {
          if (res.status === 401 || res.status === 404) {
            try {
              localStorage.removeItem(sessionKey(game));
            } catch {
              /* ignore */
            }
            setSession(null);
            setRoom(null);
            toast.error(data.error ?? "That room is closed.");
            return;
          }
          setPollError(data.error ?? "The game server is not responding.");
        } else {
          setPollError(null);
          setRoom(data);
        }
      } catch {
        if (!cancelled) setPollError("Can't reach the game server — retrying…");
      } finally {
        if (!cancelled) timer = setTimeout(tick, POLL_MS);
      }
    };
    tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn?.code, signedIn?.token, game]);

  function remember(code: string, token: string, seat: number) {
    const next = { code, token, seat };
    try {
      localStorage.setItem(sessionKey(game), JSON.stringify(next));
    } catch {
      /* ignore */
    }
    setSession(next);
  }

  function leave() {
    try {
      localStorage.removeItem(sessionKey(game));
    } catch {
      /* ignore */
    }
    setSession(null);
    setRoom(null);
    setCopied(false);
  }

  async function createRoom() {
    setBusy(true);
    try {
      const res = await fetch("/api/online/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ game, name: displayName, avatar, maxPlayers: Number(playersWanted) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not create the room.");
      setRoom(data.room as RoomView);
      remember(data.room.code, data.token, data.room.seat);
      toast.success("Room created — share the invite link.");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function joinRoom() {
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) {
      toast.error("Enter the 5-letter room code.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/online/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, name: displayName, avatar }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not join that room.");
      setRoom(data.room as RoomView);
      remember(data.room.code, data.token, data.room.seat);
      toast.success("You're in — good luck!");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function send(action: RoomAction) {
    if (!session) return;
    try {
      const res = await fetch("/api/online/action", {
        method: "POST",
        headers: { "content-type": "application/json", "x-room-token": session.token },
        body: JSON.stringify({ code: session.code, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "That action was rejected.");
        return;
      }
      setRoom(data as RoomView);
    } catch {
      toast.error("Can't reach the game server.");
    }
  }

  async function copyInvite() {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(roomLink(game, room.code));
      setCopied(true);
      toast.success("Invite link copied.");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.info(`Room code: ${room.code}`);
    }
  }

  if (session && !room) {
    return (
      <div className="card card-pad flex items-center gap-3 text-sm muted">
        <Spinner /> Rejoining room {session.code}…
      </div>
    );
  }

  if (!account) {
    return (
      <div className="card card-pad space-y-3 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl" style={{ background: "var(--accent-soft)" }}>
          <Swords size={22} style={{ color: "var(--accent-2)" }} />
        </div>
        <div>
          <h3 className="font-display text-lg font-semibold">Sign in to play with friends</h3>
          <p className="mx-auto mt-1 max-w-md text-sm muted">
            Online rooms are tied to your PLAYVERSE account so results, stats and match history are saved for both players.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Link to="/profile" className="btn btn-primary"><Users size={15} /> Sign in or create account</Link>
        </div>
      </div>
    );
  }

  if (!session || !room) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl border px-3 py-2" style={{ borderColor: "var(--border)" }}>
          <Avatar avatar={account.avatar} name={account.username} size={30} />
          <div className="min-w-0">
            <p className="text-sm font-semibold">{account.username}</p>
            <p className="text-[11px] muted">Playing as your account · results count toward your profile</p>
          </div>
        </div>

        {pollError && (
          <div className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs" style={{ borderColor: "var(--danger)", color: "var(--danger)" }}>
            <WifiOff size={14} /> {pollError}
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="card card-pad space-y-3">
            <div className="flex items-center gap-2">
              <Swords size={16} style={{ color: "var(--accent-2)" }} />
              <h3 className="font-display font-semibold">Start a room</h3>
            </div>
            <p className="text-xs muted">
              {game === "chess"
                ? "You play white with a 10-minute clock. The board starts as soon as your friend joins."
                : "Pick the table size, then start once your friends are seated."}
            </p>
            {game === "ludo" && (
              <div>
                <label className="label">Players</label>
                <div className="inline-flex flex-wrap gap-1 rounded-xl p-1" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
                  {(["2", "3", "4"] as const).map((count) => (
                    <button
                      key={count}
                      onClick={() => setPlayersWanted(count)}
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                      style={playersWanted === count ? { background: "var(--accent)", color: "#fff" } : { color: "var(--muted)" }}
                    >
                      {count} players
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button className="btn btn-primary w-full !py-3" onClick={createRoom} disabled={busy}>
              {busy ? <Spinner size={16} /> : <Play size={16} />} Create room
            </button>
          </div>

          <div className="card card-pad space-y-3">
            <div className="flex items-center gap-2">
              <Users size={16} style={{ color: "var(--accent-2)" }} />
              <h3 className="font-display font-semibold">Join a friend</h3>
            </div>
            <p className="text-xs muted">Enter the code they shared, or just open their invite link.</p>
            <input
              className="input text-center font-display text-lg tracking-[0.35em] uppercase"
              value={joinCode}
              maxLength={5}
              placeholder="CODE"
              onChange={(event) => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5))}
            />
            <button className="btn btn-outline w-full !py-3" onClick={joinRoom} disabled={busy || joinCode.length < 4}>
              {busy ? <Spinner size={16} /> : <LogOut size={16} className="rotate-180" />} Join room
            </button>
          </div>
        </div>

        <p className="px-1 text-[11px] leading-relaxed muted">
          Rooms are live for everyone who has the link. Moves are checked by the game server, so both players see the same board.
        </p>
      </div>
    );
  }

  return game === "chess" ? (
    <ChessTable room={room} onAction={send} onLeave={leave} onCopy={copyInvite} copied={copied} />
  ) : (
    <LudoTable room={room} onAction={send} onLeave={leave} onCopy={copyInvite} copied={copied} />
  );
}

interface TableProps {
  room: RoomView;
  onAction: (action: RoomAction) => void;
  onLeave: () => void;
  onCopy: () => void;
  copied: boolean;
}

function RoomBar({ room, onLeave, onCopy, copied }: TableProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <button className="btn btn-ghost !text-xs" onClick={onLeave}>
        <ArrowLeft size={14} /> Leave room
      </button>
      <div className="flex items-center gap-2">
        <span className="chip">
          <Users size={11} /> Room <span className="font-mono tracking-widest">{room.code}</span>
        </span>
        <button className="btn btn-outline !text-xs" onClick={onCopy}>
          <Copy size={13} /> {copied ? "Link copied" : "Invite"}
        </button>
      </div>
    </div>
  );
}

function InviteCard({ room, onCopy, copied }: { room: RoomView; onCopy: () => void; copied: boolean }) {
  return (
    <div className="rounded-xl border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
      <p className="text-[10px] uppercase tracking-wider muted">Invite code</p>
      <p className="font-display text-3xl font-extrabold tracking-[0.3em]">{room.code}</p>
      <button className="btn btn-primary mt-3 w-full !text-xs" onClick={onCopy}>
        <Copy size={13} /> {copied ? "Invite link copied" : "Copy invite link"}
      </button>
      <p className="mt-2 text-[11px] leading-relaxed muted">
        Send the link to a friend — they join this exact board from their phone or laptop.
      </p>
    </div>
  );
}

function SeatList({ room }: { room: RoomView }) {
  return (
    <div className="space-y-1.5">
      {room.seats.map((seat, index) => (
        <div
          key={index}
          className="flex items-center gap-2.5 rounded-lg px-2 py-1.5"
          style={seat && seat.seat === room.seat ? { background: "var(--surface)" } : undefined}
        >
          {seat ? (
            <>
              <Avatar avatar={seat.avatar} name={seat.name} size={26} online={seat.online} />
              <span className="min-w-0 flex-1 truncate text-sm">
                {seat.name}
                {seat.seat === room.seat && <span className="muted"> (you)</span>}
              </span>
              {seat.isHost && (
                <span className="chip !text-[10px]">
                  <Crown size={10} /> Host
                </span>
              )}
              {!seat.online && <span className="text-[10px] muted">away</span>}
            </>
          ) : (
            <>
              <span
                className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full border border-dashed"
                style={{ borderColor: "var(--border-strong)" }}
              >
                <Users size={12} className="opacity-40" />
              </span>
              <span className="flex-1 text-sm muted">Open seat</span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

function ClockBadge({ ms, active }: { ms: number; active: boolean }) {
  const low = ms < 20_000;
  return (
    <span
      className="rounded-lg px-2 py-1 font-mono text-sm font-semibold tabular-nums"
      style={{
        background: active ? "var(--accent)" : "var(--surface-strong)",
        color: low ? "var(--danger)" : active ? "#fff" : "var(--text)",
        border: "1px solid var(--border)",
      }}
    >
      {formatClock(ms)}
    </span>
  );
}

function ChessTable({ room, onAction, onLeave, onCopy, copied }: TableProps) {
  const state = room.chess!;
  const myColor = seatColor(room.seat);
  const opponentColor: "w" | "b" = myColor === "w" ? "b" : "w";
  const opponentSeat = room.seat === 0 ? 1 : 0;
  const me = room.seats[room.seat];
  const opponent = room.seats[opponentSeat];
  const myTurn = room.status === "playing" && state.turn === myColor;
  const result = state.result;
  const waiting = room.status === "waiting";
  const myRematch = !!state.rematch[room.seat];
  const showClock = room.status !== "waiting";

  // The server says how much time is left right now; between polls we tick the
  // side to move down ourselves so the clock visibly runs.
  const [now, setNow] = useState(() => Date.now());
  const anchor = useMemo(
    () => ({ at: Date.now(), clocks: state.clocks ?? { w: 0, b: 0 } }),
    // A fresh poll restarts the anchor from the server's authoritative numbers.
    [state.clocks, room.seq],
  );
  const clocks = useMemo(() => {
    const next = { ...anchor.clocks };
    if (room.status === "playing") {
      next[state.turn] = Math.max(0, next[state.turn] - Math.max(0, now - anchor.at));
    }
    return next;
  }, [anchor, now, room.status, state.turn]);

  useEffect(() => {
    if (!showClock || room.status !== "playing") return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [showClock, room.status]);

  const statusLine =
    room.status === "over"
      ? result?.winner === null
        ? "Game drawn"
        : result?.winner === myColor
          ? "You won"
          : "You lost"
      : waiting
        ? "Waiting for a friend"
        : myTurn
          ? "Your move"
          : `${opponent?.name ?? "Opponent"} is thinking…`;

  return (
    <div className="space-y-4">
      <RoomBar room={room} onAction={onAction} onLeave={onLeave} onCopy={onCopy} copied={copied} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="mx-auto w-full max-w-[600px]">
          <div className="flex items-center gap-3 rounded-xl border px-3 py-2" style={{ borderColor: "var(--border)" }}>
            <Avatar avatar={opponent?.avatar ?? "steel"} name={opponent?.name ?? "Waiting"} size={32} online={!!opponent?.online} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{opponent?.name ?? "Waiting for a friend"}</p>
              <p className="text-[11px] muted">
                {opponentColor === "w" ? "White" : "Black"} · {opponent ? (state.turn === opponentColor ? "to move" : "waiting") : "not joined yet"}
              </p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {!opponent && <span className="text-[11px] muted">seat open</span>}
              {showClock && (
                <ClockBadge ms={clocks[opponentColor]} active={room.status === "playing" && state.turn === opponentColor} />
              )}
            </div>
          </div>

          <div className="my-2.5">
            <ChessBoard
              fen={state.fen}
              orientation={myColor}
              interactive={myTurn}
              onMove={(from, to, promotion) => onAction({ type: "move", from, to, promotion })}
            />
          </div>

          <div className="flex items-center gap-3 rounded-xl border px-3 py-2" style={{ borderColor: "var(--border)" }}>
            <Avatar avatar={me?.avatar ?? "nova"} name={me?.name ?? "You"} size={32} online={!!me?.online} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{me?.name ?? "You"}</p>
              <p className="text-[11px] muted">
                {myColor === "w" ? "White" : "Black"} · {myTurn ? "to move" : "waiting"}
              </p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {showClock && <ClockBadge ms={clocks[myColor]} active={myTurn} />}
              <span className="rounded-lg px-2 py-1 text-[11px] font-semibold" style={{ background: "var(--surface-strong)", border: "1px solid var(--border)" }}>
                {statusLine}
              </span>
            </div>
          </div>
        </div>

        <aside className="space-y-3">
          {waiting && <InviteCard room={room} onCopy={onCopy} copied={copied} />}

          <div className="card card-pad">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold">Moves</h3>
              <span className="chip">{state.moves.length}</span>
            </div>
            <div className="mt-2 max-h-56 overflow-y-auto rounded-lg p-2 font-mono text-xs" style={{ background: "var(--surface)" }}>
              {state.moves.length === 0 && <p className="p-2 muted">No moves yet.</p>}
              {Array.from({ length: Math.ceil(state.moves.length / 2) }).map((_, i) => (
                <div key={i} className="grid grid-cols-[28px_1fr_1fr] gap-2 px-1 py-0.5">
                  <span className="muted">{i + 1}.</span>
                  <span>{state.moves[i * 2]?.san ?? ""}</span>
                  <span>{state.moves[i * 2 + 1]?.san ?? ""}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card card-pad space-y-2">
            {room.status === "over" ? (
              <button className="btn btn-primary w-full" onClick={() => onAction({ type: "rematch" })} disabled={myRematch}>
                <RotateCcw size={15} /> {myRematch ? "Waiting for opponent…" : "Rematch"}
              </button>
            ) : (
              <button className="btn btn-danger w-full" onClick={() => onAction({ type: "resign" })} disabled={room.status !== "playing"}>
                <Flag size={15} /> Resign
              </button>
            )}
            <button className="btn btn-outline w-full" onClick={onLeave}>
              <ArrowLeft size={15} /> Back to lobby
            </button>
          </div>

          <p className="px-1 text-[11px] leading-relaxed muted">
            Every move is validated on the server, so the board is identical for both players. Each side gets 10 minutes — run out and you lose on time. Refreshing the page keeps your seat.
          </p>
        </aside>
      </div>

      <Modal
        open={!!result}
        onClose={() => undefined}
        title={result?.winner === null ? "Draw" : result?.winner === myColor ? "Victory!" : "Defeat"}
      >
        <div className="text-center">
          <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-2xl" style={{ background: "var(--accent-soft)" }}>
            <Trophy size={28} style={{ color: result?.winner === myColor ? "var(--success)" : "var(--muted)" }} />
          </div>
          <p className="font-display text-lg font-bold">
            {result?.winner === null ? "The game is drawn" : result?.winner === myColor ? "You won the game" : `${opponent?.name ?? "Your opponent"} won`}
          </p>
          <p className="mt-1 text-sm muted capitalize">by {result?.reason}</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button className="btn btn-primary" onClick={() => onAction({ type: "rematch" })} disabled={myRematch}>
              <RotateCcw size={15} /> {myRematch ? "Waiting…" : "Rematch"}
            </button>
            <button className="btn btn-outline" onClick={onLeave}>Leave room</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function LudoTable({ room, onAction, onLeave, onCopy, copied }: TableProps) {
  const ludo = room.ludo;
  const [rolling, setRolling] = useState(false);
  const rollTimer = useRef<number | null>(null);

  // Keep the hook above the early return so the hook order never changes when
  // the host starts the match.
  const movable = useMemo(() => {
    if (!ludo) return [];
    const myTurnHere = ludo.turn === room.seat && ludo.phase !== "over";
    return myTurnHere && ludo.phase === "move" ? legalMoves(ludo) : [];
  }, [ludo, room.seat]);

  useEffect(() => () => { if (rollTimer.current) window.clearTimeout(rollTimer.current); }, []);

  if (!ludo) {
    const joined = room.seats.filter(Boolean).length;
    const isHost = room.seat === 0;
    return (
      <div className="space-y-4">
        <RoomBar room={room} onAction={onAction} onLeave={onLeave} onCopy={onCopy} copied={copied} />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card card-pad space-y-3">
            <div className="flex items-center gap-2">
              <Dices size={18} style={{ color: "var(--accent-2)" }} />
              <h3 className="font-display text-lg font-semibold">Waiting room</h3>
            </div>
            <p className="text-sm muted">
              {joined < 2 ? "Share the invite link — the match needs at least two players." : "Everyone's here. Start when you're ready."}
            </p>
            <SeatList room={room} />
            {isHost ? (
              <button className="btn btn-primary w-full !py-3" onClick={() => onAction({ type: "start" })} disabled={joined < 2}>
                <Play size={16} /> Start match ({joined}/{room.maxPlayers})
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs muted">
                <Spinner size={14} /> Waiting for the host to start…
              </div>
            )}
          </div>
          <div className="space-y-3">
            <InviteCard room={room} onCopy={onCopy} copied={copied} />
            <p className="px-1 text-[11px] leading-relaxed muted">
              You can start with fewer friends than seats — empty seats simply sit out. Colours are dealt in seat order.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const mySeat = room.seat;
  const isMyTurn = ludo.turn === mySeat && ludo.phase !== "over";
  const current = ludo.players[ludo.turn];
  const winner = ludo.winnerSeat != null ? ludo.players[ludo.winnerSeat] : null;

  const roll = () => {
    if (!isMyTurn || ludo.phase !== "roll") return;
    setRolling(true);
    onAction({ type: "roll" });
    rollTimer.current = window.setTimeout(() => setRolling(false), 700);
  };

  return (
    <div className="space-y-4">
      <RoomBar room={room} onAction={onAction} onLeave={onLeave} onCopy={onCopy} copied={copied} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="mx-auto w-full max-w-[560px]">
          <LudoBoard
            state={ludo}
            mySeat={mySeat}
            movable={movable}
            onToken={(token) => onAction({ type: "pick", token })}
          />
        </div>

        <aside className="space-y-3">
          <div className="card card-pad">
            <div className="flex items-center gap-3">
              <Dice value={ludo.dice} rolling={rolling} size={62} />
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-wide muted">Turn</p>
                <p className="truncate font-display font-semibold">{current?.name ?? "—"}</p>
                <p className="text-[11px] muted">
                  {rolling
                    ? "Rolling…"
                    : isMyTurn
                      ? ludo.phase === "roll"
                        ? "Roll the dice"
                        : "Pick a glowing token"
                      : "Waiting for your turn"}
                </p>
              </div>
            </div>
            <button className="btn btn-primary mt-3 w-full" onClick={roll} disabled={!isMyTurn || ludo.phase !== "roll"}>
              {rolling ? <RotateCcw size={15} className="animate-spin" /> : <Dices size={16} />} Roll
            </button>
            <p className="mt-2 text-[11px] leading-relaxed muted">
              Roll a 6 to bring a token out. Sixes, captures and tokens reaching home earn another roll.
            </p>
          </div>

          <div className="card card-pad">
            <h3 className="font-display font-semibold">Players</h3>
            <div className="mt-2 space-y-2">
              {ludo.players.map((player, seat) => (
                <div
                  key={player.id}
                  className="flex items-center gap-2.5 rounded-lg px-2 py-1.5"
                  style={ludo.turn === seat && ludo.phase !== "over" ? { background: "var(--surface)" } : undefined}
                >
                  <span className="h-3 w-3 rounded-full" style={{ background: LUDO_HEX[player.color] }} />
                  <Avatar avatar={room.seats[seat]?.avatar ?? "steel"} name={player.name} size={26} online={!!room.seats[seat]?.online} />
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {player.name}
                    {seat === mySeat && <span className="muted"> (you)</span>}
                  </span>
                  <span className="text-[11px] muted">{ludo.tokens[seat].filter((progress) => progress === 56).length}/4 home</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card card-pad">
            <h3 className="font-display font-semibold">Match log</h3>
            <div className="mt-2 max-h-40 space-y-1 overflow-y-auto text-[11px] muted">
              {ludo.log.slice(-8).map((line, index) => <p key={index}>{line}</p>)}
            </div>
          </div>

          <div className="card card-pad">
            <button className="btn btn-outline w-full" onClick={onLeave}>
              <ArrowLeft size={15} /> Back to lobby
            </button>
            <p className="mt-2 text-[11px] leading-relaxed muted">
              The server rolls the dice and enforces turn order, so nobody can skip a turn.
            </p>
          </div>
        </aside>
      </div>

      <Modal
        open={ludo.phase === "over"}
        onClose={() => undefined}
        title={winner?.id === `seat-${mySeat}` ? "You win! 🏆" : "Match over"}
      >
        <div className="text-center">
          <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-2xl" style={{ background: "var(--accent-soft)" }}>
            <Trophy size={28} style={{ color: winner?.id === `seat-${mySeat}` ? "var(--success)" : "var(--muted)" }} />
          </div>
          <p className="font-display text-lg font-bold">{winner?.name ?? "Nobody"} finished all four tokens</p>
          <p className="mt-1 text-sm muted">Thanks for playing — start another round whenever you like.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {mySeat === 0 ? (
              <button className="btn btn-primary" onClick={() => onAction({ type: "rematch" })}>
                <RotateCcw size={15} /> Rematch
              </button>
            ) : (
              <button className="btn btn-primary" disabled>
                <RotateCcw size={15} /> Host restarts
              </button>
            )}
            <button className="btn btn-outline" onClick={onLeave}>Leave room</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
