// Server-authoritative 4-player Snake arena. Pure functions so the arena state can
// be broadcast to every client and replayed identically.

export type SnakeDir = "up" | "down" | "left" | "right";

export const ARENA_W = 24;
export const ARENA_H = 20;
export const SNAKE_COLORS = ["#22d3ee", "#f472b6", "#a3e635", "#fbbf24"];
const MAX_TICKS = 2400;
const FOOD_SCORE = 10;

const VECTORS: Record<SnakeDir, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE: Record<SnakeDir, SnakeDir> = { up: "down", down: "up", left: "right", right: "left" };
const ALL_DIRS: SnakeDir[] = ["up", "down", "left", "right"];

export interface Point {
  x: number;
  y: number;
}

export interface ArenaSnake {
  seat: number;
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  body: Point[];
  dir: SnakeDir;
  pending: SnakeDir | null;
  alive: boolean;
  score: number;
}

export interface SnakeArena {
  w: number;
  h: number;
  tick: number;
  snakes: ArenaSnake[];
  foods: Point[];
  status: "playing" | "over";
  winnerSeat: number | null;
}

const SPAWNS: { body: Point[]; dir: SnakeDir }[] = [
  { body: [{ x: 3, y: 4 }, { x: 2, y: 4 }, { x: 1, y: 4 }], dir: "right" },
  { body: [{ x: 20, y: 15 }, { x: 21, y: 15 }, { x: 22, y: 15 }], dir: "left" },
  { body: [{ x: 3, y: 16 }, { x: 2, y: 16 }, { x: 1, y: 16 }], dir: "right" },
  { body: [{ x: 20, y: 3 }, { x: 21, y: 3 }, { x: 22, y: 3 }], dir: "left" },
];

function freeCell(state: SnakeArena): Point {
  for (let i = 0; i < 800; i++) {
    const point = { x: Math.floor(Math.random() * state.w), y: Math.floor(Math.random() * state.h) };
    const onSnake = state.snakes.some((s) => s.body.some((cell) => cell.x === point.x && cell.y === point.y));
    const onFood = state.foods.some((food) => food.x === point.x && food.y === point.y);
    if (!onSnake && !onFood) return point;
  }
  return { x: 0, y: 0 };
}

export function createSnakeArena(players: { seat: number; id: string; name: string; isBot: boolean }[]): SnakeArena {
  const arena: SnakeArena = {
    w: ARENA_W,
    h: ARENA_H,
    tick: 0,
    snakes: [],
    foods: [],
    status: "playing",
    winnerSeat: null,
  };
  players.slice(0, 4).forEach((player, index) => {
    const spawn = SPAWNS[index % SPAWNS.length];
    arena.snakes.push({
      seat: player.seat,
      id: player.id,
      name: player.name,
      color: SNAKE_COLORS[index % SNAKE_COLORS.length],
      isBot: player.isBot,
      body: spawn.body.map((cell) => ({ ...cell })),
      dir: spawn.dir,
      pending: null,
      alive: true,
      score: 0,
    });
  });
  for (let i = 0; i < 4; i++) arena.foods.push(freeCell(arena));
  return arena;
}

export function setSnakeDir(state: SnakeArena, seat: number, dir: SnakeDir): void {
  if (state.status !== "playing") return;
  if (!ALL_DIRS.includes(dir)) return;
  const snake = state.snakes.find((s) => s.seat === seat);
  if (!snake || !snake.alive) return;
  if (dir === OPPOSITE[snake.dir]) return;
  snake.pending = dir;
}

function closeArena(state: SnakeArena): SnakeArena {
  state.status = "over";
  const alive = state.snakes.filter((s) => s.alive);
  if (alive.length === 1) {
    state.winnerSeat = alive[0].seat;
  } else {
    const ranked = [...state.snakes].sort(
      (a, b) => b.score - a.score || b.body.length - a.body.length || a.seat - b.seat,
    );
    state.winnerSeat = ranked[0]?.seat ?? null;
  }
  return state;
}

export function eliminateSnake(state: SnakeArena, seat: number): SnakeArena {
  const next: SnakeArena = structuredClone(state);
  const snake = next.snakes.find((s) => s.seat === seat);
  if (snake) {
    snake.alive = false;
    snake.body = [];
  }
  const alive = next.snakes.filter((s) => s.alive);
  if (alive.length <= 1) closeArena(next);
  return next;
}

