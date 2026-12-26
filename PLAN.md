# Family Jeopardy — Plan

A Jeopardy board on the Google TV, hosted from an iPhone. Personal use.
Claude generates the questions; a Node server on the Mac is the referee.

## Decisions

| Question | Decision |
|---|---|
| TV delivery | Thin Android TV WebView APK, sideloaded |
| Hosting | Node server on the Mac, LAN only |
| v1 scope | Two rounds (Jeopardy + Double Jeopardy), TV picker, host adjudication, scores, Final Jeopardy. No timer, no Daily Double |
| Age target | 9–15, difficulty ramping with the dollar value |

## Architecture

```
┌─────────────────┐         ┌──────────────────────┐         ┌──────────────┐
│  Google TV      │◄──ws───►│  Mac (LAN)           │◄──ws───►│  iPhone      │
│  WebView APK    │         │  Express + ws        │         │  Safari      │
│  /board         │         │  authoritative state │         │  /host       │
│  D-pad → arrows │         │  ↓                   │         │  answer + ⊕⊖ │
└─────────────────┘         │  Claude API (Opus 5) │         └──────────────┘
                            │  data/boards/*.json  │
                            └──────────────────────┘
```

The server owns the state; clients send intents and receive the whole state back.
Two serializers: `publicView()` strips `answer`/`acceptable`, so the answers never
reach the TV client at all. `/host` is behind `HOST_PIN` so a kid with the LAN URL
can't read the board.

## Phases

- [x] **0 — Scaffold.** Vite + React + TS, Express + ws, two entries, git.
- [x] **1 — Server state machine + sockets.** Hardcoded sample board, both screens
      functional. Verified end-to-end in two browser tabs: D-pad picker, clue reveal,
      wrong-answer-keeps-clue-open, correct-answer-closes, live scores, undo,
      cursor parking, and no answer leakage to the board client.
- [x] **1b — Final Jeopardy + session persistence.** Five-stage final round
      (category → wagers → clue → adjudicate → results), wagers capped at
      `max(score, 1000)` so nobody at zero is locked out. Game state now persists
      to `data/session.json` on every change and reloads on boot, so a restart
      or crash mid-game no longer costs everyone their scores.
- [x] **1c — Double Jeopardy + fresh content.** Two boards per game
      ($200–1000, then $400–2000) with a `roundEnd` break between them, and 60
      new clues across 12 categories including MARVEL UNIVERSE and SATURDAY
      CARTOONS. State moved from a single `categories` to `rounds[round]`.
- [x] **2 — Claude generation.** `messages.parse()` + `zodOutputFormat` on
      `claude-opus-5` with adaptive thinking, generating both rounds and the final
      in one call. Values are assigned in code from `ROUND_VALUES`, not asked for.
      A validator rejects wrong shapes, over-long category titles, and any answer
      or category already in the ledger; failures are handed back to the model for
      one retry. Boards cache to `data/boards/`, the ledger lives in
      `data/ledger.json`, and the built-in board seeds the avoid list permanently
      since it's always one tap away. Roughly **2–5 minutes and ~$0.15 per board**; streamed, because a
      generation this size is the documented way to hit an HTTP timeout.
- [x] **3 — TV visual pass.** Classic Broadcast studio restyle (radial spotlight,
      beveled tiles, metallic gold typography, illuminated podiums, stage rim lights),
      TV soundboard, visual countdown bars, QR code lobby, and Final Jeopardy confetti.
- [x] **4 — Host polish.** Full-fit 6-column mini-grid, Daily Double & buzzer controls,
      auto-open buzzers toggle, BoardBuilder quick-fill + topic filters, score reset,
      and PWA manifests/icons for `/host` and `/buzz`.
- [x] **5 — Android TV WebView APK.** Kotlin + Gradle project scaffolded in
      `android-tv/` (ready to compile & sideload once JDK 21 + Android CLI tools
      are installed).
- [ ] **6 — Playtest and fix.**

## Phase 2 prompt requirements

- Difficulty ramps with value: $200 gettable at 9, $1000 a stretch at 15.
- Short, concrete, unambiguous answers, plus an `acceptable[]` list of alternate
  phrasings so the host isn't adjudicating "Mount Everest" vs "Everest" live.
- Category mix each game: science/nature, geography, wordplay, history,
  kid-friendly pop culture, sports, potpourri.
- No current events, nothing adult.
- Pass the used-category ledger so games don't repeat themselves.

## Phase 5 setup (not yet installed on this Mac)

- `brew install --cask temurin@21` — **the Android Gradle Plugin will not run on
  the installed JDK 26**; it needs 17 or 21.
- `brew install --cask android-commandlinetools`, then
  `sdkmanager platform-tools "platforms;android-35" "build-tools;35.0.0"`
- TV: Settings → System → About → tap build number 7× → enable network debugging.
- `adb connect <tv-ip>:5555 && adb install app-debug.apk` (accept the on-screen prompt).
- APK details: fullscreen WebView, JS + DOM storage, `KEEP_SCREEN_ON`, immersive mode,
  `usesCleartextTraffic` for the LAN `http://`, `LEANBACK_LAUNCHER` intent filter,
  `touchscreen required=false`. URL hardcoded to the Mac's IP — give the Mac a DHCP
  reservation on the router so it doesn't move.
- Fallback if ADB-over-network is locked down: sideload the same APK via the
  Downloader app from a URL the Mac serves.

## Clue bank

Boards deal from `data/clues/` rather than the API, because $0.15 was never the
real cost — the 2–5 minute wait with everyone on the couch was. 420 clues / 84
categories / 30 finals (7 fresh games). Generated boards also save drop-in packs
into `data/clues/gen-*.json` and deduplicate against the entire bank.

The host chooses the categories from a picker that marks what's been played;
auto-deal (least-played first, topic spread as a tiebreak) is the shortcut.
Nothing is marked played until a game actually starts with it, which is why the
server boots to an empty board instead of dealing one.

Freshness must dominate topic spread in the draw. Sorting globally by play count
and then filtering for unseen topics looks equivalent but reaches past an
unplayed category to reuse a played one whose topic isn't on the board yet.

## Generation notes

- The ledger holds the last 72 categories and 360 answers; the whole thing goes
  into every prompt, which is why it's windowed.
- Answer matching is deliberately over-eager (articles stripped, plurals folded,
  accents and punctuation dropped). A false positive costs one regenerated clue;
  a false negative puts a question the family already played back on the board.
- No server-side `fallbacks` on the call. It's the documented default for
  `claude-opus-5`, but a children's quiz generator has no realistic refusal path,
  and skipping it keeps this on the stable `messages.parse` surface instead of
  the beta one. Worth revisiting if a run ever comes back refused.

## Deferred

- Cloud deploy — everything is env-var driven, so it stays possible.
