import { Outlet, NavLink } from "react-router-dom";
import { LogIn, Moon, Sun, Zap } from "lucide-react";
import { useTheme } from "../lib/theme";
import { Avatar } from "../components/ui";
import { useAuth } from "./auth";

export default function DemoShell() {
  const { theme, toggle } = useTheme();
  const { profile } = useAuth();
  return (
    <div className="relative z-10 min-h-screen">
      <header className="mx-auto flex h-20 w-full max-w-6xl items-center justify-between px-5">
        <NavLink to="/" className="flex items-center gap-2.5">
          <span
            className="grid h-9 w-9 place-items-center rounded-xl text-white shadow-lg"
            style={{ background: "linear-gradient(135deg, #8b5cf6, #22d3ee)" }}
          >
            <Zap size={18} fill="currentColor" />
          </span>
          <span className="font-display text-lg font-bold">PLAYVERSE</span>
        </NavLink>
        <nav className="hidden items-center gap-1 sm:flex">
          {[
            { to: "/", label: "Home" },
            { to: "/chess", label: "Chess" },
            { to: "/ludo", label: "Ludo" },
            { to: "/snake", label: "Snake" },
            { to: "/profile", label: "Profile" },
          ].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `btn btn-ghost !px-3 !py-1.5 !text-xs ${isActive ? "!text-[var(--accent-2)]" : ""}`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {profile ? (
            <NavLink
              to="/profile"
              className="flex items-center gap-2 rounded-full py-0.5 pl-0.5 pr-1 transition hover:opacity-90"
              title={`${profile.user.username} · ${profile.user.xp} XP`}
            >
              <Avatar avatar={profile.user.avatar} name={profile.user.username} size={30} />
              <span className="hidden text-xs font-semibold sm:block">{profile.user.username}</span>
            </NavLink>
          ) : (
            <NavLink to="/profile" className="btn btn-outline !px-3 !py-1.5 !text-xs">
              <LogIn size={13} /> Sign in
            </NavLink>
          )}
          <button onClick={toggle} className="btn btn-ghost !p-2.5" aria-label="Toggle theme">
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-5 pb-20">
        <Outlet />
      </main>
      <footer className="border-t py-6" style={{ borderColor: "var(--border)" }}>
        <div className="mx-auto w-full max-w-6xl px-5 text-center text-xs muted">
          Accounts, live stats and online rooms · made by Anshu❤️
        </div>
      </footer>
    </div>
  );
}