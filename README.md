# NoBurnout

Short, satisfying browser games for software engineers in the age of AI. Take a few minutes between prompts, builds and code reviews, then come back sharper. No installs, no sign-up needed, no streaks.

Under the hood it is a 3D web game framework:

A high-performance, modular **3D Web Game Framework** built on **Three.js**, **Cannon-es physics**, and **Web Audio API**. Designed for building and cataloging multi-game arcade suites.

---

## 🚀 Key Framework Features

- **Modular Game Architecture**: Pure object-oriented `BaseGame` lifecycle contract (`init`, `start`, `update`, `render`, `destroy`, `getHUDHtml`, `getControlsGuide`).
- **Dynamic Multi-Game Registry**: Easily register new games into the catalog with metadata, custom game modes, player counts, and genre tags.
- **Physics Engine**: Integrated with `cannon-es` rigid body dynamics (collisions, forces, materials).
- **Procedural Audio Synthesizer**: Low-latency procedural Web Audio engine generating laser blasts, missile launches, explosions, chimes, and brass fanfare with **0 external asset network dependencies**.
- **Universal Input Manager**: Unified handling for Keyboard (P1 and P2 separate key mappings), Mouse, and mobile touch.
- **Cyberpunk Arcade Shell**: Integrated header bar, real-time FPS counter, game switcher modal, sound mute, fullscreen support, and toast alerts.

---

## 🕹️ Games

1. **Cyber Tanks 3D** (`cyber-tanks`): tactical tank duels with destructible cover. Modes: 1P vs AI, 2P local duel, Practice target range. A match is 3 rounds.
2. **Astro-Blaster 3D** (`astro-blaster`): dodge and blast asteroid fields, then take on AI fighter planes in a dogfight. Press T to transform between the rapid-fire starfighter and a faster jet with homing missiles. Shoot down rivals to patch your shields, and in jet form charge up an atom bomb (B) to annihilate a planet and wipe the screen. Modes: Arcade Survival, Practice Drift.
3. **Overdrive** (`overdrive`): a sunny toy-track highway racer with winding roads (each turn pushes you toward the outside edge, so steer into it). Modes: Endless (dodge traffic and barricades as the speed climbs) and Rush Race (a Road Rash-style race around a fixed circuit, with a minimap, against seven AI riders: bonk them aside, boost past the pack and beat them to the finish line).
4. **Cyber-Runner** (`cyber-runner`): jump and double jump over obstacles and grab gems. 1 Player is endless with rising difficulty, 2 Players is a head-to-head race.
5. **Pinball** (`pinball`): a classic 2D table with two flippers, pop bumpers, slingshots, side orbits with spinners, a saucer, drop targets and rollover lanes. Works with keyboard, mouse and touch. Modes: Classic (3 balls), Zen (endless).
6. **Maze Paint** (`maze-paint`): a brain puzzle. Drag one unbroken path through every box of a patterned maze exactly once. Fifty levels of rising difficulty that unlock in order, with keyboard, mouse and touch support. Progress and best times are saved locally.
7. **Pattern Recall** (`pattern-recall`): a memory puzzle. A pattern of boxes lights up, then vanishes, and you rebuild it from memory. Forty levels that get hard fast, with bigger grids, more boxes and less time. They unlock in order, with keyboard, mouse and touch support. Progress is saved locally.
8. **Bit Merge** (`bit-merge`): a 2048-style merge puzzle. Slide the tiles, merge equal powers of two and ship 2048, then keep going. Flip the numbers between decimal, hex and binary. Modes: Classic (4x4) and Roomy (5x5). Swipe or arrow keys, with undo; your board and best score are saved locally.
9. **Stack Tower** (`stack-tower`): a one-tap builder. A crane slides each floor over the tower; tap to drop it, and anything hanging over the edge is sliced off. Three perfect drops in a row start widening the tower again. The architecture changes every few floors as the sky climbs from morning to a starry night. Modes: Classic (a miss ends the tower) and Zen (never ends). Tap, click or press Space; best scores are saved locally.
10. **Brick Breaker** (`brick-breaker`): paddle, ball and a wall of bricks, with falling power-ups and hand-made levels that keep getting faster.
11. **Loop Snake** (`snake`): eat, grow and avoid yourself. Modes: Classic (walls hurt) and Wrap (leave one side, come back on the other).
12. **Bug Sweeper** (`bug-sweeper`): find the bugs hidden in the code using the numbers around them. The first pick is always safe. Modes: Easy, Medium, Hard, each against the clock.
13. **Gem Swap** (`gem-swap`): swap gems to match three or more, make special gems and set off chains. Modes: Classic (25 moves) and Zen (never ends).
14. **Type Storm** (`type-storm`): type falling words before they hit the server. Modes: Classic (everyday words) and Code (identifiers and symbols). Phones use their own keyboard.
15. **Code Word** (`code-word`): guess five-letter words in six tries and see how many you can solve in a row. Modes: Classic and Tech.
16. **Beat Lanes** (`beat-lanes`): a four-lane rhythm game where the notes you hit play the tune, all synthesized in the browser. Songs: Chill, Groove, Rush.
17. **Firewall** (`firewall`): tower defence. Build and upgrade four kinds of tower to stop malware reaching the server. Modes: Classic (20 waves) and Endless.
18. **Four in a Row** (`four-in-a-row`): line up four discs before your opponent. Modes: Easy AI, Hard AI and 2 Players on one device.
19. **Pocket Golf** (`pocket-golf`): nine holes of top-down mini golf with angled walls, sand, water, slopes and moving blockers.

