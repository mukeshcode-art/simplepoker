# Lantern Room Poker

No-limit Texas Hold'em for 2 to 6 players, online, with bots for the empty seats. Play chips only.

## Run it

You need Node.js 22.13 or newer. There is nothing to install.

```
npm start
```

Open http://localhost:3000. Friends on the same Wi-Fi can open `http://YOUR-COMPUTER-IP:3000`.

Run the tests with `npm test`.

## Put it online

Use any host that runs a Node.js server or a Docker container and keeps a disk. Static hosts will not work.

```
docker build -t lantern-poker .
docker run -p 3000:3000 -v poker-data:/app/data lantern-poker
```

Run one copy of the server only, because live tables are held in its memory. Serve it over HTTPS so passwords are protected.

| Setting | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `DB_FILE` | `data/poker.db` | SQLite file with accounts, results and running tables |
| `TRUST_PROXY` | off | Set to `1` only behind your host's HTTPS proxy, so cookies are marked secure |

## How it is built

| Part | File |
| --- | --- |
| Poker rules and bots | `server/engine.js` |
| Tables, turns, timers, chat | `server/rooms.js` |
| Accounts, leaderboard, storage | `server/db.js` |
| Web server and API | `server/index.js` |
| Screens | `public/` |

The server deals every card and checks every move. A browser receives only the cards its player may see. Live updates use server-sent events.

There is no password reset yet.
