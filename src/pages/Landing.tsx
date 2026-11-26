import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Crown,
  Dices,
  Globe2,
  MessagesSquare,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Swords,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { Logo } from "../components/Layout";
import { useTheme } from "../lib/theme";

const MINI_BOARD = [
  "♜ ♞ ♝ ♛ ♚ ♝ ♞ ♜",
  "♟ ♟ ♟ ♟ ♟ ♟ ♟ ♟",
  "                ",
  "                ",
  "                ",
  "                ",
  "♙ ♙ ♙ ♙ ♙ ♙ ♙ ♙",
  "♖ ♘ ♗ ♕ ♔ ♗ ♘ ♖",
];

const GAMES = [
  {
    to: "/app/play/chess",
    name: "Chess",
    icon: Crown,
    accent: "#8b5cf6",
    blurb: "Full rules, three AI levels, clocks, ratings and private rooms. Play the classic duel of minds.",
    preview: (
      <div className="grid grid-cols-4 gap-0 overflow-hidden rounded-lg" style={{ width: 132 }}>
        {Array.from({ length: 16 }).map((_, i) => (
          <div
            key={i}
            className="aspect-square"
            style={{ background: (Math.floor(i / 4) + i) % 2 === 0 ? "#e2e8f5" : "#64748b" }}
          />
        ))}
      </div>
    ),
  },
  {
    to: "/app/play/ludo",
    name: "Ludo",
    icon: Dices,
    accent: "#f59e0b",
    blurb: "Always 4 players, real dice, captures, safe squares and online friends. Roll, race and capture.",
    preview: (
      <div className="grid grid-cols-2 overflow-hidden rounded-lg" style={{ width: 120, height: 120 }}>
        <div style={{ background: "#ef4444" }} />
        <div style={{ background: "#22c55e" }} />
        <div style={{ background: "#3b82f6" }} />
        <div style={{ background: "#f59e0b" }} />
      </div>
    ),
  },
  {
    to: "/app/play/snake",
    name: "Snake",
    icon: Activity,
    accent: "#22d3ee",
    blurb: "4-player online arena plus solo high-score runs, with touch controls and persistent scores.",
    preview: (
      <svg viewBox="0 0 120 120" width={132} height={132} className="rounded-lg" style={{ background: "#0a1024" }}>
        <path d="M16 92 h30 v-26 h30 v-26 h28" fill="none" stroke="#22d3ee" strokeWidth="10" strokeLinecap="round" />
        <circle cx="104" cy="40" r="7" fill="#f43f5e" />
      </svg>
    ),
  },
];

const FEATURES = [
  { icon: Globe2, title: "True real-time play", text: "Server-authoritative matches over WebSockets — every move lands instantly for both players." },
  { icon: Trophy, title: "Real leaderboards", text: "Weekly, monthly and all-time rankings built from actual match results, with Elo ratings." },
  { icon: Users, title: "Friends & invites", text: "Find players by username or Player ID, invite them to a private room and chat in-match." },
  { icon: MessagesSquare, title: "Safe in-game chat", text: "Rate-limited messages with a content filter, plus one-tap player reporting." },
  { icon: Sparkles, title: "Profiles that mean something", text: "XP, levels, achievements and per-game stats that update the moment a match ends." },
  { icon: ShieldCheck, title: "Secure sign-in", text: "Google OAuth 2.0 and Argon2id-hashed passwords. Your Google password is never stored." },
];

