# Elo — Rated Poker

<p align="center">
  <a href="https://github.com/Meet547/elo/actions/workflows/ci.yml"><img src="https://github.com/Meet547/elo/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-black?logo=next.js" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white" alt="TypeScript 5" />
  <img src="https://img.shields.io/badge/Prisma-6-2d3748?logo=prisma&logoColor=white" alt="Prisma 6" />
  <img src="https://img.shields.io/badge/play_money-only-1f7a4d" alt="Play money only" />
</p>

Play-money no-limit Hold’em with house practice, private live rooms, and ten-hand
ranked matches. The interface is a Next.js app; a single backend service owns
sessions, matchmaking, live game state, ratings, persistence, and Ollama Cloud
requests. No real-money wagering is involved.

<p align="center">
  <img src="docs/screenshots/02-lobby.webp" alt="Elo lobby with the ranked ladder and practice table" width="100%" />
</p>

**Jump to:** [Screenshots](#screenshots) · [Features](#features) ·
[How a ranked match works](#how-a-ranked-match-works) · [Tech stack](#tech-stack) ·
[Architecture](#how-it-fits-together) · [Local development](#local-development) ·
[Testing](#verified-behavior) · [Deployment](#deployment)

## Screenshots

### The table

Six-max Hold’em with dealt cards, chip stacks, a visible decision clock, the
hand log, and the full betting dock.

![Elo poker table on the flop](docs/screenshots/07-table.webp)

### Ranked matchmaking

A ten-hand heads-up match against a nearby rating. Both players start each hand
with $1,500 and total chip profit decides the result.

![Ranked matchmaking](docs/screenshots/04-ranked.webp)

### Player profile

Glicko-2 rating history, finish distribution, and a session ledger with the story
of how each table ended.

![Player profile and rating graph](docs/screenshots/03-profile.webp)

### Private live rooms

Create a table, share the link or six-character code, and play with one to five
friends. Private games are unranked.

![Live room lobby](docs/screenshots/05-live-lobby.webp)

![Waiting room with invite link](docs/screenshots/06-live-room.webp)

### Claiming a seat

New players receive a provisional 1,200 rating and can see the top of the ladder
before they sit down.

![Onboarding and claim a seat](docs/screenshots/01-onboarding.webp)

## Features

- **Ranked ladder** — Glicko-2 ratings with rating deviation, provisional
  players, peak rating, streaks, and a live leaderboard.
- **Real matchmaking** — the queue starts within 75 rating points and widens
  gradually, then seats both players at the same table.
- **Ten-hand ranked matches** — heads-up, fresh $1,500 stacks each hand, total
  chip profit decides the winner, draws are possible.
- **House practice** — six-max games against the regulars. Bots ask Ollama Cloud
  for decisions using only their own hole cards and public information; invalid
  output, rate limits, missing credentials, and timeouts fall back to a local
  heuristic.
- **Private live tables** — invite codes, up to six seats, server-sent events for
  live state, polling fallback, reconnect handling, and shared sound preferences.
- **Fair-deal proof** — each deck is committed before the hand and the seed is
  revealed after it; the shuffle can be verified in the browser.
- **Decision clocks** — every seat shows who is thinking and how long is left.
  Human turns allow 20 seconds and auto-fold on expiry.
- **Sound and motion** — tactile chip, card, shuffle, and stamp effects with a
  persisted mute preference, plus reduced-motion support.
- **Profile ledger** — rating graph, finish counts, biggest pot, best hand, and
  every settled session.
- **Forfeit protection** — leaving a ranked match applies one 10-point quit
  penalty and cannot be used to farm rating points.
- **Responsive layout** — desktop felt, compact mobile table, and a mobile betting
  dock.

## How a ranked match works

1. **Queue.** You join with a rating window of ±75 points. The window widens by
   25 points every 10 seconds, up to ±350, so a thin queue still finds a game.
2. **Pair.** The server picks the closest eligible opponent, and both players
   must accept the rating gap before the table is dealt.
3. **Play ten hands.** Heads-up, fresh $1,500 stacks each hand. Net chip profit
   across the ten hands decides the match; equal profit is recorded as a draw.
4. **Settle once.** Glicko-2 updates run in a single transaction, so a refresh
   or a retried request cannot double-count the result. Quitting a live ranked
   match applies a one-time 10-point penalty and cannot be farmed.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4, custom CSS, Radix UI primitives |
| State and motion | Zustand, Framer Motion |
| Charts | Recharts |
| Backend | Next.js route handlers, Prisma 6, SQLite |
| Identity | HMAC-signed httpOnly session cookies |
| Realtime | Server-sent events with polling fallback |
| Bots | Ollama Cloud (`gpt-oss:120b`) with a local heuristic fallback |
| Deployment | Vercel frontend, Render backend with a persistent disk |

## How it fits together

```text
Browser
  │  same-origin /api/* requests
  ▼
Vercel frontend (Next.js)
  │  server-side streaming bridge, x-elo-proxy-secret
  ▼
Render backend (Next.js API app)
  ├─ signed httpOnly sessions
  ├─ ranked queue + Glicko-2 settlement
  ├─ live-room snapshots over SSE
  ├─ SQLite persistence through Prisma
  └─ Ollama Cloud bot decisions → local fallback
```

The browser always calls the frontend origin. The frontend bridge forwards API
requests to Render without exposing the proxy secret or the Ollama key to client
code.

## Project layout

```text
.
├── src/
│   ├── app/                     Next.js pages, metadata, and the API bridge
│   │   ├── api/[...path]/       Same-origin proxy to the backend
│   │   ├── live/                Live lobby and /live/[code] rooms
│   │   ├── ranked/              Ranked matchmaking page
│   │   ├── page.tsx             Onboarding, lobby, table, profile, settlement
│   │   ├── layout.tsx           Root layout and metadata
│   │   ├── globals.css          Felt, paper, and typography system
│   │   ├── error.tsx            Error boundary
│   │   ├── not-found.tsx        404 page
│   │   ├── opengraph-image.tsx  Social preview image
│   │   ├── robots.ts            Crawler rules
│   │   └── sitemap.ts           Sitemap
│   ├── components/
│   │   ├── views/               Lobby, Table, Ranked, LiveRoom, Profile, Settlement
│   │   ├── felt/                Cards, chips, clocks, sound, receipt, mobile table
│   │   └── ui/                  Radix-based shadcn-style primitives
│   ├── hooks/                   Mobile and toast hooks
│   ├── lib/
│   │   ├── poker/               Engine, evaluator, AI, live table, layout, timing
│   │   ├── server/              Frontend-to-Render API proxy
│   │   ├── felt/                Sound engine
│   │   ├── matchmaking.ts       Practice-table ticket generation
│   │   ├── rating.ts            Glicko-2 and tier helpers
│   │   ├── demo.ts              Browser-side demo ladder/profile fallback
│   │   ├── live-command.ts      Live command serialization
│   │   └── room-code / readiness / motion / site config
│   └── store/game.ts            Client game driver and UI state
├── backend/
│   └── src/
│       ├── app/api/             Profile, history, leaderboard, ranked, live,
│       │                        bots/decide, settle, health
│       ├── lib/                 Database, sessions, rooms, queue, Ollama, limits
│       └── proxy.ts             Shared-secret check for the Vercel bridge
├── prisma/
│   ├── schema.prisma            Player, Session, LiveRoom, RankedSeat
│   ├── migrations/              Versioned SQLite migrations
│   └── *.sql                    Additional live/queue migration notes
├── public/poker/                Card faces, card backs, and chip SVGs
├── scripts/                     Build, start, seed, and verification scripts
│   ├── prepare-backend.mjs      Generates backend/.app from backend + shared code
│   ├── start-backend.mjs        Production backend launcher
│   ├── smoke-production.mjs     End-to-end production smoke test
│   ├── seed-sessions.ts         Seeds a realistic profile ledger
│   └── test-*.ts                Engine, rating, table, live, ranked tests
├── tests/                       Deployment-runtime shell tests
├── docs/
│   ├── DEPLOYMENT.md            Render + Vercel runbook
│   ├── validation/              Recorded Ollama bot acceptance run
│   ├── reviews/                 Codebase review and evidence
│   └── screenshots/             README screenshots (WebP)
├── examples/websocket/          Optional WebSocket example
├── mini-services/               Optional mini-service placeholder
├── .github/workflows/ci.yml     Tests and both deployment builds
├── .zscripts/                   Optional full-stack deployment harness
├── render.yaml                  Render service and persistent disk blueprint
├── vercel.json                  Vercel build configuration
├── Caddyfile                    Local/full-stack reverse proxy example
└── AGENTS.md                    Repository notes for coding agents
```

Generated directories such as `node_modules/`, `.next/`, `backend/.app/`, `db/`,
and `upload/` are intentionally not committed.

## Local development

Use Node 22 and Bun 1.3.14. `npm ci` also runs `prisma generate`.

```sh
npm ci
```

Copy `.env.example` to `.env.local` and fill in the proxy and session secrets.
The Ollama key is optional for local play; missing or invalid credentials use
the heuristic bots.

### 1. Prepare a development database

```sh
mkdir -p db
export DATABASE_URL="file:$(pwd)/db/development.db"
touch db/development.db
bunx prisma migrate deploy
```

### 2. Start the backend on port 4000

```sh
export SESSION_SECRET="$(openssl rand -hex 32)"
export BACKEND_PROXY_SECRET="$(openssl rand -hex 32)"
export OLLAMA_API_KEY=""
npm run dev:backend
```

### 3. Start the frontend on port 3000

In a second shell, use the same proxy secret and point at the backend:

```sh
export BACKEND_ORIGIN="http://127.0.0.1:4000"
export BACKEND_PROXY_SECRET="<the same secret>"
export NEXT_PUBLIC_SITE_URL="http://localhost:3000"
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The next build is not
required for local development.

### Useful scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Frontend on port 3000 |
| `npm run dev:backend` | Backend API on port 4000 |
| `npm run build` | Production frontend build |
| `npm run build:backend` | Generate and build `backend/.app` |
| `npm run start:backend` | Start the built backend |
| `npm run lint` | ESLint |
| `npm run test` | Engine, rating, table, live, ranked, and production tests |
| `node scripts/smoke-production.mjs` | End-to-end production smoke test |

The smoke test creates a temporary database and two local production servers.
It never touches your development database or calls Ollama Cloud.

## Verified behavior

`npm run test` covers the poker engine and evaluator, Glicko-2 updates, rating
chart data, table presentation, live-table commands and sound, ranked
settlement, and production flows. The smoke test also checks concurrent and
repeated forfeits, the exact 10-point quit penalty, opponent rating protection,
a single saved result, and release of both matchmaking seats.

Live Ollama acceptance checks require your own key and are not run by CI:

```sh
OLLAMA_API_KEY=your-key bun scripts/test-ollama-live.ts
```

The recorded 34-persona, 136-decision run is in
[`docs/validation/ollama-bots.json`](docs/validation/ollama-bots.json). These
controlled situations do not prove optimal poker play.

## Deployment

The full runbook is in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). In short:

1. Deploy the Render backend first. The free prototype uses an ephemeral SQLite
   file plus `SESSION_SECRET`, `BACKEND_PROXY_SECRET`, and `OLLAMA_API_KEY`.
2. Deploy the Vercel frontend with `BACKEND_ORIGIN`, the same
   `BACKEND_PROXY_SECRET`, and `NEXT_PUBLIC_SITE_URL`.
3. Run `node scripts/smoke-production.mjs` locally before promoting a release.

`render.yaml` and `vercel.json` describe the expected services. Git pushes do
not provision hosts or paid services.

The free Render service sleeps after inactivity and can lose its SQLite database
on sleep, restart, or redeploy. Profiles, ratings, history, and live rooms can
therefore reset. Keep this setup for prototypes; use durable database storage
before treating ranked records as persistent.

## Notes

- Please play responsibly; this project is play money only and has no cash-out
  or real-money wagering.
- The backend build generates `backend/.app` from backend source plus the shared
  poker engine. That directory contains generated API routes only and must not
  be edited or committed.
- Screenshots in this README were captured from the local build in this
  repository.
