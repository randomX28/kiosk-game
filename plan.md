# Multiplayer Kiosk Game: Tech Stack & Build Plan

One multiplayer game for **2–4 players** runs full screen on a vertical display. Players scan a QR code, and their phone becomes a controller for their own character on the shared screen. Anyone else waits in a queue for the next round. An admin page controls the game. Rounds last 1 minute, and the admin can extend them.

---

## 1. Constraints that drive the design

| Constraint | Consequence |
|---|---|
| Campus Wi-Fi blocks client-to-host traffic | The laptop (**Pop!_OS**) runs everything and phones join its hotspot, created with **linux-wifi-hotspot** (`create_ap` / hostapd) |
| hostapd has no fixed 8-device cap | Limited only by the Wi-Fi card; 4 players + admin + a queue fits easily |
| Same Wi-Fi card for campus Wi-Fi + hotspot | The card must support AP + client mode at the same time, otherwise run the hotspot with no internet or get internet another way (§6.1) |
| Local IP means no HTTPS | **Touch-only controls** (no gyroscope or wake lock); plain HTTP |
| May run without internet | All assets bundled locally, **no CDNs** |
| 1-minute rounds, admin can extend | **Server-owned timer** (`endsAt` timestamp) |
| Portrait 1080×1920, 2–4 players | One full-screen arena; fixed **P1–P4 slots** (red, blue, yellow, green), big sprites, a HUD corner per player |

**Target capacity:** **2–4 players per round**. Everyone else waits in a **queue** for the next round.

---

## 2. Architecture

```
            ┌──────────────────────── Laptop (host) ────────────────────────┐
            │                                                               │
 Phones ───►│  Game Server (Node.js + Socket.IO)  ◄──── Display (Chrome     │
 (hotspot,  │   • one game room                        kiosk, full-screen   │
  up to N)  │   • lobby + player roster                Phaser game)         │
            │   • round state machine                                       │
 Admin ────►│   • timer (endsAt)                                            │
            │   • SQLite (scores, leaderboard)                              │
            └───────────────────────────────────────────────────────────────┘
```

- The **display** runs the game loop and physics (Phaser) for all players and renders the arena, name tags, timer and scoreboard.
- The **server** owns the lobby, player roster, round state, timer and input relay. It does not run physics.
- The **controller** is a thin input device. It shows the player's own colour, round status, time left and their score/rank.
- The **admin** is one page with game select, round control and player management.

The display is the only renderer, so running physics there (rather than on the server) keeps it simple and fast. With 4 players, performance is not a concern.

**Bandwidth check:** 4 players × 30 msgs/s × ~50 bytes ≈ 6 KB/s, which is trivial.

---

## 3. Tech stack

### 3.1 Core

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript** everywhere | Shared message types between server and clients |
| Host OS | **Pop!_OS** (Ubuntu-based) | Hotspot, server, kiosk browser all on one laptop |
| Runtime | **Node.js (current LTS)** via NodeSource apt repo or `nvm` | One process |
| Package manager / monorepo | **pnpm workspaces** | One repo with server, three apps and shared code |
| Build tool (frontends) | **Vite** | Fast dev server, static production build |
| Real-time transport | **Socket.IO 4** | Rooms, auto-reconnect, acks |
| HTTP server | **Fastify** | Serves built apps, QR images, health endpoints |
| Message validation | **zod** | Validates every incoming socket message |

### 3.2 Server (`/server`)

| Concern | Choice |
|---|---|
| Rooms | One room `game` with roles `display`, `player`, `admin` (multi-room support can come later) |
| State | In-memory `GameSession` (roster, round state, timer), the single source of truth |
| Player roster | 4 fixed slots `P1..P4`, each `{ playerId, name, colour, socketId, status, score, lastSeen } \| null` |
| Queue | FIFO list of waiting phones; at round end, empty slots are filled from the queue |
| Persistence | **SQLite via better-sqlite3**: per-round results, all-time leaderboard |
| QR generation | **`qrcode`** npm package (Wi-Fi QR + join QR) |
| Join tokens | One token per event/session, rotated by admin (blocks stale QR photos). Rotation only affects **new** joins: players in slots and phones in the queue keep their `sessionId` and stay valid, including on reconnect |
| Name filter | Simple bad-word list + length limit (names show on a public screen) |
| Admin auth | PIN sent over the admin socket (`admin:login`); the socket gets state and controls only after a correct PIN. 5 wrong tries lock that address out for 60 s. The browser keeps the PIN in localStorage and re-sends it on reconnect. (Simpler than the JWT cookie first planned, and nothing else needs a session.) |
| Logging | **pino** |
| Process manager | **systemd** user service with `Restart=always` (pm2 also works if preferred) |
| Config | `.env`: port, admin PIN, Wi-Fi SSID/password, round length, max players |

