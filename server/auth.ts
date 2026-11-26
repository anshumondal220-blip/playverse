import { q, genPlayerId, ensureStats, selfUser, touch, type UserRow } from "./db";
import { json, fail, readJson, readCookie, cookieString, redirect, rateLimit, clientIp } from "./http";

export const PORT = Number(process.env.PLAYVERSE_PORT || 8788);
export const IS_PROD = process.env.NODE_ENV === "production";
export const APP_URL = (
  process.env.APP_URL || (process.env.NODE_ENV === "production" ? `http://localhost:${PORT}` : "http://localhost:5173")
).replace(/\/$/, "");
export const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
export const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "";
export const GOOGLE_ENABLED = Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);
export const SECURE_COOKIES = APP_URL.startsWith("https://");

const SESSION_COOKIE = "pv_session";
const STATE_COOKIE = "pv_oauth_state";
const SESSION_DAYS = 30;

export const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

function sha256(value: string): string {
  return new Bun.CryptoHasher("sha256").update(value).digest("hex");
}

export function createSession(userId: string): string {
  const token = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, "");
  const now = Date.now();
  q("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(
    sha256(token),
    userId,
    now,
    now + SESSION_DAYS * 864e5,
  );
  return cookieString(SESSION_COOKIE, token, {
    maxAge: SESSION_DAYS * 86400,
    secure: SECURE_COOKIES,
    sameSite: "Lax",
  });
}

export function destroySession(req: Request): string {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) q("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
  return cookieString(SESSION_COOKIE, "", { maxAge: 0, secure: SECURE_COOKIES });
}

export function sessionUser(req: Request): UserRow | null {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  const row = q(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).get(sha256(token), Date.now()) as UserRow | null;
  if (!row) return null;
  if (Date.now() - row.last_seen > 60_000) touch(row.id);
  return row;
}

export function requireUser(req: Request): UserRow | null {
  const user = sessionUser(req);
  if (!user || user.is_banned) return null;
  return user;
}

function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email) && email.length <= 190;
}

function validUsername(name: string): boolean {
  return /^[a-zA-Z0-9_]{3,16}$/.test(name);
}

const AVATAR_IDS = ["nova", "ember", "frost", "mint", "solar", "venom", "royal", "rose", "steel", "matrix"];

function usernameTaken(username: string): boolean {
  return !!q("SELECT 1 FROM users WHERE username_lower = ?").get(username.toLowerCase());
}