export default function Landing() {
  const { user } = useAuth();
  const { theme, toggle } = useTheme();

  return (
    <div className="relative z-10 min-h-screen">
      <header className="mx-auto flex h-20 w-full max-w-6xl items-center justify-between px-5">
        <Logo />
        <div className="flex items-center gap-2">
          <button onClick={toggle} className="btn btn-ghost !p-2.5" aria-label="Toggle theme">
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {user ? (
            <Link to="/app" className="btn btn-primary">
              Dashboard <ArrowRight size={16} />
            </Link>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost">Sign in</Link>
              <Link to="/register" className="btn btn-primary">Play free</Link>
            </>
          )}
        </div>
      </header>

      <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pb-16 pt-8 lg:grid-cols-[1.05fr_0.95fr] lg:pt-16">
        <div className="animate-fade-up">
          <span className="chip" style={{ borderColor: "var(--accent-soft)", color: "var(--accent-2)" }}>
            <Zap size={12} /> Real-time multiplayer · free to play
          </span>
          <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.05] sm:text-5xl lg:text-6xl">
            One universe.
            <br />
            <span
              style={{
                background: "linear-gradient(100deg, #a78bfa, #22d3ee 60%, #f59e0b)",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
              }}
            >
              Three legendary games.
            </span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed muted sm:text-lg">
            Play Chess, Ludo and Snake against friends or the computer. Build your Player ID, climb the ranked
            ladder, earn achievements and keep every stat that matters.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to={user ? "/app" : "/register"} className="btn btn-primary !px-6 !py-3 !text-base">
              {user ? "Open dashboard" : "Create free account"} <ArrowRight size={17} />
            </Link>
            <Link to={user ? "/app/play/chess" : "/login"} className="btn btn-outline !px-5 !py-3">
              <Swords size={17} /> {user ? "Play now" : "I already have an account"}
            </Link>
          </div>
          <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-xs muted">
            <span className="flex items-center gap-1.5"><ShieldCheck size={14} /> Google OAuth 2.0</span>
            <span className="flex items-center gap-1.5"><Trophy size={14} /> Elo rated matches</span>
            <span className="flex items-center gap-1.5"><Users size={14} /> Private rooms</span>
          </div>
        </div>

        <div className="relative animate-fade-up delay-2">
          <div className="absolute -inset-8 -z-10 rounded-full blur-3xl" style={{ background: "radial-gradient(circle, rgba(139,92,246,0.35), transparent 65%)" }} />
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
              <div className="flex items-center gap-2 text-xs font-semibold">
                <span className="h-2 w-2 rounded-full" style={{ background: "var(--danger)" }} />
                <span className="h-2 w-2 rounded-full" style={{ background: "var(--warning)" }} />
                <span className="h-2 w-2 rounded-full" style={{ background: "var(--success)" }} />
                <span className="ml-2 muted">Live match · rapid</span>
              </div>
              <span className="chip">1 +0.00</span>
            </div>
            <div className="grid gap-4 p-4 sm:grid-cols-[1fr_auto]">
              <div className="grid grid-cols-8 overflow-hidden rounded-lg" style={{ border: "1px solid var(--border)" }}>
                {MINI_BOARD.flatMap((row, r) =>
                  row.split("").map((cell, c) =>
                    cell === " " ? (
                      <div key={`${r}-${c}`} className="aspect-square" style={{ background: (r + c) % 2 === 0 ? "#e2e8f5" : "#64748b" }} />
                    ) : (
                      <div
                        key={`${r}-${c}`}
                        className="aspect-square grid place-items-center text-[min(4vw,1.7rem)]"
                        style={{
                          background: (r + c) % 2 === 0 ? "#e2e8f5" : "#64748b",
                          color: r < 2 ? "#111827" : "#ffffff",
                          textShadow: r < 2 ? "none" : "0 0 1px #1e293b, 0 1px 0 #94a3b8",
                        }}
                      >
                        {cell}
                      </div>
                    ),
                  ),
                )}
              </div>
              <div className="flex flex-col gap-2 text-xs sm:w-40">
                {[
                  { name: "You", rating: 1420, color: "var(--accent-2)" },
                  { name: "Nova Bot", rating: 1385, color: "var(--muted)" },
                ].map((p, i) => (
                  <div key={p.name} className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                    <div className="flex items-center justify-between">
                      <span className="font-semibold" style={{ color: p.color }}>{p.name}</span>
                      <span className="muted">10:00</span>
                    </div>
                    <div className="mt-1 h-1 rounded-full" style={{ background: "var(--border)" }}>
                      <div className="h-full rounded-full" style={{ width: i === 0 ? "72%" : "58%", background: p.color }} />
                    </div>
                  </div>
                ))}
                <div className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border)" }}>
                  <p className="text-[10px] uppercase tracking-wide muted">Move history</p>
                  <p className="mt-1 font-mono text-[11px] leading-relaxed">1. e4 e5 2. Nf3 Nc6 3. Bb5 a6</p>
                </div>
              </div>
            </div>
          </div>
          <div className="card absolute -bottom-6 -left-4 hidden items-center gap-3 px-4 py-3 sm:flex">
            <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: "var(--accent-soft)", color: "var(--accent-2)" }}>
              <Trophy size={17} />
            </span>
            <div>
              <p className="text-xs font-semibold">Ranked ladder</p>
              <p className="text-[11px] muted">Weekly · monthly · all-time</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 pb-16">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold sm:text-3xl">Pick your arena</h2>
            <p className="mt-1 text-sm muted">Every game is fully playable — online, private rooms, or against the computer.</p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {GAMES.map((game, i) => (
            <Link
              key={game.name}
              to={game.to}
              className={`card card-pad group animate-fade-up delay-${i + 1} transition hover:-translate-y-1`}
              style={{ borderColor: `${game.accent}33` }}
            >
              <div className="mb-4 flex items-center justify-between">
                <span className="grid h-11 w-11 place-items-center rounded-xl" style={{ background: `${game.accent}1f`, color: game.accent }}>
                  <game.icon size={20} />
                </span>
                <span className="text-xs muted transition group-hover:translate-x-0.5">Play <ArrowRight size={12} className="inline" /></span>
              </div>
              <div className="mb-4 flex justify-center opacity-90">{game.preview}</div>
              <h3 className="font-display text-lg font-bold">{game.name}</h3>
              <p className="mt-1.5 text-sm leading-relaxed muted">{game.blurb}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 pb-20">
        <div className="mb-6">
          <h2 className="font-display text-2xl font-bold sm:text-3xl">Built like a real platform</h2>
          <p className="mt-1 text-sm muted">Not a demo board — a full account, matchmaking and stats system.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="card card-pad">
              <span className="mb-3 grid h-10 w-10 place-items-center rounded-xl" style={{ background: "var(--surface-hover)", color: "var(--accent-2)" }}>
                <feature.icon size={18} />
              </span>
              <h3 className="font-semibold">{feature.title}</h3>
              <p className="mt-1 text-sm leading-relaxed muted">{feature.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 pb-20">
        <div className="card relative overflow-hidden p-8 text-center sm:p-12">
          <div className="absolute inset-0 -z-10" style={{ background: "linear-gradient(120deg, rgba(139,92,246,0.18), rgba(34,211,238,0.12))" }} />
          <h2 className="font-display text-2xl font-bold sm:text-3xl">Your Player ID is waiting</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm muted">
            Create an account in seconds with Google or email. Your first match is one click away.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to={user ? "/app" : "/register"} className="btn btn-primary !px-6 !py-3">
              {user ? "Go to dashboard" : "Create account"} <ArrowRight size={16} />
            </Link>
            <Link to="/login" className="btn btn-outline !px-6 !py-3">Sign in</Link>
          </div>
        </div>
      </section>

      <footer className="border-t py-8" style={{ borderColor: "var(--border)" }}>
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-4 px-5 sm:flex-row">
          <Logo />
          <p className="text-xs muted">© {new Date().getFullYear()} PLAYVERSE. Play fair, have fun.</p>
          <div className="flex gap-4 text-xs muted">
            <Link to="/login" className="hover:underline">Sign in</Link>
            <Link to="/register" className="hover:underline">Create account</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