### 3.3 Display (`/apps/display`)

| Concern | Choice |
|---|---|
| Rendering | One full-screen **Phaser 3** canvas, 1080×1920, `Scale.FIT` |
| Scenes | `Lobby` → `Countdown` → `Game` → `Results` → back to `Lobby`. `Game` is a generic host scene that loads the selected `GameModule` from `games/` |
| Lobby screen | Big join QR + Wi-Fi QR, 4 player cards (P1–P4: empty / joined / ready), queue length, "Next round in 0:15" |
| Players | Large sprite in the slot colour + name tag |
| HUD | Big countdown (top centre), one score box per player in the four corners |
| Results | Winner banner, all 4 ranks, all-time leaderboard |
| Socket | `socket.io-client` as role `display` |
| Browser | **Google Chrome (.deb) in kiosk mode** on the vertical monitor (launch command in §6.4) |
| Resilience | Auto-reconnect; on reconnect the server resends the full roster + round state |

### 3.4 Controller (`/apps/controller`)

| Concern | Choice |
|---|---|
| Framework | **Vanilla TS** (small bundle, fast on cheap phones) |
| Join flow | Scan, enter name, get a free slot (P1–P4) or a queue position, tap **Ready** |
| Joystick | **nipplejs** |
| Layouts | `oneButton`, `dpad`, `joystickFire`, `joystickDash`, `choice4`, set per game |
| Identity | Background colour = player's colour, so they can spot themselves on screen |
| Status screens | Waiting for next round / Playing (time left, score) / Results (your rank) / Queued ("You're #2 in line") / Done ("Thanks! Please disconnect from GameZone") |
| Touch handling | Pointer events, `touch-action: none`, `user-scalable=no` |
| Feedback | `navigator.vibrate` on hit/score (Android, best effort) |
| Session | `sessionId` in localStorage; rejoin keeps name, colour and score |
| Input rate | Joystick throttled to ~20–30 Hz; buttons as down/up events |

### 3.5 Admin (`/apps/admin`)

| Concern | Choice |
|---|---|
| Framework | **React + Vite**, Tailwind CSS |
| State | Live state pushed over Socket.IO |
| Controls | **Select game, Start round, Pause/Resume, +15 s / +30 s / +60 s, End round, Auto-loop on/off** |
| Player management | P1–P4 cards with name, ping and score; **Kick**, **Rename**, **Move from queue to slot**; view the queue |
| Settings | Round length (default 60 s), lobby countdown, min players to auto-start (default 2), rotation rule (everyone rotates out / winner stays), 2v2 team mode |
| Other | Rotate join token / QR, reset leaderboard, connected device count vs hotspot limit |

### 3.6 Shared (`/packages/shared`)

- `messages.ts`: zod schemas + types for every socket event
- `games.ts`: game registry (id, name, controller layout, min/max players, team support)
- `state.ts`: `RoundState` enum + transition table
- `colours.ts`: 4 fixed slot colours P1–P4, each with a shape marker (circle, square, triangle, star) so players can be told apart without relying on colour

### 3.7 Dev & testing

| Concern | Choice |
|---|---|
| Lint / format | ESLint + Prettier |
| Unit tests | **Vitest** (round state machine, timer, roster/join rules) |
| E2E | **Playwright** (admin flows, controller in mobile emulation) |
| Bot players | Script with `socket.io-client`: 1–4 fake players + 5 queued phones, for testing without real phones |
| CPU fill-in (optional) | If only 1 person joins, the admin can add a CPU opponent so a round can still start |

---

## 4. Repository structure

