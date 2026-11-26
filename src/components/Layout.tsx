import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  Bell,
  Crown,
  Dices,
  LayoutDashboard,
  LogOut,
  Moon,
  Settings as SettingsIcon,
  Shield,
  Sun,
  Trophy,
  User as UserIcon,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { useSocket } from "../lib/socket";
import { api } from "../lib/api";
import { useToast } from "../lib/toast";
import { Avatar, Spinner } from "./ui";
import { timeAgo } from "../lib/format";
import type { NotificationItem } from "../lib/types";

const NAV = [
  { to: "/app", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/app/play/chess", label: "Chess", icon: Crown },
  { to: "/app/play/ludo", label: "Ludo", icon: Dices },
  { to: "/app/play/snake", label: "Snake", icon: Activity },
  { to: "/app/leaderboard", label: "Leaderboard", icon: Trophy },
  { to: "/app/friends", label: "Friends", icon: Users },
  { to: "/app/profile", label: "Profile", icon: UserIcon },
  { to: "/app/settings", label: "Settings", icon: SettingsIcon },
];

const TITLES: [RegExp, string][] = [
  [/^\/app\/play\/chess/, "Chess"],
  [/^\/app\/play\/ludo/, "Ludo"],
  [/^\/app\/play\/snake/, "Snake"],
  [/^\/app\/leaderboard/, "Leaderboard"],
  [/^\/app\/friends/, "Friends"],
  [/^\/app\/profile/, "Player Profile"],
  [/^\/app\/settings/, "Settings"],
  [/^\/app\/admin/, "Admin"],
  [/^\/app\/room/, "Match Room"],
  [/^\/app/, "Dashboard"],
];

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span
        className="grid h-9 w-9 place-items-center rounded-xl text-white shadow-lg"
        style={{ background: "linear-gradient(135deg, #8b5cf6, #22d3ee)" }}
      >
        <Zap size={18} fill="currentColor" />
      </span>
      {!compact && (
        <span className="font-display text-lg font-extrabold tracking-tight">
          PLAY<span style={{ color: "var(--accent-2)" }}>VERSE</span>
        </span>
      )}
    </Link>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const { subscribe, status, send } = useSocket();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [bellOpen, setBellOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [invite, setInvite] = useState<{ code: string; game: string; from: { username: string; avatar: string } } | null>(
    null,
  );
  const [onlineCount, setOnlineCount] = useState(0);
  const bellRef = useRef<HTMLDivElement>(null);

  const title = useMemo(() => TITLES.find(([re]) => re.test(location.pathname))?.[1] ?? "PLAYVERSE", [location.pathname]);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await api<{ notifications: NotificationItem[] }>("/api/notifications");
      setNotifications(data.notifications);
      setUnread(data.notifications.filter((n) => !n.read).length);
    } catch {
      /* silent */
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications, location.pathname]);

  useEffect(() => {
    const unsub = subscribe((message) => {
      if (message.t === "presence") setOnlineCount(message.online?.length ?? 0);
      if (message.t === "hello") setOnlineCount(message.online?.length ?? 0);
      if (message.t === "matched" && message.code) {
        navigate(`/app/room/${message.code}`);
      }
      if (message.t === "invite") {
        setInvite({ code: message.code, game: message.game, from: message.from });
        loadNotifications();
      }
      if (message.t === "inviteSent") toast.success(`Invite sent to ${message.name}.`);
      if (message.t === "error" && !location.pathname.startsWith("/app/room")) toast.error(message.message);
    });
    return unsub;
  }, [subscribe, loadNotifications, toast, location.pathname, navigate]);

  useEffect(() => {
    setBellOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  async function openBell() {
    const next = !bellOpen;
    setBellOpen(next);
    if (next && unread > 0) {
      try {
        await api("/api/notifications/read", { method: "POST" });
        setUnread(0);
        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      } catch {
        /* ignore */
      }
    }
  }

  async function handleLogout() {
    await logout();
    navigate("/");
  }

  if (!user) return null;

  const navItems = user.isAdmin ? [...NAV, { to: "/app/admin", label: "Admin", icon: Shield }] : NAV;

  return (
    <div className="relative z-10 min-h-screen">
      {/* Desktop sidebar */}
      <aside
        className="fixed left-0 top-0 z-40 hidden h-screen w-[248px] flex-col border-r px-3 py-5 lg:flex"
        style={{ background: "color-mix(in srgb, var(--bg-soft) 82%, transparent)", borderColor: "var(--border)", backdropFilter: "blur(18px)" }}
      >
        <div className="px-2 pb-6">
          <Logo />
        </div>
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
            >
              <item.icon size={18} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-4 rounded-2xl border p-3" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
          <Link to="/app/profile" className="flex items-center gap-2.5">
            <Avatar avatar={user.avatar} name={user.username} size={36} online />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{user.username}</p>
              <p className="truncate text-[11px] muted">
                Lv {user.level} · {user.id}
              </p>
            </div>
          </Link>
          <button onClick={handleLogout} className="btn btn-ghost mt-2 w-full !justify-start !text-xs">
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </aside>

      <div className="lg:pl-[248px]">
        {/* Top bar */}
        <header
          className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b px-4 sm:px-6"
          style={{ background: "color-mix(in srgb, var(--bg) 80%, transparent)", borderColor: "var(--border)", backdropFilter: "blur(18px)" }}
        >
          <div className="lg:hidden">
            <Logo compact />
          </div>
          <h1 className="hidden font-display text-lg font-semibold capitalize sm:block">{title}</h1>
          <div className="ml-auto flex items-center gap-1.5">
            <span className="chip hidden sm:inline-flex" title={`${onlineCount} players online`}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: status === "open" ? "var(--success)" : "var(--muted)" }} />
              {onlineCount} online
            </span>
            <button onClick={toggle} className="btn btn-ghost !p-2.5" aria-label="Toggle theme">
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <div className="relative" ref={bellRef}>
              <button onClick={openBell} className="btn btn-ghost relative !p-2.5" aria-label="Notifications">
                <Bell size={18} />
                {unread > 0 && (
                  <span
                    className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white"
                    style={{ background: "var(--danger)" }}
                  >
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </button>
              {bellOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setBellOpen(false)} />
                  <div
                    className="absolute right-0 top-12 z-50 w-[min(90vw,22rem)] overflow-hidden rounded-2xl border shadow-2xl"
                    style={{ background: "var(--surface-strong)", borderColor: "var(--border-strong)" }}
                  >
                    <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
                      <span className="text-sm font-semibold">Notifications</span>
                      <button className="muted" onClick={() => setBellOpen(false)} aria-label="Close">
                        <X size={15} />
                      </button>
                    </div>
                    <div className="max-h-80 overflow-y-auto">
                      {notifications.length === 0 && <p className="px-4 py-8 text-center text-sm muted">Nothing here yet.</p>}
                      {notifications.map((n) => (
                        <Link
                          key={n.id}
                          to={n.link ?? "/app"}
                          onClick={() => setBellOpen(false)}
                          className="block border-b px-4 py-3 text-sm transition hover:bg-[var(--surface-hover)]"
                          style={{ borderColor: "var(--border)", opacity: n.read ? 0.7 : 1 }}
                        >
                          <p className="leading-snug">{n.body}</p>
                          <p className="mt-1 text-[11px] muted">{timeAgo(n.at)}</p>
                        </Link>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            <button onClick={() => setMenuOpen((v) => !v)} aria-label="Account menu">
              <Avatar avatar={user.avatar} name={user.username} size={34} />
            </button>
          </div>
        </header>

        {menuOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
            <div
              className="fixed right-4 top-16 z-50 w-52 overflow-hidden rounded-2xl border p-1.5 shadow-2xl"
              style={{ background: "var(--surface-strong)", borderColor: "var(--border-strong)" }}
            >
              <Link to="/app/profile" className="nav-link !text-sm" onClick={() => setMenuOpen(false)}>
                <UserIcon size={16} /> My profile
              </Link>
              <Link to="/app/settings" className="nav-link !text-sm" onClick={() => setMenuOpen(false)}>
                <SettingsIcon size={16} /> Settings
              </Link>
              <button onClick={handleLogout} className="nav-link w-full !text-sm">
                <LogOut size={16} /> Sign out
              </button>
            </div>
          </>
        )}

        <main className="mx-auto w-full max-w-[1400px] px-4 pb-28 pt-5 sm:px-6 sm:pt-7 lg:pb-10">
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom nav */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t px-1 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
        style={{ background: "color-mix(in srgb, var(--bg-soft) 94%, transparent)", borderColor: "var(--border)", backdropFilter: "blur(20px)" }}
      >
        {[
          { to: "/app", label: "Home", icon: LayoutDashboard, end: true },
          { to: "/app/play/chess", label: "Chess", icon: Crown },
          { to: "/app/play/ludo", label: "Ludo", icon: Dices },
          { to: "/app/play/snake", label: "Snake", icon: Activity },
          { to: "/app/friends", label: "Friends", icon: Users },
        ].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end as boolean | undefined}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium ${isActive ? "" : "muted"}`
            }
            style={({ isActive }) => ({ color: isActive ? "var(--accent-2)" : undefined })}
          >
            <item.icon size={19} />
            {item.label}
          </NavLink>
        ))}
      </nav>

      {/* Invite banner */}
      {invite && (
        <div className="fixed bottom-20 left-1/2 z-[80] w-[min(92vw,24rem)] -translate-x-1/2 lg:bottom-6 lg:left-auto lg:right-6 lg:translate-x-0">
          <div className="animate-pop card card-pad flex items-center gap-3">
            <Avatar avatar={invite.from.avatar} name={invite.from.username} size={40} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{invite.from.username} invited you</p>
              <p className="text-xs muted capitalize">{invite.game} · room {invite.code}</p>
            </div>
            <button
              className="btn btn-primary !px-3 !py-1.5 !text-xs"
              onClick={() => {
                navigate(`/app/room/${invite.code}`);
                setInvite(null);
              }}
            >
              Join
            </button>
            <button className="btn btn-ghost !p-1.5" onClick={() => setInvite(null)} aria-label="Dismiss">
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {status === "connecting" && (
        <div className="fixed bottom-4 left-4 z-50 hidden items-center gap-2 rounded-full border px-3 py-1.5 text-xs muted lg:flex" style={{ background: "var(--surface-strong)", borderColor: "var(--border)" }}>
          <Spinner size={12} /> Connecting to game server…
        </div>
      )}
      {status === "closed" && user && (
        <div className="fixed bottom-4 left-4 z-50 hidden rounded-full border px-3 py-1.5 text-xs lg:flex" style={{ background: "var(--surface-strong)", borderColor: "var(--border)", color: "var(--warning)" }}>
          Reconnecting to game server…{" "}
          <button className="ml-2 underline" onClick={() => send({ t: "ping" })}>
            retry
          </button>
        </div>
      )}
    </div>
  );
}
