import { useState } from "react";
import { Eye, EyeOff, LogIn, UserPlus, Zap } from "lucide-react";
import { Spinner } from "../components/ui";
import { useAuth } from "./auth";

export default function AuthScreen({ initialMode = "login" }: { initialMode?: "login" | "register" }) {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") await login(email.trim(), password);
      else await register(email.trim(), username.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-5 md:grid-cols-[1fr_1fr]">
      <section className="card card-pad">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl text-white" style={{ background: "linear-gradient(135deg, #8b5cf6, #22d3ee)" }}>
            <Zap size={17} fill="currentColor" />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold">PLAYVERSE account</h2>
            <p className="text-[11px] muted">Your stats, history and online seats stay with you.</p>
          </div>
        </div>

        <div className="mt-4 inline-flex rounded-xl p-1" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
          {(["login", "register"] as const).map((option) => (
            <button
              key={option}
              onClick={() => {
                setMode(option);
                setError(null);
              }}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold capitalize"
              style={mode === option ? { background: "var(--accent)", color: "#fff" } : { color: "var(--muted)" }}
            >
              {option === "login" ? "Sign in" : "Create account"}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="mt-4 space-y-3">
          <div>
            <label className="label" htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              className="input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </div>
          {mode === "register" && (
            <div>
              <label className="label" htmlFor="auth-username">Username</label>
              <input
                id="auth-username"
                className="input"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="3–16 letters or numbers"
                maxLength={16}
                autoComplete="username"
                required
              />
            </div>
          )}
          <div>
            <label className="label" htmlFor="auth-password">Password</label>
            <div className="relative">
              <input
                id="auth-password"
                className="input pr-10"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === "register" ? "At least 8 characters" : "Your password"}
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 muted hover:opacity-80"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {error && (
            <p className="rounded-lg px-3 py-2 text-xs" style={{ background: "color-mix(in srgb, var(--danger) 12%, transparent)", color: "var(--danger)" }}>
              {error}
            </p>
          )}

          <button className="btn btn-primary w-full !py-3" type="submit" disabled={busy}>
            {busy ? <Spinner size={16} /> : mode === "login" ? <LogIn size={16} /> : <UserPlus size={16} />}
            {mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        <p className="mt-3 text-[11px] leading-relaxed muted">
          Accounts are stored on the PLAYVERSE server. No email is ever sent — this deployment has no mail provider, so use any address you can remember.
        </p>
      </section>

      <section className="card card-pad space-y-3">
        <h3 className="font-display font-semibold">Why sign in?</h3>
        <ul className="space-y-2 text-sm muted">
          <li>• Your profile shows real wins, losses, best Snake score and win rate.</li>
          <li>• Match history and achievements follow your account, not this browser.</li>
          <li>• Online rooms seat you under your name and avatar automatically.</li>
          <li>• Friends can see who they are playing against.</li>
        </ul>
        <p className="text-[11px] muted">Guest play against bots still works without an account.</p>
      </section>
    </div>
  );
}
