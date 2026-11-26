import { Chess } from "chess.js";
import {
  applyMove,
  chooseBotToken,
  createLudoState,
  legalMoves,
  ludoSeating,
  rollDice,
  startLudo,
} from "../shared/ludo";
import { chooseChessMove } from "../shared/chessAI";
import {
  chooseSnakeBotDir,
  createSnakeArena,
  eliminateSnake,
  setSnakeDir,
  stepSnakeArena,
  type SnakeArena,
  type SnakeDir,
} from "../shared/snakeArena";
import { cleanChat } from "../shared/constants";
import { q, getStats } from "./db";
import { recordMatch } from "./stats";

export type GameKind = "chess" | "ludo" | "snake";

interface Seat {
  userId?: string;
  name: string;
  avatar: string;
  seat: number;
  isBot: boolean;
  connected: boolean;
  level?: number;
  rating?: number;
  botLevel?: "easy" | "medium" | "hard";
}

interface ChatMsg {
  id: string;
  userId: string;
  name: string;
  avatar: string;
  body: string;
  at: number;
}

interface ChessMeta {
  history: { san: string; from: string; to: string; color: "w" | "b" }[];
  clocks: { w: number; b: number };
  timeControl: number | null; // minutes per player, 0 = no clock
  lastTick: number;
  lastMove: { from: string; to: string } | null;
}

export interface Room {
  code: string;
  game: GameKind;
  hostId: string;
  maxPlayers: number;
  seats: Seat[];
  status: "waiting" | "playing" | "finished";
  rated: boolean;
  createdAt: number;
  startedAt: number;
  chat: ChatMsg[];
  chess?: Chess;
  chessMeta?: ChessMeta;
  ludo?: ReturnType<typeof createLudoState>;
  snake?: SnakeArena;
  result?: any;
  rematchVotes: Set<string>;
  sockets: Set<any>;
  matchId?: string;
  finishedAt?: number;
  botTimer?: any;
}

const rooms = new Map<string, Room>();
const conns = new Map<string, Set<any>>();
const queues = new Map<GameKind, { userId: string; at: number }[]>();
const lastChatAt = new Map<string, number>();

const BOT_NAMES = ["Nova Bot", "Pixel Bot", "Byte Bot", "Echo Bot", "Vega Bot"];
const BOT_AVATARS = ["royal", "frost", "mint", "solar", "rose"];

