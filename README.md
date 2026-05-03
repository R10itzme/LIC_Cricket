# LIC Cricket — Poll & Shuffle 🏏

A weekly cricket poll & team-shuffle web app for the LIC group.
**Live demo:** https://cricket-poll-app.preview.emergentagent.com

## Features

- **Weekly poll** with auto-reset every Sunday 8 AM (Europe/Dublin)
- **First N voters** become the squad (admin-configurable: 16/18/20),
  rest go to standby with no cap
- **Auto-promote standby #1** when a player drops out (admin or self-withdraw)
- **Emergency self-withdraw** — voters can pull themselves out from the same
  device, even after squad lock
- **Match date override** — admin can set custom dates for public holidays
- **Roster mode (strict)** — voters must pick from an admin-defined name
  list and confirm last 4 digits of their mobile (kills duplicate names &
  impersonation)
- **"Squad filling up!" banner** with one-tap WhatsApp share when ≥75% full
- **Captain wheel + coin toss + auto team split**
- **Live updates** via WebSocket (`/api/ws`) — votes appear in real time
- **WhatsApp share** — admin can post the final squad to the group with one tap

## Stack

- **Backend:** FastAPI · Motor (async MongoDB) · native WebSockets
- **Frontend:** Expo Router · React Native Web (server is a tiny Express
  static-server that serves the built export)
- **Database:** MongoDB

## Repo layout

```
.
├── backend/
│   ├── server.py            # FastAPI app + WS + roster + admin endpoints
│   ├── requirements.txt
│   ├── static_web/          # Pre-built Expo web export (committed for easy deploy)
│   └── .env.example
├── frontend/
│   ├── app/                 # Expo Router pages: index, vote, admin, captains
│   ├── src/
│   │   ├── api.ts           # API client + localStorage helpers
│   │   ├── VoteSection.tsx  # Reusable inline vote form
│   │   ├── theme.ts
│   │   └── useAppState.ts
│   ├── assets/
│   ├── package.json         # Expo + Express in one place
│   └── server.js            # Express static server (port 3000)
└── README.md (this file)
```

## Quick start (single-service mode — easiest)

The `backend/` already contains the latest pre-built web export at
`backend/static_web/`. So you can run the **whole app from just FastAPI**:

```bash
# Prerequisites: Python 3.11+, MongoDB running locally
cd backend
pip install -r requirements.txt
cp .env.example .env       # edit MONGO_URL / DB_NAME / ADMIN_PASSWORD
uvicorn server:app --host 0.0.0.0 --port 8001 --reload
```

Visit **http://localhost:8001** — UI + API both live at the same origin.

## Two-service mode (with hot-reload frontend)

If you want to develop the UI:

```bash
# Terminal 1 — backend
cd backend
pip install -r requirements.txt
cp .env.example .env       # edit credentials
uvicorn server:app --host 0.0.0.0 --port 8001

# Terminal 2 — frontend (build once, serve via Express)
cd frontend
yarn install               # also runs `expo export` on first install
yarn start                 # serves dist/ on http://localhost:3000

# OR for live dev with metro hot-reload
yarn dev                   # `expo start --web`
```

When using two-service mode, set `EXPO_PUBLIC_BACKEND_URL=http://localhost:8001`
in `frontend/.env` (or just rely on same-origin via reverse proxy).

## Admin

Default admin password is `lic2026` (change it in `backend/.env`!). Admin URL:

- Local: http://localhost:8001/admin
- Live: https://cricket-poll-app.preview.emergentagent.com/admin

From the admin panel you can:

- Toggle **squad lock** (no more votes once locked)
- One-tap **share squad to WhatsApp**
- Open **captain selector** (spin wheel + coin toss + auto team split)
- Set **squad size** (16 / 18 / 20)
- Override the **next match date** for public holidays
- Toggle **roster mode** + paste the roster (`Name : 1234` per line)
- Remove individual players
- Reset the poll

## API reference (concise)

```
GET    /api/state                   → full app state (squad, standby, settings, ...)
POST   /api/vote                    → cast a vote
DELETE /api/vote/me?player_id=…&device_id=…   → self-withdraw (auto-promote)
DELETE /api/player/{id}?password=…  → admin remove
POST   /api/admin/login             → verify admin password
POST   /api/squad/lock              → toggle squad lock
POST   /api/squad/size              → set squad size (11–22)
POST   /api/match/set               → set/clear match date override
POST   /api/captains/set            → set captains + coin result
POST   /api/teams/generate          → random team split
POST   /api/poll/reset              → wipe everything (admin)
GET    /api/roster?password=…       → admin: full roster (with last-4 digits)
POST   /api/roster                  → admin: replace the whole roster
POST   /api/roster/toggle           → admin: enable/disable roster mode
WS     /api/ws                      → real-time state broadcasts
```

## Environment variables

### `backend/.env`

```
MONGO_URL=mongodb://localhost:27017
DB_NAME=lic_cricket
CORS_ORIGINS=*
ADMIN_PASSWORD=change-me-please
```

### `frontend/.env` (only needed for native dev or non-same-origin)

```
EXPO_PUBLIC_BACKEND_URL=http://localhost:8001
```

On web, the app uses `window.location.origin` for API calls so the same
deployment works at any domain.

## Time logic

All schedule logic uses Europe/Dublin timezone. Default cycle:

- **Reset:** Sunday 8:00 AM (smart-deferred if a match is within 2 hours)
- **Match:** Sunday 9:00 AM (admin can override per week)
- **Poll:** open whenever not locked (so the whole cycle is votable)

## License

MIT — feel free to fork for your own group.
