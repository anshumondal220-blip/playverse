// Online room API for the PLAYVERSE demo.
//
// Runs inside the Cloudflare Worker that also serves the static demo. Rooms live
// in D1 (one row per room, JSON payload) and every move is validated here with
// the same engines the browser uses, so neither player can cheat by editing the
// page. Clients poll for state; the games are turn based, so that is plenty.
import { Chess } from "chess.js";
import {
  applyMove,
  createLudoState,
  legalMoves,
  rollDice,
  startLudo,
  LUDO_COLORS,
  type LudoState,
} from "../shared/ludo";
import type { OnlineGame, RoomAction, RoomView } from "../shared/online";
import { currentUser, ensureAccountSchema, handleAccount, recordOnlineResult } from "./accounts";
import type { D1Database, WorkerEnv } from "./d1";

export type { WorkerEnv };

type RoomStatus = "waiting" | "playing" | "over";
type ChessColor = "w" | "b";
interface ChessResult {
  winner: ChessColor | null;
  reason: string;
}
interface StoredSeat {
  token: string;
  userId: string | null;
  name: string;
  avatar: string;
  seenAt: number;
}
interface StoredChess {
  fen: string;
  moves: { san: string; color: ChessColor }[];
  result: ChessResult | null;
  /** Remaining time per side in ms at `turnStartedAt`. */
  clocks: { w: number; b: number };
  /** When the side to move started their turn, or null while the clock is paused. */
  turnStartedAt: number | null;
  rematch: boolean[];
}
interface StoredRoom {
  code: string;
  game: OnlineGame;
  maxPlayers: number;
  status: RoomStatus;
  seq: number;
  createdAt: number;
  updatedAt: number;
  seats: (StoredSeat | null)[];
  chess: StoredChess | null;
  ludo: LudoState | null;
  resultRecorded?: boolean;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Online chess gives each side ten minutes; run out and the game ends. */
const CHESS_CLOCK_MS = 10 * 60 * 1000;
const PRESENCE_MS = 12_000;
const TOUCH_MS = 8_000;
const ROOM_TTL_MS = 12 * 60 * 60 * 1000;

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

let schemaReady: Promise<unknown> | null = null;
function ensureSchema(db: D1Database): Promise<unknown> {
  if (!schemaReady) {
    schemaReady = db
      .prepare(
        "CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, game TEXT NOT NULL, data TEXT NOT NULL, seq INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
      )
      .run()
      .catch((err) => {
        schemaReady = null;
        throw err;
      });
  }
  return schemaReady;
}

async function readJson<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new ApiError(400, "Invalid request body.");
  }
}

function cleanName(value: unknown): string {
  const name = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 18);
  return name || "Player";
}

function cleanAvatar(value: unknown): string {
  const avatar = String(value ?? "");
  return /^[a-z][a-z0-9]{0,19}$/.test(avatar) ? avatar : "nova";
}

function randomCode(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  let code = "";
  for (const byte of bytes) code += ALPHABET[byte % ALPHABET.length];
  return code;
}

async function loadRoom(db: D1Database, code: string): Promise<StoredRoom | null> {
  const row = await db.prepare("SELECT data FROM rooms WHERE code = ?").bind(code).first<{ data: string }>();
  if (!row) return null;
  try {
    const room = JSON.parse(row.data) as StoredRoom;
    normalizeClocks(room);
    return room;
  } catch {
    return null;
  }
}

/** Rooms created before the clock existed get one the next time they are read. */
function normalizeClocks(room: StoredRoom): void {
  const chessState = room.chess;
  if (!chessState || chessState.clocks) return;
  chessState.clocks = { w: CHESS_CLOCK_MS, b: CHESS_CLOCK_MS };
  chessState.turnStartedAt = room.status === "playing" ? Date.now() : null;
}

async function saveRoom(db: D1Database, room: StoredRoom, expectedSeq: number): Promise<boolean> {
  const result = await db
    .prepare("UPDATE rooms SET data = ?, seq = ?, updated_at = ? WHERE code = ? AND seq = ?")
    .bind(JSON.stringify(room), room.seq, room.updatedAt, room.code, expectedSeq)
    .run();
  return (result.meta?.changes ?? 0) === 1;
}

