# Loam Sweet Loam world server

This small program lets real people share worlds and fight each other. Single-player worlds and practice fights
do not need it. Netlify cannot run it, because Netlify does not keep programs running, so it needs its own home.

## Try it on your own computer

You need Node 20.9 or newer.

```sh
cd loam-world-server
npm ci
ALLOW_GUESTS=1 npm start
```

In a second window, start the website with `npm run dev`, put `{"server":"ws://localhost:8795"}` in
`public/loam/config.json`, and open http://localhost:3000/loam/ in two browsers. People may only play without an
account when both the website and the server run on your own computer.

Run the tests with `npm test`.

## Put it online

1. Make a secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep it private.
2. Put this repository on a host that runs Node or Docker and allows WebSockets. A `render.yaml` for Render and a
   `Dockerfile` for other hosts are included. Render has a free plan.
3. Give the host the settings from `.env.example`. At least `WORLD_SERVER_SECRET` and `ALLOWED_ORIGINS`.
4. In Netlify, open Site configuration, Environment variables, and add `WORLD_SERVER_SECRET` with the same value.
5. Put the address of the server in `public/loam/config.json`, for example
   `{"server":"wss://loam-world-server.onrender.com"}`, and deploy the website again.
6. Open `https://your-server/health`. It should say `"ok":true`.

## Where worlds are kept

- With `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set, worlds go into a private storage bucket called
  `loam-worlds`. The server makes the bucket itself. No database change is needed.
- Without them, worlds go into the folder in `WORLD_DATA_DIR`. Many free hosts wipe their disk when they restart,
  so use Supabase or a disk that stays.

Free plans often switch a program off after a quiet while. The first person then waits up to a minute; the game
keeps trying by itself. Worlds are saved every 45 seconds, when the last person leaves and before the server stops.

Run only one copy of the server for one set of worlds.

## Settings

| Name | Usual value | What it does |
| --- | --- | --- |
| `MAX_ROOMS` | 12 | Worlds and matches that may run at the same time |
| `MAX_PEOPLE` | 80 | People connected at the same time |
| `MAX_WORLDS` | 500 | Worlds kept in total |
| `WORLDS_PER_PLAYER` | 5 | Worlds one account may own |
| `SAVE_SECONDS` | 45 | Time between saves |
| `HOLD_SECONDS` | 12 | How long a dropped player keeps their place in a fight |
| `CONNECTIONS_PER_ADDRESS` | 8 | Connections from one internet address |

## What the server checks

It runs the same rules as the game (`core/`, made from `src/loam/core` by `node scripts/loam/sync-core.mjs`) and
decides everything itself: movement, reach, digging time, attack charge, shields, damage, crafting, chests and
trades. Browsers only ask. Accounts are proved with a ticket signed by the website that runs out after two minutes.
Chat hides rude words, links and contact details, and stops spam. Reports go to `reports.json` with the last lines
the person wrote; site owners can read them in the game under Play online.
