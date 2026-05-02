import { useEffect, useRef, useState, useCallback } from "react";
import { AppState as NativeAppState, AppStateStatus } from "react-native";
import { AppState, fetchState, WS_URL } from "./api";

export function useAppState() {
  const [state, setState] = useState<AppState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<any>(null);
  const pollRef = useRef<any>(null);

  const refresh = useCallback(async () => {
    try {
      const s = await fetchState();
      setState(s);
      setError(null);
    } catch (e: any) {
      setError(e.message || "Network error");
    } finally {
      setLoading(false);
    }
  }, []);

  const connectWs = useCallback(() => {
    try {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
      }
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "state" && msg.data) {
            setState(msg.data);
            setLoading(false);
            setError(null);
          }
        } catch {}
      };
      ws.onclose = () => {
        if (reconnectRef.current) clearTimeout(reconnectRef.current);
        reconnectRef.current = setTimeout(connectWs, 3000);
      };
      ws.onerror = () => {
        try {
          ws.close();
        } catch {}
      };
    } catch {
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      reconnectRef.current = setTimeout(connectWs, 3000);
    }
  }, []);

  useEffect(() => {
    refresh();
    connectWs();
    // Fallback polling every 10s in case WS hiccups
    pollRef.current = setInterval(refresh, 10000);

    const sub = NativeAppState.addEventListener("change", (s: AppStateStatus) => {
      if (s === "active") refresh();
    });

    return () => {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
      }
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      if (pollRef.current) clearInterval(pollRef.current);
      sub.remove();
    };
  }, [refresh, connectWs]);

  return { state, loading, error, refresh };
}