/** Read → apply → compare-and-swap. Retries when another player wrote first. */
async function mutateRoom<T>(
  db: D1Database,
  code: string,
  apply: (room: StoredRoom) => T,
): Promise<{ room: StoredRoom; value: T }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const room = await loadRoom(db, code);
    if (!room) throw new ApiError(404, "That room no longer exists.");
    const before = room.seq;
    const value = apply(room);
    room.updatedAt = Date.now();
    if (await saveRoom(db, room, before)) return { room, value };
  }
  throw new ApiError(409, "Both players acted at once — try that again.");
}

function seatIndex(room: StoredRoom, token: string): number {
  return room.seats.findIndex((seat) => !!seat && seat.token === token);
}

function chessColor(seat: number): ChessColor {
  return seat === 0 ? "w" : "b";
}

function newChessState(running: boolean): StoredChess {
  return {
    fen: new Chess().fen(),
    moves: [],
    result: null,
    clocks: { w: CHESS_CLOCK_MS, b: CHESS_CLOCK_MS },
    turnStartedAt: running ? Date.now() : null,
    rematch: [false, false],
  };
}

/** Has the side to move already burned through their remaining time? */
function clockExpired(room: StoredRoom, now = Date.now()): boolean {
  const chessState = room.chess;
  if (!chessState || room.status !== "playing" || chessState.turnStartedAt == null) return false;
  const side = new Chess(chessState.fen).turn();
  const elapsed = Math.max(0, now - chessState.turnStartedAt);
  return chessState.clocks[side] - elapsed <= 0;
}

/** Turn a finished clock into a result. Returns true when the game just ended on time. */
function expireClock(room: StoredRoom, now = Date.now()): boolean {
  const chessState = room.chess;
  if (!chessState || room.status !== "playing" || chessState.turnStartedAt == null) return false;
  const side = new Chess(chessState.fen).turn();
  const elapsed = Math.max(0, now - chessState.turnStartedAt);
  const remaining = chessState.clocks[side] - elapsed;
  if (remaining > 0) return false;
  chessState.clocks[side] = 0;
  chessState.turnStartedAt = null;
  chessState.result = { winner: side === "w" ? "b" : "w", reason: "timeout" };
  room.status = "over";
  return true;
}

function chessResult(chess: Chess): ChessResult | null {
  if (!chess.isGameOver()) return null;
  if (chess.isCheckmate()) return { winner: chess.turn() === "w" ? "b" : "w", reason: "checkmate" };
  if (chess.isStalemate()) return { winner: null, reason: "stalemate" };
  if (chess.isInsufficientMaterial()) return { winner: null, reason: "insufficient material" };
  if (chess.isThreefoldRepetition()) return { winner: null, reason: "threefold repetition" };
  if (chess.isDraw()) return { winner: null, reason: "fifty-move rule" };
  return { winner: null, reason: "game over" };
}

function chessView(chessState: StoredChess, status: RoomStatus, now: number): ChessShape {
  const turn = new Chess(chessState.fen).turn();
  const clocks = { ...chessState.clocks };
  if (status === "playing" && chessState.turnStartedAt != null) {
    clocks[turn] = Math.max(0, clocks[turn] - Math.max(0, now - chessState.turnStartedAt));
  }
  return {
    fen: chessState.fen,
    moves: chessState.moves,
    turn,
    result: chessState.result,
    clocks,
    turnStartedAt: status === "playing" ? chessState.turnStartedAt : null,
    rematch: chessState.rematch,
  };
}

type ChessShape = NonNullable<RoomView["chess"]>;

function joinedSeats(room: StoredRoom): number[] {
  return room.seats.map((seat, index) => (seat ? index : -1)).filter((index) => index >= 0);
}

function ludoPlayers(room: StoredRoom) {
  return joinedSeats(room).map((seat) => ({
    id: `seat-${seat}`,
    name: room.seats[seat]!.name,
    color: LUDO_COLORS[seat],
    isBot: false,
  }));
}

