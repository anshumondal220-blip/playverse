import { Chess, type Move } from "chess.js";

export type ChessDifficulty = "easy" | "medium" | "hard";

const VALUE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

// Piece-square tables written from White's point of view (rank 8 first).
const PAWN = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 25, 25, 10, 5, 5,
  0, 0, 0, 20, 20, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];
const KNIGHT = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];
const BISHOP = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 5, 5, 10, 10, 5, 5, -10,
  -10, 0, 10, 10, 10, 10, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 5, 0, 0, 0, 0, 5, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];
const ROOK = [
  0, 0, 0, 0, 0, 0, 0, 0,
  5, 10, 10, 10, 10, 10, 10, 5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 0, 5, 5, 0, 0, 0,
];
const QUEEN = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];
const KING = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 20, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];
const TABLES: Record<string, number[]> = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING };

const MATE = 100000;

function evaluate(game: Chess): number {
  const board = game.board();
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const base = VALUE[piece.type] ?? 0;
      const table = TABLES[piece.type];
      // board() row 0 is rank 8. White reads the table top-down, black mirrored.
      const idx = piece.color === "w" ? r * 8 + c : (7 - r) * 8 + c;
      const positional = table[idx] ?? 0;
      score += piece.color === "w" ? base + positional : -(base + positional);
    }
  }
  return score;
}

function negamax(game: Chess, depth: number, alpha: number, beta: number, color: 1 | -1): number {
  if (game.isCheckmate()) return -MATE - depth;
  if (game.isDraw() || game.isStalemate() || game.isThreefoldRepetition()) return 0;
  if (depth === 0) return color * evaluate(game);

  const moves = game.moves({ verbose: true }) as Move[];
  moves.sort((a, b) => scoreMove(b) - scoreMove(a));

  let best = -Infinity;
  for (const move of moves) {
    game.move(move);
    const value = -negamax(game, depth - 1, -beta, -alpha, color === 1 ? -1 : 1);
    game.undo();
    if (value > best) best = value;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function scoreMove(move: Move): number {
  let s = 0;
  if (move.captured) s += 10 * (VALUE[move.captured] ?? 0);
  if (move.promotion) s += 800;
  if (move.san.includes("+")) s += 50;
  if (move.san.includes("#")) s += 5000;
  return s;
}

const DEPTH: Record<ChessDifficulty, number> = { easy: 1, medium: 2, hard: 3 };

export function chooseChessMove(
  fen: string,
  difficulty: ChessDifficulty,
): { from: string; to: string; promotion?: string } | null {
  const game = new Chess(fen);
  const moves = game.moves({ verbose: true }) as Move[];
  if (!moves.length) return null;

  const depth = DEPTH[difficulty] ?? 2;
  const color: 1 | -1 = game.turn() === "w" ? 1 : -1;

  if (difficulty === "easy") {
    // Prefer captures sometimes, but stay beatable.
    const captures = moves.filter((m) => m.captured);
    if (captures.length && Math.random() < 0.55) {
      const pick = captures[Math.floor(Math.random() * captures.length)];
      return { from: pick.from, to: pick.to, promotion: pick.promotion };
    }
    const pick = moves[Math.floor(Math.random() * moves.length)];
    return { from: pick.from, to: pick.to, promotion: pick.promotion };
  }

  let bestScore = -Infinity;
  let best: Move[] = [];
  const ordered = [...moves].sort((a, b) => scoreMove(b) - scoreMove(a));
  for (const move of ordered) {
    game.move(move);
    const value = -negamax(game, depth - 1, -Infinity, Infinity, color === 1 ? -1 : 1);
    game.undo();
    const jitter = difficulty === "hard" ? Math.random() * 4 : Math.random() * 18;
    const score = value + jitter;
    if (score > bestScore + 0.001) {
      bestScore = score;
      best = [move];
    } else if (Math.abs(score - bestScore) < 0.001) {
      best.push(move);
    }
  }
  const pick = best[Math.floor(Math.random() * best.length)] ?? ordered[0];
  return { from: pick.from, to: pick.to, promotion: pick.promotion };
}
