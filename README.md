# Decaying Orbit

A 3-act, branching sci-fi text adventure built with pure ES Modules and a retro-terminal web UI.

## Story Summary

Magnetic lightning from the storm-wracked planet **Vespera-IV** has fried the digital avionics of your salvage tug, the **ISV Kestrel**. With your orbit collapsing toward atmospheric burn-in and your literal-minded ship AI (**TUG-OS v4.2**) stuck in Safe Mode, you have minutes to salvage an analog thruster relay and break out of the gravity well.

Every playthrough unfolds as a complete **3-act arc** determined by your choices in Act 1:

- **Act 1 — *Decaying Orbit* (`ISV Kestrel`, Meter: `ALT` in `KM`):** Fight orbital decay to restore manual thrusters. Plot an analog escape vector for a **Clean Break**, or fire blind for a **Crash Landing**.
- **Route A (Orbit-First):** Clean Break -> **Act 2: *Echo in Orbit*** (Relay Station Orpheus, Meter: `PWR %`) -> drop via Lifeboat Pod to **Act 3: *Overgrown Outpost*** (Dome 4, Meter: `O2 %`) -> Rescue Rocket to the corporate Recovery Rover.
- **Route B (Surface-First):** Crash Landing -> **Act 2: *Overgrown Outpost*** (Dome 4, Meter: `O2 %`) -> launch via Evac Rocket to **Act 3: *Echo in Orbit*** (Relay Station Orpheus, Meter: `PWR %`) -> Rescue Rocket to the corporate Recovery Rover.

Key items carry over between acts, Act 3 dynamically adapts arrival rooms and vehicles, and your optional containment objectives across Orpheus and Dome 4 determine your final **Recovery Rover** ending (`Total Containment`, `Partial Containment`, or `Contaminated Escape`) and **Mission Debrief** score (`40%`–`100%`).

## Features

- **Pure, data-driven engine:** All rooms, items, aliases, meters, warnings, AI dialogue, `act3Override` blocks, and chapter transitions live in `data/act*.json`.
- **Retro-terminal web UI:** Sticky status bar with Act badge (`ACT 1`–`ACT 3`), current room, dynamic percentage-colored survival meter (green -> amber -> pulsing red), and inventory count.
- **Distinct transcript styling:** Color-coded `TUG-OS:` (cyan), `ORPHEUS-7:` (violet), `[ALTITUDE/POWER/O2 ...]` warning banners, clickable exit/continue chips, and a formatted `MISSION DEBRIEF` card.
- **Quality-of-life controls:** `ArrowUp`/`ArrowDown` command history, clickable quick-action chips, and browser `localStorage` save/load across chapters.

## Supported Commands

| Category | Commands |
| --- | --- |
| **Movement** | `go <dir>`, `n`, `s`, `e`, `w`, `u`, `d`, `fore`, `aft`, `port`, `starboard` |
| **Inspection** | `look` (`l`), `examine <target>` (`x <target>`) |
| **Items & Puzzles** | `take <item>`, `drop <item>`, `inventory` (`i`), `use <item> on <target>`, `use <target>`, `unlock <dir>`, `wait` (`z`) |
| **Chapters** | `continue` (`next`) |
| **Utility** | `help`, `save`, `load`, `restart` |

## Tech Stack

- **Core Engine & Parser:** Pure JavaScript (ES Modules, zero DOM/browser dependencies so tests run natively in Node.js)
- **Frontend:** Vanilla HTML5, CSS3, ES Modules, and `localStorage` (no bundler or framework required)
- **Content:** Data-driven JSON schemas (`data/act1_kestrel.json`, `data/act2_station.json`, `data/act2_botanical.json`)
- **Testing:** Node.js built-in test runner (`node --test` + `node:assert/strict`)
- **Serving & Containers:** `serve`, Docker (`node:22-alpine`), and Docker Compose

## Project Structure

```text
.
├── data/
│   ├── act1_kestrel.json      # Act 1: Decaying Orbit (ALT meter)
│   ├── act2_station.json      # Act 2/3: Echo in Orbit (PWR meter + act3Override)
│   └── act2_botanical.json    # Act 2/3: Overgrown Outpost (O2 meter + act3Override)
├── src/
│   ├── parser.js              # Pure input normalizer & alias/target resolver
│   ├── engine.js              # Pure 3-act state machine, meter & ending logic
│   ├── storage.js             # Browser localStorage save/load persistence
│   └── main.js                # Terminal UI, HUD gauge & event wiring
├── tests/
│   └── walkthrough.test.js    # Automated end-to-end tests for all routes & endings
├── index.html
├── styles.css
├── package.json
├── Dockerfile
└── docker-compose.yml
```

## How to Run

### Option 1: Local with Node.js (v20+)

```bash
# Install dependencies (serve)
npm install

# Run the automated test suite
npm test

# Start the local web server on http://localhost:3000
npm run dev
```

### Option 2: Docker Compose

The Docker build runs `npm test` automatically before starting the server on port `3000`:

```bash
# Build, test, and start in detached mode
docker compose up -d --build

# Run tests inside the running container
docker compose exec app npm test

# Stop the container
docker compose down
```

Once running, open `http://localhost:3000` (or `http://<host-ip>:3000` on your local network).