```
kiosk-game/
├─ package.json / pnpm-workspace.yaml / .env.example
├─ server/src/
│  ├─ index.ts          Fastify + Socket.IO bootstrap, static serving
│  ├─ session.ts        GameSession: roster, round state machine, timer
│  ├─ sockets.ts        handlers per role (display / player / admin)
│  ├─ adminAuth.ts      admin PIN check + lock-out
│  ├─ qr.ts             Wi-Fi QR + join QR
│  └─ db.ts             SQLite results + leaderboard
├─ apps/
│  ├─ display/src/
│  │  ├─ main.ts        Phaser config, socket
│  │  ├─ scenes/        Lobby, Countdown, Game (hosts a GameModule), Results
│  │  ├─ hud/           timer, scoreboard, name tags
│  │  └─ games/
│  │     ├─ GameModule.ts
│  │     ├─ paint-arena/
│  │     ├─ sumo-bumpers/
│  │     ├─ tower-race/
│  │     └─ quiz-battle/
│  ├─ controller/src/   main.ts, join.ts, layouts/
│  └─ admin/src/        Login, Dashboard, Roster, Settings
├─ packages/shared/src/ messages.ts, games.ts, state.ts, colours.ts
└─ scripts/
   ├─ start-kiosk.sh    start hotspot → wait for IP → start server → launch Chrome kiosk
   ├─ systemd/          kiosk-server.service
   ├─ autostart/        kiosk.desktop (runs start-kiosk.sh on login)
   └─ bots.ts           load test / filler players
```

---

## 5. Core logic

### 5.1 Round state machine

```
        ┌────────────────────────────────────────────────────────┐
        ▼                                                        │
LOBBY ──(min players & lobby countdown) or admin Start──► COUNTDOWN (3-2-1)
                                                             │
                                                             ▼
                                   admin Pause ◄──────►  PLAYING  (60 s, extendable)
                                                             │ timer = 0 / admin End
                                                             ▼
                                                        RESULTS (10 s) ──► LOBBY
```

- **Joining during LOBBY:** the player takes a free slot P1–P4 if one is open, otherwise joins the queue.
- **Joining during PLAYING:** always queued for the next round (with 60 s rounds, nobody waits long).
- **Round start:** starts after the lobby countdown once **at least 2 players are Ready** (or the admin presses Start).
- **Rotation at RESULTS** (admin setting):
  - *Everyone rotates* (default for busy events): all 4 players get the "Done" screen, and the next 4 in the queue take the slots.
  - *Winner stays:* the winner keeps their slot, and the queue fills the other three.
  - *Empty queue:* players can tap "Play again".
- **Disconnect during PLAYING:** the character freezes for a 10 s grace period, then the slot is freed and the round goes on.
- **Auto-loop:** when on, the game cycles LOBBY → PLAYING → RESULTS without the admin.

### 5.2 Timer (server-owned)

```ts
start():   endsAt = Date.now() + roundMs        // default 60_000
extend(s): endsAt += s * 1000                    // broadcast
pause():   remaining = endsAt - Date.now(); endsAt = null
resume():  endsAt = Date.now() + remaining
tick:      setInterval(250ms) → if now >= endsAt → RESULTS
```

Clients render `endsAt - (Date.now() + clockOffset)`. `clockOffset` is measured on connect with a ping.

**Time-up handshake:** the server decides when the round ends, but the display owns the scores.

1. At `now >= endsAt` (or admin End), the server switches to `RESULTS` and broadcasts `round`.
2. The display calls `onTimeUp()` and sends `result` with final scores.
3. The server waits up to **3 s** for `result`. If it doesn't arrive (display disconnected or frozen), it uses the last `scores` message it received and marks the round `partial` in SQLite.
4. Only then does the server send each player their `you` rank and save the results.

**Pause:** while paused, the display freezes physics and ignores input (see `setPaused` in §5.3). The server also drops `input` events and doesn't relay them.

### 5.3 Game module interface (display side)

```ts
interface GameModule {
  id: string;
  controller: 'oneButton' | 'dpad' | 'joystickFire' | 'joystickDash' | 'choice4';
  players: { min: 2; max: 4 };
  teams?: boolean;                 // supports 2v2
  create(scene: Phaser.Scene): void;
  addPlayer(p: Player): void;      // spawn sprite with colour + name tag
  removePlayer(id: string): void;
  onInput(id: string, input: Input): void;
  setPaused(paused: boolean): void; // freeze physics, timers and animations
  getScores(): Record<string, number>;   // polled for live scoreboard
  onTimeUp(): Record<string, number>;    // final scores
}
```

### 5.4 Socket events

