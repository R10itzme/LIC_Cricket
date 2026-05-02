# LIC Cricket Poll & Shuffle — Imported & Deployed

## Original Problem
Import existing GitHub project `https://github.com/R10itzme/LIC_Cricket` (FastAPI + Expo web cricket poll app) and deploy it as-is so the user gets a public URL.

## Tech Stack (kept as-is from repo)
- Backend: FastAPI + Motor (async MongoDB) + native WebSockets
- Frontend: Expo Router web export (react-native-web) — pre-built with `expo export`
- Theme: Dark cricket green (#0B2613), lime (#A3E635), gold (#EAB308)

## How the deployment was wired
- `/app/backend/server.py` + `requirements.txt` copied verbatim from repo
- `/app/backend/static_web/` = freshly built Expo web export (committed copy was missing `assets/` so we ran `expo export` to regenerate fonts/images)
- `/app/backend/.env` → `MONGO_URL`, `DB_NAME=lic_cricket`, `ADMIN_PASSWORD=lic2026`
- `/app/frontend/` replaced with a tiny Express static server (`server.js`) on port 3000 serving `dist/` (the Expo export). Same-origin so `window.location.origin` resolves API/WS through the platform ingress to the FastAPI backend on 8001.
- Supervisor: backend (uvicorn :8001) + frontend (node server.js :3000) + mongodb — all RUNNING.

## Verified end-to-end (Feb 2026)
- `GET /api/state` returns full state (squad/standby/banter/poll_open)
- `POST /api/vote` adds to squad
- `POST /api/admin/login` accepts `lic2026`, rejects others
- `POST /api/poll/reset` wipes votes
- `GET /` `/vote` `/admin` `/captains` all serve correct HTML
- Web UI renders fully: countdown, banter, vote/captain CTAs, fonts loaded

## Routes
- `/` Home (countdown, banter, squad/standby counts)
- `/vote` Vote screen
- `/admin` Admin dashboard (lock, remove, reset)
- `/captains` Captain selection + spin wheel
- `/api/state`, `/api/vote`, `/api/admin/login`, `/api/squad/lock`,
  `/api/captains/set`, `/api/teams/generate`, `/api/poll/reset`,
  `/api/player/{id}` (DELETE), `/api/ws` (WebSocket)

## Backlog / Next Action Items
- (P1) Domain / branding tweaks if user wants a custom subdomain
- (P1) Persist `ADMIN_PASSWORD` in env / let user override before sharing
- (P2) Optional WhatsApp bot integration for auto-share
- (P2) Add basic auth/turnstile on `/api/vote` to deter spam from outside the WhatsApp group
