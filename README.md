# Kai Po Che! Rooftop kite battles

A multiplayer kite-fighting game set on the rooftops of old Ahmedabad during Uttarayan.
Make a room, share the code, and cut your friends' kites.

It runs entirely on **Cloudflare's free plan**: one Worker serves the game files, and each
room is a Durable Object (a tiny server that holds the players' connections and runs the game).

## Play it on your computer

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:8787. To play against yourself, open a second browser window, or add bots in the lobby.

To test from a phone on the same Wi-Fi:

```bash
npm run dev -- --ip 0.0.0.0
```

Then open `http://<this computer's IP>:8787` on the phone. Phone tilt, "Share invite", the
install button and keeping the screen awake only work once the game is online, because browsers
only allow them on https pages.

## What's in a room

- Up to 6 kites. Anyone who joins a full room watches and gets the next free kite (up to 10 watchers).
  A bot steps aside for a person.
- Quick shouts from your roof: the speech button or keys 1 to 6.
- Bots: Easy, Normal or Hard (the host picks in the lobby).
- If your connection drops or you reload, you come back as the same kite for up to 60 seconds.
  The phone's back gesture asks before leaving.
- "Share result" makes a picture of the round to send on WhatsApp.
- On phones it can be installed like an app (Install button, or Add to Home Screen on iPhone).

## Put it online for free

1. Make a free account at https://dash.cloudflare.com/sign-up.
2. Log in from this folder (it opens the browser once):
   ```bash
   npx wrangler login
   ```
3. Deploy:
   ```bash
   npm run deploy
   ```
   The game is live at https://kite-battle.kaipoche.workers.dev (worker name `kite-battle` in
   `wrangler.jsonc`, account subdomain `kaipoche` in the Cloudflare dashboard). Share it and play.

Run `npm run deploy` again whenever you change something.

**Automatic deploys from GitHub (optional):** push this folder to a GitHub repository. Then in
the Cloudflare dashboard open **Workers & Pages → Create → Import a repository**, pick the repo,
and keep the deploy command `npx wrangler deploy`. Every push then goes live on its own.

### Free plan limits

- 100,000 requests a day, shared by all rooms. Every 20 messages from players count as 1 request,
  and players only send controls when they change. That's roughly 9 hours or more of 4-player
  battles a day.
- The count resets at 00:00 UTC (5:30 AM IST). If it runs out, new games fail until the reset,
  and players see "The game has used up today's free allowance. It opens again at 5:30 AM India
  time." There is never a bill on the free plan.
- A room disappears when everyone has left, and closes after 8 minutes with nobody playing.

### Updating the game

If you change the messages between the browser and the server, raise `PROTO` in
`public/js/shared/config.js`. Pages still open on the old version then reload themselves once
and come straight back into their room.

## Tests

```bash
npm test
```

This runs full rooms in Node: players, bots, warm-up, a 2-minute battle, reconnecting, a second
tab, watchers, shouts, odd or hostile messages, flooding, timeouts and tie-breaking.

## Project layout

| Path | What it is |
|---|---|
| `src/worker.js` | Cloudflare entry: serves `/public`, routes `/ws?room=CODE` to the room |
| `src/room.js` | One room: players, bots, phases, wind changes, physics loop, cutting |
| `public/js/shared/` | Physics, wind and settings shared by the server and the browser |
| `public/js/main.js` | Screens, controls, networking, warm-up guide, haptics |
| `public/js/scene.js` | Ahmedabad rooftops, sky and kite drawing |
| `public/js/audio.js` | Kite, wind, pech, shout and crowd sounds made in the browser |
| `public/sw.js`, `public/manifest.webmanifest`, `public/icons/` | Install-as-app support |
| `public/sounds/` | Optional recorded sounds that replace the generated ones (see its README) |
| `mockup.html` | The original single-file design mockup (not deployed) |

## How the game stays fair and smooth

- The room on Cloudflare runs the real physics 60 times a second and decides every cut.
- Your browser runs the same physics code to move your own kite instantly, then quietly
  matches the server. In tests over a 180 ms connection the correction stayed under 1 pixel.
- Other players' kites are shown about 80 ms in the past and slide smoothly between updates.
