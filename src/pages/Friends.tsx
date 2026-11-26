import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Check,
  Crown,
  Dices,
  Search,
  Swords,
  UserPlus,
  Users,
  X,
  Clock,
  Gamepad2,
} from "lucide-react";
import { api } from "../lib/api";
import { useToast } from "../lib/toast";
import { useSocket } from "../lib/socket";
import { Avatar, EmptyState, Loading, Modal, Spinner } from "../components/ui";
import { timeAgo } from "../lib/format";
import type { Friend, PlayerResult } from "../lib/types";

interface FriendsData {
  friends: Friend[];
  incoming: Friend[];
  outgoing: Friend[];
  online: string[];
  recent: { id: string; username: string; avatar: string; online: boolean; relation: { status: string; id: number | null } }[];
}

export default function Friends() {
  const toast = useToast();
  const navigate = useNavigate();
  const { send, subscribe } = useSocket();
  const [data, setData] = useState<FriendsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<PlayerResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [inviteFor, setInviteFor] = useState<Friend | null>(null);
  const pendingInvite = useRef<{ userId: string; name: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const friends = await api<FriendsData>("/api/friends");
      setData(friends);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load friends.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    return subscribe((message) => {
      if (message.t === "room" && pendingInvite.current) {
        const target = pendingInvite.current;
        pendingInvite.current = null;
        send({ t: "invite", userId: target.userId, code: message.room.code });
        navigate(`/app/room/${message.room.code}`);
      }
      if (message.t === "presence") load();
    });
  }, [subscribe, send, navigate, load]);

  useEffect(() => {
    if (term.trim().length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const found = await api<{ players: PlayerResult[] }>(`/api/players/search?q=${encodeURIComponent(term.trim())}`);
        setResults(found.players);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 320);
    return () => {
      window.clearTimeout(timer);
      setSearching(false);
    };
  }, [term]);

  async function sendRequest(userId: string) {
    try {
      const res = await api<{ status: string }>("/api/friends/request", { method: "POST", body: { userId } });
      toast.success(res.status === "friends" ? "You are now friends." : "Friend request sent.");
      setResults((prev) =>
        prev.map((p) => (p.id === userId ? { ...p, relation: { ...p.relation, status: res.status as any } } : p)),
      );
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send request.");
    }
  }

  async function respond(id: number, accept: boolean) {
    try {
      await api("/api/friends/respond", { method: "POST", body: { id, accept } });
      toast.success(accept ? "Friend request accepted." : "Request declined.");
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not respond.");
    }
  }

  async function removeFriend(friendshipId: number) {
    try {
      await api(`/api/friends/${friendshipId}`, { method: "DELETE" });
      toast.success("Friend removed.");
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove friend.");
    }
  }

  function invite(friend: Friend, game: "chess" | "ludo") {
    pendingInvite.current = { userId: friend.id, name: friend.username };
    send({
      t: "room:create",
      game,
      maxPlayers: game === "chess" ? 2 : 4,
      timeControl: game === "chess" ? 10 : undefined,
    });
    setInviteFor(null);
    toast.info(`Creating a ${game} room for ${friend.username}…`);
  }

  const onlineCount = useMemo(() => data?.friends.filter((f) => f.online).length ?? 0, [data]);

  if (loading || !data) return <Loading label="Loading your squad…" />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold">Friends & social</h2>
          <p className="mt-1 text-sm muted">
            {data.friends.length} friends · {onlineCount} online right now
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/app/play/chess" className="btn btn-outline !text-xs">
            <Swords size={14} /> Quick match
          </Link>
        </div>
      </div>

      <div className="card card-pad">
        <label className="label" htmlFor="search">
          Find players by username or Player ID
        </label>
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
          <input
            id="search"
            className="input !pl-9"
            placeholder="e.g. nova_player or PV-AB12CD"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
          {searching && <Spinner className="absolute right-3 top-1/2 -translate-y-1/2" size={15} />}
        </div>
        {results.length > 0 && (
          <div className="mt-3 divide-y" style={{ borderColor: "var(--border)" }}>
            {results.map((player) => (
              <div key={player.id} className="flex items-center gap-3 py-2.5">
                <Avatar avatar={player.avatar} name={player.username} size={36} online={player.online} />
                <div className="min-w-0 flex-1">
                  <Link to={`/app/profile/${player.id}`} className="truncate text-sm font-medium hover:underline">
                    {player.username}
                  </Link>
                  <p className="text-[11px] muted">
                    {player.id} · Lv {player.level} · {player.rating} elo
                  </p>
                </div>
                {player.relation.status === "friends" ? (
                  <span className="chip" style={{ color: "var(--success)" }}><Check size={11} /> Friends</span>
                ) : player.relation.status === "pending" ? (
                  player.relation.incoming ? (
                    <button className="btn btn-primary !py-1.5 !text-xs" onClick={() => player.relation.id && respond(player.relation.id, true)}>
                      Accept
                    </button>
                  ) : (
                    <span className="chip"><Clock size={11} /> Pending</span>
                  )
                ) : (
                  <button className="btn btn-outline !py-1.5 !text-xs" onClick={() => sendRequest(player.id)}>
                    <UserPlus size={13} /> Add
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {term.trim().length >= 2 && !searching && results.length === 0 && (
          <p className="mt-3 text-sm muted">No players matched “{term}”.</p>
        )}
      </div>

      {data.incoming.length > 0 && (
        <section className="card overflow-hidden">
          <div className="border-b px-5 py-3.5" style={{ borderColor: "var(--border)" }}>
            <h3 className="font-display font-semibold">Friend requests ({data.incoming.length})</h3>
          </div>
          {data.incoming.map((friend) => (
            <div key={friend.friendshipId} className="table-row flex items-center gap-3 px-4 py-3">
              <Avatar avatar={friend.avatar} name={friend.username} size={38} online={friend.online} />
              <div className="min-w-0 flex-1">
                <Link to={`/app/profile/${friend.id}`} className="text-sm font-medium hover:underline">
                  {friend.username}
                </Link>
                <p className="text-[11px] muted">Sent {timeAgo(friend.since)}</p>
              </div>
              <button className="btn btn-primary !px-3 !py-1.5 !text-xs" onClick={() => respond(friend.friendshipId, true)}>
                <Check size={13} /> Accept
              </button>
              <button className="btn btn-ghost !px-2 !py-1.5" onClick={() => respond(friend.friendshipId, false)} aria-label="Decline">
                <X size={15} />
              </button>
            </div>
          ))}
        </section>
      )}

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b px-5 py-3.5" style={{ borderColor: "var(--border)" }}>
          <h3 className="font-display font-semibold">Your friends</h3>
          <span className="chip"><Users size={11} /> {data.friends.length}</span>
        </div>
        {data.friends.length === 0 ? (
          <EmptyState title="No friends yet" hint="Search above to find players by username or Player ID." icon={<Users size={26} />} />
        ) : (
          <div className="grid gap-2 p-3 sm:grid-cols-2">
            {data.friends.map((friend) => (
              <div key={friend.friendshipId} className="flex items-center gap-3 rounded-xl border p-3" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <Avatar avatar={friend.avatar} name={friend.username} size={40} online={friend.online} />
                <div className="min-w-0 flex-1">
                  <Link to={`/app/profile/${friend.id}`} className="truncate text-sm font-semibold hover:underline">
                    {friend.username}
                  </Link>
                  <p className="text-[11px] muted">
                    {friend.online ? "Online" : `Seen ${timeAgo(friend.lastSeen)}`} · {friend.rating} elo
                  </p>
                </div>
                <button className="btn btn-outline !px-2.5 !py-1.5 !text-xs" onClick={() => setInviteFor(friend)} title="Invite to a game">
                  <Gamepad2 size={14} />
                </button>
                <button className="btn btn-ghost !px-1.5 !py-1.5" onClick={() => removeFriend(friend.friendshipId)} title="Remove friend">
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {data.outgoing.length > 0 && (
          <section className="card card-pad">
            <h3 className="font-display font-semibold">Sent requests</h3>
            <div className="mt-2 space-y-2">
              {data.outgoing.map((friend) => (
                <div key={friend.friendshipId} className="flex items-center gap-2.5">
                  <Avatar avatar={friend.avatar} name={friend.username} size={30} />
                  <span className="flex-1 text-sm">{friend.username}</span>
                  <span className="chip"><Clock size={10} /> Pending</span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="card card-pad">
          <h3 className="font-display font-semibold">Recent players</h3>
          {data.recent.length === 0 ? (
            <p className="mt-2 text-sm muted">Players you face in matches will appear here.</p>
          ) : (
            <div className="mt-2 space-y-2">
              {data.recent.map((player) => (
                <div key={player.id} className="flex items-center gap-2.5">
                  <Avatar avatar={player.avatar} name={player.username} size={30} online={player.online} />
                  <Link to={`/app/profile/${player.id}`} className="flex-1 truncate text-sm hover:underline">
                    {player.username}
                  </Link>
                  {player.relation.status === "friends" ? (
                    <span className="chip" style={{ color: "var(--success)" }}>Friends</span>
                  ) : player.relation.status === "pending" ? (
                    <span className="chip">Pending</span>
                  ) : (
                    <button className="btn btn-ghost !p-1.5" onClick={() => sendRequest(player.id)} title="Add friend">
                      <UserPlus size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <Modal open={!!inviteFor} onClose={() => setInviteFor(null)} title={`Invite ${inviteFor?.username ?? ""}`}>
        <p className="text-sm muted">Create a private room and send {inviteFor?.username} an instant invite.</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button className="card card-pad text-center transition hover:-translate-y-0.5" onClick={() => inviteFor && invite(inviteFor, "chess")}>
            <Crown size={22} className="mx-auto" style={{ color: "#a78bfa" }} />
            <p className="mt-2 text-sm font-semibold">Chess</p>
            <p className="text-[11px] muted">10 minute clock</p>
          </button>
          <button className="card card-pad text-center transition hover:-translate-y-0.5" onClick={() => inviteFor && invite(inviteFor, "ludo")}>
            <Dices size={22} className="mx-auto" style={{ color: "#fbbf24" }} />
            <p className="mt-2 text-sm font-semibold">Ludo</p>
            <p className="text-[11px] muted">Up to 4 players</p>
          </button>
        </div>
        <p className="mt-3 text-[11px] muted">Your friend will get a live invite notification if they're online.</p>
      </Modal>
    </div>
  );
}
