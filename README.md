# Taara

Every phone in the crowd is one dot. A host starts a show, and every phone changes colour together.

## Run it

```sh
npm install
npm run dev
```

- App: http://localhost:8081 (host in one window, join in another)
- Server: http://localhost:4000
- Real phones: join the same Wi-Fi as this computer and scan the QR code on the host's Invite tab.
- Native app: open the project in Expo Go with the QR code that `npm run dev:app` prints.

`npm test` and `npm run typecheck` cover every package. With the server running, `npm run crowd -w @taara/server -- 1000`
pretends to be 1000 phones and checks that they all start together.

Restarting the server loses nothing: shows are kept in `apps/server/data/taara.db`.

## What's where

| Path | What it does |
| --- | --- |
| `packages/core` | Effects, flash-safety limit, clock sync, ready-made shows and message formats. The phones, the previews and the server all use this same code. |
| `apps/server` | Express for creating and finding shows, WebSockets for everything live. Shows live in one SQLite file (`src/shows.ts`), or in Postgres when `DATABASE_URL` is set (`src/postgres.ts`). Rate limits use [Governor](https://github.com/chatbot-1/governor) (`src/limits.ts`). |
| `apps/mobile` | Expo app for iOS, Android and web. `src/sky` draws the night sky and its lights; `src/net/link.ts` keeps a phone in time. |

## How phones stay in time

Each phone pings the server 14 times on joining, trusts the fastest replies, and works out its clock offset. It also
downloads the whole program before the start. From then on it needs no network: colour is calculated from the time.

## Songs

Under **Edit show**, a host can play from any music app. Taara listens through the microphone, finds the beat and
keeps every phone on it, song after song (`packages/core/src/follow.ts`, `apps/mobile/src/show/useEar.ts`). The host sees
one object made of lights that moves with the sound, and picks its design and colours (`musicFigure` in
`apps/mobile/src/sky/figures.ts`). The parts of the show are only used without music. It works in the phone
app and on the web, where it needs https or localhost. On an iPhone, turning on the microphone pauses music playing on
that same phone; press play again in Control Centre.

In Chrome or Edge on a computer, a host can share the sound of another tab instead of using the microphone, so noise in
the room can't get in (`apps/mobile/src/show/mic.web.ts`). Other browsers and phones don't allow it.

On the web, a host can also use a song file. Taara finds its tempo and first beat, writes a show for it, and
plays it in step with the lights. The file stays in the host's browser. The phone app can't do this yet.

## Free hosting

Three free parts, each set up once:

| Part | Where | Settings |
| --- | --- | --- |
| Shows | Neon, Singapore | Copy its connection string |
| Server | Render, from `render.yaml` | `DATABASE_URL` from Neon, `PUBLIC_WEB_URL` = the Vercel address |
| Website | Vercel, from `vercel.json` | `EXPO_PUBLIC_SERVER_URL` = the Render address |

After that, every push to `main` updates both. Render waits for the GitHub checks to pass; Vercel does not.
The free server sleeps after 15 quiet minutes and takes about a minute to wake. The website wakes it as soon as anyone
opens a page (`apps/mobile/src/net/wake.ts`). Open the site a few minutes before an event all the same.
A server at an address outside `onrender.com` also has to be added to the `connect-src` list in `vercel.json`.

## One server of your own

One server can also hand out both the web app and the live connection.

```sh
npm run build
NODE_ENV=production PUBLIC_WEB_URL=https://your.domain WEB_DIR=$PWD/apps/mobile/dist npm start
```

- It needs https in front of it (the flashlight only works over https in browsers) and a disk that survives restarts.
- With Docker: `DOMAIN=your.domain docker compose up -d --build` also sets up https.
- Run one copy only. Live shows are held together inside one process; `REDIS_URL` shares rate limits, not shows.
- For store builds of the phone app, set `EXPO_PUBLIC_SERVER_URL=https://your.domain` while building.
- `.github/workflows/check.yml` tests and builds every change on GitHub. It does not deploy by itself.

## Settings

See `apps/server/.env.example`. The app reads `EXPO_PUBLIC_SERVER_URL` when the server is somewhere else.
