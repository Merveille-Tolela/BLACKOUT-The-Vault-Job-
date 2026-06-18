# BLACKOUT: The Vault Job

A cooperative, **communication-first** heist game for **3–4 players**, each on their own laptop.
The power's out for eight minutes. Your crew is inside the vault. Crack the systems, grab the
cash, and get out **together** before the grid comes back and the doors seal.

There are no traitors and no elimination. The entire game is built to make you **talk**:

- **Distributed intel** — every player sees a *different* private clue. No single person can
  solve a system alone; the only way through is to say what you see out loud and combine it.
- **Live team voting** — everyone sees who voted for what, so disagreements surface and get
  argued out. A system only cracks when the crew agrees (with a host override + a timer as
  escape valves).
- **Push your luck** — after each crack the team votes *grab more cash* (more loot, more alarm)
  or *get moving*. A risk conversation every round.
- **The final vault** — each player holds one fragment of the unlock order. You have to assemble
  the full sequence by talking, then call it out live — *"okay, Ana first… now me… now you"* —
  and each person taps their own key at the right moment. Tap early and it all goes wrong.
- **A shared haul ($)** — your score is how much you escape with, so there's always something
  worth debating.

> Best played with everyone on a voice call (Discord, Zoom, FaceTime) or in the same room.
> The screens hold the secrets; the talking wins the game.

---

## Quick start (run on your own computer)

You need **Node.js 18 or newer** (`node -v` to check; get it at https://nodejs.org).

```bash
cd the-vault-job
npm install
npm start
```

Then open **http://localhost:3000** in your browser. One player clicks **Start a new job** to get
a 4-letter room code; the others **Join with a code**.

### Letting friends on the same Wi-Fi join (no deploy needed)
While `npm start` is running, find your computer's local IP address:

- **macOS:** `ipconfig getifaddr en0`
- **Windows:** `ipconfig` → look for "IPv4 Address"
- **Linux:** `hostname -I`

Everyone on the same network opens `http://YOUR-IP:3000` (e.g. `http://192.168.1.42:3000`) and
joins your room code. This is the fastest way to play if you're all in the same house/office.

### Test it without anyone else
Open the URL in several browser tabs (or a couple of private/incognito windows) and create/join
the same room. Each tab is a separate "player," so you can see how the private intel differs.

---

## Play over the internet (deploy a backend)

To let friends join from anywhere, the server needs to live online. Because the game uses live
WebSocket connections, host it on a platform that runs a **persistent web service** (not a
serverless/static host). The walkthrough below uses **Render**, which has a no-credit-card free
tier. Railway is covered as an alternative.

### Step 1 — Put the code on GitHub
1. Create a free account at https://github.com and make a **new repository** (e.g. `vault-job`).
2. Upload the contents of the `the-vault-job` folder (`server.js`, `package.json`, `public/`,
   `.gitignore`). You can drag the files into GitHub's "upload files" page, or use git:
   ```bash
   cd the-vault-job
   git init
   git add .
   git commit -m "BLACKOUT: The Vault Job"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/vault-job.git
   git push -u origin main
   ```

### Step 2 — Deploy on Render (free)
1. Sign up at https://render.com (no credit card needed for the free tier).
2. Click **New → Web Service** and connect your GitHub account / the `vault-job` repo.
3. Render auto-detects Node from `package.json`. Confirm these settings:
   - **Language / Environment:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** **Free**
4. Click **Create Web Service**. After the first build finishes (a minute or two), Render gives
   you a public URL like `https://vault-job.onrender.com`.
5. Share that URL with your crew. One person starts a job, everyone else joins with the code.

You do **not** need to set a `PORT` — the server already reads Render's `PORT` automatically.
Every time you `git push`, Render redeploys.

**Free-tier caveat (read this):** Render's free web services go to sleep after ~15 minutes with
no traffic. The **first** person to open the link after an idle period waits **30–60 seconds**
while it wakes up — after that it's responsive for the whole session. Two easy fixes:
- Open the link yourself a minute before everyone arrives, so it's already awake.
- Or keep it warm: the server exposes a `/healthz` endpoint. Point a free pinger like
  **UptimeRobot** (https://uptimerobot.com) at `https://your-app.onrender.com/healthz` every
  5 minutes. (Only worth doing if you play often.)
- Or upgrade to Render's paid tier (~$7/month) for no sleep.

### Alternative — Railway
Railway (https://railway.app) deploys the same way: **New Project → Deploy from GitHub repo**,
and it detects Node automatically (build `npm install`, start `npm start`). Railway runs on
trial credit and then a small monthly plan (around $5/month) for always-on uptime — there's no
permanent free always-on tier, but it does **not** sleep the way Render's free tier does, so
there are no cold starts. Pick Render if you want zero cost; pick Railway if you'll play often
and want it instant every time.

---

## How a game flows

1. **Lobby** — host creates a room, shares the 4-letter code, crew joins (3–4 players).
2. **Roles** — each player privately gets one of four specialists (Hacker, Safecracker, Lookout,
   Fixer), a once-per-game ability, and a secret personality card with a little social rule.
3. **Six systems** — for each one, everyone holds a different private clue about which option is
   safe. Talk it out, vote, and crack it. Random events shake things up (power surges, camera
   sweeps, "no saying yes or no this round," etc.).
4. **Push your luck** — after each crack, vote to grab more cash or move on.
5. **The final vault** — assemble the secret unlock order from your fragments and execute it live,
   each player tapping their own key in turn.
6. **Getaway** — your total haul is the team's score. Run it back with the same crew anytime.

The alarm meter rises with every mistake and every greedy grab. Hit lockdown and the doors seal.
The whole UI shifts from cool teal toward red as the heat climbs — when the screen goes red,
you're nearly caught.

### Host tips
- Play with voice chat on. The game is designed around hearing each other.
- The host controls pacing (advancing between phases) and can cover a teammate's key in the
  finale if someone's connection drops, so make the most reliable connection the host.
- If a player disconnects, they can rejoin with the same link and reclaim their seat; if the host
  drops, the role automatically passes to another player.

---

## Project structure

```
the-vault-job/
├── server.js        # Authoritative game server (Node + Express + Socket.IO)
├── package.json     # Dependencies and scripts
├── public/
│   └── index.html   # The game client (served by the server)
└── .gitignore
```

- `npm start` — run the server.
- `npm run simulate` — run thousands of automated games to sanity-check the game logic
  (no install or browser needed; useful if you tinker with the rules).

All game logic and every secret live on the server; each browser only ever receives its own
private information, so there's nothing to peek at in another player's screen.

## Tech notes
- Node 18+ · Express · Socket.IO. Two dependencies, one service, one port.
- The server is the single source of truth and broadcasts a fresh state snapshot on every change,
  so a flaky laptop reconnecting just resyncs — there's no desync to get stuck in.
- Tune the game by editing the constants near the top of `server.js` (`TOTAL_SYSTEMS`,
  `MAX_ALARM`, `LOOT_TIERS`, the `SUBSYSTEMS`, `EVENTS`, `ROLES`, and `PERSONALITIES` tables).

Have a clean getaway. 💰
