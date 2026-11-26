export interface GameStats {
  game: string;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  rating: number;
  bestScore: number;
  winRate: number;
}

export interface Achievement {
  code: string;
  name: string;
  desc: string;
  emoji: string;
  xp: number;
}

import type { SnakeArena } from "../../shared/snakeArena";

export interface User {
  id: string;
  username: string;
  avatar: string;
  bio: string;
  xp: number;
  level: number;
  isAdmin: boolean;
  theme: string;
  createdAt: number;
  lastSeen: number;
  stats: Record<string, GameStats>;
  totals: { played: number; wins: number; losses: number; winRate: number };
  rank: number;
  achievements: string[];
  bestStreak: number;
  email?: string;
  hasPassword?: boolean;
  hasGoogle?: boolean;
}

export interface MatchSummary {
  id: string;
  game: string;
  mode: string;
  winnerId: string | null;
  outcome: string;
  score: number;
  ratingBefore: number;
  ratingAfter: number;
  playedAt: number;
  duration: number;
  result: any;
  opponents: { id: string | null; username: string | null; avatar: string | null; is_bot: number; outcome: string }[];
}

export interface Challenge {
  code: string;
  title: string;
  target: number;
  xp: number;
  progress: number;
  done: boolean;
  claimed: boolean;
}

export interface NotificationItem {
  id: number;
  kind: string;
  body: string;
  link: string | null;
  read: boolean;
  at: number;
}

export interface Friend {
  friendshipId: number;
  id: string;
  username: string;
  avatar: string;
  online: boolean;
  xp: number;
  level: number;
  lastSeen: number;
  rating: number;
  wins: number;
  incoming: boolean;
  since: number;
}

export interface Relation {
  status: "none" | "friends" | "pending";
  id: number | null;
  incoming: boolean;
}

export interface PlayerResult {
  id: string;
  username: string;
  avatar: string;
  level: number;
  rating: number;
  online: boolean;
  relation: Relation;
}

export interface RoomSeat {
  userId: string | null;
  name: string;
  avatar: string;
  seat: number;
  isBot: boolean;
  connected: boolean;
  level: number;
  rating: number;
  botLevel?: string;
}

export interface RoomChat {
  id: string;
  userId: string;
  name: string;
  avatar: string;
  body: string;
  at: number;
}

export interface RoomResult {
  kind: "chess" | "ludo" | "snake";
  reason?: string;
  winnerId: string | null;
  winnerSeat: number | null;
  winnerName?: string;
  ratings: Record<string, { before: number; after: number }>;
  pgn?: string;
  scores?: { seat: number; name: string; score: number }[];
  matchId: string;
}

export interface RoomState {
  code: string;
  game: "chess" | "ludo" | "snake";
  hostId: string;
  maxPlayers: number;
  status: "waiting" | "playing" | "finished";
  rated: boolean;
  createdAt: number;
  startedAt: number;
  youSeat: number | null;
  seats: RoomSeat[];
  chat: RoomChat[];
  chess: {
    fen: string;
    turn: "w" | "b";
    history: { san: string; from: string; to: string; color: "w" | "b" }[];
    clocks: { w: number; b: number } | null;
    timeControl: number | null;
    lastMove: { from: string; to: string } | null;
    inCheck: boolean;
    gameOver: boolean;
  } | null;
  ludo: any;
  snake: SnakeArena | null;
  result: RoomResult | null;
  rematchVotes: string[];
}
