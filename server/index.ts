import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { handleAuth, sessionUser, PORT } from "./auth";
import { handleApi } from "./api";
import {
  handleSocketMessage,
  registerConnection,
  startRoomLoop,
  unregisterConnection,
} from "./rooms";
import { fail, json } from "./http";
import { levelFromXp } from "../shared/constants";

const distDir = fileURLToPath(new URL("../dist/", import.meta.url));
const indexFile = join(distDir, "index.html");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".map": "application/json",
};

function securityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-frame-options", "SAMEORIGIN");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function serveStatic(pathname: string): Promise<Response> {
  const safe = pathname.replace(/\.\./g, "");
  const candidate = join(distDir, safe);
  if (existsSync(candidate) && !candidate.endsWith("\\") && !candidate.endsWith("/")) {
    try {
      const file = Bun.file(candidate);
      if (await file.exists()) {
        const ext = candidate.slice(candidate.lastIndexOf(".")).toLowerCase();
        return new Response(file, {
          headers: {
            "content-type": MIME[ext] ?? "application/octet-stream",
            "cache-control": ext === ".html" ? "no-cache" : "public, max-age=31536000, immutable",
          },
        });
      }
    } catch {
      /* fall through to index */
    }
  }
  if (existsSync(indexFile)) {
    return new Response(Bun.file(indexFile), { headers: { "content-type": MIME[".html"], "cache-control": "no-cache" } });
  }
  return new Response("PLAYVERSE server is running. Run `bun run build` to generate the web app.", {
    headers: { "content-type": "text/plain" },
  });
}

const server = Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  idleTimeout: 60,
  async fetch(req, srv) {
    const url = new URL(req.url);

    if (url.pathname === "/ws") {
      const user = sessionUser(req);
      if (!user || user.is_banned) return new Response("Unauthorized", { status: 401 });
      const upgraded = srv.upgrade(req, {
        data: {
          userId: user.id,
          user: {
            id: user.id,
            username: user.username,
            avatar: user.avatar,
            level: levelFromXp(user.xp),
          },
          roomCode: null,
        },
      } as any);
      if (upgraded) return undefined as any;
      return new Response("WebSocket upgrade failed", { status: 400 });
    }

    if (url.pathname === "/api/health") {
      return json({ ok: true, service: "playverse", time: Date.now() });
    }

    try {
      if (url.pathname.startsWith("/api/auth/")) {
        const res = await handleAuth(req, url);
        if (res) return securityHeaders(res);
      }
      if (url.pathname.startsWith("/api/")) {
        const res = await handleApi(req, url);
        return securityHeaders(res ?? fail("Not found.", 404));
      }
      if (req.method !== "GET" && req.method !== "HEAD") return fail("Method not allowed.", 405);
      return securityHeaders(await serveStatic(url.pathname === "/" ? "/index.html" : url.pathname));
    } catch (err) {
      console.error("Request error", url.pathname, err);
      return json({ error: "Something went wrong on the server." }, 500);
    }
  },
  websocket: {
    open(ws) {
      registerConnection(ws);
    },
    message(ws, message) {
      handleSocketMessage(ws, message as string);
    },
    close(ws) {
      unregisterConnection(ws);
    },
  },
});

startRoomLoop();

console.log(`🎮 PLAYVERSE server listening on http://127.0.0.1:${server.port}`);