function applyAction(room: StoredRoom, seat: number, action: RoomAction): void {
  const now = Date.now();
  room.seq += 1;
  room.updatedAt = now;

  if (room.game === "chess") {
    const chessState = room.chess;
    if (!chessState) throw new ApiError(409, "This room has no chess game.");

    // A player who ran out of time cannot move or resign out of it.
    if (action.type !== "rematch" && expireClock(room, now)) return;

    if (action.type === "move") {
      if (room.status !== "playing") throw new ApiError(409, "This game is not running.");
      const chess = new Chess(chessState.fen);
      if (chess.turn() !== chessColor(seat)) throw new ApiError(409, "It is not your turn.");
      const mover = chess.turn();
      const spent = chessState.turnStartedAt == null ? 0 : Math.max(0, now - chessState.turnStartedAt);
      chessState.clocks[mover] = Math.max(0, chessState.clocks[mover] - spent);
      let move;
      try {
        move = chess.move({ from: action.from, to: action.to, promotion: (action.promotion as "q" | "r" | "b" | "n") ?? "q" });
      } catch {
        throw new ApiError(400, "That move is not legal.");
      }
      chessState.fen = chess.fen();
      chessState.moves = [...chessState.moves, { san: move.san, color: move.color }];
      chessState.result = chessResult(chess);
      if (chessState.result) room.status = "over";
      chessState.turnStartedAt = room.status === "playing" ? now : null;
      return;
    }

    if (action.type === "resign") {
      if (room.status !== "playing") throw new ApiError(409, "This game is not running.");
      room.status = "over";
      chessState.turnStartedAt = null;
      chessState.result = { winner: chessColor(seat) === "w" ? "b" : "w", reason: "resignation" };
      return;
    }

    if (action.type === "rematch") {
      if (room.status !== "over") throw new ApiError(409, "This game is still running.");
      chessState.rematch[seat] = true;
      const waiting = joinedSeats(room).every((index) => chessState.rematch[index]);
      if (waiting) {
        room.chess = newChessState(true);
        room.status = "playing";
      }
      return;
    }

    throw new ApiError(400, "Unknown action.");
  }

  // Ludo
  if (action.type === "start") {
    if (seat !== 0) throw new ApiError(403, "Only the host can start the match.");
    if (room.status !== "waiting") throw new ApiError(409, "This match already started.");
    const players = ludoPlayers(room);
    if (players.length < 2) throw new ApiError(409, "Wait for at least one friend to join.");
    room.ludo = startLudo(createLudoState(players));
    room.status = "playing";
    return;
  }

  if (action.type === "rematch") {
    if (seat !== 0) throw new ApiError(403, "Only the host can restart the match.");
    if (room.status !== "over" || !room.ludo) throw new ApiError(409, "This match is still running.");
    room.ludo = startLudo(createLudoState(room.ludo.players));
    room.status = "playing";
    return;
  }

  const ludo = room.ludo;
  if (!ludo) throw new ApiError(409, "The host has not started the match yet.");
  if (room.status !== "playing") throw new ApiError(409, "This match is over.");
  if (ludo.turn !== seat) throw new ApiError(409, "It is not your turn.");

  if (action.type === "roll") {
    if (ludo.phase !== "roll") throw new ApiError(409, "You already rolled.");
    room.ludo = rollDice(ludo);
    return;
  }

  if (action.type === "pick") {
    if (ludo.phase !== "move") throw new ApiError(409, "Roll the dice first.");
    if (!legalMoves(ludo).includes(action.token)) throw new ApiError(400, "That token cannot move.");
    const next = applyMove(ludo, action.token);
    room.ludo = next;
    if (next.phase === "over") room.status = "over";
    return;
  }

  throw new ApiError(400, "Unknown action.");
}

function view(room: StoredRoom, seat: number): RoomView {
  const now = Date.now();
  return {
    code: room.code,
    game: room.game,
    status: room.status,
    maxPlayers: room.maxPlayers,
    seat,
    seats: room.seats.map((entry, index) =>
      entry
        ? {
            seat: index,
            name: entry.name,
            avatar: entry.avatar,
            online: now - entry.seenAt < PRESENCE_MS,
            isHost: index === 0,
          }
        : null,
    ),
    chess: room.chess ? chessView(room.chess, room.status, now) : null,
    ludo: room.ludo,
    seq: room.seq,
    serverNow: now,
  };
}

