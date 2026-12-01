# Kiosk Game

A multiplayer party game for **2–4 players** on one big portrait screen. Players scan a QR code and their phone becomes the controller. Everyone else waits in a queue for the next round. An admin page runs the show.

Everything runs on one laptop (Windows or Linux). Phones join over Wi-Fi; no internet or app install is needed.

The design and roadmap are in [plan.md](plan.md).

## What you need

- **Node.js 22 or newer** (the LTS version is best)
- **pnpm**, the package manager. Its exact version is pinned in `package.json`, and the steps below install it.
- **Git**, or download the code as a ZIP from GitHub instead
- **Google Chrome** for the big screen
- A Wi-Fi network the phones can join: the laptop's own hotspot, or a separate router (see [Networking](#networking))

> Use `pnpm`, not `npm`. The packages in this repo link to each other with `workspace:*`, which npm can't install.

## Download and run

The repository is at **https://github.com/randomX28/kiosk-game**. Anyone can download it; no GitHub account is needed.

### Windows

**1. Install Node.js and Git** (once). In PowerShell:

```powershell
winget install OpenJS.NodeJS.LTS Git.Git
```

Or download the installers from [nodejs.org](https://nodejs.org) and [git-scm.com](https://git-scm.com). **Close and reopen PowerShell** afterwards so it finds the new commands. Check with `node -v`, which should print `v22` or higher.

**2. Install pnpm** (once). Open PowerShell **as Administrator** (right-click → Run as administrator):

```powershell
corepack enable pnpm
```

If that says `corepack` is not recognized (newer Node versions don't include it), run `npm install -g corepack` first, then try again. Close the Administrator window afterwards.

**3. Download the code** in a normal PowerShell window:

```powershell
cd $HOME\Documents
git clone https://github.com/randomX28/kiosk-game.git
cd kiosk-game
```

Without Git: on the GitHub page, click **Code → Download ZIP**, extract it, then `cd` into the extracted folder.

**4. Install, configure and start:**

```powershell
pnpm install
pnpm build
Copy-Item .env.example .env
notepad .env                  # set WIFI_SSID, WIFI_PASSWORD, ADMIN_PIN, then save
pnpm start
```

The first time, Windows Firewall asks whether to allow Node.js. Click **Allow** for private networks (see [Firewall](#firewall)).

### Linux (Ubuntu, Pop!\_OS, Debian, Fedora…)

**1. Install Node.js and Git** (once). The `nodejs` package from apt is usually too old, so use [nvm](https://github.com/nvm-sh/nvm):

```bash
sudo apt install -y git curl          # Fedora: sudo dnf install -y git curl
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
exec $SHELL                           # reload the shell so it finds nvm
nvm install 22
node -v                               # should print v22 or higher
```

**2. Install pnpm** (once):

```bash
corepack enable pnpm
```

If `corepack` is not found, run `npm install -g corepack` first. With nvm you don't need `sudo` for either command.

**3. Download the code:**

```bash
cd ~/Documents
git clone https://github.com/randomX28/kiosk-game.git
cd kiosk-game
```

**4. Install, configure and start:**

```bash
pnpm install
pnpm build
cp .env.example .env
nano .env                             # set WIFI_SSID, WIFI_PASSWORD, ADMIN_PIN; Ctrl+O, Enter, Ctrl+X
pnpm start
```

macOS works the same way: install Node with `brew install node@22` or from nodejs.org, then follow steps 2–4.

### Open the pages

Once `pnpm start` is running, keep that window open. Stop the server with **Ctrl+C**. The server prints the addresses to open:

| Page | Where | Address |
|---|---|---|
| Big screen | Laptop, in Chrome | `http://localhost:8080/display` |
| Admin | Laptop (or any device on the network) | `http://localhost:8080/admin` |
| Phones | Scan the QR code on the big screen | `http://<laptop-ip>:8080/play` |

To try it without phones, run `pnpm bots 4` in a second terminal. Four fake players then join the game.

### Getting updates

```bash
git pull
pnpm install
pnpm build
```

Then restart `pnpm start`. Your `.env` and the saved leaderboard (`data/`) are kept.

### If `pnpm install` fails on the SQLite module

The first `pnpm install` downloads a ready-made SQLite module (`better-sqlite3`) for your system. If no ready-made version exists, it has to be compiled, which needs build tools:

- **Windows:** install [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with the "Desktop development with C++" workload.
- **Linux:** `sudo apt install -y build-essential python3`

Then run `pnpm install` again.

## The games

Each round lasts 60 s (changeable on the admin page). Pick the next game on the admin page while the lobby is open.

| Game | Phone controls | How to win |
|---|---|---|
| Sumo Bumpers | Joystick | Push others off the shrinking platform. 1 point per knockout. |
| Paint Arena | Joystick | Paint the floor in your colour. Grab the paint buckets for a big splash. Most floor wins. |
| Tower Race | One big JUMP button | Your shape walks back and forth; tap to jump through the gap above. Missing it stuns you. Highest floor wins. |
| Quiz Battle | A / B / C / D | Answer the question on the big screen. Right answers score 50–100, more for answering fast. |
| Air Hockey | Joystick | Top team vs bottom team. Each goal gives the scoring team a point. |
| Light Cycles | Arrow pad | Don't hit any wall or trail. Short heats: +1 for every rider you outlive, +1 for the last one riding. |
| Tank Battle | Joystick + FIRE | Bullets bounce once off walls. 1 point per hit. |
| Coin Rush | Joystick | Grab coins (the big ones are worth 5). Bombs blast you away and knock your coins loose. |

**2v2 team mode** (admin page → Settings): with 3–4 players, P1 + P2 (top) play against P3 + P4 (bottom) in Sumo, Paint, Quiz, Air Hockey and Tanks. Scores are team totals, and teammates can't hurt each other.

**Cycle games** (admin page → Settings): after every round the next game is picked automatically, so a kiosk runs through all eight without anyone touching it.

**CPU players** (admin page → Players → Add CPU, in the lobby): computer players for when only one person is around. They are always Ready, play like eager beginners, give their slot to a real person who scans in, and never appear on the all-time leaderboard.

Quiz questions live in `apps/display/src/games/quiz-battle/questions.ts`. Add your own (the first answer is the right one), then `pnpm build`.

## Configuration (`.env`)

Copy `.env.example` to `.env` and edit it. `.env` is not committed, so your Wi-Fi password stays private.

| Setting | What it does |
|---|---|
| `WIFI_SSID`, `WIFI_PASSWORD` | The Wi-Fi network the phones should join. Shown as a QR code on the lobby screen. |
| `HOST_IP` | The laptop's address that goes into the join QR code. **Leave it empty** to detect it automatically. Set it if the QR code shows the wrong address. |
| `PORT` | Server port (default `8080`) |
| `ADMIN_PIN` | PIN for the admin page. Change it from `1234` before the event: guests share the Wi-Fi. 5 wrong tries lock that device out for a minute. Each browser remembers the PIN until you press **Lock**. |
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
| `pnpm bots 6` | 6 fake players (4 play, 2 queue), for testing without phones. They also press each game's buttons. Add a URL to target another server: `pnpm bots 4 http://192.168.137.1:8080` |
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
| `pnpm`, `node` or `git` "is not recognized" (Windows) / "command not found" (Linux) | Close and reopen the terminal after installing. On Linux with nvm, run `nvm use 22`. |
| Windows: "running scripts is disabled on this system" | Run once in PowerShell: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then reopen it. |
| `corepack enable` fails with "EPERM" / "permission denied" | Windows: run it in an Administrator PowerShell. Linux without nvm: `sudo corepack enable pnpm`. |
| `ERR_PNPM_UNSUPPORTED_ENGINE` or errors mentioning Node version | Node is too old. Install Node 22 or newer (`node -v` to check). |
| Every file shows as changed or lint fails on Windows | Line endings. The repo's `.gitattributes` keeps LF. If you cloned before it existed: `git rm --cached -r . ; git reset --hard` |
