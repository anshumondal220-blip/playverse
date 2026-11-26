// Shared Ludo rules engine used by both the browser (local / vs-computer games)
// and the Bun server (online rooms). Everything is pure so state can travel over the wire.

export type LudoColor = "red" | "green" | "yellow" | "blue";
export const LUDO_COLORS: LudoColor[] = ["red", "green", "yellow", "blue"];

export type Cell = [number, number]; // [row, col] on a 15x15 board

// The 52-square main track, running clockwise.
export const TRACK: Cell[] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13],
  [6, 14],
  [7, 14],
  [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1],
  [8, 0],
  [7, 0],
  [6, 0],
];

export const START_INDEX: Record<LudoColor, number> = { red: 1, green: 13, yellow: 26, blue: 39 };

// Start squares plus the four star squares — tokens standing here cannot be captured.
export const SAFE_INDICES = new Set<number>([1, 13, 26, 39, 8, 21, 34, 47]);

export const HOME_COLUMN: Record<LudoColor, Cell[]> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

export const BASE_AREA: Record<LudoColor, Cell> = {
  red: [0, 0],
  green: [0, 9],
  yellow: [9, 9],
  blue: [9, 0],
};

export const BASE_SLOTS: Record<LudoColor, Cell[]> = {
  red: [[1.5, 1.5], [1.5, 3.5], [3.5, 1.5], [3.5, 3.5]],
  green: [[1.5, 10.5], [1.5, 12.5], [3.5, 10.5], [3.5, 12.5]],
  yellow: [[10.5, 10.5], [10.5, 12.5], [12.5, 10.5], [12.5, 12.5]],
  blue: [[10.5, 1.5], [10.5, 3.5], [12.5, 1.5], [12.5, 3.5]],
};

export const HOME_CENTER: Record<LudoColor, Cell> = {
  red: [7.5, 6.6],
  green: [6.6, 7.5],
  yellow: [7.5, 8.4],
  blue: [8.4, 7.5],
};

export interface LudoPlayer {
  id: string;
  name: string;
  color: LudoColor;
  isBot?: boolean;
  difficulty?: "easy" | "medium" | "hard";
}

export interface LudoState {
  players: LudoPlayer[];
  tokens: number[][]; // [seat][token] -1 = base, 0..50 track, 51..55 home column, 56 home
  turn: number;
  dice: number | null;
  phase: "roll" | "move" | "over";
  sixStreak: number;
  winner: string | null;
  winnerSeat: number | null;
  log: string[];
  seq: number;
  lastCapture?: { seat: number; victim: number; token: number } | null;
}

export function ludoSeating(count: 2 | 3 | 4): LudoColor[] {
  if (count === 2) return ["red", "yellow"];
  if (count === 3) return ["red", "green", "yellow"];
  return ["red", "green", "yellow", "blue"];
}

export function createLudoState(players: LudoPlayer[]): LudoState {
  return {
    players,
    tokens: players.map(() => [-1, -1, -1, -1]),
    turn: 0,
    dice: null,
    phase: "over",
    sixStreak: 0,
    winner: null,
    winnerSeat: null,
    log: ["Game started — roll a 6 to bring a token out."],
    seq: 0,
    lastCapture: null,
  };
}

export function startLudo(state: LudoState): LudoState {
  return { ...state, phase: "roll", dice: null, turn: 0, seq: state.seq + 1, log: ["Game started — roll a 6 to bring a token out."] };
}

export function trackIndex(color: LudoColor, progress: number): number {
  return (START_INDEX[color] + progress) % 52;
}

export function isSafeProgress(color: LudoColor, progress: number): boolean {
  if (progress < 0 || progress > 50) return true;
  return SAFE_INDICES.has(trackIndex(color, progress));
}

export function tokenCenter(color: LudoColor, progress: number, token: number): Cell {
  if (progress < 0) return BASE_SLOTS[color][token % 4];
  if (progress <= 50) {
    const [r, c] = TRACK[trackIndex(color, progress)];
    return [r + 0.5, c + 0.5];
  }
  if (progress <= 55) {
    const [r, c] = HOME_COLUMN[color][progress - 51];
    return [r + 0.5, c + 0.5];
  }
  const [r, c] = HOME_CENTER[color];
  const jitter = [
    [-0.18, -0.18],
    [-0.18, 0.18],
    [0.18, -0.18],
    [0.18, 0.18],
  ][token % 4];
  return [r + jitter[0], c + jitter[1]];
}

/** Token indices the current player may move with the current dice value. */
export function legalMoves(state: LudoState): number[] {
  if (state.phase !== "move" || state.dice == null) return [];
  const seat = state.turn;
  const color = state.players[seat].color;
  const dice = state.dice;
  const out: number[] = [];
  for (let t = 0; t < 4; t++) {
    const p = state.tokens[seat][t];
    if (p === 56) continue;
    if (p === -1) {
      if (dice === 6) out.push(t);
      continue;
    }
    if (p + dice <= 56) out.push(t);
  }
  void color;
  return out;
}

