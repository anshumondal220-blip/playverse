import { Link } from "react-router-dom";
import { ArrowRight, Crown, Dices, Activity, Zap } from "lucide-react";

const GAMES = [
  { to: "/chess", name: "Chess", icon: Crown, accent: "#8b5cf6", blurb: "Full rules with three AI levels, or invite a friend with a room code and play live." },
  { to: "/ludo", name: "Ludo", icon: Dices, accent: "#f59e0b", blurb: "2–4 players. Host a table for your friends or take on three bots. Roll, race, capture." },
  { to: "/snake", name: "Snake", icon: Activity, accent: "#22d3ee", blurb: "Solo high-score runs with three difficulties and touch controls." },
];

export default function DemoLanding() {
  return (
    <div className="space-y-16">
      <section className="grid items-center gap-10 pt-8 lg:grid-cols-[1.05fr_0.95fr] lg:pt-14">
        <div className="animate-fade-up">
          <span className="chip" style={{ borderColor: "var(--accent-soft)", color: "var(--accent-2)" }}>
            <Zap size={12} /> Real accounts · live rooms · trackable stats
          </span>
          <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.05] sm:text-5xl lg:text-6xl">
            One universe.
            <br />
            <span style={{ background: "linear-gradient(100deg, #a78bfa, #22d3ee 60%, #f59e0b)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
              Three legendary games.
            </span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed muted sm:text-lg">
            Play Chess, Ludo and Snake right here — solo against the computer, or online with friends by sharing a room link.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/chess" className="btn btn-primary !px-6 !py-3 !text-base">
              Play Chess <ArrowRight size={17} />
            </Link>
            <Link to="/ludo" className="btn btn-outline !px-5 !py-3">Play Ludo</Link>
            <Link to="/snake" className="btn btn-outline !px-5 !py-3">Play Snake</Link>
          </div>
          <p className="mt-6 text-xs muted">
            Online rooms sync through the PLAYVERSE server, so everyone sees the same board. Open Chess or Ludo and pick “Play online”.
          </p>
        </div>
        <div className="card animate-fade-up delay-2 overflow-hidden p-6 text-center">
          <div className="grid grid-cols-8 overflow-hidden rounded-lg" style={{ border: "1px solid var(--border)" }}>
            {Array.from({ length: 64 }).map((_, i) => (
              <div key={i} className="aspect-square" style={{ background: (Math.floor(i / 8) + i) % 2 === 0 ? "#e2e8f5" : "#64748b" }} />
            ))}
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-6 font-display text-2xl font-bold sm:text-3xl">Pick your arena</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {GAMES.map((game, i) => (
            <Link key={game.name} to={game.to} className={`card card-pad group animate-fade-up delay-${i + 1} transition hover:-translate-y-1`} style={{ borderColor: `${game.accent}33` }}>
              <span className="grid h-11 w-11 place-items-center rounded-xl" style={{ background: `${game.accent}1f`, color: game.accent }}>
                <game.icon size={20} />
              </span>
              <h3 className="mt-3 font-display text-lg font-bold">{game.name}</h3>
              <p className="mt-1.5 text-sm leading-relaxed muted">{game.blurb}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-xs muted transition group-hover:translate-x-0.5">Play <ArrowRight size={12} /></span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}