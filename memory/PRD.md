# LIC Cricket Poll & Shuffle — Imported & Deployed

## Original Problem
Import existing GitHub project `https://github.com/R10itzme/LIC_Cricket` (FastAPI + Expo web cricket poll app) and deploy it as-is so the user gets a public URL.

## Tech Stack (kept as-is from repo)
- Backend: FastAPI + Motor (async MongoDB) + native WebSockets
- Frontend: Expo Router web export (react-native-web) — built with `expo export`
- Theme: Dark cricket green (#0B2613), lime (#A3E635), gold (#EAB308)

## Iteration 1 (Feb 2026): Import & deploy as-is
- `/app/backend/server.py` + `requirements.txt` copied verbatim from repo
- `/app/backend/static_web/` = freshly built Expo web export (committed copy was missing `assets/` so we ran `expo export`)
- `/app/backend/.env` → `MONGO_URL`, `DB_NAME=lic_cricket`, `ADMIN_PASSWORD=lic2026`
- `/app/frontend/` replaced with a tiny Express static server (`server.js`) on port 3000 serving `dist/` (the Expo export). Same-origin so `window.location.origin` resolves API/WS through the platform ingress to the FastAPI backend on 8001.
- Supervisor: backend (uvicorn :8001) + frontend (node server.js :3000) + mongodb — all RUNNING.

## Iteration 2 (Feb 2026): Sunday matches + admin-configurable squad size + 8 AM reset
**Backend (`server.py`)**
- Default match day: Sunday 9 AM (was Tuesday)
- Weekly auto-reset boundary: Sunday 8 AM (was Sunday 9 AM)
- Smart reset: defers wipe if a match is within 2 hours so the squad isn't cleared right before play
- `squad_size` is now a setting (default 16, range 11–22) — persisted across resets
- `match_date_override` setting (admin can override Sunday for public holidays); auto-ignored once match is past
- `vote()` uses dynamic `squad_size` from settings
- New endpoints:
  - `POST /api/squad/size` — body `{password, size}` (auto-promotes standby / demotes excess on change)
  - `POST /api/match/set` — body `{password, match_date_iso}` (null clears override)
- State payload now includes `match_date_override` and `next_reset`
- All banter messages updated Tuesday → Sunday

**Frontend (Expo source rebuilt)**
- `index.tsx` already used `state.squad_size` (just verified)
- `vote.tsx`: dynamic match-day name in success alert; closed-poll banner copy updated
- `captains.tsx`: lock-required blurb uses `state.squad_size`
- `admin.tsx`: added SETTINGS panel with squad-size pills (16/18/20) + match date override input/Set/Clear; WhatsApp share uses dynamic day name + dynamic squad size; squad stat shows `n/squad_size`
- `api.ts`: added `setSquadSize(password, size)` and `setMatchDate(password, isoOrNull)`

## Verified end-to-end (Feb 2026)
- `/api/state` returns `next_match` Sunday 9 AM, `next_reset` Sunday 8 AM, dynamic `squad_size`
- `POST /api/squad/size` validates 11–22, returns 401 for wrong password
- `POST /api/match/set` accepts ISO 8601, rejects bad input, supports null clear
- Web UI renders fully on home (`SUNDAY, 3 May`), admin settings panel visible after login
- WS, vote, lock, reset all still work

## Routes
- `/` Home (countdown, banter, squad/standby counts)
- `/vote` Vote screen
- `/admin` Admin dashboard (settings, lock, remove, reset, share)
- `/captains` Captain selection + spin wheel
- `/api/state`, `/api/vote`, `/api/admin/login`, `/api/squad/lock`, `/api/squad/size`,
  `/api/match/set`, `/api/captains/set`, `/api/teams/generate`, `/api/poll/reset`,
  `/api/player/{id}` (DELETE), `/api/ws` (WebSocket)

## Backlog / Next Action Items
- (P1) Rotate `ADMIN_PASSWORD` away from default `lic2026` before sharing widely
- (P1) Optional: native HTML5 date picker on web for the override input (currently text)
- (P2) Auto-ignore expired override (already done — clears once match is past via `get_next_match`)
- (P2) WhatsApp bot integration for daily reminder
