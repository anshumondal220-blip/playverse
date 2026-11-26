import { useEffect, useMemo, useState } from "react";
import { Chess, type Square } from "chess.js";

const GLYPHS: Record<string, string> = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];
const PROMOTIONS = ["q", "r", "b", "n"] as const;

interface Props {
  fen: string;
  orientation?: "w" | "b";
  interactive?: boolean;
  onMove: (from: string, to: string, promotion?: string) => void;
  lastMove?: { from: string; to: string } | null;
  className?: string;
}

export function ChessBoard({ fen, orientation = "w", interactive = true, onMove, lastMove, className = "" }: Props) {
  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);
  const [selected, setSelected] = useState<Square | null>(null);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);

  useEffect(() => {
    setSelected(null);
    setPromotion(null);
  }, [fen]);

  const pieces = useMemo(() => {
    const map = new Map<string, { type: string; color: "w" | "b" }>();
    for (const row of chess.board()) {
      for (const piece of row) {
        if (piece) map.set(piece.square, { type: piece.type, color: piece.color });
      }
    }
    return map;
  }, [chess]);

  const targets = useMemo(() => {
    if (!selected) return [];
    try {
      return chess.moves({ square: selected, verbose: true });
    } catch {
      return [];
    }
  }, [chess, selected]);

  const checkSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    for (const [square, piece] of pieces) {
      if (piece.type === "k" && piece.color === turn) return square;
    }
    return null;
  }, [chess, pieces]);

  const rows = orientation === "w" ? RANKS : [...RANKS].reverse();
  const cols = orientation === "w" ? FILES : [...FILES].reverse();

  function handleClick(square: Square) {
    if (!interactive || promotion) return;
    const piece = pieces.get(square);
    const target = targets.find((m) => m.to === square);
    if (selected && target) {
      if (target.promotion) {
        setPromotion({ from: selected, to: square });
        return;
      }
      onMove(selected, square);
      setSelected(null);
      return;
    }
    if (piece && piece.color === chess.turn()) setSelected(square);
    else setSelected(null);
  }

  return (
    <div className={`relative w-full ${className}`}>
      <div
        className="grid w-full grid-cols-8 overflow-hidden rounded-2xl"
        style={{ boxShadow: "0 30px 70px -40px rgba(0,0,0,0.8)", border: "1px solid var(--border-strong)" }}
      >
        {rows.map((rank) =>
          cols.map((file) => {
            const square = `${file}${rank}` as Square;
            const fileIndex = FILES.indexOf(file);
            const rankIndex = Number(rank) - 1;
            const isDark = (fileIndex + rankIndex) % 2 === 0;
            const piece = pieces.get(square);
            const isTarget = targets.some((m) => m.to === square);
            const isCapture = targets.some((m) => m.to === square && (m.captured || m.flags.includes("e")));
            const classes = [
              "chess-square aspect-square",
              isDark ? "chess-dark" : "chess-light",
              lastMove && (lastMove.from === square || lastMove.to === square) ? "chess-last" : "",
              selected === square ? "chess-selected" : "",
              checkSquare === square ? "chess-check" : "",
              isTarget ? (isCapture ? "chess-capture" : "chess-dot") : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <button key={square} onClick={() => handleClick(square)} className={classes} aria-label={square}>
                {rank === rows[rows.length - 1] && (
                  <span className="pointer-events-none absolute bottom-0.5 right-1 text-[9px] font-semibold opacity-50">
                    {file}
                  </span>
                )}
                {file === cols[0] && (
                  <span className="pointer-events-none absolute left-1 top-0.5 text-[9px] font-semibold opacity-50">
                    {rank}
                  </span>
                )}
                {piece && (
                  <span className={`chess-piece ${piece.color === "w" ? "white" : "black"}`}>
                    {GLYPHS[piece.type]}
                  </span>
                )}
              </button>
            );
          }),
        )}
      </div>

      {promotion && (
        <div className="absolute inset-0 z-20 grid place-items-center rounded-2xl bg-black/60 backdrop-blur-sm">
          <div className="card card-pad animate-pop text-center">
            <p className="mb-3 text-sm font-semibold">Promote pawn to</p>
            <div className="flex gap-2">
              {PROMOTIONS.map((p) => (
                <button
                  key={p}
                  onClick={() => {
                    onMove(promotion.from, promotion.to, p);
                    setPromotion(null);
                    setSelected(null);
                  }}
                  className="grid h-12 w-12 place-items-center rounded-xl text-3xl transition hover:scale-105"
                  style={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    color: chess.turn() === "w" ? "#fff" : "#111827",
                  }}
                >
                  {GLYPHS[p]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