function createUser(opts: {
  email: string;
  username: string;
  passwordHash?: string | null;
  googleSub?: string | null;
  avatar?: string;
}): UserRow {
  const id = genPlayerId();
  const now = Date.now();
  const isFirst = (q("SELECT COUNT(*) AS c FROM users").get() as any).c === 0;
  const isAdmin = isFirst || ADMIN_EMAILS.includes(opts.email.toLowerCase()) ? 1 : 0;
  const avatar = opts.avatar && AVATAR_IDS.includes(opts.avatar) ? opts.avatar : "nova";
  q(
    `INSERT INTO users (id, email, password_hash, google_sub, username, username_lower, avatar, is_admin, created_at, last_seen)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    opts.email.toLowerCase(),
    opts.passwordHash ?? null,
    opts.googleSub ?? null,
    opts.username,
    opts.username.toLowerCase(),
    avatar,
    isAdmin,
    now,
    now,
  );
  ensureStats(id);
  return q("SELECT * FROM users WHERE id = ?").get(id) as UserRow;
}

export async function handleAuth(req: Request, url: URL): Promise<Response | null> {
  const path = url.pathname;

  if (path === "/api/auth/config" && req.method === "GET") {
    return json({
      googleEnabled: GOOGLE_ENABLED,
      resetLinkInResponse: true,
      appUrl: APP_URL,
    });
  }

  if (path === "/api/auth/register" && req.method === "POST") {
    if (!rateLimit(`register:${clientIp(req)}`, 10, 60_000)) return fail("Too many attempts. Try again shortly.", 429);
    const body = await readJson<{ email?: string; username?: string; password?: string }>(req);
    const email = (body?.email || "").trim().toLowerCase();
    const username = (body?.username || "").trim();
    const password = body?.password || "";

    if (!validEmail(email)) return fail("Enter a valid email address.");
    if (!validUsername(username))
      return fail("Username must be 3-16 characters: letters, numbers or underscores.");
    if (password.length < 8) return fail("Password must be at least 8 characters.");
    if (q("SELECT 1 FROM users WHERE email = ?").get(email)) return fail("An account with that email already exists.", 409);
    if (usernameTaken(username)) return fail("That username is taken. Try another.", 409);

    const hash = await Bun.password.hash(password, { algorithm: "argon2id" });
    const user = createUser({ email, username, passwordHash: hash });
    return json({ user: selfUser(user) }, 201, { "set-cookie": createSession(user.id) });
  }

  if (path === "/api/auth/login" && req.method === "POST") {
    if (!rateLimit(`login:${clientIp(req)}`, 15, 60_000)) return fail("Too many attempts. Try again shortly.", 429);
    const body = await readJson<{ email?: string; password?: string }>(req);
    const email = (body?.email || "").trim().toLowerCase();
    const password = body?.password || "";
    if (!email || !password) return fail("Enter your email and password.");

    const user = q("SELECT * FROM users WHERE email = ?").get(email) as UserRow | null;
    if (!user || !user.password_hash) {
      if (user && !user.password_hash) return fail("This account uses Google sign-in. Continue with Google.");
      return fail("Incorrect email or password.", 401);
    }
    const ok = await Bun.password.verify(password, user.password_hash);
    if (!ok) return fail("Incorrect email or password.", 401);
    if (user.is_banned) return fail("This account has been suspended. Contact support.", 403);
    return json({ user: selfUser(user) }, 200, { "set-cookie": createSession(user.id) });
  }

  if (path === "/api/auth/logout" && req.method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": destroySession(req) });
  }

  // ---- Google OAuth 2.0 (authorization code flow) ----
  if (path === "/api/auth/google" && req.method === "GET") {
    if (!GOOGLE_ENABLED) {
      return fail(
        "Google sign-in is not configured on this server yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the .env file, then restart. Email and password sign-in works right now.",
        503,
      );
    }
    const state = crypto.randomUUID().replace(/-/g, "");
    const params = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: `${APP_URL}/api/auth/google/callback`,
      response_type: "code",
      scope: "openid email profile",
      state,
      access_type: "online",
      prompt: "select_account",
    });
    return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, [
      cookieString(STATE_COOKIE, state, { maxAge: 600, secure: SECURE_COOKIES, sameSite: "Lax" }),
    ]);
  }

  if (path === "/api/auth/google/callback" && req.method === "GET") {
    const failRedirect = (msg: string) => redirect(`${APP_URL}/login?error=${encodeURIComponent(msg)}`);
    if (!GOOGLE_ENABLED) return failRedirect("Google sign-in is not configured.");
    const error = url.searchParams.get("error");
    if (error) return failRedirect("Google sign-in was cancelled.");
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const savedState = readCookie(req, STATE_COOKIE);
    if (!code || !state || !savedState || state !== savedState) {
      return failRedirect("Google sign-in failed a security check. Please try again.");
    }

    try {
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: GOOGLE_CLIENT_ID,
          client_secret: GOOGLE_CLIENT_SECRET,
          redirect_uri: `${APP_URL}/api/auth/google/callback`,
          grant_type: "authorization_code",
        }),
      });
      if (!tokenRes.ok) {
        console.error("Google token exchange failed", await tokenRes.text());
        return failRedirect("Google sign-in failed. Please try again.");
      }
      const tokens = (await tokenRes.json()) as { access_token?: string; id_token?: string };
      if (!tokens.access_token) return failRedirect("Google did not return an access token.");

      const infoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { authorization: `Bearer ${tokens.access_token}` },
      });
      if (!infoRes.ok) return failRedirect("Could not read your Google profile.");
      const info = (await infoRes.json()) as {
        sub: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
        picture?: string;
      };
      if (!info.email) return failRedirect("Your Google account has no email address.");

      let user = q("SELECT * FROM users WHERE google_sub = ?").get(info.sub) as UserRow | null;
      if (!user) {
        user = q("SELECT * FROM users WHERE email = ?").get(info.email.toLowerCase()) as UserRow | null;
        if (user) {
          q("UPDATE users SET google_sub = ? WHERE id = ?").run(info.sub, user.id);
        }
      }
      if (!user) {
        let base = (info.name || info.email.split("@")[0]).replace(/[^a-zA-Z0-9_]/g, "").slice(0, 12) || "player";
        if (base.length < 3) base = `player${base}`;
        let username = base;
        let i = 1;
        while (usernameTaken(username)) username = `${base}${i++}`.slice(0, 16);
        user = createUser({ email: info.email, username, googleSub: info.sub, avatar: "frost" });
      }
      if (user.is_banned) return failRedirect("This account has been suspended.");

      touch(user.id);
      return redirect(`${APP_URL}/app?welcome=1`, [
        createSession(user.id),
        cookieString(STATE_COOKIE, "", { maxAge: 0 }),
      ]);
    } catch (err) {
      console.error("Google OAuth error", err);
      return failRedirect("Google sign-in could not be completed. Please try again.");
    }
  }

  // ---- Password reset ----
  if (path === "/api/auth/forgot" && req.method === "POST") {
    if (!rateLimit(`forgot:${clientIp(req)}`, 8, 60_000)) return fail("Too many attempts. Try again shortly.", 429);
    const body = await readJson<{ email?: string }>(req);
    const email = (body?.email || "").trim().toLowerCase();
    if (!validEmail(email)) return fail("Enter a valid email address.");

    const user = q("SELECT * FROM users WHERE email = ?").get(email) as UserRow | null;
    if (!user) {
      // Do not reveal which emails exist.
      return json({ ok: true, message: "If that email is registered, a reset link has been created." });
    }
    if (!user.password_hash) {
      return json({
        ok: true,
        message: "If that email is registered, a reset link has been created.",
        hint: "This account signs in with Google, so a password is not needed.",
      });
    }
    const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    q("INSERT INTO password_resets (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
      sha256(token),
      user.id,
      Date.now() + 30 * 60_000,
      Date.now(),
    );
    const resetUrl = `${APP_URL}/reset/${token}`;
    console.log(`[password-reset] ${email} -> ${resetUrl}`);
    return json({
      ok: true,
      message: "Reset link created. Email delivery is not connected in this build, so use the secure link below.",
      resetUrl,
    });
  }

  if (path === "/api/auth/reset" && req.method === "POST") {
    const body = await readJson<{ token?: string; password?: string }>(req);
    const token = body?.token || "";
    const password = body?.password || "";
    if (password.length < 8) return fail("Password must be at least 8 characters.");
    const hash = sha256(token);
    const row = q("SELECT * FROM password_resets WHERE token_hash = ? AND used = 0").get(hash) as any;
    if (!row || row.expires_at < Date.now()) return fail("This reset link is invalid or has expired.", 400);
    const pwHash = await Bun.password.hash(password, { algorithm: "argon2id" });
    q("UPDATE users SET password_hash = ? WHERE id = ?").run(pwHash, row.user_id);
    q("UPDATE password_resets SET used = 1 WHERE token_hash = ?").run(hash);
    q("DELETE FROM sessions WHERE user_id = ?").run(row.user_id);
    return json({ ok: true, message: "Password updated. You can sign in now." });
  }

  if (path === "/api/me" && req.method === "GET") {
    const user = requireUser(req);
    if (!user) return fail("Not signed in.", 401);
    return json({ user: selfUser(user) });
  }

  return null;
}
