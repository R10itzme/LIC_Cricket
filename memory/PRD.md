# LIC Cricket Poll & Shuffle — PRD

## Overview
A weekly cricket availability poll & team shuffle web/mobile app for a WhatsApp group of friends who play every Tuesday in Ireland (Aura Leisure Centre, 9–10:30 AM).

## Roles
- **Players** — vote available/standby, see live squad/standby lists.
- **Admin** — single password account (`lic2026`), can remove players, lock/unlock squad, open Captain Selector, share to WhatsApp.

## Core Features
1. **Poll**
   - Opens Tue 9:30 PM IST, resets every Sun 9:00 AM IST (auto)
   - First 16 "Available" votes form Squad; rest go to Standby
   - Dedup by lowercase name + device id
   - Timestamps shown HH:MM:SS IST
   - Real-time updates via WebSocket (+ 10s polling fallback)
2. **Squad management (admin)**
   - Remove player; first standby auto-promoted with a "PROMOTED" badge
   - Lock/Unlock toggle
3. **Captain Selector** (squad must be locked)
   - Animated SVG spin wheel with gold ring picks Captain A, then Captain B
   - Coin toss animation: Captain A calls heads/tails
   - Random team split (Captain + 7 each), Reshuffle, Confetti reveal
4. **WhatsApp share** — wa.me deep link with pre-formatted squad/teams text
5. **Weekly banter** — 30 rotating desi cricket messages, same for the whole week, changes Tuesday automatically
6. **Home countdown** — to next poll open OR next match start

## Tech
- **Frontend**: Expo Router (works on web + mobile), React Native Reanimated, react-native-svg, react-native-confetti-cannon, @expo-google-fonts (Bebas Neue + Poppins)
- **Backend**: FastAPI + Motor (async MongoDB) + native WebSockets
- **Time**: Europe/Dublin via zoneinfo
- **Theme**: Dark cricket green (#0B2613), lime (#A3E635), gold (#EAB308)

## Routes
- `GET /api/state` — full state
- `POST /api/vote` — name+status+device_id
- `DELETE /api/player/{id}?password=` — admin
- `POST /api/squad/lock` — toggle (admin)
- `POST /api/admin/login`
- `POST /api/captains/set` — set captains + coin result
- `POST /api/teams/generate` — random team split
- `POST /api/poll/reset` — manual reset (admin)
- `WS /api/ws` — live state broadcast
