import { useCallback, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useSocket } from "./socket";
import { useToast } from "./toast";

interface CreateOptions {
  maxPlayers?: number;
  timeControl?: number | null;
  rated?: boolean;
}

/** Asks the game server for a private room, then opens that room page. */
export function useRoomCreate() {
  const { send, subscribe } = useSocket();
  const navigate = useNavigate();
  const toast = useToast();
  const pending = useRef(false);

  useEffect(() => {
    const unsubscribe = subscribe((message) => {
      if (!pending.current) return;
      if (message.t === "room" && message.room?.code) {
        pending.current = false;
        navigate(`/app/room/${message.room.code}`);
      }
      if (message.t === "error") {
        pending.current = false;
        toast.error(message.message);
      }
    });
    return unsubscribe;
  }, [subscribe, navigate, toast]);

  return useCallback(
    (game: "chess" | "ludo" | "snake", options: CreateOptions = {}) => {
      pending.current = true;
      send({ t: "room:create", game, ...options });
      window.setTimeout(() => {
        if (pending.current) {
          pending.current = false;
          toast.error("Could not create the room. Check your connection and try again.");
        }
      }, 6000);
    },
    [send, toast],
  );
}
