# Krillion — The Daily Dive (+ Multiplayer)

A retro pixel-art ocean trivia game. Seven open-ended prompts, 25 seconds each; rarer answers sink your shrimp deeper (max 700 pts / 7,000 m). **Now with multiplayer** — parties, universal diving, customisation and chat, synced through Firebase Realtime Database — plus a fully procedural Minecraft world for **Mineillion**, a 50-sound customisable SFX pack, visual themes and a secret boat race.

**No backend, no npm, no paid plan.** AI answer validation runs **in the browser** against the Groq API, configured by a single `.env` file.

## Run
Static files only — no build server or API needed.

```bash
python3 -m http.server 8765
```
then open http://localhost:8765 (opening `index.html` directly also works for solo). Multiplayer lives at **`/multiplayer/`** (`multiplayer/index.html`) and needs internet access for Firebase.

## The .env file (API keys and other important stuff)
All config lives in **`.env`** at the repo root. It is **gitignored** (see `.gitignore`), so `git push` never leaks your keys; `.env.example` is the committed template.

```bash
cp .env.example .env     # then open .env and paste your Groq key
```

```ini
GROQ_API_KEY=gsk_...            # free keys: https://console.groq.com/keys
# GROQ_MODEL=openai/gpt-oss-20b
# GROQ_FALLBACK_MODEL=openai/gpt-oss-120b
# FIREBASE_* overrides           # optional — js/mp/core.js defaults already work
```

How the game finds a value (first hit wins):
1. the **key box** in solo SETTINGS or multiplayer **Customise ▸ AI** — stored only in that browser's localStorage, so GitHub Pages players can paste their own key;
2. an inline `window.KRILLION_ENV` object embedded before `js/env.js`;
3. the **`.env` file** fetched from the site root (works with `python3 -m http.server`, and with GitHub Pages *if* you upload a .env — it is gitignored by default, so decide that consciously);
4. sane defaults baked into the code (models, timeouts, Firebase config).

> **Fair warning:** anything a static site loads is technically public — anyone with the URL of your `.env` can read the key. Use a free Groq key you can rotate. That is why the key box exists: each player's key stays in their own browser and nothing sensitive ever needs to be pushed.

## Layout
- `index.html`, `css/style.css` — UI
- `js/env.js` — the .env loader (fetch + localStorage overrides + defaults)
- `js/game.js` — modes (Daily, Unlimited, Themed Packs, Archive), timers, scoring, persistence (localStorage), results, stats
- `js/ocean.js` — pixel-art canvas ocean: zones, creatures, parallax, shrimp, descent camera, theme palettes
- `js/match.js` — answer normalisation + fuzzy matching (shared with Node tools)
- `js/ai.js` — the AI answer validation client: calls Groq directly from the browser (see below)
- `js/sound.js` — synthesized WebAudio sound effects
- `assets/mc/`, `assets/bloxd/` — the real Minecraft texture packs (BLOCKS 8X8 default + bloxd.io) used by Mineillion
- `boatinggoating/`, `js/mp/boat.js`, `css/boat.css` — the secret boat-race easter egg
- `data/questions/*.js` — question sources; `data/questions.bundle.js` is generated
- `multiplayer/index.html`, `css/mp.css`, `js/mp/*.js` — the multiplayer app (see below)
- `firebase.json`, `database.rules.json` — rules + (optional) static hosting deploy config. **No Cloud Functions** — that whole backend is gone.

## Question format
```js
{id:"geo-0001", q:"Name a country beginning with S.", cat:"Geography", diff:"easy", pack:"geography",
 a:["Spain|10", "Suriname|85", "São Tomé and Príncipe|100|Sao Tome|STP"]}
```
Each answer is `Canonical|score|alias|alias…`, score ∈ {10, 30, 60, 85, 100}. Rarity is a curated estimate, not player statistics.

## Multiplayer (`/multiplayer/`)
Powered by Firebase Realtime Database (config baked into `js/mp/core.js`, overridable via `.env`). Sign in or play as guest, pick a name, then:

