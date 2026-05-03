from fastapi import FastAPI, APIRouter, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import asyncio
import random
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Set
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

app = FastAPI()
api_router = APIRouter(prefix="/api")

# ---------------- CONFIG ----------------
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "lic2026")
DEFAULT_SQUAD_SIZE = 16
MIN_SQUAD_SIZE = 11
MAX_SQUAD_SIZE = 22
IRISH_TZ = ZoneInfo("Europe/Dublin")

BANTER_MESSAGES = [
    "Arey baba! I am IN for Sunday — They said I bowl too slow... I said beta I am building suspense",
    "Boss, my cover drive is so silky, even the dew on the grass gets jealous!",
    "Yaar, I am coming Sunday — bring me a sledger, I will sing him to sleep with my forward defence",
    "I told my wife I am going for groceries, but I am here for cricket. Sshh!",
    "When I bat, the ball goes to the boundary. When I miss, the keeper claps... rude.",
    "Beta, age is just a number. My back-pain is also just a number — 47.",
    "I will play Sunday. My doctor said no, my heart said haan!",
    "If you bowl me a yorker, I will pretend I meant to leave it. Confidence, my friend.",
    "Sunday is my therapy. The Aura ground is my temple. Wickets are my offerings.",
    "I am the type who claims an LBW even when the ball hits my bat. Aggression!",
    "My fielding is like dial-up internet — slow, unreliable, but full of surprises.",
    "Bhai, I have been practising my appeal in the mirror. Umpire ko convince karna hai!",
    "Coming Sunday with two pairs of pads — one for batting, one for excuses.",
    "I bat like Sehwag... in my dreams. In real life, I bat like Sehwag's nightmare.",
    "Last week I dropped 3 catches. This week I am dropping only 2. Progress!",
    "If I get out for a duck, I will blame the pitch, the light, the wind, and Brexit.",
    "Captains, please pick me first. My ego is more fragile than my hamstring.",
    "I am bringing my A-game Sunday. Side note: my A-game is everyone else's C-game.",
    "Aura Leisure ka ground, Sunday ka morning, chai ka sapna — bas yehi zindagi hai!",
    "I will not run between wickets. Direct sixes only. Knees ki kasam.",
    "Beta, I have played gully cricket since I was 5. Aura is just a fancier gully.",
    "My teammates say I bowl medium-pace. The batsmen say I bowl medium-please.",
    "Sunday morning Irish weather + Indian uncles in whites = pure cinema!",
    "If you sledge me, I will sledge you back in 4 languages. Choose wisely.",
    "I told my boss it is a work meeting. Technically, captains do meet.",
    "I am the Dhoni of our group. Calm, cool, and always missing the toss.",
    "Bring sunscreen, bring water, bring snacks — Sunday cricket is a picnic with violence.",
    "I am IN! My only condition: no running singles. I came to bat, not to jog.",
    "Bowling tip: if it swings, claim skill. If it misses, blame the dew.",
    "Sunday squad goals: win the toss, lose the match, win the post-match chai banter."
]


