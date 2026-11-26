import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play, RotateCcw, Trophy } from "lucide-react";
import type { Difficulty } from "../../shared/constants";

const GRID = 20;
const SIZE = 600;
const CELL = SIZE / GRID;
const BASE_SPEED: Record<Difficulty, number> = { easy: 165, medium: 118, hard: 88 };
const MULTIPLIER: Record<Difficulty, number> = { easy: 1, medium: 1.5, hard: 2 };

type Point = { x: number; y: number };
type Status = "idle" | "running" | "paused" | "over";

interface Props {
  difficulty: Difficulty;
  bestScore: number;
  onGameOver: (score: number) => void;
}

function foodFor(snake: Point[]): Point {
  for (let i = 0; i < 500; i++) {
    const point = { x: Math.floor(Math.random() * GRID), y: Math.floor(Math.random() * GRID) };
    if (!snake.some((s) => s.x === point.x && s.y === point.y)) return point;
  }
  return { x: 0, y: 0 };
}

export function SnakeGame({ difficulty, bestScore, onGameOver }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const [finalScore, setFinalScore] = useState(0);
  const statusRef = useRef<Status>("idle");
  const scoreRef = useRef(0);
  const reportedRef = useRef(false);
  const cbRef = useRef(onGameOver);
  cbRef.current = onGameOver;
  const touchRef = useRef<{ x: number; y: number } | null>(null);

  const stateRef = useRef({
    snake: [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }] as Point[],
    prev: [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }] as Point[],
    dir: { x: 1, y: 0 },
    queue: [] as Point[],
    food: { x: 14, y: 10 } as Point,
    speed: BASE_SPEED.medium,
    lastStep: 0,
    eaten: 0,
    started: false,
    alive: true,
  });

  const setPhase = useCallback((next: Status) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const reset = useCallback(() => {
    const snake = [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }];
    stateRef.current = {
      snake,
      prev: snake.map((p) => ({ ...p })),
      dir: { x: 1, y: 0 },
      queue: [],
      food: foodFor(snake),
      speed: BASE_SPEED[difficulty],
      lastStep: performance.now(),
      eaten: 0,
      started: false,
      alive: true,
    };
    scoreRef.current = 0;
    reportedRef.current = false;
    setScore(0);
    setFinalScore(0);
    setPhase("idle");
  }, [difficulty, setPhase]);

  useEffect(() => {
    reset();
  }, [reset]);

  const pushDir = useCallback((dir: Point) => {
    const s = stateRef.current;
    const current = s.queue.length ? s.queue[s.queue.length - 1] : s.dir;
    if (dir.x === -current.x && dir.y === -current.y) return;
    if (dir.x === current.x && dir.y === current.y) return;
    if (s.queue.length < 2) s.queue.push(dir);
    if (!s.started && s.alive) {
      s.started = true;
      s.lastStep = performance.now();
      setPhase("running");
    }
  }, [setPhase]);

  const start = useCallback(() => {
    const s = stateRef.current;
    if (!s.alive) return;
    s.started = true;
    s.lastStep = performance.now();
    setPhase("running");
  }, [setPhase]);

  const togglePause = useCallback(() => {
    if (statusRef.current === "running") setPhase("paused");
    else if (statusRef.current === "paused") {
      stateRef.current.lastStep = performance.now();
      setPhase("running");
    } else if (statusRef.current === "idle") start();
  }, [setPhase, start]);

  const die = useCallback(() => {
    const s = stateRef.current;
    s.alive = false;
    s.started = false;
    setFinalScore(scoreRef.current);
    setPhase("over");
    if (!reportedRef.current) {
      reportedRef.current = true;
      cbRef.current(scoreRef.current);
    }
  }, [setPhase]);

  // Keyboard controls
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const map: Record<string, Point> = {
        ArrowUp: { x: 0, y: -1 },
        ArrowDown: { x: 0, y: 1 },
        ArrowLeft: { x: -1, y: 0 },
        ArrowRight: { x: 1, y: 0 },
        w: { x: 0, y: -1 },
        s: { x: 0, y: 1 },
        a: { x: -1, y: 0 },
        d: { x: 1, y: 0 },
      };
      if (map[event.key] || map[event.key?.toLowerCase()]) {
        event.preventDefault();
        pushDir(map[event.key] ?? map[event.key.toLowerCase()]);
        return;
      }
      if (event.key === " " || event.key === "p" || event.key === "P") {
        event.preventDefault();
        if (statusRef.current === "over") reset();
        else togglePause();
      }
      if (event.key === "r" || event.key === "R") reset();
    };
    window.addEventListener("keydown", onKey, { passive: false });
    return () => window.removeEventListener("keydown", onKey);
  }, [pushDir, togglePause, reset]);

  // Game loop
  useEffect(() => {
    let raf = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const loop = (now: number) => {
      const s = stateRef.current;

      if (statusRef.current === "running" && s.alive && s.started) {
        while (now - s.lastStep >= s.speed) {
          s.lastStep += s.speed;
          if (s.queue.length) {
            const next = s.queue.shift()!;
            if (!(next.x === -s.dir.x && next.y === -s.dir.y)) s.dir = next;
          }
          s.prev = s.snake.map((p) => ({ ...p }));
          const head = { x: s.snake[0].x + s.dir.x, y: s.snake[0].y + s.dir.y };
          const hitsWall = head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID;
          const hitsSelf = s.snake.some((p, i) => i < s.snake.length - 1 && p.x === head.x && p.y === head.y);
          if (hitsWall || hitsSelf) {
            die();
            break;
          }
          s.snake.unshift(head);
          if (head.x === s.food.x && head.y === s.food.y) {
            s.eaten += 1;
            scoreRef.current += Math.round(10 * MULTIPLIER[difficulty]);
            setScore(scoreRef.current);
            s.food = foodFor(s.snake);
            s.speed = Math.max(62, s.speed - 5);
          } else {
            s.snake.pop();
          }
        }
      }

      // ---- render ----
      const dark = document.documentElement.dataset.theme !== "light";
      const board = dark ? "#0a1024" : "#eef2ff";
      const line = dark ? "rgba(255,255,255,0.05)" : "rgba(15,23,42,0.06)";
      ctx.fillStyle = board;
      ctx.fillRect(0, 0, SIZE, SIZE);

      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      for (let i = 1; i < GRID; i++) {
        ctx.beginPath();
        ctx.moveTo(i * CELL, 0);
        ctx.lineTo(i * CELL, SIZE);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * CELL);
        ctx.lineTo(SIZE, i * CELL);
        ctx.stroke();
      }

      // food
      const pulse = 1 + Math.sin(now / 260) * 0.08;
      const fx = (s.food.x + 0.5) * CELL;
      const fy = (s.food.y + 0.5) * CELL;
      const glow = ctx.createRadialGradient(fx, fy, 2, fx, fy, CELL * 0.9 * pulse);
      glow.addColorStop(0, "rgba(248,113,113,0.55)");
      glow.addColorStop(1, "rgba(248,113,113,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(fx, fy, CELL * 0.9 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f43f5e";
      ctx.beginPath();
      ctx.arc(fx, fy, CELL * 0.32 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.beginPath();
      ctx.arc(fx - CELL * 0.1, fy - CELL * 0.1, CELL * 0.08, 0, Math.PI * 2);
      ctx.fill();

      // snake with interpolation
      const alpha = Math.min(1, Math.max(0, (now - s.lastStep) / s.speed));
      for (let i = s.snake.length - 1; i >= 0; i--) {
        const target = s.snake[i];
        const from = s.prev[i] ?? target;
        const x = from.x + (target.x - from.x) * alpha;
        const y = from.y + (target.y - from.y) * alpha;
        const t = i / Math.max(1, s.snake.length - 1);
        const r = Math.round(139 + (34 - 139) * (1 - t));
        const g = Math.round(92 + (211 - 92) * (1 - t));
        const b = Math.round(246 + (238 - 246) * (1 - t));
        ctx.fillStyle = i === 0 ? "#22d3ee" : `rgb(${r},${g},${b})`;
        const pad = i === 0 ? 2 : 3;
        const radius = i === 0 ? 9 : 7;
        const px = x * CELL + pad;
        const py = y * CELL + pad;
        const size = CELL - pad * 2;
        ctx.beginPath();
        ctx.roundRect(px, py, size, size, radius);
        ctx.fill();
      }

      // eyes
      if (s.snake.length) {
        const head = s.snake[0];
        const from = s.prev[0] ?? head;
        const hx = (from.x + (head.x - from.x) * alpha + 0.5) * CELL;
        const hy = (from.y + (head.y - from.y) * alpha + 0.5) * CELL;
        const ox = s.dir.y !== 0 ? CELL * 0.16 : s.dir.x * CELL * 0.12;
        const oy = s.dir.x !== 0 ? CELL * 0.16 : s.dir.y * CELL * 0.12;
        ctx.fillStyle = "#0b1020";
        ctx.beginPath();
        ctx.arc(hx + ox, hy + oy, 2.6, 0, Math.PI * 2);
        ctx.arc(hx - ox, hy - oy, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }

      if (statusRef.current === "paused" || statusRef.current === "over" || statusRef.current === "idle") {
        ctx.fillStyle = "rgba(5,8,18,0.45)";
        ctx.fillRect(0, 0, SIZE, SIZE);
      }

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [die, difficulty]);

  const difficultyLabel = difficulty[0].toUpperCase() + difficulty.slice(1);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="chip" style={{ color: "var(--accent-2)" }}>
            {difficultyLabel}
          </span>
          <span className="chip">
            <Trophy size={12} /> Best {Math.max(bestScore, finalScore)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="rounded-xl px-3 py-1.5 text-center" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
            <p className="text-[10px] uppercase tracking-wider muted">Score</p>
            <p className="font-display text-lg font-bold leading-none">{score}</p>
          </div>
          <button className="btn btn-outline !p-2.5" onClick={togglePause} aria-label="Pause">
            {status === "running" ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button className="btn btn-outline !p-2.5" onClick={reset} aria-label="Restart">
            <RotateCcw size={16} />
          </button>
        </div>
      </div>

      <div
        className="relative mx-auto w-full max-w-[560px] select-none"
        onTouchStart={(e) => {
          const touch = e.changedTouches[0];
          touchRef.current = { x: touch.clientX, y: touch.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchRef.current;
          if (!start) return;
          const touch = e.changedTouches[0];
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
          pushDir(Math.abs(dx) > Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) });
        }}
      >
        <canvas
          ref={canvasRef}
          width={SIZE}
          height={SIZE}
          className="aspect-square w-full rounded-2xl"
          style={{ border: "1px solid var(--border-strong)", boxShadow: "0 30px 70px -40px rgba(0,0,0,0.8)" }}
        />

        {status === "idle" && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl p-6 text-center">
            <div>
              <p className="font-display text-xl font-bold">Ready to slither?</p>
              <p className="mt-1 text-sm muted">Arrow keys / WASD or swipe to steer.</p>
              <button className="btn btn-primary mt-4" onClick={start}>
                <Play size={15} /> Start game
              </button>
            </div>
          </div>
        )}

        {status === "paused" && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl p-6 text-center">
            <div>
              <p className="font-display text-xl font-bold">Paused</p>
              <button className="btn btn-primary mt-4" onClick={togglePause}>
                <Play size={15} /> Resume
              </button>
            </div>
          </div>
        )}

        {status === "over" && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl p-6 text-center">
            <div className="animate-pop">
              <p className="font-display text-2xl font-bold">Game over</p>
              <p className="mt-1 text-sm muted">
                You scored <span className="font-semibold" style={{ color: "var(--accent-2)" }}>{finalScore}</span> points
              </p>
              <p className="mt-1 text-xs muted">Longest run: {Math.max(bestScore, finalScore)}</p>
              <button className="btn btn-primary mt-4" onClick={reset}>
                <RotateCcw size={15} /> Play again
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="mx-auto grid w-40 grid-cols-3 gap-1.5 sm:hidden">
        <span />
        <button className="btn btn-outline !p-3" onClick={() => pushDir({ x: 0, y: -1 })} aria-label="Up">
          <ArrowUp size={18} />
        </button>
        <span />
        <button className="btn btn-outline !p-3" onClick={() => pushDir({ x: -1, y: 0 })} aria-label="Left">
          <ArrowLeft size={18} />
        </button>
        <button className="btn btn-outline !p-3" onClick={() => pushDir({ x: 0, y: 1 })} aria-label="Down">
          <ArrowDown size={18} />
        </button>
        <button className="btn btn-outline !p-3" onClick={() => pushDir({ x: 1, y: 0 })} aria-label="Right">
          <ArrowRight size={18} />
        </button>
      </div>
    </div>
  );
}
