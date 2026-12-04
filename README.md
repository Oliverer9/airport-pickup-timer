# Airport Pickup Iceland (APICE)

Know when your passenger is really ready, not just when the plane lands.

APICE tells you when to leave home to pick someone up at Keflavík Airport (KEF). It uses the live flight, traffic and weather. The driver shares a link, and the passenger taps where they are: landed, at passport control, at baggage claim or at the door. Nobody needs an app or an account.

**Live app:** https://airport-pickup-iceland.vercel.app

A Vefskólinn Module 4 group project by Ingvar, Yohan and Oliver.

## Reports

| Page | Link |
|---|---|
| AI report | https://oliverer9.github.io/airport-pickup-timer/report/ |
| Oliver's code page: when should the driver leave? | https://oliverer9.github.io/airport-pickup-timer/report/code/oliver-leave-time.html |
| Oliver's daily notes, 1 December | https://oliverer9.github.io/airport-pickup-timer/report/notes/2026-12-01-oliver.html |
| Oliver's daily notes, 3 December | https://oliverer9.github.io/airport-pickup-timer/report/notes/2026-12-03-oliver.html |

## How it works

- **Live data:** Keflavík Airport's own arrivals feed (from Isavia), AviationStack, Mapbox (drive time with traffic) and OpenWeatherMap.
- **Our server:** Next.js on Vercel. It keeps the secret keys, checks the data and saves answers for a short time, so we use few API calls.
- **Shared data:** Redis (Upstash) lets the driver's and the passenger's phones see the same trip.
- **Live map:** MapLibre and OpenFreeMap, with a 3D car made with Three.js. The driver chooses whether to share their location.
- **CMS:** a company can change pickup points at `/admin`, without changing code.
- **MCP server:** an AI assistant, like Claude, can ask our app for a flight's status or when to leave. It can only read.

## Run it on your computer

You need Node.js.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Then open http://localhost:3000. Without API keys, the dev server uses test data. The live site always uses real data.

`.env.example` explains every setting. Never commit `.env.local`.

## Check the code

```bash
npm run check      # types, ESLint, Stylelint, unit tests and build
npm run test:e2e   # keyboard-only test and accessibility scan (axe)
```

GitHub runs both on every pull request.

## For AI agents

Read [AGENTS.md](AGENTS.md) before every task.