| Direction | Event | Payload |
|---|---|---|
| player → server | `join` | `{ token, name, sessionId? }` |
| server → player | `joined` / `queued` / `rejected` | `{ playerId, slot: 'P1'..'P4', colour, layout }` / `{ position }` / `{ reason }` |
| player → server | `ready` / `unready` / `playAgain` | — |
| player → server | `leave` | — (frees the slot or leaves the queue) |
| server → player | `queuePosition` | `{ position }` (sent whenever the queue moves) |
| server → player | `promoted` | `{ playerId, slot, colour, layout }` (same shape as `joined`; moved from queue into a slot) |
| server → player | `done` | rotated out; please disconnect |
| server → player | `kicked` | `{ reason }` |
| player → server | `input` | `{ type: 'btn', id, down }` / `{ type: 'axis', x, y }` |
| server → display | `input` | `{ playerId, ... }` |
| server → display | `roster` | `[{ playerId, name, colour, status }]` |
| server → all | `round` | `{ state, gameId, endsAt, remaining }` |
| display → server | `scores` | `{ [playerId]: score }` (every ~1 s) |
| server → player | `you` | `{ score, rank, total }` |
| display → server | `result` | final scores on time up (see §5.2 time-up handshake) |
| admin → server | `admin:setGame {gameId}` / `admin:start` / `admin:pause` / `admin:resume` / `admin:extend {secs}` / `admin:end` | round control |
| admin → server | `admin:kick {id}` / `admin:rename {id,name}` / `admin:promote {queueId, slot}` | player management (`promote` moves a phone from the queue into a slot) |
| admin → server | `admin:addCpu {slot}` / `admin:removeCpu {slot}` | CPU fill-in opponent |
| admin → server | `admin:settings {...}` | round length, lobby countdown, min players, rotation rule, team mode, **auto-loop on/off** |
| admin → server | `admin:rotateToken` / `admin:resetLeaderboard` | — |
| server → admin | `snapshot` | full roster + round + settings |

---

## 6. Host setup (Pop!_OS)

### 6.1 Hotspot: linux-wifi-hotspot

```bash
sudo add-apt-repository ppa:lakinduakash/lwh
sudo apt install linux-wifi-hotspot      # GUI: wihotspot, CLI: create_ap
```

- **Settings:** SSID `GameZone`, WPA2 password, 5 GHz if every phone supports it (otherwise 2.4 GHz).
- **Gateway:** keep the default `192.168.12.1` (confirm in the GUI). Put it in `.env` as `HOST_IP`.
- **Find interface names:** `ip link` (e.g. `wlp0s20f3`).
- **Check whether the card can run a hotspot while on Wi-Fi:** `iw list` → "valid interface combinations" must allow `managed` + `AP` together.
  - **Supported:** share campus Wi-Fi so phones see internet and don't drop the network. The hotspot is forced onto the same channel as campus Wi-Fi.
    `sudo create_ap wlp0s20f3 wlp0s20f3 GameZone '<password>'`
  - **Not supported, or campus login blocks sharing:** run with no internet.
    `sudo create_ap -n wlp0s20f3 GameZone '<password>'`
    Phones may then say "no internet", so the join screen tells them to tap *Stay connected* or turn off mobile data. Another option is to use Ethernet or USB tethering for the laptop's internet and share that.
- **Turn off Wi-Fi power saving** (it causes input lag spikes): in `/etc/NetworkManager/conf.d/default-wifi-powersave-on.conf`, set `wifi.powersave = 2`, then restart NetworkManager.
- **Device limit:** no fixed cap like Windows has. The "Done, please disconnect" screen still keeps the network clean.

### 6.2 Firewall

Pop!_OS ships `ufw` **inactive** by default. If it's active, allow the game port on the hotspot interface only:

```bash
sudo ufw allow in on <ap-interface> to any port 8080 proto tcp
```

`create_ap` may create a virtual interface such as `ap0` when sharing the same card. Check with `ip a` while the hotspot is running.

### 6.3 Server address & QR codes

- The server listens on `0.0.0.0:8080` and builds URLs from `HOST_IP=192.168.12.1`.
- QR codes on the lobby screen:
  - Wi-Fi: `WIFI:T:WPA;S:GameZone;P:<password>;;`
  - Game: `http://192.168.12.1:8080/play?t=<token>`

### 6.4 Vertical display & kiosk

- **Rotate:** Settings → Displays → set the external monitor to **Portrait**. On X11 you can use `xrandr --output HDMI-1 --rotate left`; check the output name with `xrandr`.
- **Put Chrome on the vertical screen:** make that screen the primary display, or position the window on it:
  ```bash
  google-chrome --kiosk --app=http://localhost:8080/display \
    --window-position=<x-offset-of-vertical-screen>,0 \
    --autoplay-policy=no-user-gesture-required \
    --noerrdialogs --disable-session-crashed-bubble --password-store=basic
  ```
- **Keep the laptop awake:** Settings → Power: screen blank *Never*, automatic suspend *Off*.
- **Lid closed:** set `HandleLidSwitch=ignore` in `/etc/systemd/logind.conf`.
- **The laptop screen** can show the admin page.

### 6.5 Auto-start

