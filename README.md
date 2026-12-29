# Kai Po Che! Rooftop kite battles

A multiplayer kite-fighting game set on the rooftops of old Ahmedabad during Uttarayan.
Tap **Fly now** to battle bots straight away, or make a room and cut your friends' kites. Free, just for fun:
no ads, nothing to buy.

**Play it here: [kite-battle.kaipoche.workers.dev](https://kite-battle.kaipoche.workers.dev)**

![A battle at sunset: six kites over the rooftops of old Ahmedabad, with the players, the wind and the latest cuts on screen](docs/screenshots/battle.webp)

**Watch the 22 second video** (click the picture, it has sound):

[![Watch the video: a kite is cut at sunset and the game shouts Kai Po Che!](docs/video/poster.webp)](docs/video/brag.mp4)

It runs entirely on **Cloudflare's free plan**: one Worker serves the game files, and each
room is a Durable Object (a tiny server that holds the players' connections and runs the game).
No sign-up, no install. It works in any modern browser on a computer, phone or tablet.

## Screenshots

| | |
|---|---|
| ![Home screen with the name box, Create a room and Join](docs/screenshots/home.webp) | ![Lobby with six kites on the terrace and the kite designer](docs/screenshots/lobby.webp) |
| **Home.** Fly now, make a room, or join one with its 4-letter code. | **Lobby.** Invite friends, add bots and design your patang. |
| ![Practice time with the controls card at the bottom](docs/screenshots/practice.webp) | ![Round results with the ranking and your stats](docs/screenshots/result.webp) |
| **Practice.** 25 seconds the first time, then a 3 second countdown. | **Results.** Points, cuts and loots, plus your own numbers. |

### On phones

Phones play best sideways, with big Pull, Dheel and Reel buttons under your thumbs. Held upright, the
game shows a closer view that follows your kite, with small arrows pointing to kites outside it.

![A battle on a phone held sideways, just after a kite was cut ("Lapet!")](docs/screenshots/phone-battle.webp)

<p align="center">
  <img src="docs/screenshots/phone-home.webp" alt="Home screen on a phone" width="23%">
  &nbsp;
  <img src="docs/screenshots/phone-lobby.webp" alt="Lobby on a phone" width="23%">
  &nbsp;
  <img src="docs/screenshots/phone-upright.webp" alt="A pech at night on a phone held upright" width="23%">
  &nbsp;
  <img src="docs/screenshots/phone-result.webp" alt="Results on a phone" width="23%">
</p>

## Features

- **Fly now:** a battle against bots within seconds. It runs in your own browser, so it uses none of
  the server's daily allowance.
- **Up to 6 kites in a room.** Anyone who joins a full room watches and gets the next free kite
  (up to 10 watchers). A bot steps aside for a person.
- **Bots** at Easy, Normal or Hard, so you can play alone or fill empty roofs. Rooms start on Easy.
- **Friendly rooms:** the host can remove a player, rude names are changed, and making many rooms
  quickly is limited.
- **Your own patang:** ready-made kites, designs and colours. The tail, paper and manja you pick
  change how the kite flies, sounds and cuts (see below).
- **Dheel that goes far:** let string run and the kite flies up to 3 km away, small and hazy. Reel it back.
- **Pech:** when two strings cross they saw at each other, and two bars show how much strength
  each string has left. Pull close in, dheel far out, and never fight with a loose string.
- **Loot:** a cut kite floats away. Touch it with your string and pull to catch it, and it joins
  your collection. Now and then a **golden patang** crosses the sky.
- **Streaks, revenge and a last 30 seconds** where everything counts double.
- **Titles, badges and a daily challenge,** saved on your own device.
- **Challenge a friend:** a WhatsApp link that carries your score. Your friend gets the same round length,
  bot level and number of kites. Nothing is stored on a server.
- **Cross wind** toward the top left, top or top right, with gentle changes announced before they arrive.
- **Four skies:** morning, afternoon, sunset and night. Rounds of 2, 3 or 5 minutes.
- **Sound made from the live physics:** a tight string sings higher, a far kite sounds softer.
  Recorded sounds can replace the generated ones (see `public/sounds/README.txt`).
- **Quick shouts** from your roof, with a Gujarati line each (keys 1 to 6, or the speech button).
- **Comes back if you drop:** reload or lose the connection and you return as the same kite
  for up to 60 seconds. The phone's back gesture asks before leaving.
- **Slow phones:** picture quality drops by itself when the game runs slowly.
- **Share result:** makes a picture of the round to send on WhatsApp.
- **Installs like an app** on phones (Install button, or Add to Home Screen on iPhone). Full
  screen during battles, and vibration on phones that support it. Sound, music and vibration
  can each be turned off in Settings.

## How to play

Aim your kite's nose, pull to make it shoot that way, let string out to fly far, and reel in to
come back. Cross a rival's string, then pull hard if you are close or let string run if you are far.
Most points when the time runs out wins. A cut kite comes back after a few seconds.

| You do this | Points |
|---|---|
| Cut a kite | 1 |
| Cut whoever cut you last (revenge) | 1 extra |
| Loot a cut kite | 1 |
| Catch the golden patang | 3 |
| Anything in the last 30 seconds | Double |

| Steer with | Aim | Pull | Let out (dheel) | Reel in |
|---|---|---|---|---|
| Mouse | Move the mouse | Hold left click | Right click or scroll down | Scroll up |
| Touch | Touch the sky | Keep touching | Hold **Dheel** | Hold **Reel** |
| Keyboard | ← → or A D | Space or ↑ | ↓ or S | R |
| Phone tilt | Tilt the phone | Touch the sky | Hold **Dheel** | Hold **Reel** |
| Gamepad | Left stick | RT or A | LT or B | RB |

The game picks the right controls on its own; you can also choose one in Settings, along with
**Easy aim** (point and the nose turns there) or **Classic** (wait for the spin, then pull).
**Esc** opens the leave window, where the host can also end the round for everyone.

### Your kite

| Choice | Options | What it changes |
|---|---|---|
| Paper | Tissue paper, Kite paper, Plastic | Light and twitchy, all-rounder, or heavy and steady. Each sounds different. |
| Tail | No tail, Fudi, Two ribbons, Long tail | More tail is steadier in the wind but slower to turn. |
| Manja | Surti, Bareilly, Saada dori | Sharp and fast-cutting, balanced and tough, or plain cotton that is the hardest to cut but slow to cut others. |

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
- A room disappears when everyone has left, and closes after 8 minutes with nobody playing. Its small
  saved record is deleted once the code has expired.

### Updating the game

If you change the messages between the browser and the server, raise `PROTO` in
`public/js/shared/config.js`. Pages still open on the old version then reload themselves once
and come straight back into their room.

## Tests

```bash
npm test
```

This runs in Node, with no browser: how the kite flies (string, dheel, wind, pulling), full rooms with
players and bots, points and looting, solo play, saved progress, reconnecting,
and odd or hostile messages.

## Built with

- Plain JavaScript, HTML and CSS: no framework and no build step.
- Canvas 2D for the city, sky and kites; the Web Audio API for every sound.
- Cloudflare Workers, Durable Objects and plain WebSockets for the rooms.

## Project layout

| Path | What it is |
|---|---|
| `src/worker.js` | Cloudflare entry: serves `/public`, routes `/ws?room=CODE` to the room |
| `public/js/shared/` | Code shared by the server and the browser: `sim.js` (physics, wind, bots), `room.js` (one room: phases, cutting, points, looting) and `config.js` (settings) |
| `public/js/solo.js` | Fly now: runs a room inside the browser |
| `public/js/progress.js` | Titles, badges, collection, daily challenge and challenge links |
| `public/js/main.js` | Screens, controls, networking, warm-up guide, haptics |
| `public/js/scene.js` | Ahmedabad rooftops, sky and kite drawing |
| `public/js/audio.js` | Kite, wind, pech, shout and crowd sounds made in the browser |
| `public/sw.js`, `public/manifest.webmanifest`, `public/icons/` | Install-as-app support |
| `public/robots.txt`, `public/sitemap.xml`, `public/og-image.jpg` | Search engines and link previews (the page's title, description and structured data are in `public/index.html`) |
| `public/sounds/` | Optional recorded sounds that replace the generated ones (see its README) |
| `public/fonts/` | Baloo Bhai 2 and Hind Vadodara (SIL Open Font License) |
| `public/_headers` | Security and caching headers for the game files |
| `docs/screenshots/`, `docs/video/` | The pictures and the video in this README (not deployed) |
| `mockup.html` | The original single-file design mockup (not deployed) |

## How the game stays fair and smooth

- In online rooms, Cloudflare runs the real physics 60 times a second and decides every cut.
- Your browser runs the same physics code to move your own kite instantly, then quietly
  matches the server. In tests over a 180 ms connection the correction stayed under 1 pixel.
- Other players' kites are shown about 80 ms in the past and slide smoothly between updates.

## Made by

Mahir Patel · [GitHub](https://github.com/MahirPatel/) · [LinkedIn](https://www.linkedin.com/in/mahirnpatel/) · [Profile](https://mahirpatel.github.io/mahir-patel/)
