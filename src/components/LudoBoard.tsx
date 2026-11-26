import { useMemo } from "react";
import {
  BASE_AREA,
  BASE_SLOTS,
  HOME_COLUMN,
  LUDO_COLORS,
  SAFE_INDICES,
  START_INDEX,
  TRACK,
  tokenCenter,
  type LudoColor,
  type LudoState,
} from "../../shared/ludo";

export const LUDO_HEX: Record<LudoColor, string> = {
  red: "#ef4444",
  green: "#22c55e",
  yellow: "#f59e0b",
  blue: "#3b82f6",
};

interface Props {
  state: LudoState;
  mySeat: number | null;
  movable?: number[];
  onToken?: (token: number) => void;
  activeToken?: number | null;
}

export function LudoBoard({ state, mySeat, movable = [], onToken, activeToken }: Props) {
  const cellIndex = useMemo(() => {
    const map = new Map<string, { kind: "track" | "home"; color?: LudoColor; safe?: boolean; start?: boolean }>();
    TRACK.forEach(([r, c], i) => {
      const startColor = LUDO_COLORS.find((color) => START_INDEX[color] === i);
      map.set(`${r},${c}`, { kind: "track", color: startColor, safe: SAFE_INDICES.has(i), start: !!startColor });
    });
    for (const color of LUDO_COLORS) {
      for (const [r, c] of HOME_COLUMN[color]) map.set(`${r},${c}`, { kind: "home", color });
    }
    return map;
  }, []);

  const tokens = useMemo(() => {
    const items: { seat: number; token: number; progress: number; color: LudoColor; pos: [number, number] }[] = [];
    state.tokens.forEach((row, seat) => {
      row.forEach((progress, token) => {
        const color = state.players[seat]?.color ?? "red";
        items.push({ seat, token, progress, color, pos: tokenCenter(color, progress, token) });
      });
    });
    return items;
  }, [state]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof tokens>();
    for (const item of tokens) {
      const key = `${item.pos[0].toFixed(1)},${item.pos[1].toFixed(1)}`;
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return map;
  }, [tokens]);

  function offsetFor(item: (typeof tokens)[number]): [number, number] {
    const key = `${item.pos[0].toFixed(1)},${item.pos[1].toFixed(1)}`;
    const group = grouped.get(key) ?? [];
    const index = group.findIndex((t) => t.seat === item.seat && t.token === item.token);
    if (group.length <= 1) return [0, 0];
    const dx = (index % 2) * 0.26 - 0.13;
    const dy = Math.floor(index / 2) * 0.26 - 0.13;
    return [dx, dy];
  }

  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[560px] overflow-hidden rounded-2xl"
      style={{ background: "var(--bg-soft)", border: "1px solid var(--border-strong)", boxShadow: "0 30px 70px -40px rgba(0,0,0,0.8)" }}
    >
      {LUDO_COLORS.map((color) => {
        const [row, col] = BASE_AREA[color];
        return (
          <div
            key={color}
            className="absolute rounded-xl"
            style={{
              left: `${(col / 15) * 100}%`,
              top: `${(row / 15) * 100}%`,
              width: `${(6 / 15) * 100}%`,
              height: `${(6 / 15) * 100}%`,
              background: `${LUDO_HEX[color]}22`,
              border: `2px solid ${LUDO_HEX[color]}55`,
            }}
          >
            <div
              className="absolute inset-[16%] rounded-lg"
              style={{ background: "var(--bg)", border: `2px solid ${LUDO_HEX[color]}88` }}
            />
            {BASE_SLOTS[color].map(([r, c], i) => (
              <span
                key={i}
                className="absolute rounded-full"
                style={{
                  left: `${((c - col) / 6) * 100 - 4}%`,
                  top: `${((r - row) / 6) * 100 - 4}%`,
                  width: "16%",
                  height: "16%",
                  border: `2px dashed ${LUDO_HEX[color]}88`,
                }}
              />
            ))}
          </div>
        );
      })}

      <div className="absolute inset-0 grid" style={{ gridTemplateColumns: "repeat(15, 1fr)", gridTemplateRows: "repeat(15, 1fr)" }}>
        {Array.from({ length: 225 }).map((_, i) => {
          const r = Math.floor(i / 15);
          const c = i % 15;
          const cell = cellIndex.get(`${r},${c}`);
          if (!cell) return <div key={i} />;
          const color = cell.color ? LUDO_HEX[cell.color] : undefined;
          return (
            <div
              key={i}
              className="ludo-cell"
              style={{
                background:
                  cell.kind === "home" && color
                    ? `${color}55`
                    : cell.start && color
                      ? `${color}44`
                      : "var(--surface-strong)",
                borderColor: color ? `${color}66` : "var(--border)",
              }}
            >
              {cell.safe && !cell.start && <span className="text-[7px] opacity-60">★</span>}
              {cell.start && <span className="text-[7px] font-bold" style={{ color }}>▶</span>}
            </div>
          );
        })}
      </div>

      {/* Centre home triangles */}
      <div className="absolute" style={{ left: "40%", top: "40%", width: "20%", height: "20%", zIndex: 4 }}>
        <div className="absolute inset-0" style={{ background: LUDO_HEX.green, clipPath: "polygon(50% 50%, 0 0, 100% 0)" }} />
        <div className="absolute inset-0" style={{ background: LUDO_HEX.yellow, clipPath: "polygon(50% 50%, 100% 0, 100% 100%)" }} />
        <div className="absolute inset-0" style={{ background: LUDO_HEX.blue, clipPath: "polygon(50% 50%, 100% 100%, 0 100%)" }} />
        <div className="absolute inset-0" style={{ background: LUDO_HEX.red, clipPath: "polygon(50% 50%, 0 100%, 0 0)" }} />
        <div
          className="absolute inset-[22%] grid place-items-center rounded-full text-[10px] font-black text-white"
          style={{ background: "rgba(0,0,0,0.45)", backdropFilter: "blur(2px)" }}
        >
          HOME
        </div>
      </div>

      {tokens.map((item) => {
        const [dx, dy] = offsetFor(item);
        const isMine = mySeat === item.seat;
        const clickable = isMine && movable.includes(item.token);
        const isActive = isMine && activeToken === item.token;
        return (
          <button
            key={`${item.seat}-${item.token}`}
            onClick={() => clickable && onToken?.(item.token)}
            disabled={!clickable}
            aria-label={`${state.players[item.seat]?.name} token ${item.token + 1}`}
            className={`ludo-token ${clickable ? "token-active cursor-pointer" : "cursor-default"} ${isActive ? "ring-2 ring-white" : ""}`}
            style={{
              left: `${((item.pos[1] + dx - 0.3) / 15) * 100}%`,
              top: `${((item.pos[0] + dy - 0.3) / 15) * 100}%`,
              width: `${(0.6 / 15) * 100}%`,
              height: `${(0.6 / 15) * 100}%`,
              background: `radial-gradient(circle at 32% 28%, #ffffffcc, ${LUDO_HEX[item.color]} 45%, ${LUDO_HEX[item.color]})`,
              border: `2px solid ${clickable ? "#ffffff" : "rgba(255,255,255,0.55)"}`,
              opacity: item.progress === 56 ? 0.85 : 1,
              zIndex: clickable ? 8 : 5,
            }}
          />
        );
      })}
    </div>
  );
}
