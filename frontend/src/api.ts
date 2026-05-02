import { Platform } from "react-native";

const RAW = process.env.EXPO_PUBLIC_BACKEND_URL || "";

// On web, prefer the page's own origin so the same build works whether served
// from the preview URL or the deployed URL. On native, use the env var.
function resolveBase(): string {
  if (Platform.OS === "web" && typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/$/, "");
  }
  return RAW.replace(/\/$/, "");
}

export const BACKEND_URL = resolveBase();
export const API_URL = `${BACKEND_URL}/api`;

export const WS_URL = (() => {
  const base = resolveBase().replace(/^http/, "ws");
  return `${base}/api/ws`;
})();

export type Player = {
  id: string;
  name: string;
  status: "squad" | "standby";
  voted_at: string;
  voted_at_display: string;
  promoted?: boolean;
};

export type Captain = { id: string; name: string };

export type Teams = {
  team_a: { captain: Captain; players: Captain[] };
  team_b: { captain: Captain; players: Captain[] };
};

export type AppState = {
  squad: Player[];
  standby: Player[];
  locked: boolean;
  teams: Teams | null;
  captains: { a: Captain; b: Captain } | null;
  coin_result: { result: string; call: string } | null;
  banter: string;
  poll_open: boolean;
  poll_opens_at: string;
  next_match: string;
  server_time: string;
  venue: string;
  match_time: string;
  squad_size: number;
};

export async function fetchState(): Promise<AppState> {
  const res = await fetch(`${API_URL}/state`);
  if (!res.ok) throw new Error("Failed to fetch state");
  return res.json();
}

export async function vote(name: string, status: "available" | "standby", deviceId: string) {
  const res = await fetch(`${API_URL}/vote`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, status, device_id: deviceId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Vote failed");
  return data;
}

export async function adminLogin(password: string) {
  const res = await fetch(`${API_URL}/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Login failed");
  return data;
}

export async function removePlayer(playerId: string, password: string) {
  const res = await fetch(`${API_URL}/player/${playerId}?password=${encodeURIComponent(password)}`, {
    method: "DELETE",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Remove failed");
  return data;
}

export async function toggleLock(password: string) {
  const res = await fetch(`${API_URL}/squad/lock`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Lock toggle failed");
  return data;
}

export async function setCaptainsApi(
  password: string,
  captainAId: string,
  captainBId: string,
  coinResult?: string,
  coinCall?: string
) {
  const res = await fetch(`${API_URL}/captains/set`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      password,
      captain_a_id: captainAId,
      captain_b_id: captainBId,
      coin_result: coinResult,
      coin_call: coinCall,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Captain set failed");
  return data;
}

export async function generateTeams(password: string) {
  const res = await fetch(`${API_URL}/teams/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Generate teams failed");
  return data;
}

export async function resetPoll(password: string) {
  const res = await fetch(`${API_URL}/poll/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Reset failed");
  return data;
}

export function getDeviceId(): string {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    let id = window.localStorage.getItem("lic_device_id");
    if (!id) {
      id = `dev_${Math.random().toString(36).slice(2)}_${Date.now()}`;
      window.localStorage.setItem("lic_device_id", id);
    }
    return id;
  }
  // Fallback for native (single random per session)
  if (!(globalThis as any).__lic_device_id) {
    (globalThis as any).__lic_device_id = `dev_${Math.random()
      .toString(36)
      .slice(2)}_${Date.now()}`;
  }
  return (globalThis as any).__lic_device_id;
}