async function createRoom(db: D1Database, request: Request): Promise<Response> {
  const body = await readJson<{ game?: string; name?: string; avatar?: string; maxPlayers?: number }>(request);
  const game = body.game === "ludo" ? "ludo" : body.game === "chess" ? "chess" : null;
  if (!game) throw new ApiError(400, "Pick chess or ludo.");

  let code = randomCode();
  for (let attempt = 0; attempt < 6; attempt++) {
    const taken = await db.prepare("SELECT code FROM rooms WHERE code = ?").bind(code).first();
    if (!taken) break;
    code = randomCode();
  }

  const now = Date.now();
  const account = await currentUser(db, request);
  const host: StoredSeat = {
    token: crypto.randomUUID(),
    userId: account?.id ?? null,
    name: account?.username ?? cleanName(body.name),
    avatar: account?.avatar ?? cleanAvatar(body.avatar),
    seenAt: now,
  };

  const maxPlayers = game === "chess" ? 2 : Math.min(4, Math.max(2, Number(body.maxPlayers) || 4));
  const room: StoredRoom = {
    code,
    game,
    maxPlayers,
    status: "waiting",
    seq: 1,
    createdAt: now,
    updatedAt: now,
    seats: game === "chess" ? [host, null] : [host, ...Array(maxPlayers - 1).fill(null)],
    chess: game === "chess" ? newChessState(false) : null,
    ludo: null,
  };

  await db
    .prepare("INSERT INTO rooms (code, game, data, seq, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(code, game, JSON.stringify(room), room.seq, now, now)
    .run();

  // Housekeeping: drop abandoned rooms so the demo never piles up rows.
  await db.prepare("DELETE FROM rooms WHERE updated_at < ?").bind(now - ROOM_TTL_MS).run();

  return json({ token: host.token, room: view(room, 0) });
}

async function joinRoom(db: D1Database, request: Request): Promise<Response> {
  const body = await readJson<{ code?: string; name?: string; avatar?: string; token?: string }>(request);
  const code = String(body.code ?? "").trim().toUpperCase().slice(0, 8);
  if (!code) throw new ApiError(400, "Enter the room code your friend shared.");

  const account = await currentUser(db, request);
  const fallbackName = cleanName(body.name);
  const fallbackAvatar = cleanAvatar(body.avatar);
  const { room, value } = await mutateRoom(db, code, (next) => {
    const existing = body.token ? seatIndex(next, body.token) : -1;
    if (existing >= 0) {
      const seat = next.seats[existing]!;
      seat.userId = account?.id ?? seat.userId;
      seat.name = account?.username ?? cleanName(body.name ?? seat.name);
      seat.avatar = account?.avatar ?? cleanAvatar(body.avatar ?? seat.avatar);
      seat.seenAt = Date.now();
      return { token: seat.token, seat: existing };
    }
    if (next.status !== "waiting") throw new ApiError(409, "That match has already started.");
    const free = next.seats.findIndex((entry) => entry === null);
    if (free < 0) throw new ApiError(409, "That room is full.");
    next.seats[free] = {
      token: crypto.randomUUID(),
      userId: account?.id ?? null,
      name: account?.username ?? fallbackName,
      avatar: account?.avatar ?? fallbackAvatar,
      seenAt: Date.now(),
    };
    if (next.game === "chess" && next.seats.every(Boolean)) {
      next.status = "playing";
      if (next.chess) next.chess.turnStartedAt = Date.now();
    }
    return { token: next.seats[free]!.token, seat: free };
  });
  return json({ token: value.token, room: view(room, value.seat) });
}

async function readRoom(db: D1Database, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const code = String(url.searchParams.get("code") ?? "").trim().toUpperCase();
  const token = request.headers.get("x-room-token") ?? url.searchParams.get("token") ?? "";
  if (!code) throw new ApiError(400, "Missing room code.");

  const room = await loadRoom(db, code);
  if (!room) throw new ApiError(404, "That room no longer exists.");
  const seat = seatIndex(room, token);
  if (seat < 0) throw new ApiError(401, "You are not seated in that room.");

  const entry = room.seats[seat]!;
  const now = Date.now();
  const touch = now - entry.seenAt > TOUCH_MS;
  // Polling is how a flag falls: whoever reads a room first settles the clock.
  const timeout = clockExpired(room, now);
  if (touch || timeout) {
    try {
      const { room: fresh, value } = await mutateRoom(db, code, (next) => {
        const mine = seatIndex(next, token);
        if (mine >= 0 && touch) next.seats[mine]!.seenAt = Date.now();
        return expireClock(next);
      });
      if (value) await finalizeRoom(db, code);
      return json(view(fresh, seat));
    } catch {
      // Presence and flag updates are best effort — fall through to the plain read.
    }
  }
  return json(view(room, seat));
}

async function actOnRoom(db: D1Database, request: Request): Promise<Response> {
  const token = request.headers.get("x-room-token") ?? "";
  const body = await readJson<{ code?: string; action?: RoomAction }>(request);
  const code = String(body.code ?? "").trim().toUpperCase();
  const action = body.action;
  if (!code || !action || typeof action.type !== "string") throw new ApiError(400, "Missing action.");

  const { room, value } = await mutateRoom(db, code, (next) => {
    const seat = seatIndex(next, token);
    if (seat < 0) throw new ApiError(401, "You are not seated in that room.");
    next.seats[seat]!.seenAt = Date.now();
    applyAction(next, seat, action);
    return seat;
  });
  await finalizeRoom(db, room.code);
  return json(view(room, value));
}

function resultRows(room: StoredRoom) {
  const rows: { userId: string; outcome: "win" | "loss" | "draw"; opponent: string; game: "chess" | "ludo" }[] = [];
  if (room.game === "chess" && room.chess?.result) {
    const winner = room.chess.result.winner;
    room.seats.forEach((seat, seatNumber) => {
      if (!seat?.userId) return;
      const color = seatNumber === 0 ? "w" : "b";
      rows.push({
        userId: seat.userId,
        outcome: winner === null ? "draw" : winner === color ? "win" : "loss",
        opponent: room.seats[1 - seatNumber]?.name ?? "Opponent",
        game: "chess",
      });
    });
  } else if (room.game === "ludo" && room.ludo?.winnerSeat != null) {
    const winnerSeat = room.ludo.winnerSeat;
    room.seats.forEach((seat, seatNumber) => {
      if (!seat?.userId) return;
      rows.push({
        userId: seat.userId,
        outcome: winnerSeat === seatNumber ? "win" : "loss",
        opponent: room.ludo?.players[winnerSeat]?.name ?? "Opponent",
        game: "ludo",
      });
    });
  }
  return rows;
}

/** Record a finished online match for each signed-in seat exactly once. */
async function finalizeRoom(db: D1Database, code: string): Promise<void> {
  const room = await loadRoom(db, code);
  if (!room || room.status !== "over" || room.resultRecorded) return;
  const rows = resultRows(room);
  try {
    await mutateRoom(db, code, (next) => {
      next.resultRecorded = true;
    });
  } catch {
    return;
  }
  if (rows.length) await recordOnlineResult(db, rows);
}

export async function handleApi(request: Request, env: WorkerEnv): Promise<Response> {
  try {
    if (!env.DB) return json({ error: "Online play is not configured on this deployment." }, 503);

    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/auth/") || pathname === "/api/me" || pathname.startsWith("/api/me/")) {
      return await handleAccount(request, env);
    }

    await ensureSchema(env.DB);
    await ensureAccountSchema(env.DB);
    const route = pathname.replace(/^\/api\/online\/?/, "");

    if (route === "create" && request.method === "POST") return await createRoom(env.DB, request);
    if (route === "join" && request.method === "POST") return await joinRoom(env.DB, request);
    if (route === "room" && request.method === "GET") return await readRoom(env.DB, request);
    if (route === "action" && request.method === "POST") return await actOnRoom(env.DB, request);

    return json({ error: "Not found." }, 404);
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status);
    console.error("online api failure", error);
    return json({ error: "Something went wrong in the game server." }, 500);
  }
}
