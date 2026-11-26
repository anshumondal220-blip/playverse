import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound, LogOut, Moon, ShieldCheck, Sun } from "lucide-react";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { useToast } from "../lib/toast";
import { api } from "../lib/api";
import { Avatar, Spinner } from "../components/ui";

export default function Settings() {
  const { user, logout, refresh } = useAuth();
  const { theme, setTheme } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (next !== confirm) return toast.error("New passwords do not match.");
    setBusy(true);
    try {
      await api("/api/me/password", { method: "POST", body: { current, next } });
      toast.success("Password updated.");
      setCurrent("");
      setNext("");
      setConfirm("");
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setBusy(false);
    }
  }

  async function changeTheme(nextTheme: "dark" | "light") {
    setTheme(nextTheme);
    try {
      await api("/api/me", { method: "PATCH", body: { theme: nextTheme } });
    } catch {
      /* preference still applies locally */
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold">Settings</h2>
        <p className="mt-1 text-sm muted">Manage your account, appearance and security.</p>
      </div>

      <section className="card card-pad">
        <h3 className="font-display font-semibold">Account</h3>
        <div className="mt-4 flex items-center gap-3">
          <Avatar avatar={user.avatar} name={user.username} size={52} online />
          <div>
            <p className="font-semibold">{user.username}</p>
            <p className="font-mono text-[11px] muted">{user.id}</p>
          </div>
        </div>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5" style={{ background: "var(--surface)" }}>
            <dt className="muted">Email</dt>
            <dd className="truncate">{user.email}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5" style={{ background: "var(--surface)" }}>
            <dt className="muted">Google connected</dt>
            <dd>{user.hasGoogle ? "Yes — password not required" : "Not connected"}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5" style={{ background: "var(--surface)" }}>
            <dt className="muted">Password login</dt>
            <dd>{user.hasPassword ? "Enabled" : "Not set"}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5" style={{ background: "var(--surface)" }}>
            <dt className="muted">Player level</dt>
            <dd>Level {user.level} · {user.xp} XP</dd>
          </div>
        </dl>
      </section>

      <section className="card card-pad">
        <h3 className="font-display font-semibold">Appearance</h3>
        <p className="mt-1 text-sm muted">Pick the theme that suits your setup. Saved to your account.</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {[
            { id: "dark" as const, label: "Dark arena", icon: Moon },
            { id: "light" as const, label: "Light arena", icon: Sun },
          ].map((option) => (
            <button
              key={option.id}
              onClick={() => changeTheme(option.id)}
              className="rounded-xl border p-4 text-left transition"
              style={{
                borderColor: theme === option.id ? "var(--accent)" : "var(--border)",
                background: theme === option.id ? "var(--accent-soft)" : "var(--surface)",
              }}
            >
              <option.icon size={18} style={{ color: theme === option.id ? "var(--accent-2)" : "var(--muted)" }} />
              <p className="mt-2 text-sm font-semibold">{option.label}</p>
              <p className="text-[11px] muted">{option.id === "dark" ? "Deep navy, neon accents" : "Bright, high contrast"}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="card card-pad">
        <h3 className="font-display font-semibold">{user.hasPassword ? "Change password" : "Set a password"}</h3>
        <p className="mt-1 text-sm muted">
          {user.hasPassword
            ? "Use at least 8 characters. You will stay signed in on this device."
            : "Add a password so you can sign in without Google too."}
        </p>
        <form onSubmit={changePassword} className="mt-4 space-y-3">
          {user.hasPassword && (
            <div>
              <label className="label" htmlFor="current">Current password</label>
              <input
                id="current"
                type="password"
                className="input"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                required
                autoComplete="current-password"
              />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="new">New password</label>
              <input
                id="new"
                type="password"
                className="input"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                minLength={8}
                required
                autoComplete="new-password"
              />
            </div>
            <div>
              <label className="label" htmlFor="confirm">Confirm new password</label>
              <input
                id="confirm"
                type="password"
                className="input"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                minLength={8}
                required
                autoComplete="new-password"
              />
            </div>
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? <Spinner size={15} /> : <KeyRound size={15} />} Save password
          </button>
        </form>
      </section>

      <section className="card card-pad">
        <h3 className="font-display font-semibold">Privacy & security</h3>
        <div className="mt-3 space-y-2 text-sm muted">
          <p className="flex items-start gap-2">
            <ShieldCheck size={16} className="mt-0.5 shrink-0" style={{ color: "var(--success)" }} />
            Passwords are hashed with Argon2id. Google sign-in uses OAuth 2.0 — we never receive or store your Google password.
          </p>
          <p className="flex items-start gap-2">
            <ShieldCheck size={16} className="mt-0.5 shrink-0" style={{ color: "var(--success)" }} />
            In-game chat is rate limited and filtered. You can report any player from their profile.
          </p>
          <p className="flex items-start gap-2">
            <ShieldCheck size={16} className="mt-0.5 shrink-0" style={{ color: "var(--success)" }} />
            Sessions are HTTP-only cookies and expire after 30 days.
          </p>
        </div>
      </section>

      <section className="card card-pad">
        <h3 className="font-display font-semibold">Session</h3>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            className="btn btn-danger"
            onClick={async () => {
              await logout();
              navigate("/");
            }}
          >
            <LogOut size={15} /> Sign out
          </button>
        </div>
      </section>
    </div>
  );
}