export function stepSnakeArena(state: SnakeArena): SnakeArena {
  if (state.status !== "playing") return state;
  const next: SnakeArena = structuredClone(state);
  next.tick += 1;

  const alive = next.snakes.filter((s) => s.alive);
  if (alive.length === 0) return closeArena(next);

  for (const snake of alive) {
    if (snake.pending && snake.pending !== OPPOSITE[snake.dir]) snake.dir = snake.pending;
    snake.pending = null;
  }

  const heads = new Map<number, Point>();
  for (const snake of alive) {
    const head = snake.body[0];
    heads.set(snake.seat, { x: head.x + VECTORS[snake.dir].x, y: head.y + VECTORS[snake.dir].y });
  }

  const eating = new Set<number>();
  for (const snake of alive) {
    const head = heads.get(snake.seat)!;
    if (next.foods.some((food) => food.x === head.x && food.y === head.y)) eating.add(snake.seat);
  }

  const dead = new Set<number>();
  for (const snake of alive) {
    const head = heads.get(snake.seat)!;
    if (head.x < 0 || head.y < 0 || head.x >= next.w || head.y >= next.h) {
      dead.add(snake.seat);
      continue;
    }
    // head-on collisions
    for (const other of alive) {
      if (other.seat === snake.seat) continue;
      const otherHead = heads.get(other.seat)!;
      if (otherHead.x === head.x && otherHead.y === head.y) dead.add(snake.seat);
    }
    // body collisions (a tail that moves away this tick is not a wall)
    for (const other of alive) {
      const cells = other.body;
      const usable = eating.has(other.seat) ? cells.length : Math.max(0, cells.length - 1);
      for (let i = 0; i < usable; i++) {
        if (cells[i].x === head.x && cells[i].y === head.y) {
          dead.add(snake.seat);
          break;
        }
      }
    }
  }

  for (const snake of next.snakes) {
    if (!snake.alive) continue;
    if (dead.has(snake.seat)) {
      snake.alive = false;
      snake.body = [];
      continue;
    }
    const head = heads.get(snake.seat)!;
    snake.body.unshift(head);
    if (eating.has(snake.seat)) snake.score += FOOD_SCORE;
    else snake.body.pop();
  }

  next.foods = next.foods.filter((food) => {
    for (const snake of next.snakes) {
      if (snake.alive && eating.has(snake.seat)) {
        const head = snake.body[0];
        if (head.x === food.x && head.y === food.y) return false;
      }
    }
    return true;
  });

  const remaining = next.snakes.filter((s) => s.alive).length;
  const targetFoods = Math.max(3, remaining + 1);
  while (next.foods.length < targetFoods) next.foods.push(freeCell(next));

  if (remaining <= 1 || next.tick >= MAX_TICKS) return closeArena(next);
  return next;
}

function cellBlocked(state: SnakeArena, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= state.w || y >= state.h) return true;
  return state.snakes.some(
    (snake) => snake.alive && snake.body.some((cell) => cell.x === x && cell.y === y),
  );
}

/** Greedy-but-cautious bot: chase the nearest food, never turn into a wall or body. */
export function chooseSnakeBotDir(state: SnakeArena, seat: number): SnakeDir {
  const snake = state.snakes.find((s) => s.seat === seat);
  if (!snake || !snake.alive) return "up";
  const head = snake.body[0];

  const target = state.foods.reduce<Point | null>((best, food) => {
    const dist = Math.abs(food.x - head.x) + Math.abs(food.y - head.y);
    if (!best) return food;
    const bestDist = Math.abs(best.x - head.x) + Math.abs(best.y - head.y);
    return dist < bestDist ? food : best;
  }, null);

  const options = ALL_DIRS.filter(
    (dir) =>
      dir !== OPPOSITE[snake.dir] &&
      !cellBlocked(state, head.x + VECTORS[dir].x, head.y + VECTORS[dir].y),
  );
  if (!options.length) return snake.dir;
  if (!target) return options[Math.floor(Math.random() * options.length)];

  options.sort((a, b) => {
    const da = Math.abs(target.x - (head.x + VECTORS[a].x)) + Math.abs(target.y - (head.y + VECTORS[a].y));
    const db = Math.abs(target.x - (head.x + VECTORS[b].x)) + Math.abs(target.y - (head.y + VECTORS[b].y));
    return da - db;
  });
  return options[0];
}
