# Vittaksh 2026 — Virtual Stock Exchange (Naissance 2027)

A full-stack, host-controlled, real-time **Virtual Stock Market Simulator** built for college-level trading competitions where participants record trades offline and organizers have complete authority over stock prices, news announcements, scenarios, and trading sessions.

> **Disclaimer:** This is strictly a **fictional market simulation**. It does **not** connect to any real stock exchange APIs, brokerages, or live market data providers. There are no participant accounts, wallets, order books, or real-money transactions.

---

## Key Features

- **Two Strictly Separated Interfaces**
  - **Public Market Dashboard (`/display` or `/`):** Read-only, unauthenticated, 16:9 widescreen projector interface with Vittaksh 2026 / Naissance 2027 Ignite dark-navy styling, 5 stock cards with inline SVG logos, a dominant combined Recharts trajectory graph, breaking news banner, news history drawer, live ticker, fullscreen presentation mode, and automatic WebSocket reconnection.
  - **Private Host Control Panel (`/host`):** Password-protected organizer dashboard with 8 sections: *Market Overview, Stock Controls, News Management, Market Scenarios, Trading Sessions, Session History, Settings,* and *Open Live Dashboard*.
- **Five Fixed Simulated Stocks (INR)**
  - `GOOGLE` — Google (Alphabet) — ₹1,750 (Blue)
  - `FEDERALBNK` — Federal Bank — ₹1,550 (Yellow)
  - `NVDA` — NVIDIA — ₹1,950 (Green)
  - `NTPC` — NTPC — ₹1,650 (Cyan)
  - `TATAMOTORS` — Tata Motors — ₹1,850 (Purple)
  - Opening prices are configurable between **₹1,500 and ₹2,000** before each round opens.
- **Hybrid Server-Authoritative Simulation Engine**
  - Ticks every **2 seconds** independently of whether any browser is open.
  - **Mode A (Manual):** Price moves only when the host adjusts it.
  - **Mode B (Automatic Fluctuation):** 5 directions (*Strong Bullish, Bullish, Neutral, Bearish, Strong Bearish*) × 3 volatilities (*Low, Medium, High*).
  - **Mode C (Target-Based Movement):** Brownian-bridge interpolated moves with optional reaction delay and volatility that are guaranteed to land on the **exact target price** when duration expires.
  - **4 Adjustment Methods with Live Preview:** Exact price, Fixed ₹ change, Percentage change, and Target over time.
- **News Management with Hidden Private Impacts**
  - Draft, schedule (by elapsed round timer or sequence), publish instantly, preview, hide outdated news, or delete.
  - Supports **Manual** and **Automatic** impact modes (per-stock `%`, `₹`, or exact target, delay, duration). Participants **never** receive hidden impacts, drafts, targets, or directions.
  - Pre-seeded with the renewable energy infrastructure example scenario.
- **10 Editable Market Scenario Presets + Custom Builder**
  - Market Rally, Market Crash, Sector Boom, Corporate Scandal, Positive Earnings, Negative Earnings, Economic Uncertainty, Market Recovery, High-Volatility Market, and Rally Followed by a Correction (two-phase chained movement).
- **Session Management, History & Exports**
  - Create multiple named rounds, open/pause/resume, freeze prices independently of timer, extend/shorten timer live, close with final summary, reset with confirmation.
  - Export **Price History CSV**, **Final Prices CSV**, **News History CSV**, and **Session Summary JSON**.
- **Persistence**
  - Uses **MongoDB (Mongoose)** when `MONGODB_URI` is reachable.
  - Automatically falls back to a **persistent atomic disk-backed JSON store** (`server/data/`) when `DB_FALLBACK=true` and MongoDB is unavailable — so the app works reliably even on an offline event laptop without losing state on refresh or restart.

---

## Project Structure

```
Vittaksh/
├── package.json            # Root convenience scripts
├── server/                 # Node.js + Express + Socket.IO + Mongoose backend
│   ├── .env.example
│   └── src/
│       ├── index.ts        # Server entrypoint + Socket.IO auth & room sync
│       ├── config.ts
│       ├── types.ts
│       ├── db/
│       │   ├── mongoModels.ts
│       │   ├── store.ts    # MongoDB primary + persistent disk fallback
│       │   └── seed.ts     # 5 stocks, Round 1, 10 presets, sample news, host account
│       ├── engine/
│       │   └── MarketEngine.ts
│       ├── middleware/auth.ts
│       ├── routes/         # public.ts, auth.ts, host.ts
│       └── utils/          # csv.ts, network.ts, validation.ts
└── client/                 # React + TypeScript + Vite + Tailwind + Recharts
    └── src/
        ├── App.tsx
        ├── types.ts
        ├── lib/            # api.ts, socket.ts, format.ts
        ├── components/     # StockLogo, CombinedPriceChart, ConfirmModal, host/*
        └── pages/          # MarketDashboardPage.tsx, HostControlPanelPage.tsx
```

---

## Quick Start (Local Development)

1. **Install dependencies** (run from `Vittaksh/`):
   ```bash
   npm run install:all
   ```

2. **Configure environment variables:**
   Copy `server/.env.example` to `server/.env` and customize `JWT_SECRET`, `DEFAULT_HOST_USERNAME`, `DEFAULT_HOST_PASSWORD`, and `MONGODB_URI` (if using MongoDB).

   Default dev credentials (change before the competition!):
   - Username: `organizer`
   - Password: `Vittaksh2026!`

3. **Build & Run (Single server mode — best for event day):**
   ```bash
   npm run build
   npm start
   ```
   Open:
   - Projector Dashboard: `http://localhost:4000/display`
   - Host Control Panel: `http://localhost:4000/host`

4. **Development mode (hot reload on two terminals):**
   ```bash
   npm run dev:server   # http://localhost:4000
   npm run dev:client   # http://localhost:5173 (proxies /api and /socket.io)
   ```

---

## Connecting Separate Host & Projector Devices (Two-Device Setup)

1. Connect **Device 1 (Host laptop running the server)** and **Device 2 (Projector laptop)** to the **same Wi-Fi network or mobile hotspot**.
2. Start the server (`npm start`). Look at the terminal output or open **Host Control Panel → Settings** to see the LAN URL, e.g.:
   - `http://192.168.1.42:4000/display`
3. On **Device 1 (Host):** open `http://localhost:4000/host` and sign in.
4. On **Device 2 (Projector):** open `http://192.168.1.42:4000/display`, click **Enable Venue Sound** once (required by browser autoplay policy), and click **Fullscreen**. The final event MP3 is embedded locally at `client/public/audio/infinity-theme.mp3` (gitignored via `*.mp3`) and loads automatically with no manual file upload required. No login is required, and the display cannot access any host controls or private APIs.
5. Allow TCP port `4000` through Windows Firewall if prompted so the projector device can reach the server.

---

## Deployment Instructions

1. Provision a **MongoDB Atlas** cluster (or self-hosted MongoDB) and set `MONGODB_URI`.
2. Set `NODE_ENV=production`, a strong random `JWT_SECRET`, `DEFAULT_HOST_PASSWORD`, and `DB_FALLBACK=false` (recommended in cloud containers with ephemeral disks).
3. Build command: `npm run install:all && npm run build`
4. Start command: `npm start`
5. Ensure WebSockets are enabled on your host/reverse proxy (Render, Railway, Fly.io, DigitalOcean App Platform, or Nginx with `Upgrade`/`Connection` headers).
6. Share `https://<your-domain>/display` with the projector device and `https://<your-domain>/host` only with organizers.
