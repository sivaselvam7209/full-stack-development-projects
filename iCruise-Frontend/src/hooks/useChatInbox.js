import { useCallback, useEffect, useState } from "react";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

function inboxSocketUrl() {
  const url = new URL(API_BASE || "/api", window.location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = `${url.pathname.replace(/\/$/, "")}/chat/inbox/ws`;
  url.search = "";
  return url.toString();
}

// Live chat unread count for the signed-in user. Listens on the per-user inbox
// socket (any new message / read / status change in any of their chats) and
// re-fetches the authoritative count from the API on each event. `tick` bumps
// on every event so an open chat window can refresh its conversation list too.
export function useChatInbox(enabled = true) {
  const [unread, setUnread] = useState(0);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => {
    fetch(`${API_BASE}/chat/unread-count`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setUnread(d.total_unread || 0); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    refresh();

    let cancelled = false;
    let socket = null;
    let retryTimer = null;

    const connect = () => {
      if (cancelled) return;
      socket = new WebSocket(inboxSocketUrl());
      // Close deferred to onopen avoids StrictMode's "closed before connection
      // is established" warning when the effect is torn down mid-handshake.
      socket.onopen = () => { if (cancelled) socket.close(); };
      socket.onmessage = () => {
        refresh();
        setTick((t) => t + 1);
      };
      socket.onclose = (event) => {
        // 4401 = not signed in / session gone — don't hammer the server.
        if (!cancelled && event.code !== 4401) retryTimer = setTimeout(connect, 3000);
      };
      socket.onerror = () => socket.close();
    };
    connect();

    // Safety net in case the socket is down for a while.
    const poll = setInterval(refresh, 30000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisibility);
      if (socket && socket.readyState === WebSocket.OPEN) socket.close();
    };

  }, [enabled, refresh]);

  return { unread, tick, refresh };
}