# ---------------- MODELS ----------------
class Player(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    status: str  # 'squad' or 'standby'
    voted_at: str  # ISO string in IRISH timezone
    voted_at_display: str  # HH:MM:SS
    promoted: bool = False
    device_id: Optional[str] = None
    week_start: str  # ISO date of week start


class VoteRequest(BaseModel):
    name: str
    status: str  # 'available' or 'standby'
    device_id: str
    phone_last4: Optional[str] = None  # required when roster mode is enabled


class RosterEntry(BaseModel):
    name: str
    phone_last4: str


class AdminLogin(BaseModel):
    password: str


class TeamGenerateRequest(BaseModel):
    captain_a_id: str
    captain_b_id: str


# ---------------- TIME LOGIC ----------------
def now_irish() -> datetime:
    return datetime.now(IRISH_TZ)


def get_week_start(dt: datetime) -> datetime:
    """Returns the Sunday 8:00 AM that starts the current poll week.
    Each cricket week runs Sunday 8 AM -> next Sunday 8 AM (Europe/Dublin)."""
    # weekday: Monday=0, Sunday=6
    days_since_sunday = (dt.weekday() + 1) % 7  # Sunday=0
    week_start_date = (dt - timedelta(days=days_since_sunday)).replace(
        hour=8, minute=0, second=0, microsecond=0
    )
    if dt < week_start_date:
        week_start_date -= timedelta(days=7)
    return week_start_date


def get_default_match(dt: datetime) -> datetime:
    """Default match: Sunday 9:00 AM of the current cycle. If today's match has
    already finished (≥ 2 hours past 9 AM), return next Sunday."""
    week_start = get_week_start(dt)  # Sunday 8 AM
    match = week_start.replace(hour=9, minute=0, second=0, microsecond=0)
    if dt >= match + timedelta(hours=2):
        match += timedelta(days=7)
    return match


def parse_override(override: Optional[str]) -> Optional[datetime]:
    if not override:
        return None
    try:
        d = datetime.fromisoformat(override)
        if d.tzinfo is None:
            d = d.replace(tzinfo=IRISH_TZ)
        return d
    except Exception:
        return None


def get_next_match(dt: datetime, settings: dict) -> datetime:
    """Use admin override if present and the match hasn't ended yet
    (default: 2 hours after the override time). Else default Sunday."""
    override_dt = parse_override(settings.get("match_date_override"))
    if override_dt and dt < override_dt + timedelta(hours=2):
        return override_dt
    return get_default_match(dt)


def is_poll_open(dt: datetime, settings: dict) -> bool:
    """Poll is open during the whole week cycle (Sun 8 AM → next Sun 8 AM)
    unless the admin has locked the squad."""
    return not settings.get("locked", False)


def get_banter_index(dt: datetime) -> int:
    """Same banter for the whole week, changes every Sunday."""
    week_start = get_week_start(dt)
    iso_year, iso_week, _ = week_start.isocalendar()
    return (iso_year * 53 + iso_week) % len(BANTER_MESSAGES)


# ---------------- DB HELPERS ----------------
async def get_settings():
    settings = await db.settings.find_one({"_id": "main"}, {"_id": 0})
    if not settings:
        settings = {
            "locked": False,
            "current_week_start": get_week_start(now_irish()).isoformat(),
            "teams": None,
            "captains": None,
            "coin_result": None,
            "squad_size": DEFAULT_SQUAD_SIZE,
            "match_date_override": None,
            "roster": [],
            "roster_enabled": False,
        }
        await db.settings.insert_one({"_id": "main", **settings})
    # Backfill defaults for older docs
    if "squad_size" not in settings or not settings.get("squad_size"):
        settings["squad_size"] = DEFAULT_SQUAD_SIZE
    if "match_date_override" not in settings:
        settings["match_date_override"] = None
    if "roster" not in settings:
        settings["roster"] = []
    if "roster_enabled" not in settings:
        settings["roster_enabled"] = False
    return settings


async def update_settings(updates: dict):
    await db.settings.update_one({"_id": "main"}, {"$set": updates}, upsert=True)


async def maybe_reset_poll():
    """If the current week has rolled over (Sunday 8 AM Irish), wipe players and
    reset per-cycle settings. Persistent admin prefs (squad_size,
    match_date_override) are preserved across resets.

    Safety guard: if the next match is within 2 hours (e.g., default Sunday
    9 AM is only 1 hour after the 8 AM reset), defer the wipe until the match
    has finished — otherwise the squad would disappear right before play.
    """
    settings = await get_settings()
    dt = now_irish()
    current = get_week_start(dt).isoformat()
    if settings.get("current_week_start") == current:
        return

    next_match = get_next_match(dt, settings)
    if dt < next_match + timedelta(hours=2):
        # Match is imminent or ongoing — keep current squad intact
        return

    await db.players.delete_many({})
    await update_settings({
        "locked": False,
        "current_week_start": current,
        "teams": None,
        "captains": None,
        "coin_result": None,
    })


async def get_state_dict():
    await maybe_reset_poll()
    settings = await get_settings()
    players = await db.players.find({}, {"_id": 0}).sort("voted_at", 1).to_list(1000)
    squad = [p for p in players if p["status"] == "squad"]
    standby = [p for p in players if p["status"] == "standby"]

    dt = now_irish()
    next_match = get_next_match(dt, settings)
    week_start = get_week_start(dt)
    next_reset = week_start + timedelta(days=7)  # next Sunday 8 AM

    return {
        "squad": squad,
        "standby": standby,
        "locked": settings.get("locked", False),
        "teams": settings.get("teams"),
        "captains": settings.get("captains"),
        "coin_result": settings.get("coin_result"),
        "banter": BANTER_MESSAGES[get_banter_index(dt)],
        "poll_open": is_poll_open(dt, settings),
        "poll_opens_at": next_reset.isoformat(),
        "next_match": next_match.isoformat(),
        "match_date_override": settings.get("match_date_override"),
        "next_reset": next_reset.isoformat(),
        "server_time": dt.isoformat(),
        "venue": "Aura Leisure Centre",
        "match_time": "9:00 AM - 10:30 AM",
        "squad_size": settings.get("squad_size", DEFAULT_SQUAD_SIZE),
        "roster_enabled": settings.get("roster_enabled", False),
        # Public roster only exposes names — phone digits stay admin-only
        "roster_names": [r.get("name", "") for r in settings.get("roster", [])],
    }


# ---------------- WEBSOCKET ----------------
class ConnectionManager:
    def __init__(self):
        self.active: Set[WebSocket] = set()
        self.lock = asyncio.Lock()

    async def connect(self, ws: WebSocket):
        await ws.accept()
        async with self.lock:
            self.active.add(ws)

    async def disconnect(self, ws: WebSocket):
        async with self.lock:
            self.active.discard(ws)

    async def broadcast(self, payload: dict):
        dead = []
        async with self.lock:
            conns = list(self.active)
        for ws in conns:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            await self.disconnect(ws)


manager = ConnectionManager()


async def broadcast_state():
    state = await get_state_dict()
    await manager.broadcast({"type": "state", "data": state})


# ---------------- ROUTES ----------------
@api_router.get("/")
async def root():
    return {"message": "LIC Cricket Poll API"}


@app.get("/health")
async def health():
    """Always-200 healthcheck for Kubernetes liveness/readiness probes."""
    return {"status": "ok"}


@api_router.get("/state")
async def get_state():
    return await get_state_dict()


@api_router.post("/vote")
async def vote(req: VoteRequest):
    await maybe_reset_poll()
    settings = await get_settings()

    if settings.get("locked"):
        raise HTTPException(status_code=400, detail="Squad is locked. No more votes allowed.")

    if not is_poll_open(now_irish(), settings):
        raise HTTPException(status_code=400, detail="Poll is currently closed.")

    name = req.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name cannot be empty.")

    if len(name) > 30:
        raise HTTPException(status_code=400, detail="Name too long (max 30 chars).")

    # Roster mode: name must exist in the admin-defined roster AND the voter
    # must confirm the matching last-4 mobile digits. This prevents both
    # impersonation ("Sahil voting as Rahul") and freelance multi-voting
    # ("Manav 2", "Manav.K", etc).
    if settings.get("roster_enabled"):
        roster = settings.get("roster", [])
        if not roster:
            raise HTTPException(
                status_code=400,
                detail="Roster mode is on but the roster is empty. Ask the admin to add players.",
            )
        match = next(
            (r for r in roster if r.get("name", "").strip().lower() == name.lower()),
            None,
        )
        if not match:
            raise HTTPException(
                status_code=400,
                detail="Your name isn't on the roster. Ask the admin to add you.",
            )
        # Use the canonical name from the roster (preserves original casing)
        name = match["name"]
        last4 = (req.phone_last4 or "").strip()
        if not last4 or not last4.isdigit() or len(last4) != 4:
            raise HTTPException(
                status_code=400,
                detail="Please enter the last 4 digits of your mobile number.",
            )
        if last4 != match.get("phone_last4"):
            raise HTTPException(
                status_code=400,
                detail="Last 4 digits don't match the roster. Try again.",
            )

    # Dedup by lowercase name
    existing = await db.players.find_one({"name_lower": name.lower()})
    if existing:
        raise HTTPException(status_code=400, detail="This name has already voted.")

    # Dedup by device id
    if req.device_id:
        existing_device = await db.players.find_one({"device_id": req.device_id})
        if existing_device:
            raise HTTPException(status_code=400, detail="This device has already voted.")

    # Determine status using current squad_size from settings
    squad_size = settings.get("squad_size", DEFAULT_SQUAD_SIZE)
    squad_count = await db.players.count_documents({"status": "squad"})
    if req.status == "available":
        chosen_status = "squad" if squad_count < squad_size else "standby"
    elif req.status == "standby":
        chosen_status = "standby"
    else:
        raise HTTPException(status_code=400, detail="Invalid status.")

    dt = now_irish()
    player = {
        "id": str(uuid.uuid4()),
        "name": name,
        "name_lower": name.lower(),
        "status": chosen_status,
        "voted_at": dt.isoformat(),
        "voted_at_display": dt.strftime("%H:%M:%S"),
        "promoted": False,
        "device_id": req.device_id,
        "week_start": get_week_start(dt).isoformat(),
    }
    await db.players.insert_one(player)
    await broadcast_state()
    player.pop("_id", None)
    return {"ok": True, "status": chosen_status, "player_id": player["id"]}


@api_router.get("/roster")
async def get_roster(password: str = ""):
    """Admin-only: fetch the full roster including phone_last4 digits."""
    if password != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Unauthorized")
    settings = await get_settings()
    return {
        "roster": settings.get("roster", []),
        "roster_enabled": settings.get("roster_enabled", False),
    }


@api_router.post("/roster")
async def update_roster(payload: dict):
    """Admin-only: replace the entire roster. Each entry must have a name and
    a 4-digit phone_last4. Duplicate names are rejected (case-insensitive)."""
    if payload.get("password") != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Unauthorized")
    raw = payload.get("roster") or []
    if not isinstance(raw, list):
        raise HTTPException(status_code=400, detail="roster must be a list")

    cleaned = []
    seen_names = set()
    for i, entry in enumerate(raw):
        if not isinstance(entry, dict):
            raise HTTPException(status_code=400, detail=f"Entry {i + 1} is malformed")
        name = (entry.get("name") or "").strip()
        last4 = (entry.get("phone_last4") or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail=f"Entry {i + 1}: name is required")
        if len(name) > 30:
            raise HTTPException(status_code=400, detail=f"{name}: name too long (max 30 chars)")
        if not last4.isdigit() or len(last4) != 4:
            raise HTTPException(
                status_code=400,
                detail=f"{name}: last 4 digits of mobile must be exactly 4 digits",
            )
        if name.lower() in seen_names:
            raise HTTPException(status_code=400, detail=f"Duplicate name on roster: {name}")
        seen_names.add(name.lower())
        cleaned.append({"name": name, "phone_last4": last4})

    await update_settings({"roster": cleaned})
    await broadcast_state()
    return {"ok": True, "roster": cleaned, "count": len(cleaned)}


@api_router.post("/roster/toggle")
async def toggle_roster(payload: dict):
    """Admin-only: enable/disable roster mode. When enabled, voting requires
    a matching name and last-4 digits."""
    if payload.get("password") != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Unauthorized")
    enabled = bool(payload.get("enabled"))
    settings = await get_settings()
    if enabled and not settings.get("roster"):
        raise HTTPException(
            status_code=400,
            detail="Add at least one player to the roster before enabling roster mode.",
        )
    await update_settings({"roster_enabled": enabled})
    await broadcast_state()
    return {"ok": True, "roster_enabled": enabled}


@api_router.delete("/player/{player_id}")
async def remove_player(player_id: str, password: str = ""):
    if password != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Unauthorized")

    player = await db.players.find_one({"id": player_id}, {"_id": 0})
    if not player:
        raise HTTPException(status_code=404, detail="Player not found")

    was_squad = player["status"] == "squad"
    await db.players.delete_one({"id": player_id})

    # Promote first standby
    if was_squad:
        first_standby = await db.players.find_one(
            {"status": "standby"}, sort=[("voted_at", 1)], projection={"_id": 0}
        )
        if first_standby:
            await db.players.update_one(
                {"id": first_standby["id"]},
                {"$set": {"status": "squad", "promoted": True}},
            )

    await broadcast_state()
    return {"ok": True}


@api_router.delete("/vote/me")
async def self_remove_vote(player_id: str, device_id: str):
    """Allow a voter to remove themselves from the poll (e.g. match-day
    emergency). Auto-promotes the earliest standby player if the withdrawer
    was in the squad. Works even when the squad is admin-locked so real
    emergencies can be handled. Device id is verified to prevent someone
    else removing your vote from a different browser."""
    await maybe_reset_poll()
    player = await db.players.find_one({"id": player_id}, {"_id": 0})
    if not player:
        raise HTTPException(status_code=404, detail="Vote not found (it may have been reset).")
    if not device_id or player.get("device_id") != device_id:
        raise HTTPException(
            status_code=403,
            detail="This vote was cast from a different device.",
        )

    was_squad = player["status"] == "squad"
    await db.players.delete_one({"id": player_id})

    promoted = None
    if was_squad:
        first_standby = await db.players.find_one(
            {"status": "standby"}, sort=[("voted_at", 1)], projection={"_id": 0}
        )
        if first_standby:
            await db.players.update_one(
                {"id": first_standby["id"]},
                {"$set": {"status": "squad", "promoted": True}},
            )
            promoted = {"id": first_standby["id"], "name": first_standby["name"]}

    await broadcast_state()
    return {"ok": True, "was_squad": was_squad, "promoted": promoted}


@api_router.post("/squad/lock")
async def toggle_lock(payload: AdminLogin):
    if payload.password != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Unauthorized")
    settings = await get_settings()
    new_locked = not settings.get("locked", False)
    updates = {"locked": new_locked}
    if not new_locked:
        # Unlocking clears teams & captains
        updates.update({"teams": None, "captains": None, "coin_result": None})
    await update_settings(updates)
    await broadcast_state()
    return {"ok": True, "locked": new_locked}


@api_router.post("/admin/login")
async def admin_login(payload: AdminLogin):
    if payload.password != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Invalid password")
    return {"ok": True}


@api_router.post("/squad/size")
async def set_squad_size(payload: dict):
    """Admin-only: change squad size. Auto-promotes standby (oldest first) when
    increasing and demotes the most recent squad voters when decreasing."""
    if payload.get("password") != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Unauthorized")
    try:
        size = int(payload.get("size"))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid size")
    if size < MIN_SQUAD_SIZE or size > MAX_SQUAD_SIZE:
        raise HTTPException(
            status_code=400,
            detail=f"Squad size must be between {MIN_SQUAD_SIZE} and {MAX_SQUAD_SIZE}",
        )

    settings = await get_settings()
    old_size = settings.get("squad_size", DEFAULT_SQUAD_SIZE)
    await update_settings({"squad_size": size})

    if size > old_size:
        squad_count = await db.players.count_documents({"status": "squad"})
        slots = size - squad_count
        if slots > 0:
            standby_players = await db.players.find(
                {"status": "standby"}, projection={"_id": 0}
            ).sort("voted_at", 1).to_list(slots)
            for p in standby_players:
                await db.players.update_one(
                    {"id": p["id"]},
                    {"$set": {"status": "squad", "promoted": True}},
                )
    elif size < old_size:
        squad_count = await db.players.count_documents({"status": "squad"})
        excess = squad_count - size
        if excess > 0:
            recent_squad = await db.players.find(
                {"status": "squad"}, projection={"_id": 0}
            ).sort("voted_at", -1).to_list(excess)
            for p in recent_squad:
                await db.players.update_one(
                    {"id": p["id"]},
                    {"$set": {"status": "standby", "promoted": False}},
                )

    await broadcast_state()
    return {"ok": True, "squad_size": size}


@api_router.post("/match/set")
async def set_match_date(payload: dict):
    """Admin-only: override the next match date (e.g., for public holidays).
    Pass `match_date_iso=null` (or omit) to clear the override and revert to
    the default Sunday 9:00 AM schedule."""
    if payload.get("password") != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Unauthorized")
    iso = payload.get("match_date_iso")
    iso_normalized = None
    if iso:
        try:
            d = datetime.fromisoformat(iso)
            if d.tzinfo is None:
                d = d.replace(tzinfo=IRISH_TZ)
            iso_normalized = d.isoformat()
        except Exception:
            raise HTTPException(
                status_code=400,
                detail="Invalid match_date_iso (use ISO 8601, e.g. 2026-05-12T09:00:00)",
            )
    await update_settings({"match_date_override": iso_normalized})
    await broadcast_state()
    return {"ok": True, "match_date_override": iso_normalized}


@api_router.post("/captains/set")
async def set_captains(payload: dict):
    if payload.get("password") != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Unauthorized")
    captain_a_id = payload.get("captain_a_id")
    captain_b_id = payload.get("captain_b_id")
    coin_result = payload.get("coin_result")  # 'heads' or 'tails'
    coin_call = payload.get("coin_call")  # 'heads' or 'tails'
    a = await db.players.find_one({"id": captain_a_id}, {"_id": 0})
    b = await db.players.find_one({"id": captain_b_id}, {"_id": 0})
    if not a or not b:
        raise HTTPException(status_code=400, detail="Invalid captains")
    captains = {
        "a": {"id": a["id"], "name": a["name"]},
        "b": {"id": b["id"], "name": b["name"]},
    }
    await update_settings({
        "captains": captains,
        "coin_result": {"result": coin_result, "call": coin_call} if coin_result else None,
    })
    await broadcast_state()
    return {"ok": True, "captains": captains}


@api_router.post("/teams/generate")
async def generate_teams(payload: dict):
    if payload.get("password") != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Unauthorized")

    settings = await get_settings()
    captains = settings.get("captains")
    if not captains:
        raise HTTPException(status_code=400, detail="Captains not set yet")

    squad = await db.players.find({"status": "squad"}, {"_id": 0}).to_list(100)
    captain_ids = {captains["a"]["id"], captains["b"]["id"]}
    others = [p for p in squad if p["id"] not in captain_ids]
    random.shuffle(others)
    half = len(others) // 2
    team_a_players = others[:half]
    team_b_players = others[half:]

    teams = {
        "team_a": {
            "captain": captains["a"],
            "players": [{"id": p["id"], "name": p["name"]} for p in team_a_players],
        },
        "team_b": {
            "captain": captains["b"],
            "players": [{"id": p["id"], "name": p["name"]} for p in team_b_players],
        },
    }
    await update_settings({"teams": teams})
    await broadcast_state()
    return teams


@api_router.post("/poll/reset")
async def reset_poll(payload: AdminLogin):
    if payload.password != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Unauthorized")
    await db.players.delete_many({})
    await update_settings({
        "locked": False,
        "current_week_start": get_week_start(now_irish()).isoformat(),
        "teams": None,
        "captains": None,
        "coin_result": None,
    })
    await broadcast_state()
    return {"ok": True}


@app.websocket("/api/ws")
async def websocket_endpoint(ws: WebSocket):
    await manager.connect(ws)
    try:
        # Send initial state
        state = await get_state_dict()
        await ws.send_json({"type": "state", "data": state})
        while True:
            # Keep alive; ignore client messages
            try:
                await asyncio.wait_for(ws.receive_text(), timeout=30)
            except asyncio.TimeoutError:
                await ws.send_json({"type": "ping"})
    except WebSocketDisconnect:
        await manager.disconnect(ws)
    except Exception:
        await manager.disconnect(ws)


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------- STATIC WEB BUILD ----------------
# Serve the Expo web build (frontend) from the same FastAPI service so the
# deployed backend URL also hosts the web app at "/".
WEB_DIST = ROOT_DIR / "static_web"
_HAS_WEB = WEB_DIST.exists() and (WEB_DIST / "index.html").exists()

if _HAS_WEB:
    # Serve hashed assets / chunks
    if (WEB_DIST / "_expo").exists():
        app.mount("/_expo", StaticFiles(directory=str(WEB_DIST / "_expo")), name="expo_static")
    if (WEB_DIST / "assets").exists():
        app.mount("/assets", StaticFiles(directory=str(WEB_DIST / "assets")), name="assets_static")

    # Static pages produced by `expo export`
    PAGE_MAP = {
        "": "index.html",
        "vote": "vote.html",
        "admin": "admin.html",
        "captains": "captains.html",
        "_sitemap": "_sitemap.html",
    }

    @app.get("/favicon.ico")
    async def _favicon():
        f = WEB_DIST / "favicon.ico"
        if f.exists():
            return FileResponse(str(f))
        raise HTTPException(status_code=404)

    @app.get("/{full_path:path}")
    async def _spa(full_path: str):
        # Skip API & health (already handled by their own routes/router)
        if full_path.startswith("api") or full_path == "health":
            raise HTTPException(status_code=404)
        clean = full_path.strip("/").split("?")[0]
        target = PAGE_MAP.get(clean)
        if target:
            return FileResponse(str(WEB_DIST / target))
        # Try literal file
        candidate = WEB_DIST / full_path
        if candidate.is_file():
            return FileResponse(str(candidate))
        # Fall back to not-found page
        nf = WEB_DIST / "+not-found.html"
        if nf.exists():
            return FileResponse(str(nf))
        return FileResponse(str(WEB_DIST / "index.html"))
else:
    # Fallback if static build is missing
    _FALLBACK_HTML = (
        "<!doctype html><html><head><meta charset='utf-8'>"
        "<title>LIC Cricket</title>"
        "<meta name='viewport' content='width=device-width,initial-scale=1'>"
        "<style>body{background:#0B2613;color:#A3E635;font-family:system-ui,sans-serif;"
        "display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;padding:24px}"
        "a{color:#EAB308}</style></head>"
        "<body><div><h1>LIC Cricket</h1>"
        "<p>API is running. Visit <a href='/api/state'>/api/state</a></p></div></body></html>"
    )

    @app.get("/")
    async def _index_fallback():
        from fastapi.responses import HTMLResponse
        return HTMLResponse(_FALLBACK_HTML)

    @app.get("/{full_path:path}")
    async def _catch_all_fallback(full_path: str):
        if full_path.startswith("api") or full_path == "health":
            raise HTTPException(status_code=404)
        from fastapi.responses import HTMLResponse
        return HTMLResponse(_FALLBACK_HTML)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
