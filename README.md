# Family Jeopardy

Jeopardy board for the TV, host controls on a phone. See [PLAN.md](PLAN.md).

## Run it

```bash
npm install
npm run dev
```

The server prints the LAN URLs on startup:

```
  TV     http://192.168.x.x:5173/board
  Host   http://192.168.x.x:5173/host
  Buzzer http://192.168.x.x:5173/buzz
```

Open the board on the TV (or a browser at 1920×1080), the host page on your phone, and `/buzz` on each player's phone.

For a real game night, build once and serve everything from a single port:

```bash
npm run build && npm start   # both pages on :3000
```

## Config

Copy `.env.example` to `.env`:

- `PORT` — server port (default 3000)
- `HOST_PIN` — required to open `/host`. Leave unset in dev. **Set it before a real
  game**, otherwise anyone on the Wi-Fi can read the answers.
- `ANTHROPIC_API_KEY` — phase 2, board generation

## Controls

**TV** — arrow keys move the highlight, Enter reveals, Escape backs out. The Google TV
remote's D-pad arrives in a WebView as exactly these keys.

**Host** — tap a square to reveal it, read the clue, then tap **Open buzzers** to let players buzz in (or score anyone manually). Tap ✓ or ✕ next to whoever answered.
A wrong answer locks that player out for the rest of the clue and re-opens the buzzers so someone else can steal it; "Nobody got it"
closes it with no score change. `Undo` reverts the last scoring action.

**Buzzer** — each player opens `/buzz` on their phone, picks their name (or joins directly), and taps the giant buzzer once the host opens it. First tap wins and lights up the TV and host screen; answers are never sent to player phones.

**Rounds** — a game is Jeopardy ($200–$1000), then Double Jeopardy ($400–$2000),
then Final Jeopardy. Clearing a board pauses at a round break; the host taps
"Start Double Jeopardy" when everyone's ready. Scores carry across all three.

**Final Jeopardy** — "Start Final Jeopardy" on the host page, any time. It walks
through five stages: the TV shows the category, you enter each wager on the phone,
the clue is revealed, you mark who got it, then the results land. Wagers are capped
at your score, or $1000 if you're at or below zero, so nobody sits out the last
question. Scores only move when you advance to the results, so you can change your
mind while marking.

## Where questions come from

Boards are dealt from a local **clue bank** in `data/clues/` — instant, offline,
and free. 420 clues across 84 categories, plus 30 Final Jeopardy clues.

**The host picks the categories.** Tap "Pick categories" to open the builder:
choose 6 for round 1, 6 for Double Jeopardy, and optionally a Final Jeopardy
clue. Anything you have already played is dimmed and badged `played 2×`, with
unplayed categories sorted to the top — so you can avoid repeats without having
to remember what you used. Replaying one on purpose is still allowed.

"Auto-pick for me" deals a board instead, least-played first and spread across
topics. "Reset played marks" inside the builder clears the history when you've
worked through the bank.

There is no board until the host picks one; the TV shows a waiting screen, and
categories are only marked played when a game actually starts with them.

At 84 categories that's **7 completely fresh games**; after that you're choosing
which ones to bring back.

Adding more is a drop-in: put another `pack-NN.json` in `data/clues/` with the
same shape. Then check it:

```bash
npm run check:bank
```

That validates every pack — five clues per category, titles short enough for the
TV, nothing phrased as a question, and no duplicate answer anywhere in the bank.
It reports how many fresh games you have.

## Generating boards

This is the top-up path — the bank covers normal game nights, and this is for
themed one-offs or restocking. Needs `ANTHROPIC_API_KEY` in `.env`. Each board costs about **$0.15** and takes
**2–5 minutes** on `claude-opus-5` — nearer the top of that range once the ledger
has a few games in it and the model has more to avoid, or when a board fails
validation and gets regenerated.

From the host page, "Generate with Claude" writes a fresh two-round board plus a
Final Jeopardy clue, optionally seeded with topics ("marvel, minecraft, baseball").
The TV shows progress while it works.

That is a long time with everyone sitting on the couch, so pre-generate before
game night instead:

```bash
COUNT=3 npm run generate -- "space, marvel, baseball"
```

Those land in `data/boards/` (for "Use a saved board") **and** as drop-in clue
packs (`data/clues/gen-*.json`), so every generated category and Final Jeopardy
clue automatically joins **Pick categories** in the clue bank. Topics are
optional — with none, Claude picks the mix itself.

**Repeats** are checked against the entire clue bank (`data/clues/`), the
built-in board, and `data/ledger.json`: every category and answer across all
packs and recent generated boards is passed to Claude and validated on return,
so generated games never repeat clues you already have in the bank.

## Session persistence

The game is saved to `data/session.json` on every change and reloaded when the
server starts, so a restart or crash mid-game doesn't cost you the scores.
Delete that file (or use "New game") to start over.
