import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Crown,
  Dices,
  LogOut,
  RotateCcw,
  Send,
  ShieldCheck,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { Avatar, EmptyState, Modal, Segmented, Spinner } from "../components/ui";
import { ChessOnline } from "../components/ChessOnline";
import { LudoOnline } from "../components/LudoOnline";
import { SnakeArenaView } from "../components/SnakeArenaView";
import type { SnakeArena, SnakeDir } from "../../shared/snakeArena";
import { useAuth } from "../lib/auth";
import { useSocket } from "../lib/socket";
import { useToast } from "../lib/toast";
import { api } from "../lib/api";
import type { Friend, RoomChat, RoomState } from "../lib/types";

let mountedRooms = 0;

export default function RoomPage() {
  const { code = "" } = useParams();
  const upper = code.toUpperCase();
  const { user } = useAuth();
  const { send, subscribe, status } = useSocket();
  const toast = useToast();
  const navigate = useNavigate();

  const [room, setRoom] = useState<RoomState | null>(null);
  const [chat, setChat] = useState<RoomChat[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [botLevel, setBotLevel] = useState<"easy" | "medium" | "hard">("medium");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [arena, setArena] = useState<SnakeArena | null>(null);

  useEffect(() => {
    mountedRooms += 1;
    return () => {
      mountedRooms -= 1;
      window.setTimeout(() => {
        if (mountedRooms === 0) send({ t: "room:leave" });
      }, 400);
    };
  }, [send]);

  useEffect(() => {
    setRoom(null);
    setError(null);
    setArena(null);
    send({ t: "room:join", code: upper });
  }, [upper, send]);

  useEffect(() => {
    if (status === "open") send({ t: "room:join", code: upper });
  }, [status, upper, send]);

  useEffect(() => {
    return subscribe((msg) => {
      if (msg.t === "room" && msg.room?.code === upper) {
        setRoom(msg.room);
        setChat(msg.room.chat ?? []);
        if (msg.room.snake) setArena(msg.room.snake);
        setError(null);
      }
      if (msg.t === "arena" && msg.code === upper) {
        setArena(msg.arena);
      }
      if (msg.t === "chat" && msg.code === upper) {
        setChat((prev) => [...prev, msg.message].slice(-80));
      }
      if (msg.t === "finished" && msg.code === upper) {
        const winnerId = msg.result?.winnerId;
        toast.info(winnerId && winnerId === user?.id ? "You won the match!" : "Match finished.");
      }
      if (msg.t === "error") {
        if (!room) setError(msg.message);
        else toast.error(msg.message);
      }
    });
  }, [subscribe, upper, toast, user?.id, room]);

  const isHost = room?.hostId === user?.id;
  const game = room?.game ?? (upper ? "chess" : "chess");
  const myResult = room?.result?.ratings?.[user?.id ?? ""];
  const handleDir = useCallback(
    (dir: SnakeDir) => send({ t: "snake:dir", code: upper, dir }),
    [send, upper],
  );

  function copyInvite() {
    const link = `${window.location.origin}/app/room/${upper}`;
    navigator.clipboard.writeText(link).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
        toast.success("Invite link copied.");
      },
      () => toast.error("Could not copy the link."),
    );
  }

  function postChat(e: React.FormEvent) {
    e.preventDefault();
    const body = message.trim();
    if (!body) return;
    send({ t: "chat", code: upper, body });
    setMessage("");
  }

  const loadFriends = useCallback(async () => {
    try {
      const data = await api<{ friends: Friend[] }>("/api/friends");
      setFriends(data.friends);
    } catch {
      setFriends([]);
    }
  }, []);

  useEffect(() => {
    if (inviteOpen && friends === null) loadFriends();
  }, [inviteOpen, friends, loadFriends]);

  const seatList = useMemo(() => {
    if (!room) return [];
    return Array.from({ length: room.maxPlayers }).map((_, i) => room.seats.find((s) => s.seat === i) ?? null);
  }, [room]);

  if (error && !room) {
    return (
      <div className="mx-auto max-w-lg">
        <div className="card card-pad text-center">
          <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl" style={{ background: "var(--surface-hover)" }}>
            <Users size={24} className="muted" />
          </div>
          <h2 className="font-display text-lg font-bold">Can't open this room</h2>
          <p className="mt-1 text-sm muted">{error}</p>
          <div className="mt-4 flex justify-center gap-2">
            <Link to="/app/play/chess" className="btn btn-outline">Chess lobby</Link>
            <Link to="/app/play/ludo" className="btn btn-outline">Ludo lobby</Link>
          </div>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="grid place-items-center py-24">
        <div className="flex flex-col items-center gap-3 muted">
          <Spinner size={24} />
          <p className="text-sm">Joining room {upper}…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-ghost !text-xs" onClick={() => navigate(`/app/play/${room.game}`)}>
          <ArrowLeft size={14} /> Lobby
        </button>
        <span className="chip">
          {room.game === "chess" ? <Crown size={11} /> : room.game === "ludo" ? <Dices size={11} /> : <Activity size={11} />}
          <span className="capitalize">{room.game} room</span>
        </span>
        <button onClick={copyInvite} className="chip hover:opacity-80" title="Copy invite link">
          <span className="font-mono tracking-[0.2em]">{room.code}</span>
          {copied ? <Check size={11} /> : <Copy size={11} />}
        </button>
        <span className="chip" style={{ color: room.status === "playing" ? "var(--accent-2)" : "var(--warning)" }}>
          {room.status === "waiting" ? "Waiting for players" : room.status === "playing" ? "Live" : "Finished"}
        </span>
        {room.rated && <span className="chip" title="Ratings change for this match">Rated</span>}
        <button className="btn btn-ghost ml-auto !text-xs" onClick={() => { send({ t: "room:leave" }); navigate(`/app/play/${room.game}`); }}>
          <LogOut size={14} /> Leave
        </button>
      </div>

      {room.status === "waiting" ? (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <div className="card card-pad">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-bold">Invite players</h2>
                <p className="text-sm muted">Share this code or the link — the match starts when the host is ready.</p>
              </div>
              <div className="flex gap-2">
                <button className="btn btn-outline !text-xs" onClick={copyInvite}>
                  <Copy size={14} /> Copy link
                </button>
                <button className="btn btn-outline !text-xs" onClick={() => setInviteOpen(true)}>
                  <UserPlus size={14} /> Invite friend
                </button>
              </div>
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {seatList.map((seat, i) => (
                <div
                  key={i}
                  className="flex items-center gap-3 rounded-xl border px-3 py-3"
                  style={{ borderColor: seat ? "var(--accent-soft)" : "var(--border)", borderStyle: seat ? "solid" : "dashed", background: seat ? "var(--surface)" : "transparent" }}
                >
                  {seat ? (
                    <>
                      <Avatar avatar={seat.avatar} name={seat.name} size={38} online={seat.connected} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {seat.name}
                          {seat.userId === room.hostId && <Crown size={12} className="ml-1 inline" style={{ color: "var(--warning)" }} />}
                        </p>
                        <p className="text-[11px] muted">
                          {seat.isBot ? `Computer · ${seat.botLevel}` : `${seat.rating} elo`}
                          {seat.userId === user?.id ? " · you" : ""}
                        </p>
                      </div>
                      {seat.isBot && <Bot size={16} className="muted" />}
                    </>
                  ) : (
                    <>
                      <span className="grid h-[38px] w-[38px] place-items-center rounded-full border border-dashed" style={{ borderColor: "var(--border-strong)" }}>
                        <Users size={15} className="muted" />
                      </span>
                      <p className="text-sm muted">Open seat</p>
                    </>
                  )}
                </div>
              ))}
            </div>

            {isHost ? (
              <div className="mt-5 space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs muted">Fill empty seats with</span>
                  <Segmented
                    value={botLevel}
                    onChange={setBotLevel}
                    options={[
                      { value: "easy", label: "Easy bots" },
                      { value: "medium", label: "Medium" },
                      { value: "hard", label: "Hard" },
                    ]}
                  />
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button className="btn btn-primary flex-1" onClick={() => send({ t: "room:start", code: upper, botLevel })}>
                    <Trophy size={16} /> Start match
                  </button>
                  <button
                    className="btn btn-outline"
                    onClick={() => send({ t: "room:addBot", code: upper, level: botLevel })}
                    disabled={room.seats.length >= room.maxPlayers}
                  >
                    <Bot size={15} /> Add bot
                  </button>
                </div>
                <p className="text-[11px] muted">
                  Starting now adds {room.maxPlayers - room.seats.length > 0 ? `${room.maxPlayers - room.seats.length} computer opponent(s)` : "no bots"} to fill the board.
                </p>
              </div>
            ) : (
              <p className="mt-5 rounded-xl border px-3 py-2.5 text-sm muted" style={{ borderColor: "var(--border)" }}>
                Waiting for <span className="font-semibold">{room.seats.find((s) => s.userId === room.hostId)?.name ?? "the host"}</span> to start the match…
              </p>
            )}
          </div>

          <ChatPanel chat={chat} message={message} setMessage={setMessage} onSubmit={postChat} playerCount={room.seats.length} />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
          <div className="space-y-3">
            {room.result && (
              <div className="card card-pad animate-pop" style={{ borderColor: "var(--accent-soft)" }}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-xl" style={{ background: "var(--accent-soft)" }}>
                    <Trophy size={20} style={{ color: "var(--warning)" }} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-bold">
                      {room.result.winnerId === user?.id
                        ? "You won! 🏆"
                        : room.result.kind === "chess"
                          ? room.result.winnerId
                            ? "You lost this match"
                            : "Draw"
                          : `${room.result.winnerName ?? room.seats.find((s) => s.seat === room.result?.winnerSeat)?.name ?? "Someone"} won`}
                    </p>
                    <p className="text-xs muted">
                      {room.result.kind === "chess"
                        ? `by ${room.result.reason ?? "result"}`
                        : room.result.kind === "snake"
                          ? room.result.scores?.map((score) => `${score.name}: ${score.score}`).join(" · ")
                          : "all four tokens home"}
                      {myResult && myResult.after !== myResult.before && (
                        <span style={{ color: myResult.after > myResult.before ? "var(--success)" : "var(--danger)" }}>
                          {" "}· rating {myResult.before} → {myResult.after}
                        </span>
                      )}
                    </p>
                  </div>
                  <button className="btn btn-primary !text-xs" onClick={() => send({ t: "rematch", code: upper })}>
                    <RotateCcw size={14} /> Rematch ({room.rematchVotes.length}/{room.seats.filter((s) => !s.isBot).length})
                  </button>
                </div>
              </div>
            )}

            <div className="card card-pad">
              {room.game === "chess" ? (
                <ChessOnline room={room} send={send} />
              ) : room.game === "ludo" ? (
                <LudoOnline room={room} send={send} />
              ) : arena ? (
                <SnakeArenaView arena={arena} mySeat={room.youSeat} onDir={handleDir} />
              ) : (
                <EmptyState title="Preparing the arena…" hint="The server is spawning the snakes." icon={<Activity size={24} />} />
              )}
            </div>
          </div>

          <ChatPanel chat={chat} message={message} setMessage={setMessage} onSubmit={postChat} playerCount={room.seats.length} />
        </div>
      )}

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite a friend">
        {friends === null ? (
          <div className="py-6"><Spinner /></div>
        ) : friends.length === 0 ? (
          <EmptyState title="No friends to invite yet" hint="Add friends from the Friends page, then invite them here." icon={<Users size={22} />} />
        ) : (
          <div className="space-y-2">
            {friends.map((friend) => (
              <div key={friend.id} className="flex items-center gap-3">
                <Avatar avatar={friend.avatar} name={friend.username} size={34} online={friend.online} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{friend.username}</p>
                  <p className="text-[11px] muted">{friend.online ? "Online" : "Offline — they'll get a notification"}</p>
                </div>
                <button
                  className="btn btn-outline !text-xs"
                  onClick={() => {
                    send({ t: "invite", userId: friend.id, code: upper });
                    setInviteOpen(false);
                  }}
                >
                  Invite
                </button>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}

function ChatPanel({
  chat,
  message,
  setMessage,
  onSubmit,
  playerCount,
}: {
  chat: RoomChat[];
  message: string;
  setMessage: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  playerCount: number;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [chat.length]);

  return (
    <aside className="card flex h-[520px] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
        <h3 className="font-display text-sm font-semibold">Match chat</h3>
        <span className="chip"><Users size={10} /> {playerCount}</span>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {chat.length === 0 && <p className="mt-6 text-center text-xs muted">Say good luck — messages are filtered and rate limited.</p>}
        {chat.map((entry) => (
          <div key={entry.id} className="flex gap-2">
            <Avatar avatar={entry.avatar} name={entry.name} size={26} />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold">{entry.name}</p>
              <p className="break-words rounded-lg px-2.5 py-1.5 text-sm" style={{ background: "var(--surface)" }}>
                {entry.body}
              </p>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form onSubmit={onSubmit} className="border-t p-3" style={{ borderColor: "var(--border)" }}>
        <div className="flex gap-2">
          <input
            className="input !py-2 !text-sm"
            placeholder="Type a message…"
            value={message}
            maxLength={240}
            onChange={(e) => setMessage(e.target.value)}
          />
          <button type="submit" className="btn btn-primary !px-3" disabled={!message.trim()} aria-label="Send message">
            <Send size={15} />
          </button>
        </div>
        <p className="mt-1.5 flex items-center gap-1 text-[10px] muted">
          <ShieldCheck size={11} /> Chat is filtered. Report abuse from a player's profile.
        </p>
      </form>
    </aside>
  );
}
