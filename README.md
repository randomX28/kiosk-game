# Kiosk Game

A multiplayer party game for **2–4 players** on one big portrait screen. Players scan a QR code and their phone becomes the controller. Everyone else waits in a queue for the next round. An admin page runs the show.

Everything runs on one laptop (Windows or Linux). Phones join over Wi-Fi; no internet or app install is needed.

The design and roadmap are in [plan.md](plan.md).

## What you need

- **Node.js 22 or newer** ([nodejs.org](https://nodejs.org), LTS version)
- **pnpm**, via Corepack (comes with Node). The exact version is pinned in `package.json`.
- **Google Chrome** for the big screen
- A Wi-Fi network the phones can join: the laptop's own hotspot, or a separate router (see [Networking](#networking))

> Use `pnpm`, not `npm`. The packages in this repo link to each other with `workspace:*`, which npm can't install.

## Quick start

**Windows (PowerShell):**

```powershell
git clone <repo-url> kiosk-game
cd kiosk-game
corepack enable pnpm          # once; run PowerShell as Administrator for this line
pnpm install
pnpm build
Copy-Item .env.example .env   # then edit .env (Wi-Fi name + password, admin PIN)
pnpm start
```

**Linux / macOS:**

```bash
git clone <repo-url> kiosk-game
cd kiosk-game
corepack enable pnpm          # once; add sudo if it fails with a permission error
pnpm install
pnpm build
cp .env.example .env          # then edit .env (Wi-Fi name + password, admin PIN)
pnpm start
```

The server prints the addresses to open:

| Page | Where | Address |
|---|---|---|
| Big screen | Laptop, in Chrome | `http://localhost:8080/display` |
| Admin | Laptop (or any device on the network) | `http://localhost:8080/admin` |
| Phones | Scan the QR code on the big screen | `http://<laptop-ip>:8080/play` |

The first `pnpm install` downloads a ready-made SQLite module (`better-sqlite3`) for your system. If that fails on Windows, install [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with the "Desktop development with C++" workload, then run `pnpm install` again.

## Configuration (`.env`)

Copy `.env.example` to `.env` and edit it. `.env` is not committed, so your Wi-Fi password stays private.

| Setting | What it does |
|---|---|
| `WIFI_SSID`, `WIFI_PASSWORD` | The Wi-Fi network the phones should join. Shown as a QR code on the lobby screen. |
| `HOST_IP` | The laptop's address that goes into the join QR code. **Leave it empty** to detect it automatically. Set it if the QR code shows the wrong address. |
| `PORT` | Server port (default `8080`) |
| `ADMIN_PIN`, `JWT_SECRET` | Admin login (enforced from milestone M5). Change both. |
| `ROUND_SECONDS`, `LOBBY_COUNTDOWN_SECONDS`, `MIN_PLAYERS`, `MAX_PLAYERS` | Starting values; round settings can also be changed live on the admin page. |

When the server starts, it logs which address it chose and why, for example `(detected: Windows Mobile Hotspot on "Local Area Connection* 10")`.

## Networking

Phones must reach the laptop directly. Many campus or office networks block that, so use one of these:

**Option A: the laptop's own hotspot**

- **Windows:** Settings → Network & internet → **Mobile hotspot**. Its address is usually `192.168.137.1`, which is detected automatically. Limits:
  - At most **8 phones** at once, including people waiting in the queue.
  - It needs an internet connection to share (Wi-Fi or Ethernet).
  - Turn off **"Power saving"** on that page, or the hotspot switches itself off when idle.
- **Linux:** [linux-wifi-hotspot](https://github.com/lakinduakash/linux-wifi-hotspot) (`create_ap`). The gateway `192.168.12.1` is detected automatically. Details are in [plan.md §6.1](plan.md).

**Option B: a separate Wi-Fi router (most reliable)**

Any small travel router works. Connect the laptop to it, ideally by cable, and give it a fixed address in the router settings. The game detects that address. This avoids hotspot device limits and the hotspot turning off.

### Firewall

The phones connect to the laptop on port 8080, so it must be allowed:

- **Windows:** the first time the server starts, Windows asks whether to allow Node.js. Allow it on **Private** networks, and make sure the hotspot or router network is set to Private. Or run once in an Administrator PowerShell:

  ```powershell
  New-NetFirewallRule -DisplayName "Kiosk game" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow
  ```

- **Linux:** `ufw` is off by default. If it's on: `sudo ufw allow in on <hotspot-interface> to any port 8080 proto tcp`

## Running the big screen

Rotate the external monitor to **Portrait** in the display settings. Then open the display full screen in Chrome:

```text
chrome --kiosk --app=http://localhost:8080/display --window-position=<x-of-portrait-screen>,0
```

(On Windows, `chrome` is usually `"C:\Program Files\Google\Chrome\Application\chrome.exe"`.)

For an event, also turn off sleep and screen blanking, set "closing the lid" to do nothing, and pause system updates for the day.

## Development

| Command | What it does |
|---|---|
| `pnpm dev` | Server plus all three pages, with live reload: display `localhost:5173/display/`, phone `<laptop-ip>:5174/play/`, admin `localhost:5175/admin/` |
| `pnpm build` then `pnpm start` | Production build, served on one port (8080) |
| `pnpm bots 6` | 6 fake players (4 play, 2 queue), for testing without phones. Add a URL to target another server: `pnpm bots 4 http://192.168.137.1:8080` |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm typecheck`, `pnpm lint`, `pnpm format` | TypeScript, ESLint, Prettier |

Add `?debug` to the display URL to show frame rate and input rate.

### Project layout

```text
server/            Node server: Fastify + Socket.IO, game session, timer, SQLite results
apps/display/      Big screen (Phaser 3): lobby, game, results; games/ holds each game module
apps/controller/   Phone controller (plain TypeScript)
apps/admin/        Admin page (React + Tailwind)
packages/shared/   Message types (zod), round state machine, colours, game registry
scripts/bots.ts    Fake players
```

Results and the leaderboard are stored in `data/kiosk.db`, which is created automatically and not committed.

## Troubleshooting

| Problem | Fix |
|---|---|
| Phone says "site can't be reached" / "refused to connect" | Check the address includes `http://` and `:8080`. Turn off mobile data on the phone so it uses the Wi-Fi. Check the firewall rule above. |
| QR code points to the wrong address | Set `HOST_IP` in `.env` to the laptop's address on the phones' network (Windows: `ipconfig`, Linux: `ip a`). |
| `EADDRINUSE: address already in use :::8080` | Something else uses port 8080. Stop it, or set another `PORT` in `.env`. |
| `npm install` fails with `workspace:*` | Use `pnpm install` (see [What you need](#what-you-need)). |
| Every file shows as changed or lint fails on Windows | Line endings. The repo's `.gitattributes` keeps LF. If you cloned before it existed: `git rm --cached -r . ; git reset --hard` |
