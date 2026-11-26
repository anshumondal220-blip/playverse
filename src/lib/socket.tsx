import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "./auth";

type Status = "idle" | "connecting" | "open" | "closed";
type Handler = (message: any) => void;

interface SocketApi {
  status: Status;
  send: (message: any) => void;
  subscribe: (handler: Handler) => () => void;
}

const SocketContext = createContext<SocketApi | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [status, setStatus] = useState<Status>("idle");
  const wsRef = useRef<WebSocket | null>(null);
  const handlers = useRef<Set<Handler>>(new Set());
  const pending = useRef<string[]>([]);

  useEffect(() => {
    if (!user) {
      wsRef.current?.close();
      wsRef.current = null;
      setStatus("idle");
      return;
    }

    let disposed = false;
    let retries = 0;
    let ping: number | undefined;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${proto}://${window.location.host}/ws`);
      wsRef.current = ws;
      setStatus("connecting");

      ws.onopen = () => {
        retries = 0;
        setStatus("open");
        for (const message of pending.current) ws.send(message);
        pending.current = [];
        ping = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: "ping" }));
        }, 25_000);
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          handlers.current.forEach((handler) => handler(message));
        } catch {
          /* ignore malformed frames */
        }
      };

      ws.onclose = () => {
        window.clearInterval(ping);
        setStatus("closed");
        if (!disposed) {
          retries += 1;
          window.setTimeout(connect, Math.min(10_000, 600 * 2 ** retries));
        }
      };

      ws.onerror = () => ws.close();
    };

    connect();
    return () => {
      disposed = true;
      window.clearInterval(ping);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [user?.id]);

  const send = useCallback((message: any) => {
    const payload = JSON.stringify(message);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(payload);
    else pending.current.push(payload);
  }, []);

  const subscribe = useCallback((handler: Handler) => {
    handlers.current.add(handler);
    return () => {
      handlers.current.delete(handler);
    };
  }, []);

  const value = useMemo(() => ({ status, send, subscribe }), [status, send, subscribe]);
  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket(): SocketApi {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error("useSocket must be used inside SocketProvider");
  return ctx;
}
