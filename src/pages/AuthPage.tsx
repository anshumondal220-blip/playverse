import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, KeyRound, Mail, ShieldCheck, Sparkles, User as UserIcon } from "lucide-react";
import { useAuth } from "../lib/auth";
import { api, ApiError } from "../lib/api";
import { useToast } from "../lib/toast";
import { Logo } from "../components/Layout";
import { Spinner } from "../components/ui";

type Mode = "login" | "register" | "forgot" | "reset";

function GoogleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.4 29.3 35 24 35c-6.1 0-11-4.9-11-11s4.9-11 11-11c2.8 0 5.3 1 7.3 2.7l5.7-5.7C33.9 6.1 29.2 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c2.8 0 5.3 1 7.3 2.7l5.7-5.7C33.9 6.1 29.2 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.1 0 9.8-2 13.3-5.2l-6.1-5.2C29.2 35.3 26.7 36 24 36c-5.2 0-9.6-3.4-11.2-8.1l-6.5 5C9.6 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.2-4.1 5.5l6.1 5.2C40.9 35.6 44 30.4 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export default function AuthPage({ mode }: { mode: Mode }) {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const { token } = useParams();

  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(null);
  const [info, setInfo] = useState<{ message: string; resetUrl?: string } | null>(null);

  useEffect(() => {
    api<{ googleEnabled: boolean }>("/api/auth/config")
      .then((data) => setGoogleEnabled(data.googleEnabled))
      .catch(() => setGoogleEnabled(false));
  }, []);

  useEffect(() => {
    const oauthError = params.get("error");
    if (oauthError) setError(oauthError);
  }, [params]);

  useEffect(() => {
    if (user && mode !== "reset") navigate("/app", { replace: true });
  }, [user, mode, navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") {
        await login(email.trim(), password);
        navigate("/app");
      } else if (mode === "register") {
        if (password !== confirm) throw new Error("Passwords do not match.");
        await register(email.trim(), username.trim(), password);
        toast.success("Account created. Welcome to PLAYVERSE!");
        navigate("/app");
      } else if (mode === "forgot") {
        const data = await api<{ message: string; resetUrl?: string; hint?: string }>("/api/auth/forgot", {
          method: "POST",
          body: { email: email.trim() },
        });
        setInfo({ message: data.hint ? `${data.message} ${data.hint}` : data.message, resetUrl: data.resetUrl });
      } else if (mode === "reset") {
        if (password !== confirm) throw new Error("Passwords do not match.");
        const data = await api<{ message: string }>("/api/auth/reset", {
          method: "POST",
          body: { token, password },
        });
        toast.success(data.message);
        navigate("/login");
      }
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setError(null);
    if (googleEnabled === null) return;
    if (!googleEnabled) {
      setError(
        "Google sign-in needs one-time setup: add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the .env file and restart the server. Email sign-in works right now.",
      );
      return;
    }
    window.location.href = "/api/auth/google";
  }

  const heading =
    mode === "login" ? "Welcome back" : mode === "register" ? "Create your account" : mode === "forgot" ? "Reset password" : "Choose a new password";

  const sub =
    mode === "login"
      ? "Sign in to continue your climb up the ladder."
      : mode === "register"
        ? "One account for Chess, Ludo and Snake. Takes about 20 seconds."
        : mode === "forgot"
          ? "Enter your account email and we'll create a secure reset link."
          : "Set a new password for your PLAYVERSE account.";

  return (
    <div className="relative z-10 grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden border-r p-10 lg:flex" style={{ borderColor: "var(--border)" }}>
        <div className="absolute inset-0 -z-10" style={{ background: "linear-gradient(150deg, rgba(139,92,246,0.22), rgba(34,211,238,0.10) 55%, transparent)" }} />
        <Logo />
        <div>
          <h2 className="max-w-md font-display text-4xl font-extrabold leading-tight">
            The arena is open.
            <br />
            <span style={{ color: "var(--accent-2)" }}>Bring your best game.</span>
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-relaxed muted">
            Real-time chess with clocks. Ludo with real dice and captures. Snake with a high score worth chasing.
            All in one Player ID.
          </p>
          <div className="mt-8 grid max-w-sm gap-3">
            {[
              { icon: ShieldCheck, text: "Google OAuth 2.0 — no Google password is ever stored" },
              { icon: Sparkles, text: "XP, achievements and Elo ratings on every match" },
              { icon: Mail, text: "Email + password supported with secure reset links" },
            ].map((item) => (
              <div key={item.text} className="flex items-center gap-3 rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <item.icon size={17} style={{ color: "var(--accent-2)" }} />
                <span className="muted">{item.text}</span>
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs muted">© {new Date().getFullYear()} PLAYVERSE</p>
      </div>

      <div className="flex flex-col px-5 py-8 sm:px-10">
        <div className="flex items-center justify-between lg:hidden">
          <Logo />
          <Link to="/" className="btn btn-ghost !text-xs">
            <ArrowLeft size={14} /> Home
          </Link>
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="font-display text-3xl font-bold">{heading}</h1>
          <p className="mt-2 text-sm muted">{sub}</p>

          {error && (
            <div
              className="mt-5 rounded-xl border px-4 py-3 text-sm leading-relaxed"
              style={{ borderColor: "color-mix(in srgb, var(--danger) 35%, transparent)", background: "color-mix(in srgb, var(--danger) 10%, transparent)", color: "var(--danger)" }}
            >
              {error}
            </div>
          )}

          {info && (
            <div className="mt-5 rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <p>{info.message}</p>
              {info.resetUrl && (
                <a href={info.resetUrl} className="mt-2 block break-all font-medium underline" style={{ color: "var(--accent-2)" }}>
                  {info.resetUrl}
                </a>
              )}
            </div>
          )}

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === "register" && (
              <div>
                <label className="label" htmlFor="username">Username</label>
                <div className="relative">
                  <UserIcon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                  <input
                    id="username"
                    className="input !pl-9"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. knight_rider"
                    minLength={3}
                    maxLength={16}
                    required
                    autoComplete="username"
                  />
                </div>
                <p className="mt-1 text-[11px] muted">3–16 letters, numbers or underscores.</p>
              </div>
            )}

            {mode !== "reset" && (
              <div>
                <label className="label" htmlFor="email">Email</label>
                <div className="relative">
                  <Mail size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                  <input
                    id="email"
                    type="email"
                    className="input !pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                    autoComplete="email"
                  />
                </div>
              </div>
            )}

            {mode !== "forgot" && (
              <div>
                <label className="label" htmlFor="password">
                  {mode === "reset" ? "New password" : "Password"}
                </label>
                <div className="relative">
                  <KeyRound size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                  <input
                    id="password"
                    type="password"
                    className="input !pl-9"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    minLength={8}
                    required
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                  />
                </div>
              </div>
            )}

            {(mode === "register" || mode === "reset") && (
              <div>
                <label className="label" htmlFor="confirm">Confirm password</label>
                <input
                  id="confirm"
                  type="password"
                  className="input"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Repeat your password"
                  minLength={8}
                  required
                  autoComplete="new-password"
                />
              </div>
            )}

            {mode === "login" && (
              <div className="flex justify-end">
                <Link to="/forgot" className="text-xs font-medium hover:underline" style={{ color: "var(--accent-2)" }}>
                  Forgot password?
                </Link>
              </div>
            )}

            <button type="submit" className="btn btn-primary w-full !py-3" disabled={busy}>
              {busy ? <Spinner /> : null}
              {mode === "login" ? "Sign in" : mode === "register" ? "Create account" : mode === "forgot" ? "Create reset link" : "Update password"}
              {!busy && <ArrowRight size={16} />}
            </button>
          </form>

          {(mode === "login" || mode === "register") && (
            <>
              <div className="my-6 flex items-center gap-3 text-[11px] muted">
                <span className="h-px flex-1" style={{ background: "var(--border)" }} />
                OR
                <span className="h-px flex-1" style={{ background: "var(--border)" }} />
              </div>
              <button onClick={handleGoogle} className="btn btn-outline w-full !py-3">
                <GoogleIcon /> Continue with Google
              </button>
              {googleEnabled === false && (
                <p className="mt-2 text-center text-[11px] muted">
                  Google OAuth is implemented but needs your Google Cloud credentials in <code>.env</code>.
                </p>
              )}
              <p className="mt-6 text-center text-sm muted">
                {mode === "login" ? (
                  <>New here? <Link to="/register" className="font-semibold hover:underline" style={{ color: "var(--accent-2)" }}>Create an account</Link></>
                ) : (
                  <>Already have an account? <Link to="/login" className="font-semibold hover:underline" style={{ color: "var(--accent-2)" }}>Sign in</Link></>
                )}
              </p>
            </>
          )}

          {mode !== "login" && mode !== "register" && (
            <p className="mt-6 text-center text-sm muted">
              <Link to="/login" className="hover:underline" style={{ color: "var(--accent-2)" }}>
                Back to sign in
              </Link>
            </p>
          )}

          <p className="mt-8 flex items-center justify-center gap-1.5 text-center text-[11px] muted">
            <ShieldCheck size={13} /> Passwords are hashed with Argon2id and never stored in plain text.
          </p>
        </div>
      </div>
    </div>
  );
}