- `kiosk-server.service` is a systemd **user** service that runs `node server/dist/index.js` with `Restart=always`.
- `start-kiosk.sh` starts the hotspot (`create_ap --daemon ...`), waits until `HOST_IP` is up, starts the server service, then launches Chrome kiosk.
- `~/.config/autostart/kiosk.desktop` runs `start-kiosk.sh` on login.
- `create_ap` needs root, so add a narrow sudoers rule for that one command, or run it from a root systemd unit.

---

## 7. Game list (2–4 players, 60 s rounds, portrait arena)

| Game | Controller | 2v2 | Idea |
|---|---|---|---|
| **Sumo bumpers** | joystick | yes | Push others off a shrinking platform; most knockouts wins (no dash: dropped after the first playtest) |
| **Paint arena** | joystick | yes | Your trail paints the floor; most area in your colour at 0:00 wins |
| **Tower race** | oneButton (tap to jump) | no | Four lanes side by side up a vertical tower; highest at time-up wins |
| **Quiz battle** | choice4 | yes | Question on screen, answer on phone; fastest correct answer scores most |
| Air hockey (2 or 2v2) | joystick | yes | Goals at the top and bottom of the portrait screen, a natural fit |
| Light cycles (Tron) | dpad | no | Don't hit any trail; survive longest, best of several mini-rounds |
| Tank battle | joystick + fire | yes | Respawning arena shooter, most hits wins |
| Coin rush | joystick | no | Grab coins, avoid bombs that knock your coins loose |

**Starter set:** Sumo bumpers, Paint arena, Tower race, Quiz battle. All eight are now built.

**2v2 team mode** (admin setting): P1 + P2 (top corners) vs P3 + P4 (bottom corners), for games marked 2v2 when one side has two players. Everyone's score is their team's total; no friendly fire.

**Design notes for 2–4 players:**
- Use large sprites and a camera fixed on the whole arena (no scrolling, except Tower race lanes).
- Give each player a fixed corner: P1 top-left, P2 top-right, P3 bottom-left, P4 bottom-right, used for spawn and HUD.
- With only 2 players, the arena shrinks or obstacles are added so it doesn't feel empty.

---

## 8. Milestones

- [x] **M0: Setup.** Pop!_OS host check (`iw list` AP support, hotspot up at `192.168.12.1`, phone can open a test page); pnpm monorepo, shared types, Fastify + Socket.IO, Vite apps building into `server/public`
- [x] **M1: Vertical slice.** Full-screen arena where **4 real phones** move coloured shapes with joysticks. Measure latency over the hotspot (target < 100 ms)
- [x] **M2: Lobby + rounds.** Join flow (name, slot P1–P4, Ready), queue, round state machine, `endsAt` timer, admin page (start / extend / end / kick), clock sync
- [x] **M3: First real game.** Sumo bumpers end to end: corner HUD, results screen, SQLite leaderboard, rotation, auto-loop
- [x] **M4: More games.** Paint arena, Tower race, Quiz battle on `GameModule`; admin game switch; 2v2 mode. Also built: Air hockey, Light cycles, Tank battle, Coin rush (all 8 games in §7)
- [ ] **M5: Hardening.** Reconnect with kept score, name filter, admin auth, token rotation, systemd service, `start-kiosk.sh` + autostart
- [ ] **M6: Soak test.** Bots looping rounds for 2 hours; then a real session with 4 players + a queue on the actual hotspot and screen

---

## 9. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Wi-Fi card can't run AP + client together | No-internet mode (`create_ap -n`), or Ethernet / USB tethering for upstream; check `iw list` in M0 |
| Hotspot channel follows campus Wi-Fi | If the campus AP changes channel, the hotspot restarts. For events, prefer no-internet mode or a wired upstream |
| Wi-Fi power saving causes lag spikes | `wifi.powersave = 2` in NetworkManager |
| Players can't find themselves | Fixed slot colour + shape, corner HUD, phone background matches |
| Only 1 person shows up | CPU players (admin → Add CPU); they give way to real players |
| Long queue at a busy event | "Everyone rotates" rule; the lobby screen shows the queue length |
| Phones drop no-internet Wi-Fi | Share the laptop's internet; on-screen instructions |
| No HTTPS | Touch-only controls |
| Offensive names on a public screen | Name filter + admin rename/kick |
| Server or display crashes | systemd `Restart=always`; display reconnects and gets full state back |
| Laptop sleeps / lid closed | Power settings, `HandleLidSwitch=ignore` |
| Kiosk opens on the wrong monitor | Make the vertical screen primary, or use `--window-position` |