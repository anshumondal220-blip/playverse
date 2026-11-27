// Wire format shared by the static demo client and the Cloudflare Worker that
// owns online rooms. Server-side room records are never sent to clients: the
// worker strips seat tokens and presence timestamps before responding.
import type { LudoState } from "./ludo";

export type OnlineGame = "chess" | "ludo";

export interface RoomSeatView {
  seat: number;
  name: string;
  avatar: string;
  online: boolean;
  isHost: boolean;
}

export interface ChessRoomState {
  fen: string;
  moves: { san: string; color: "w" | "b" }[];
  turn: "w" | "b";
  result: { winner: "w" | "b" | null; reason: string } | null;
  /** Remaining time per side in ms, already discounted for the current turn. */
  clocks: { w: number; b: number };
  /** Server timestamp (ms) when the side to move started thinking, null when paused. */
  turnStartedAt: number | null;
  /** Rematch votes, indexed by seat. */
  rematch: boolean[];
}

export interface RoomView {
  code: string;
  game: OnlineGame;
  status: "waiting" | "playing" | "over";
  maxPlayers: number;
  /** Seat of the requesting player. */
  seat: number;
  seats: (RoomSeatView | null)[];
  chess: ChessRoomState | null;
  ludo: LudoState | null;
  seq: number;
  serverNow: number;
}

export interface Session {
  code: string;
  token: string;
  seat: number;
}

export type RoomAction =
  | { type: "move"; from: string; to: string; promotion?: string }
  | { type: "pick"; token: number }
  | { type: "roll" }
  | { type: "resign" }
  | { type: "rematch" }
  | { type: "start" };

export interface CreateRoomBody {
  game: OnlineGame;
  name: string;
  avatar: string;
  maxPlayers?: number;
}

export interface JoinRoomBody {
  code: string;
  name: string;
  avatar: string;
  token?: string;
}

export interface ActionBody {
  code: string;
  action: RoomAction;
}

export function roomLink(game: OnlineGame, code: string): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#/${game}?join=${code}`;
}

export function seatColor(seat: number): "w" | "b" {
  return seat === 0 ? "w" : "b";
}
