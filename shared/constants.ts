export const AVATARS = [
  { id: "nova", from: "#8b5cf6", to: "#22d3ee" },
  { id: "ember", from: "#f97316", to: "#ef4444" },
  { id: "frost", from: "#38bdf8", to: "#6366f1" },
  { id: "mint", from: "#34d399", to: "#059669" },
  { id: "solar", from: "#facc15", to: "#f97316" },
  { id: "venom", from: "#a3e635", to: "#14b8a6" },
  { id: "royal", from: "#c084fc", to: "#7c3aed" },
  { id: "rose", from: "#fb7185", to: "#be123c" },
  { id: "steel", from: "#94a3b8", to: "#475569" },
  { id: "matrix", from: "#22c55e", to: "#0ea5e9" },
] as const;

export const AVATAR_IDS = AVATARS.map((a) => a.id);
export type AvatarId = (typeof AVATARS)[number]["id"];

export function avatarGradient(id: string): [string, string] {
  const found = AVATARS.find((a) => a.id === id);
  return found ? [found.from, found.to] : [AVATARS[0].from, AVATARS[0].to];
}

export const GAME_META = {
  chess: { name: "Chess", tagline: "The classic duel of minds", accent: "#8b5cf6" },
  ludo: { name: "Ludo", tagline: "Roll, race and capture", accent: "#f59e0b" },
  snake: { name: "Snake", tagline: "Grow fast, don't bite", accent: "#22d3ee" },
} as const;

export type GameKey = keyof typeof GAME_META;

export interface AchievementDef {
  code: string;
  name: string;
  desc: string;
  emoji: string;
  xp: number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { code: "first_win", name: "First Blood", desc: "Win your first match on PLAYVERSE", emoji: "🩸", xp: 50 },
  { code: "played_10", name: "Regular", desc: "Play 10 matches", emoji: "🎮", xp: 60 },
  { code: "played_25", name: "Veteran", desc: "Play 25 matches", emoji: "🛡️", xp: 120 },
  { code: "chess_5", name: "Chess Tactician", desc: "Win 5 chess matches", emoji: "♞", xp: 150 },
  { code: "chess_1400", name: "Rising Star", desc: "Reach a 1400 chess rating", emoji: "⭐", xp: 200 },
  { code: "ludo_5", name: "Ludo Legend", desc: "Win 5 Ludo matches", emoji: "🎲", xp: 150 },
  { code: "snake_500", name: "Snake Charmer", desc: "Score 500 in Snake", emoji: "🐍", xp: 100 },
  { code: "snake_1500", name: "Serpent Master", desc: "Score 1500 in Snake", emoji: "👑", xp: 250 },
  { code: "streak_3", name: "On Fire", desc: "Win 3 matches in a row", emoji: "🔥", xp: 120 },
  { code: "friends_3", name: "Squad Goals", desc: "Add 3 friends", emoji: "🤝", xp: 80 },
  { code: "all_games", name: "All-Rounder", desc: "Play all three games", emoji: "🏅", xp: 100 },
];

export const ACHIEVEMENT_MAP = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.code, a]));

export function levelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1);
}

export function xpForLevel(level: number): number {
  return Math.pow(level - 1, 2) * 100;
}

export const CHAT_BLOCKED = [
  "fuck", "shit", "bitch", "asshole", "bastard", "dick", "cunt", "slut", "whore",
  "nigger", "nigga", "faggot", "retard", "rape", "kys",
];

export function cleanChat(text: string): string {
  let out = text;
  for (const word of CHAT_BLOCKED) {
    out = out.replace(new RegExp(word, "gi"), "*".repeat(word.length));
  }
  return out;
}

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