function code6(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let i = 0; i < 40; i++) {
    let code = "";
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    for (const b of bytes) code += alphabet[b % alphabet.length];
    if (!rooms.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function seatRating(userId: string, game: GameKind): number {
  return getStats(userId)[game]?.rating ?? 1000;
}

export function isOnline(userId: string): boolean {
  return (conns.get(userId)?.size ?? 0) > 0;
}

export function onlineIds(): string[] {
  return [...conns.keys()].filter((id) => (conns.get(id)?.size ?? 0) > 0);
}

export function onlineCount(): number {
  return onlineIds().length;
}

function send(ws: any, payload: unknown) {
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    /* socket already closed */
  }
}

function broadcast(room: Room, payload: unknown) {
  for (const ws of room.sockets) send(ws, payload);
}

function presenceBroadcast() {
  const ids = onlineIds();
  for (const set of conns.values()) {
    for (const ws of set) send(ws, { t: "presence", online: ids });
  }
}

export function publicRoom(room: Room, viewerId: string) {
  const youSeat = room.seats.find((s) => s.userId === viewerId)?.seat ?? null;
  const chess = room.chess;
  return {
    code: room.code,
    game: room.game,
    hostId: room.hostId,
    maxPlayers: room.maxPlayers,
    status: room.status,
    rated: room.rated,
    createdAt: room.createdAt,
    startedAt: room.startedAt,
    youSeat,
    seats: room.seats.map((s) => ({
      userId: s.userId ?? null,
      name: s.name,
      avatar: s.avatar,
      seat: s.seat,
      isBot: s.isBot,
      connected: s.isBot ? true : isOnline(s.userId!),
      level: s.level ?? 1,
      rating: s.rating ?? 1000,
      botLevel: s.botLevel,
    })),
    chat: room.chat.slice(-40),
    chess: chess
      ? {
          fen: chess.fen(),
          turn: chess.turn(),
          history: room.chessMeta?.history ?? [],
          clocks: room.chessMeta?.clocks ?? null,
          timeControl: room.chessMeta?.timeControl ?? null,
          lastMove: room.chessMeta?.lastMove ?? null,
          inCheck: chess.inCheck(),
          gameOver: chess.isGameOver(),
        }
      : null,
    ludo: room.ludo ?? null,
    snake: room.snake ?? null,
    result: room.result ?? null,
    rematchVotes: [...room.rematchVotes],
  };
}

function pushRoom(room: Room) {
  for (const ws of room.sockets) {
    send(ws, { t: "room", room: publicRoom(room, ws.data?.userId ?? "") });
  }
}

function pushChat(room: Room, message: ChatMsg) {
  room.chat.push(message);
  if (room.chat.length > 200) room.chat.shift();
  broadcast(room, { t: "chat", code: room.code, message });
}

function addSeat(room: Room, user: { id: string; username: string; avatar: string; level: number }) {
  const seat: Seat = {
    userId: user.id,
    name: user.username,
    avatar: user.avatar,
    seat: room.seats.length,
    isBot: false,
    connected: true,
    level: user.level,
    rating: seatRating(user.id, room.game),
  };
  room.seats.push(seat);
  return seat;
}

function addBotSeat(room: Room, level: "easy" | "medium" | "hard" = "medium") {
  const index = room.seats.filter((s) => s.isBot).length;
  room.seats.push({
    name: BOT_NAMES[index % BOT_NAMES.length],
    avatar: BOT_AVATARS[index % BOT_AVATARS.length],
    seat: room.seats.length,
    isBot: true,
    connected: true,
    level: 1,
    rating: level === "hard" ? 1600 : level === "medium" ? 1250 : 950,
    botLevel: level,
  });
}

export function createRoom(
  user: { id: string; username: string; avatar: string; level: number },
  game: GameKind,
  opts: { maxPlayers?: number; timeControl?: number | null; rated?: boolean } = {},
): Room {
  const code = code6();
  // Chess is a 1v1 duel; Ludo and the Snake arena are always played by 4.
  const maxPlayers = game === "chess" ? 2 : 4;
  const minutes = opts.timeControl === 0 ? 0 : opts.timeControl ?? 10;
  const room: Room = {
    code,
    game,
    hostId: user.id,
    maxPlayers,
    seats: [],
    status: "waiting",
    rated: opts.rated ?? true,
    createdAt: Date.now(),
    startedAt: 0,
    chat: [],
    rematchVotes: new Set(),
    sockets: new Set(),
    chessMeta:
      game === "chess"
        ? {
            history: [],
            clocks: { w: minutes * 60_000, b: minutes * 60_000 },
            timeControl: minutes || null,
            lastTick: 0,
            lastMove: null,
          }
        : undefined,
  };
  addSeat(room, user);
  rooms.set(code, room);
  return room;
}

function findRoomOf(ws: any): Room | null {
  const code = ws.data?.roomCode;
  return code ? rooms.get(code) ?? null : null;
}

function leaveRoom(ws: any, code?: string) {
  const room = code ? rooms.get(code) : findRoomOf(ws);
  if (!room) return;
  room.sockets.delete(ws);
  if (ws.data?.roomCode === room.code) ws.data.roomCode = null;

  const userId = ws.data?.userId;
  const seat = room.seats.find((s) => s.userId === userId);
  if (seat && room.status === "waiting") {
    room.seats = room.seats.filter((s) => s !== seat);
    room.seats.forEach((s, i) => (s.seat = i));
    if (room.hostId === userId && room.seats.length) {
      const nextHuman = room.seats.find((s) => !s.isBot);
      if (nextHuman?.userId) room.hostId = nextHuman.userId;
    }
    if (!room.seats.some((s) => !s.isBot)) {
      rooms.delete(room.code);
      return;
    }
    pushRoom(room);
  } else if (seat) {
    pushRoom(room);
  }
}

// ---------------- start ----------------

function startRoom(room: Room, botLevel: "easy" | "medium" | "hard" = "medium") {
  if (room.status !== "waiting") return;
  const targetPlayers = room.game === "chess" ? 2 : 4;
  room.maxPlayers = targetPlayers;
  while (room.seats.length < targetPlayers) addBotSeat(room, botLevel);
  room.seats.forEach((s, i) => {
    s.seat = i;
    if (!s.rating) s.rating = s.isBot ? 1200 : seatRating(s.userId!, room.game);
  });
  const humans = room.seats.filter((s) => !s.isBot).length;
  if (humans < 2 || room.game === "snake") room.rated = false;

  if (room.game === "chess") {
    room.chess = new Chess();
    if (room.chessMeta) {
      const minutes = room.chessMeta.timeControl;
      room.chessMeta.clocks = { w: minutes ? minutes * 60_000 : 0, b: minutes ? minutes * 60_000 : 0 };
      room.chessMeta.lastTick = Date.now();
      room.chessMeta.history = [];
      room.chessMeta.lastMove = null;
    }
  } else if (room.game === "ludo") {
    const colors = ludoSeating(room.maxPlayers as 2 | 3 | 4);
    const players = room.seats.map((s, i) => ({
      id: s.userId ?? `bot-${room.code}-${i}`,
      name: s.name,
      color: colors[i],
      isBot: s.isBot,
      difficulty: s.botLevel,
    }));
    room.ludo = startLudo(createLudoState(players));
  } else {
    room.snake = createSnakeArena(
      room.seats.map((s, i) => ({
        seat: i,
        id: s.userId ?? `bot-${room.code}-${i}`,
        name: s.name,
        isBot: s.isBot,
      })),
    );
  }
  room.status = "playing";
  room.startedAt = Date.now();
  room.result = undefined;
  room.matchId = undefined;
  room.rematchVotes.clear();
  pushRoom(room);
  maybeChessBot(room);
  scheduleBot(room);
}

function scheduleBot(room: Room) {
  clearTimeout(room.botTimer);
  if (room.game !== "ludo" || !room.ludo || room.status !== "playing") return;
  const current = room.seats[room.ludo.turn];
  if (!current?.isBot) return;
  room.botTimer = setTimeout(() => {
    if (room.status !== "playing" || !room.ludo) return;
    if (room.ludo.phase === "roll") {
      room.ludo = rollDice(room.ludo);
      pushRoom(room);
      if (room.ludo.phase === "over") return finalizeLudo(room);
      scheduleBot(room);
    } else if (room.ludo.phase === "move") {
      const token = chooseBotToken(room.ludo);
      if (token >= 0) room.ludo = applyMove(room.ludo, token);
      pushRoom(room);
      if (room.ludo.phase === "over") return finalizeLudo(room);
      scheduleBot(room);
    }
  }, 800);
}

// ---------------- chess ----------------

function accrueChessClock(room: Room) {
  if (!room.chess || !room.chessMeta?.timeControl) return;
  const now = Date.now();
  const elapsed = now - (room.chessMeta.lastTick || now);
  if (elapsed <= 0) return;
  room.chessMeta.clocks[room.chess.turn()] -= elapsed;
  room.chessMeta.lastTick = now;
}

function doChessMove(
  room: Room,
  userId: string | null,
  move: { from: string; to: string; promotion?: string },
): { ok: boolean; error?: string } {
  if (!room.chess || room.status !== "playing") return { ok: false, error: "Match is not running." };

  if (userId !== null) {
    const seat = room.seats.find((s) => s.userId === userId);
    if (!seat) return { ok: false, error: "You are not in this match." };
    accrueChessClock(room);
    const turn = room.chess.turn();
    if (room.chessMeta?.timeControl && room.chessMeta.clocks[turn] <= 0) {
      finalizeChess(room, "timeout", turn === "w" ? "b" : "w");
      return { ok: false, error: "Your clock ran out." };
    }
    if ((seat.seat === 0 ? "w" : "b") !== turn) return { ok: false, error: "It is not your turn." };
  }

  try {
    const result = room.chess.move({
      from: move.from,
      to: move.to,
      promotion: (move.promotion as any) ?? "q",
    });
    if (!result) return { ok: false, error: "Illegal move." };
    room.chessMeta?.history.push({ san: result.san, from: result.from, to: result.to, color: result.color });
    if (room.chessMeta) {
      room.chessMeta.lastMove = { from: result.from, to: result.to };
      room.chessMeta.lastTick = Date.now();
    }
  } catch {
    return { ok: false, error: "Illegal move." };
  }

  pushRoom(room);
  if (room.chess.isGameOver()) finalizeChess(room);
  else maybeChessBot(room);
  return { ok: true };
}

function maybeChessBot(room: Room) {
  if (room.game !== "chess" || !room.chess || room.status !== "playing") return;
  const turn = room.chess.turn();
  const seat = room.seats[turn === "w" ? 0 : 1];
  if (!seat?.isBot) return;
  const level = seat.botLevel ?? "medium";
  setTimeout(() => {
    if (room.status !== "playing" || !room.chess) return;
    if (room.chess.turn() !== turn) return;
    const best = chooseChessMove(room.chess.fen(), level);
    if (best) doChessMove(room, null, best);
  }, 550);
}

function finalizeChess(room: Room, reasonOverride?: string, forcedWinner?: "w" | "b" | null) {
  if (!room.chess || room.matchId || room.status !== "playing") return;
  const chess = room.chess;
  let winnerColor: "w" | "b" | null = forcedWinner ?? null;
  let reason = reasonOverride ?? "game over";

  if (!reasonOverride) {
    if (chess.isCheckmate()) {
      winnerColor = chess.turn() === "w" ? "b" : "w";
      reason = "checkmate";
    } else if (chess.isStalemate()) reason = "stalemate";
    else if (chess.isInsufficientMaterial()) reason = "insufficient material";
    else if (chess.isThreefoldRepetition()) reason = "threefold repetition";
    else if (chess.isDraw()) reason = "50-move rule";
  }

  const winnerId = winnerColor === "w" ? room.seats[0]?.userId ?? null : winnerColor === "b" ? room.seats[1]?.userId ?? null : null;
  const pgn = chess.pgn();

  const players = room.seats.slice(0, 2).map((s, i) => ({
    userId: s.userId ?? `bot-${room.code}-${i}`,
    seat: s.seat,
    isBot: s.isBot,
    outcome: (winnerColor === null
      ? "draw"
      : (winnerColor === "w" && i === 0) || (winnerColor === "b" && i === 1)
        ? "win"
        : "loss") as "win" | "loss" | "draw",
  }));

  const recorded = recordMatch({
    game: "chess",
    mode: players.some((p) => p.isBot) ? "bot" : "online",
    roomCode: room.code,
    players,
    rated: room.rated,
    startedAt: room.startedAt,
    winnerId,
    detail: { pgn, reason, moves: room.chessMeta?.history ?? [] },
  });

  room.status = "finished";
  room.finishedAt = Date.now();
  room.matchId = recorded.id;
  room.result = {
    kind: "chess",
    reason,
    winnerId,
    winnerSeat: winnerColor === "w" ? 0 : winnerColor === "b" ? 1 : null,
    ratings: recorded.ratings,
    pgn,
    matchId: recorded.id,
  };
  clearTimeout(room.botTimer);
  pushRoom(room);
  broadcast(room, { t: "finished", code: room.code, result: room.result });
}

// ---------------- ludo ----------------

function finalizeLudo(room: Room, forcedWinnerSeat?: number) {
  if (!room.ludo || room.matchId || room.status !== "playing") return;
  const state = room.ludo;
  const winnerSeat = forcedWinnerSeat ?? state.winnerSeat ?? 0;
  const winnerUser = room.seats[winnerSeat]?.userId ?? null;

  const recorded = recordMatch({
    game: "ludo",
    mode: room.seats.some((s) => s.isBot) ? "bot" : "online",
    roomCode: room.code,
    players: room.seats.map((s, i) => ({
      userId: s.userId ?? `bot-${room.code}-${i}`,
      seat: s.seat,
      isBot: s.isBot,
      outcome: (s.seat === winnerSeat ? "win" : "loss") as "win" | "loss",
    })),
    rated: room.rated,
    startedAt: room.startedAt,
    winnerId: winnerUser,
    detail: {
      players: state.players.map((p) => ({ id: p.id, name: p.name, color: p.color })),
      tokens: state.tokens,
    },
  });

  room.status = "finished";
  room.finishedAt = Date.now();
  room.matchId = recorded.id;
  room.result = {
    kind: "ludo",
    winnerId: winnerUser,
    winnerSeat,
    winnerName: room.seats[winnerSeat]?.name ?? "Player",
    ratings: recorded.ratings,
    matchId: recorded.id,
  };
  clearTimeout(room.botTimer);
  pushRoom(room);
  broadcast(room, { t: "finished", code: room.code, result: room.result });
}

// ---------------- snake arena ----------------

function finalizeSnake(room: Room) {
  if (!room.snake || room.matchId || room.snake.status !== "over" || room.status !== "playing") return;
  const arena = room.snake;
  const winnerSeat = arena.winnerSeat;
  const scoreFor = (seat: number) => arena.snakes.find((s) => s.seat === seat)?.score ?? 0;
  const scores = room.seats.map((s) => ({ seat: s.seat, name: s.name, score: scoreFor(s.seat) }));

  const recorded = recordMatch({
    game: "snake",
    mode: room.seats.some((s) => s.isBot) ? "bot" : "online",
    roomCode: room.code,
    players: room.seats.map((s, i) => ({
      userId: s.userId ?? `bot-${room.code}-${i}`,
      seat: s.seat,
      isBot: s.isBot,
      outcome: (s.seat === winnerSeat ? "win" : "loss") as "win" | "loss",
      score: scoreFor(s.seat),
    })),
    rated: false,
    startedAt: room.startedAt,
    winnerId: winnerSeat != null ? room.seats[winnerSeat]?.userId ?? null : null,
    detail: { scores },
  });

  const now = Date.now();
  for (const seat of room.seats) {
    if (!seat.userId) continue;
    q("INSERT INTO snake_scores (user_id, score, difficulty, created_at) VALUES (?, ?, 'multiplayer', ?)").run(
      seat.userId,
      scoreFor(seat.seat),
      now,
    );
  }

  room.status = "finished";
  room.finishedAt = now;
  room.matchId = recorded.id;
  room.result = {
    kind: "snake",
    winnerId: winnerSeat != null ? room.seats[winnerSeat]?.userId ?? null : null,
    winnerSeat: winnerSeat ?? null,
    winnerName: winnerSeat != null ? room.seats[winnerSeat]?.name ?? "Player" : "Nobody",
    ratings: {},
    scores,
    matchId: recorded.id,
  };
  pushRoom(room);
  broadcast(room, { t: "finished", code: room.code, result: room.result });
}

function snakeLoop() {
  for (const room of rooms.values()) {
    if (room.game !== "snake" || room.status !== "playing" || !room.snake) continue;
    if (room.snake.status !== "playing") continue;
    for (const snake of room.snake.snakes) {
      if (snake.isBot && snake.alive) {
        setSnakeDir(room.snake, snake.seat, chooseSnakeBotDir(room.snake, snake.seat));
      }
    }
    room.snake = stepSnakeArena(room.snake);
    broadcast(room, { t: "arena", code: room.code, arena: room.snake });
    if (room.snake.status === "over") finalizeSnake(room);
  }
}

// ---------------- sockets ----------------

export function registerConnection(ws: any) {
  const userId = ws.data.user.id;
  if (!conns.has(userId)) conns.set(userId, new Set());
  conns.get(userId)!.add(ws);
  send(ws, { t: "hello", user: ws.data.user, online: onlineIds() });
  presenceBroadcast();
}

export function unregisterConnection(ws: any) {
  const userId = ws.data?.userId;
  const room = findRoomOf(ws);
  if (room) leaveRoom(ws);
  if (!userId) return;
  const set = conns.get(userId);
  if (!set) return;
  set.delete(ws);
  if (!set.size) conns.delete(userId);
  presenceBroadcast();
}

function leaveQueue(userId: string) {
  let changed = false;
  for (const [game, list] of queues) {
    const next = list.filter((entry) => entry.userId !== userId);
    if (next.length !== list.length) changed = true;
    queues.set(game, next);
  }
  if (changed) broadcastQueues();
}

function broadcastQueues() {
  for (const [game, list] of queues) {
    list.forEach((entry, index) => {
      const sockets = conns.get(entry.userId);
      if (!sockets) return;
      for (const socket of sockets) send(socket, { t: "queue", game, position: index + 1, waiting: list.length });
    });
  }
}

function parseGame(value: unknown): GameKind {
  return value === "ludo" ? "ludo" : value === "snake" ? "snake" : "chess";
}

function userRow(id: string) {
  return q("SELECT * FROM users WHERE id = ?").get(id) as any;
}

function attachRoom(room: Room, ids: string[]) {
  for (const id of ids) {
    const sockets = conns.get(id);
    if (!sockets) continue;
    for (const socket of sockets) {
      socket.data.roomCode = room.code;
      room.sockets.add(socket);
      send(socket, { t: "matched", code: room.code, game: room.game });
      send(socket, { t: "room", room: publicRoom(room, id) });
    }
  }
}

function pairQueue(game: GameKind, userId: string) {
  const list = queues.get(game) ?? [];
  if (!list.some((entry) => entry.userId === userId)) {
    queues.set(game, [...list, { userId, at: Date.now() }]);
  }
  broadcastQueues();

  if (game === "snake") {
    tryStartSnakeQueue(false);
    return;
  }

  const waiting = queues.get(game) ?? [];
  if (waiting.length < 2) return;
  const [first, second] = waiting;
  queues.set(game, waiting.slice(2));

  const a = userRow(first.userId);
  const b = userRow(second.userId);
  if (!a || !b) return;

  const room = createRoom({ id: a.id, username: a.username, avatar: a.avatar, level: 1 }, game, {
    timeControl: 10,
    rated: true,
  });
  addSeat(room, { id: b.id, username: b.username, avatar: b.avatar, level: 1 });
  startRoom(room);
  attachRoom(room, [first.userId, second.userId]);
  broadcastQueues();
}

/** Snake quick match waits for four humans, then starts with bots after a short wait. */
function tryStartSnakeQueue(withBots: boolean) {
  const list = queues.get("snake") ?? [];
  if (!list.length) return;
  const full = list.length >= 4;
  const timedOut = withBots && Date.now() - list[0].at >= 8000;
  if (!full && !timedOut) return;

  const chosen = list.slice(0, 4);
  queues.set("snake", list.slice(chosen.length));
  const rows = chosen.map((entry) => userRow(entry.userId)).filter(Boolean);
  if (!rows.length) return;

  const room = createRoom(
    { id: rows[0].id, username: rows[0].username, avatar: rows[0].avatar, level: 1 },
    "snake",
    {},
  );
  for (const row of rows.slice(1)) {
    addSeat(room, { id: row.id, username: row.username, avatar: row.avatar, level: 1 });
  }
  startRoom(room);
  attachRoom(room, rows.map((row: any) => row.id));
  broadcastQueues();
}

export function handleSocketMessage(ws: any, raw: string | Buffer) {
  let msg: any;
  try {
    msg = JSON.parse(typeof raw === "string" ? raw : raw.toString());
  } catch {
    return;
  }
  const user = ws.data.user as { id: string; username: string; avatar: string; level: number };
  const userId = user.id;
  const room = findRoomOf(ws);

  switch (msg.t) {
    case "ping":
      send(ws, { t: "pong", at: Date.now() });
      return;

    case "queue": {
      const game = parseGame(msg.game);
      if (room) leaveRoom(ws);
      leaveQueue(userId);
      pairQueue(game, userId);
      return;
    }

    case "queue:leave":
      leaveQueue(userId);
      send(ws, { t: "queueleft" });
      return;

    case "room:create": {
      if (room) leaveRoom(ws);
      leaveQueue(userId);
      const game = parseGame(msg.game);
      const created = createRoom(user, game, {
        timeControl: msg.timeControl === 0 ? 0 : Number(msg.timeControl) || 10,
        rated: msg.rated !== false,
      });
      ws.data.roomCode = created.code;
      created.sockets.add(ws);
      send(ws, { t: "room", room: publicRoom(created, userId) });
      return;
    }

    case "room:join": {
      const code = String(msg.code ?? "").trim().toUpperCase();
      const target = rooms.get(code);
      if (!target) return send(ws, { t: "error", message: "Room not found. Check the code and try again." });
      if (target.seats.some((s) => s.userId === userId)) {
        if (room && room.code !== code) leaveRoom(ws);
        ws.data.roomCode = code;
        target.sockets.add(ws);
        send(ws, { t: "room", room: publicRoom(target, userId) });
        return;
      }
      if (target.status !== "waiting") return send(ws, { t: "error", message: "That match has already started." });
      if (target.seats.filter((s) => !s.isBot).length >= target.maxPlayers)
        return send(ws, { t: "error", message: "That room is full." });
      if (room) leaveRoom(ws);
      leaveQueue(userId);
      addSeat(target, user);
      ws.data.roomCode = code;
      target.sockets.add(ws);
      pushRoom(target);
      return;
    }

    case "room:leave":
      leaveRoom(ws);
      send(ws, { t: "left" });
      return;

    case "room:start": {
      if (!room) return;
      if (room.hostId !== userId) return send(ws, { t: "error", message: "Only the host can start the match." });
      const level = ["easy", "medium", "hard"].includes(msg.botLevel) ? msg.botLevel : "medium";
      startRoom(room, level);
      return;
    }

    case "room:addBot": {
      if (!room || room.hostId !== userId || room.status !== "waiting") return;
      if (room.seats.length >= room.maxPlayers) return;
      const level = ["easy", "medium", "hard"].includes(msg.level) ? msg.level : "medium";
      addBotSeat(room, level);
      pushRoom(room);
      return;
    }

    case "chat": {
      if (!room) return;
      const now = Date.now();
      if (now - (lastChatAt.get(userId) ?? 0) < 800) return send(ws, { t: "error", message: "Slow down a little." });
      lastChatAt.set(userId, now);
      const body = cleanChat(String(msg.body ?? "").slice(0, 240).trim());
      if (!body) return;
      pushChat(room, { id: crypto.randomUUID(), userId, name: user.username, avatar: user.avatar, body, at: now });
      return;
    }

    case "snake:dir": {
      if (!room || room.game !== "snake" || !room.snake || room.status !== "playing") return;
      const seat = room.seats.find((s) => s.userId === userId);
      if (!seat || !room.snake.snakes.find((s) => s.seat === seat.seat)?.alive) return;
      setSnakeDir(room.snake, seat.seat, String(msg.dir) as SnakeDir);
      return;
    }

    case "move": {
      if (!room || room.game !== "chess") return;
      const result = doChessMove(room, userId, {
        from: String(msg.from ?? ""),
        to: String(msg.to ?? ""),
        promotion: msg.promotion ? String(msg.promotion) : undefined,
      });
      if (!result.ok && result.error) send(ws, { t: "error", message: result.error });
      return;
    }

    case "resign": {
      if (!room || room.status !== "playing") return;
      const seat = room.seats.find((s) => s.userId === userId);
      if (!seat) return;
      if (room.game === "chess") {
        finalizeChess(room, "resignation", seat.seat === 0 ? "b" : "w");
      } else if (room.game === "snake" && room.snake) {
        room.snake = eliminateSnake(room.snake, seat.seat);
        broadcast(room, { t: "arena", code: room.code, arena: room.snake });
        if (room.snake.status === "over") finalizeSnake(room);
      } else if (room.game === "ludo" && room.ludo) {
        const others = room.seats.filter((s) => s.seat !== seat.seat);
        const best = others.sort((a, b) => {
          const sum = (s: Seat) => room.ludo!.tokens[s.seat].reduce((acc, p) => acc + (p < 0 ? 0 : p), 0);
          return sum(b) - sum(a);
        })[0];
        finalizeLudo(room, best?.seat ?? 0);
      }
      return;
    }

    case "ludo:roll": {
      if (!room || room.game !== "ludo" || !room.ludo || room.status !== "playing") return;
      const seat = room.seats.find((s) => s.userId === userId);
      if (!seat || room.ludo.turn !== seat.seat) return send(ws, { t: "error", message: "Not your turn." });
      if (room.ludo.phase !== "roll") return;
      room.ludo = rollDice(room.ludo);
      pushRoom(room);
      if (room.ludo.phase === "over") return finalizeLudo(room);
      scheduleBot(room);
      return;
    }

    case "ludo:move": {
      if (!room || room.game !== "ludo" || !room.ludo || room.status !== "playing") return;
      const seat = room.seats.find((s) => s.userId === userId);
      if (!seat || room.ludo.turn !== seat.seat) return send(ws, { t: "error", message: "Not your turn." });
      if (!legalMoves(room.ludo).includes(Number(msg.token))) return;
      room.ludo = applyMove(room.ludo, Number(msg.token));
      pushRoom(room);
      if (room.ludo.phase === "over") return finalizeLudo(room);
      scheduleBot(room);
      return;
    }

    case "rematch": {
      if (!room || room.status !== "finished") return;
      room.rematchVotes.add(userId);
      pushRoom(room);
      const humans = room.seats.filter((s) => !s.isBot);
      if (humans.every((s) => s.userId && room.rematchVotes.has(s.userId))) {
        room.seats = [...room.seats.slice(1), room.seats[0]].map((s, i) => ({ ...s, seat: i }));
        room.status = "waiting";
        room.result = undefined;
        room.matchId = undefined;
        room.chat = [];
        room.ludo = undefined;
        room.chess = undefined;
        room.snake = undefined;
        startRoom(room, "medium");
      }
      return;
    }

    case "invite": {
      const targetId = String(msg.userId ?? "");
      if (!room) return;
      const target = q("SELECT id, username FROM users WHERE id = ?").get(targetId) as any;
      if (!target) return send(ws, { t: "error", message: "Player not found." });
      const sockets = conns.get(targetId);
      if (sockets) {
        for (const socket of sockets) {
          send(socket, {
            t: "invite",
            code: room.code,
            game: room.game,
            from: { id: userId, username: user.username, avatar: user.avatar },
          });
        }
      }
      q("INSERT INTO notifications (user_id, kind, body, link, created_at) VALUES (?, ?, ?, ?, ?)").run(
        targetId,
        "invite",
        `${user.username} invited you to a ${room.game === "chess" ? "Chess" : room.game === "ludo" ? "Ludo" : "Snake"} match (room ${room.code})`,
        `/app/room/${room.code}`,
        Date.now(),
      );
      send(ws, { t: "inviteSent", name: target.username });
      return;
    }
  }
}

// ---------------- housekeeping ----------------

export function startRoomLoop() {
  setInterval(() => {
    const now = Date.now();
    for (const room of [...rooms.values()]) {
      if (room.status === "playing" && room.game === "chess" && room.chess && room.chessMeta?.timeControl) {
        const beforeW = room.chessMeta.clocks.w;
        const beforeB = room.chessMeta.clocks.b;
        accrueChessClock(room);
        const turn = room.chess.turn();
        if (room.chessMeta.clocks[turn] <= 0) {
          room.chessMeta.clocks[turn] = 0;
          finalizeChess(room, "timeout", turn === "w" ? "b" : "w");
          continue;
        }
        if (beforeW !== room.chessMeta.clocks.w || beforeB !== room.chessMeta.clocks.b) pushRoom(room);
      }
      if (room.status === "waiting" && now - room.createdAt > 2 * 60 * 60_000) {
        broadcast(room, { t: "error", message: "Room expired." });
        rooms.delete(room.code);
      }
      if (room.status === "finished" && room.finishedAt && now - room.finishedAt > 30 * 60_000) {
        rooms.delete(room.code);
      }
    }
    for (const [game, list] of queues) {
      const alive = list.filter((e) => isOnline(e.userId));
      if (alive.length !== list.length) queues.set(game, alive);
    }
    tryStartSnakeQueue(true);
  }, 1000);

  // 4-player Snake runs on a fast authoritative tick.
  setInterval(snakeLoop, 120);
}

export function queueStats() {
  return Object.fromEntries([...queues.entries()].map(([g, l]) => [g, l.length]));
}
