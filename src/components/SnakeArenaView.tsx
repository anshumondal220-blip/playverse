import { useEffect, useRef } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Skull, Trophy } from "lucide-react";
import type { SnakeArena, SnakeDir } from "../../shared/snakeArena";

const CANVAS_W = 720;
const CANVAS_H = 600;

const KEY_MAP: Record<string, SnakeDir> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right",
};

interface Props {
  arena: SnakeArena;
  mySeat: number | null;
  onDir: (dir: SnakeDir) => void;
}

export function SnakeArenaView({ arena, mySeat, onDir }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const arenaRef = useRef(arena);
  const prevRef = useRef<SnakeArena | null>(null);
  const lastAtRef = useRef(performance.now());
  const touchRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (arenaRef.current !== arena) {
      prevRef.current = arenaRef.current;
      arenaRef.current = arena;
      lastAtRef.current = performance.now();
    }
  }, [arena]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const dir = KEY_MAP[event.key] ?? KEY_MAP[event.key?.toLowerCase()];
      if (!dir) return;
      event.preventDefault();
      onDir(dir);
    };
    window.addEventListener("keydown", onKey, { passive: false });
    return () => window.removeEventListener("keydown", onKey);
  }, [onDir]);

  useEffect(() => {
    let raf = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = (now: number) => {
      const state = arenaRef.current;
      const previous = prevRef.current;
      const cell = CANVAS_H / state.h;
      const alpha = Math.min(1, Math.max(0, (now - lastAtRef.current) / 120));
      const dark = document.documentElement.dataset.theme !== "light";

      ctx.fillStyle = dark ? "#0a1024" : "#eef2ff";
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      ctx.strokeStyle = dark ? "rgba(255,255,255,0.045)" : "rgba(15,23,42,0.06)";
      ctx.lineWidth = 1;
      for (let x = 1; x < state.w; x++) {
        ctx.beginPath();
        ctx.moveTo(x * cell, 0);
        ctx.lineTo(x * cell, CANVAS_H);
        ctx.stroke();
      }
      for (let y = 1; y < state.h; y++) {
        ctx.beginPath();
        ctx.moveTo(0, y * cell);
        ctx.lineTo(CANVAS_W, y * cell);
        ctx.stroke();
      }

      // food
      for (const food of state.foods) {
        const pulse = 1 + Math.sin(now / 260 + food.x) * 0.08;
        const fx = (food.x + 0.5) * cell;
        const fy = (food.y + 0.5) * cell;
        const glow = ctx.createRadialGradient(fx, fy, 1, fx, fy, cell * 0.9);
        glow.addColorStop(0, "rgba(248,113,113,0.5)");
        glow.addColorStop(1, "rgba(248,113,113,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(fx, fy, cell * 0.9 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f43f5e";
        ctx.beginPath();
        ctx.arc(fx, fy, cell * 0.3 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      // snakes
      for (const snake of state.snakes) {
        if (!snake.alive || !snake.body.length) continue;
        const before = previous?.snakes.find((s) => s.seat === snake.seat);
        const isMe = snake.seat === mySeat;
        for (let i = snake.body.length - 1; i >= 0; i--) {
          const target = snake.body[i];
          const from = before?.body[i] ?? target;
          const x = (from.x + (target.x - from.x) * alpha) * cell;
          const y = (from.y + (target.y - from.y) * alpha) * cell;
          const pad = i === 0 ? 2 : 3.5;
          ctx.globalAlpha = i === 0 ? 1 : Math.max(0.45, 1 - i * 0.015);
          ctx.fillStyle = snake.color;
          ctx.beginPath();
          ctx.roundRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2, i === 0 ? 9 : 7);
          ctx.fill();
          if (i === 0) {
            ctx.strokeStyle = isMe ? "#ffffff" : "rgba(255,255,255,0.35)";
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;

        const head = snake.body[0];
        const beforeHead = before?.body[0] ?? head;
        const hx = (beforeHead.x + (head.x - beforeHead.x) * alpha + 0.5) * cell;
        const hy = (beforeHead.y + (head.y - beforeHead.y) * alpha + 0.5) * cell;
        const dx = snake.dir === "left" ? -1 : snake.dir === "right" ? 1 : 0;
        const dy = snake.dir === "up" ? -1 : snake.dir === "down" ? 1 : 0;
        const ox = dy !== 0 ? cell * 0.16 : dx * cell * 0.12;
        const oy = dx !== 0 ? cell * 0.16 : dy * cell * 0.12;
        ctx.fillStyle = "#0b1020";
        ctx.beginPath();
        ctx.arc(hx + ox, hy + oy, 2.6, 0, Math.PI * 2);
        ctx.arc(hx - ox, hy - oy, 2.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = "600 11px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = dark ? "rgba(255,255,255,0.78)" : "rgba(15,23,42,0.72)";
        ctx.fillText(`${snake.name}${isMe ? " (you)" : ""}`, Math.min(CANVAS_W - 40, Math.max(40, hx)), Math.max(12, hy - 12));
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [mySeat]);

  const me = arena.snakes.find((s) => s.seat === mySeat);
  const podium = [...arena.snakes].sort((a, b) => b.score - a.score);

  return (
    <div className="space-y-3">
      <div className="relative mx-auto w-full max-w-[720px] select-none">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full rounded-2xl"
          style={{ aspectRatio: `${arena.w} / ${arena.h}`, border: "1px solid var(--border-strong)", boxShadow: "0 30px 70px -40px rgba(0,0,0,0.8)" }}
          onTouchStart={(event) => {
            const touch = event.changedTouches[0];
            touchRef.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchEnd={(event) => {
            const start = touchRef.current;
            if (!start) return;
            const touch = event.changedTouches[0];
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            if (Math.abs(dx) < 16 && Math.abs(dy) < 16) return;
            onDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
          }}
        />

        {me && !me.alive && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-black/55">
            <div className="text-center">
              <Skull size={30} className="mx-auto" style={{ color: "var(--danger)" }} />
              <p className="mt-2 font-display text-lg font-bold text-white">Eliminated</p>
              <p className="text-xs text-white/70">You scored {me.score}. Spectating the rest of the arena…</p>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="chip" style={{ color: "var(--accent-2)" }}>
            <Trophy size={11} /> {me ? `${me.score} pts` : "Spectating"}
          </span>
          <span className="chip">{arena.snakes.filter((s) => s.alive).length} alive</span>
          <span className="chip hidden sm:inline-flex">Arrows / WASD to steer</span>
        </div>
        <div className="grid w-36 grid-cols-3 gap-1.5 sm:hidden">
          <span />
          <button className="btn btn-outline !p-2.5" onClick={() => onDir("up")} aria-label="Up">
            <ArrowUp size={16} />
          </button>
          <span />
          <button className="btn btn-outline !p-2.5" onClick={() => onDir("left")} aria-label="Left">
            <ArrowLeft size={16} />
          </button>
          <button className="btn btn-outline !p-2.5" onClick={() => onDir("down")} aria-label="Down">
            <ArrowDown size={16} />
          </button>
          <button className="btn btn-outline !p-2.5" onClick={() => onDir("right")} aria-label="Right">
            <ArrowRight size={16} />
          </button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {podium.map((snake) => (
          <div
            key={snake.seat}
            className="flex items-center gap-2 rounded-xl border px-3 py-2"
            style={{
              borderColor: snake.seat === mySeat ? snake.color : "var(--border)",
              background: "var(--surface)",
              opacity: snake.alive ? 1 : 0.55,
            }}
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: snake.color }} />
            <span className="min-w-0 flex-1 truncate text-sm">
              {snake.name}
              {snake.seat === mySeat && <span className="muted"> (you)</span>}
            </span>
            <span className="text-sm font-semibold">{snake.score}</span>
            <span className="text-[10px] uppercase" style={{ color: snake.alive ? "var(--success)" : "var(--danger)" }}>
              {snake.alive ? "Alive" : "Out"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
