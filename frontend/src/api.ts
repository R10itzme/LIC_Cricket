import { Platform } from "react-native";

const RAW = process.env.EXPO_PUBLIC_BACKEND_URL || "";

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
  match_date_override: string | null;
  next_reset: string;
  server_time: string;
  venue: string;
  match_time: string;
  squad_size: number;
  roster_enabled: boolean;
  roster_names: string[];
};

export type RosterEntry = { name: string; phone_last4: string };

export async function fetchState(): Promise<AppState> {
  const res = await fetch(`${API_URL}/state`);
  if (!res.ok) throw new Error("Failed to fetch state");
  return res.json();
}

export async function vote(
  name: string,
  status: "available" | "standby",
  deviceId: string,
  phoneLast4?: string,
) {
  const res = await fetch(`${API_URL}/vote`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, status, device_id: deviceId, phone_last4: phoneLast4 }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Vote failed");
  return data as { ok: boolean; status: "squad" | "standby"; player_id: string };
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
  coinCall?: string,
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

export async function setSquadSize(password: string, size: number) {
  const res = await fetch(`${API_URL}/squad/size`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, size }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Failed to update squad size");
  return data;
}

export async function setMatchDate(password: string, matchDateIso: string | null) {
  const res = await fetch(`${API_URL}/match/set`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, match_date_iso: matchDateIso }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Failed to set match date");
  return data;
}

export async function selfRemoveVote(playerId: string, deviceId: string) {
  const qs = `player_id=${encodeURIComponent(playerId)}&device_id=${encodeURIComponent(deviceId)}`;
  const res = await fetch(`${API_URL}/vote/me?${qs}`, { method: "DELETE" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Failed to remove your vote");
  return data as {
    ok: boolean;
    was_squad: boolean;
    promoted: { id: string; name: string } | null;
  };
}

export async function getRoster(password: string) {
  const res = await fetch(`${API_URL}/roster?password=${encodeURIComponent(password)}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Failed to load roster");
  return data as { roster: RosterEntry[]; roster_enabled: boolean };
}

export async function setRoster(password: string, roster: RosterEntry[]) {
  const res = await fetch(`${API_URL}/roster`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, roster }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Failed to update roster");
  return data;
}

export async function toggleRoster(password: string, enabled: boolean) {
  const res = await fetch(`${API_URL}/roster/toggle`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, enabled }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Failed to toggle roster mode");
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
  if (!(globalThis as any).__lic_device_id) {
    (globalThis as any).__lic_device_id = `dev_${Math.random()
      .toString(36)
      .slice(2)}_${Date.now()}`;
  }
  return (globalThis as any).__lic_device_id;
}

const MY_VOTE_KEY = "lic_my_vote_id";

export function saveMyVoteId(playerId: string) {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.localStorage.setItem(MY_VOTE_KEY, playerId);
  } else {
    (globalThis as any).__lic_my_vote_id = playerId;
  }
}

export function getMyVoteId(): string | null {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return window.localStorage.getItem(MY_VOTE_KEY);
  }
  return (globalThis as any).__lic_my_vote_id || null;
}

export function clearMyVoteId() {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.localStorage.removeItem(MY_VOTE_KEY);
  } else {
    delete (globalThis as any).__lic_my_vote_id;
  }
}