---

## 🤝 Contributing

Contributions are very welcome, from bug reports to whole new games.

- **Found a bug?** [Report an issue](https://github.com/devground-labs/noburnout/issues/new?template=bug_report.yml)
- **Have a game or feature idea?** [Suggest it](https://github.com/devground-labs/noburnout/issues/new?template=game_idea.yml)
- **Want to build something?** Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, how to add a game and the guidelines.

Licensed under the [MIT License](LICENSE).

---

## 📁 Project Structure

```
game-arcade/
├── index.html                   # Arcade shell & canvas mount
├── vite.config.js               # Portable build config (base: './')
├── package.json                 # Project scripts & dependencies
├── README.md                    # Framework documentation & guides
├── public/
│   └── favicon.svg              # Arcade vector favicon
└── src/
    ├── main.js                  # Engine & game registration bootstrap
    ├── style.css                # Futuristic arcade shell styling
    ├── framework/
    │   ├── Engine.js            # Three.js loop, camera, renderer, lifecycle
    │   ├── BaseGame.js          # Abstract base class for all games
    │   ├── GameRegistry.js      # Game catalog & metadata registry
    │   ├── PhysicsWorld.js      # Cannon-es physics manager
    │   ├── AudioManager.js      # Procedural sound synthesizer
    │   ├── InputManager.js      # Universal P1/P2/touch controller
    │   └── UIManager.js         # Shell HUD, modals & toast system
    └── games/
        ├── cyber-tanks/         # Cyber Tanks 3D game module
        └── astro-blaster/       # Astro-Blaster 3D game module
```

---

## 🛠️ Adding a New Game to the Framework

Adding a new game requires just 3 simple steps:

### 1. Create your Game Class extending `BaseGame`
```javascript
// src/games/my-game/MyGame.js
import { BaseGame } from '../../framework/BaseGame.js';
import * as THREE from 'three';

export class MyGame extends BaseGame {
  constructor() {
    super({
      id: 'my-game',
      name: 'Super Speed Racer',
      subtitle: 'High Speed 3D Racing',
      description: 'Race through cyber tracks against the clock.',
      icon: '🏎️',
      badge: '3D Physics',
      genre: 'Racing',
      players: '1 Player',
      modes: ['Time Trial', 'Freestyle']
    });
  }

  async init(engine) {
    await super.init(engine);
    // Add Three.js meshes, lights, or Cannon-es physics bodies here
  }

  update(dt, input) {
    // Process input (input.getP1()) and step game simulation
  }

  getHUDHtml() {
    return `<div class="my-custom-hud">SPEED: <span id="speed">0</span> KM/H</div>`;
  }
}
```

### 2. Register it in `src/main.js`
```javascript
import { MyGame } from './games/my-game/MyGame.js';

engine.registry.register(MyGame);
```

For a small 2D game, extend `CanvasGame` (`src/framework/CanvasGame.js`) instead. It handles the canvas, scaling, the stats bar, the result card, best scores and the leaderboard, so a game only needs `reset()`, `tick(dt, input)` and `draw(ctx)`. Keep the rules in a separate `logic.js` with a `logic.test.js` next to it, and run them with `npm test`.

### 3. Launch!
Your game automatically appears in the Arcade Game Selector modal with full game modes, controls help guide, and HUD integration!

---

## 💻 Local Development

```bash
# 1. Install dependencies
npm install

# 2. Run local development server
npm run dev
```

---

## 👤 Accounts, leaderboards and feedback

All optional: every game works without an account, and the page works without the API. The code is in [`arcade`](arcade) (Go) and `src/framework/social*.js`, and it uses the same Redis database as the visitor counter.

- **Accounts** are a username and a password, with no email. That also means a forgotten password cannot be reset. Passwords are hashed with Argon2id; sessions last 30 days in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie, and Redis stores only a hash of the token. Players can change their password (which signs out other devices) or delete their account with its scores and feedback.
- **Leaderboards** have their own page (`leaderboard.html`), which loads none of the game code and shows every board from one API call. They keep each player's all-time best. They are listed in [`arcade/boards.json`](arcade/boards.json), which the server and the page share. To add one, add a line there and call `this.reportScore(score)` when a round ends. Scores are computed in the browser, so they can be faked: the server refuses impossible values, and admins can remove the rest.
- **Feedback** is a private conversation between a player and the admin. Players see only their own, and an admin's username is never shown to them. The last 200 messages of each conversation are kept. The page checks for new ones every 10 seconds while the dialog is open and visible, and these responses are never cached.
- **Limits**: a player can send 5 messages in any 60 seconds. There are also limits on sign-up, sign-in and scores, and 120 requests per minute per IP in memory. IPs are only stored as keyed hashes, for an hour at most.
- **Admin**: create the account on the site first, then set `ADMIN_USERS` to its username and redeploy. That account gets the feedback inbox and can reply, mute a player for a day and remove scores. The name is reserved from then on: nobody can sign up with it, even if the account is deleted.

Accounts live only in Redis, so use a database with **eviction turned off** and **backups turned on**.

---

## 📊 Visitor counter

The landing page shows a live visitor count, served by a small Go function ([`api/visitors.go`](api/visitors.go), logic in [`counter`](counter)) backed by Redis.

- Each visitor is counted **once per day**. The server stores only a keyed hash of the IP address for 24 hours to avoid double counting. Raw IPs are never stored.
- Requests are limited to 20 per minute per IP (in memory, before Redis is touched), and POSTs from other origins are rejected. For stronger protection, add a rate-limit rule for `/api/visitors` in the Vercel Firewall.
- If the API or Redis is unavailable, the page quietly shows its default tile instead.

**Configuration** (environment variables, see [`.env.example`](.env.example)):

| Variable | Required | Purpose |
|---|---|---|
| `REDIS_URL` | yes | `redis://` or `rediss://` connection string |
| `VISITOR_SALT` | no | secret for hashing IPs (defaults to a hash of `REDIS_URL`) |
| `ALLOWED_HOSTS` | no | extra trusted hostnames whose pages may call the API |
| `ADMIN_USERS` | no | username of the admin, who answers feedback and can remove scores |

**Run it locally** (needs Go and a Redis instance):

```bash
npm run dev       # Vite on :5173 plus the API on :8787 (Redis on localhost:6379 unless REDIS_URL is set)
npm test          # rules of the 2D games
go test ./...     # backend tests
```

Without it the site still works; the counter tile stays on its default, and accounts, leaderboards and feedback say they are unavailable.

---

## 🏗️ Production Build

```bash
# Check that everything compiles (outputs to dist/)
npm run build
```