- **Customise** — 30 pixel fish avatars and 20+ nametag styles (solid, gradient, rainbow flow, pulse, glow, outline, wavy letters, sparkle, pill, boxed, and more) with custom colours, plus a Minecraft-skin head for Mineillion parties, a **50-sound SFX pack** you can rewire to any game event (typing, chat, digs, explosions…), the **AI panel** (your Groq key + on-screen AI verdicts) and **visual themes** (Setting Sun, Midnight, Blood Moon, Aurora, Toxic Tide, Dawn, Void) or your own uploaded background — kept client-side.
- **Host a party** — **42 host settings**: topic (15 defaults from Minecraft and GTA 6 to GCSE Maths and History, plus host-written custom questions & answers), prompt count (5–∞), layouts, modes, themes, **forced visual themes**, **Mineillion texture pack** (BLOCKS 8X8 or bloxd.io), **mobs & day-night speed**, an EZ→Extreme difficulty slider and an Age 5–100 slider, timers, scoring, chat + slow mode, access, co-host permissions, **party lifespan**, the **early dive** (once everyone has answered, the round reveals without running down the clock) and **AI answer validation** (host setting 42). Share the **5-letter code** or the party link (`/multiplayer/party?c=CODE`), invite online players, accept or deny join requests, promote co-hosts, kick, end the game.
- **Party links** — `/multiplayer/party?c=CODE` deep-links straight into the party; the URL in your bar follows you in and out of parties. Public parties show in the open list; **private parties need the code**.
- **Party lifespan** — parties auto-disappear after 30 minutes (host's choice of 10/20/30/60). The last minute shows a banner with a **KEEP +30 MIN** button.
- **Layouts** — *Sideview* (watch the other players' games; their typing is masked until you submit), *Single* (your screen with everyone on the side gauge), *Fishhh* (every player's avatar swimming at their depth).
- **Modes** — Normal · Blind (nobody sees positions) · PvP Larp (type someone's answer after them → you drop a rank) · PvP Extreme (reach a rank after someone else → you drop a rank).
- **The map dives with you — the moment you guess** — exactly like solo Krillion: your depth is applied the instant your answer lands (no waiting for the reveal), the world scrolls down under the camera with the sinking sound and a ticking depth counter, and every deeper guess takes you deeper. Applies to both the ocean and the Mineillion dig, in every layout including Sideview.
- **Early dive** — the moment every player in the party has answered (a party of one included), the round reveals early instead of burning the clock; a ⚡ nudge warns the last one still typing. Host setting 41 toggles it.
- **Join Universal** — one endless dive shared with everyone online, standings on the side, leave whenever you like.
- **Themes** — Krillion (ocean dive) and **Mineillion**: a real Minecraft world built from the bundled texture packs — mountains, lakes, trees, caves, randomised ores, wandering cows/pigs/sheep, skeletons lurking in the dark, a day-night cycle and torch-lit ambience. Digging carves a real hole (everyone's shafts are visible), you mine with a swinging pickaxe and block-breaking sounds, and a **One in a Krillion drops TNT down your shaft** and detonates it with the pack's explosion animation. Heads come from Minecraft usernames (mc-heads.net) or a random classic skin.
- **Chat** — corner popup with a hide/show toggle; streaming updates, slow mode, hosts can restrict it to the lobby or turn it off.
- **Boating Goating** — double-click the boat on any title ocean. Steer with WASD/arrows, scoop **krill clouds** (+15 m), grab **treasure chests** (+200 m and **a goat joins your crew** — each goat adds +6% speed), dodge the octopus, sharks and rocks, ride dolphins, survive the weather cycle and its storm **arrow-combo minigame**, and keep your distance meter alive by answering Krillion questions (a One in a Krillion buys 1000 m — and lands you a **goat of legend**). The sea gets meaner the further you travel. Boats degrade **boat → raft → fish** (the goats bail); wrecked while you're the fish and you lose, with your stats and personal best kept in this browser. It's multiplayer — everyone's boats carry their nametags.
- Statuses follow everyone: "customizing…", "hosting a party", "playing a game", "playing universal", "boating" show under each name on the home screen.
- **5,347 questions** (~304,000 ranked answers), including exhaustive Minecraft sets — **every Minecraft command** (Java, Bedrock and even the hidden debug ones, with or without the slash), every redstone item, every ore, every mob, every enchantment, every potion, every status effect, every structure, every wood, every colour in all 9 colour families, and every music disc — plus a wave-2 expansion covering countries, capitals, rivers, deserts, US states, bones, sharks, dog and cat breeds, Greek/Norse/Egyptian/Roman gods, US presidents, English monarchs, Roman emperors, zodiac signs, Greek alphabet, programming languages, fonts, Pixar/Disney/MCU/Star Wars/Harry Potter, sitcoms, anime, Beatles, Queen, musicals, operas, instruments, Roald Dahl, Jane Austen, board and card games, video games, cars, sodas, chocolate bars, pizza toppings, cheese, cocktails, cereals, sneakers, tools, furniture, clothing, fairy tales, nursery rhymes, winter sports, museums, spaceships, castles, circuses, weddings, luck superstitions, pirates, dances, tarot, mythical weapons, military ranks, superpowers, camping, gym kit, Christmas films and what cats and dogs do. Phrase answers count too — typing "pig with saddle" still counts as the Pig.

### Modules
- `js/mp/core.js` — Firebase init, accounts/guests, presence, invite inbox, chat popup
- `js/mp/lobby.js` — login/home screens, customisation, host settings, party lifecycle (codes, links, join requests, expiry)
- `js/mp/game.js` — synced round engine, layouts, modes, PvP demotions, universal, podium
- `js/mp/tex.js` — Minecraft texture manager (block/entity/particle/item/environment) with hot-swappable packs
- `js/mp/sfx.js` — the 50-sound SFX pack + per-event assignments
- `js/mp/themes.js` — visual themes + client-side background uploads
- `js/mp/mine.js` — the procedural Mineillion world (terrain, caves, ores, mobs, day/night, digging, TNT)
- `js/mp/topics.js` — topic registry, difficulty/age question selection, the infinite maths generator (primary sums → GCSE → A-level → extreme Oxford)
- `js/mp/fish.js` / `tag.js` — avatars and nametags
- `js/mp/boat.js` — the Boating Goating race

## AI answer validation (browser → Groq, no server)
Every submit path — solo dives, party rounds, Universal and the Boating Goating questions — uses one hybrid pipeline:

1. **The answer database** (`js/match.js`, 300,000+ ranked answers): instant, no AI request, existing scoring rules. `/summon` on "Name a Minecraft command" never touches AI.
2. **The AI cache** (per question + normalised answer): a previous verdict — correct or incorrect — is reused with no API call, in the session cache and a persistent browser cache. Same answer, different capitalisation/whitespace/punctuation → same cache entry.
3. **AI — Groq called directly from the browser**: **GPT-OSS 20B** (`openai/gpt-oss-20b`) with exactly ONE fallback attempt to **GPT-OSS 120B** (`openai/gpt-oss-120b`) on errors, timeouts or malformed output. If both fail, the answer is *not* scored and returns a distinct `error` status (never treated as incorrect); the failed attempt doesn't burn the player's allowance.

The AI judges **only** whether the answer genuinely satisfies the question, and it is deliberately **generous**: any defensible answer — a valid example the list missed, a synonym, a nickname, a well-known abbreviation, a slight misspelling, a foreign-language name — is accepted. Only clearly wrong answers are rejected ("banana" for a Minecraft command). It returns strict JSON (`correct`, `canonicalAnswer`, `confidence`, `reason`), validated before use. Scoring stays in the existing engine: a verdict whose canonical form maps to a curated answer keeps that answer's rarity; a genuinely new answer is a **Deep Cut (85)** — the same philosophy as phrase answers. Answers are treated as data (prompt-injection-proof system prompt), and every request + verdict is printed to the **browser console** (open F12 and look for the `[KAI]` groups).

### Seeing the AI output
- **Console**: always on — every check logs the question, the answer, the model, the raw AI output and the parsed verdict.
- **On screen**: solo SETTINGS → **"Show AI verdicts on screen"**, or multiplayer **Customise ▸ AI** → same toggle. A small panel shows the latest verdict (correct/incorrect, canonical answer, confidence, model, reason) for a few seconds.

### Anti-spam (client-side, deliberately relaxed — "let the AI use more answers")
| Limit | Value |
| --- | --- |
| New AI evaluations per player per question | 3 |
| Cooldown between evaluations | 1.2 s |
| New evaluations per player per game | 30 |
| Total evaluations per game (this browser) | 200 |
| Concurrent Groq calls from this tab | 3 |
| Max answer length | 120 chars |
| Same answer submitted twice | one request (cache) |

Normalisation happens before caching, so changing whitespace, capitalisation or punctuation cannot generate new requests. All values live in `LIMITS` at the top of `js/ai.js`.

### Setting it up
- **The key**: either `GROQ_API_KEY=...` in `.env` (see above) or paste it into the key box (solo SETTINGS / Customise ▸ AI). Without a key the game silently continues database-only (`ai-off` — no crash, no spam).
- **Solo**: SETTINGS → **AI answer validation** (on by default, persists in localStorage).
- **Party**: host setting 42. **Universal** and Boating Goating are always on.
- **Switching keys**: saving a new key in the UI resets the rate limiter; cached verdicts are kept (they don't depend on the key).

Run the tests: `node tools/test-ai.js` (17 scenarios against a mocked Groq transport — no network, no keys: verdict parsing, strict validation, generous acceptance, curated mapping, fallback, both-model failure + allowance rollback, caching, rate limits, prompt-injection defence, key status reporting).

### Firebase rules
**The game writes everything under `mp/` — open the Firebase console → Realtime Database → Rules and allow it before playing.** The shipped `database.rules.json`:

```json
{
  "rules": {
    "mp": {
      ".read": true,
      ".write": true,
      "aiCache":   { ".read": true,  ".write": false },
      "aiLearned": { ".read": true,  ".write": false },
      "aiLimits":  { ".read": false, ".write": false }
    }
  }
}
```
(The AI nodes are legacy from the old Functions build and kept write-locked so nothing can poison them; the game itself no longer uses them.)

### Local development
Serve the repo (`python3 tools/serve.py`) and run the Firebase RTDB emulator on port 9000; append `?emu=1` to the multiplayer URL to use it (`http://localhost:8765/multiplayer/?emu=1`). AI validation needs no local emulator anymore — it goes straight from the browser to Groq as long as a key is set.

## Tools
```bash
node tools/validate.js       # schema, duplicate questions/answers/aliases, score values
node tools/build.js          # regenerate data/questions.bundle.js after editing data
node tools/test.js           # every answer + alias matches itself; normalisation probes
node tools/test-mp.js        # multiplayer topics + maths generator smoke test
node tools/test-ai.js        # AI validation suite (mocked Groq, no network)
```