export function rollDice(state: LudoState, forced?: number): LudoState {
  if (state.phase !== "roll" && !(state.phase === "move" && state.dice === null)) {
    return state;
  }
  const value = forced ?? 1 + Math.floor(Math.random() * 6);
  const seat = state.turn;
  const player = state.players[seat];
  let sixStreak = value === 6 ? state.sixStreak + 1 : 0;

  if (value === 6 && sixStreak >= 3) {
    const nextTurn = (seat + 1) % state.players.length;
    return {
      ...state,
      dice: null,
      phase: "roll",
      turn: nextTurn,
      sixStreak: 0,
      seq: state.seq + 1,
      lastCapture: null,
      log: [...state.log.slice(-6), `${player.name} rolled three 6s — turn forfeited.`],
    };
  }

  const probe: LudoState = { ...state, dice: value, phase: "move" };
  const moves = legalMoves(probe);

  if (!moves.length) {
    const nextTurn = (seat + 1) % state.players.length;
    return {
      ...state,
      dice: null,
      phase: "roll",
      turn: nextTurn,
      sixStreak: 0,
      seq: state.seq + 1,
      lastCapture: null,
      log: [...state.log.slice(-6), `${player.name} rolled ${value} — no legal move, pass.`],
    };
  }

  return {
    ...state,
    dice: value,
    phase: "move",
    sixStreak,
    seq: state.seq + 1,
    lastCapture: null,
    log: [...state.log.slice(-6), `${player.name} rolled ${value}.`],
  };
}

export function applyMove(state: LudoState, token: number): LudoState {
  if (state.phase !== "move" || state.dice == null) return state;
  if (!legalMoves(state).includes(token)) return state;

  const seat = state.turn;
  const player = state.players[seat];
  const dice = state.dice;
  const color = player.color;
  const tokens = state.tokens.map((row) => [...row]);
  const from = tokens[seat][token];
  const to = from === -1 ? 0 : from + dice;
  tokens[seat][token] = to;

  let captured = false;
  let capturedName = "";
  if (to <= 50 && !isSafeProgress(color, to)) {
    const abs = trackIndex(color, to);
    for (let s = 0; s < state.players.length; s++) {
      if (s === seat) continue;
      const other = state.players[s];
      for (let t = 0; t < 4; t++) {
        const p = tokens[s][t];
        if (p >= 0 && p <= 50 && trackIndex(other.color, p) === abs) {
          tokens[s][t] = -1;
          captured = true;
          capturedName = other.name;
        }
      }
    }
  }

  const reachedHome = to === 56;
  const finishedAll = tokens[seat].every((p) => p === 56);
  const extraTurn = dice === 6 || captured || reachedHome;

  const messages = [
    from === -1 ? `${player.name} brought a token out.` : `${player.name} moved a token ${dice}.`,
  ];
  if (captured) messages.push(`Captured ${capturedName}'s token!`);
  if (reachedHome) messages.push("A token reached home!");
  if (finishedAll) messages.push(`${player.name} wins the match! 🏆`);

  const nextTurn = extraTurn ? seat : (seat + 1) % state.players.length;

  return {
    ...state,
    tokens,
    dice: null,
    phase: finishedAll ? "over" : "roll",
    turn: finishedAll ? seat : nextTurn,
    sixStreak: dice === 6 ? state.sixStreak : 0,
    winner: finishedAll ? player.id : null,
    winnerSeat: finishedAll ? seat : null,
    lastCapture: captured ? { seat, victim: -1, token } : null,
    seq: state.seq + 1,
    log: [...state.log.slice(-6), ...messages],
  };
}

/** Simple but sensible bot: capture > reach home > escape base > furthest token. */
export function chooseBotToken(state: LudoState): number {
  const moves = legalMoves(state);
  if (!moves.length) return -1;
  const seat = state.turn;
  const color = state.players[seat].color;
  const dice = state.dice ?? 0;

  const scored = moves.map((t) => {
    const p = state.tokens[seat][t];
    const to = p === -1 ? 0 : p + dice;
    let score = to;
    if (to === 56) score += 10000;
    else if (to > 50) score += 3000;
    if (to <= 50 && !isSafeProgress(color, to)) {
      const abs = trackIndex(color, to);
      for (let s = 0; s < state.players.length; s++) {
        if (s === seat) continue;
        for (let o = 0; o < 4; o++) {
          const op = state.tokens[s][o];
          if (op >= 0 && op <= 50 && trackIndex(state.players[s].color, op) === abs) score += 5000;
        }
      }
    }
    if (p === -1) score += 500;
    return { t, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].t;
}

export function passTurn(state: LudoState): LudoState {
  return {
    ...state,
    turn: (state.turn + 1) % state.players.length,
    dice: null,
    phase: "over" === state.phase ? "over" : "roll",
    sixStreak: 0,
    seq: state.seq + 1,
  };
}
