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
- [ ] **2 — Claude generation.** `messages.parse()` + `zodOutputFormat`, `claude-opus-5`,
      adaptive thinking. Zod schema for 6×5; validate shape in code and retry once
      (structured outputs don't reliably enforce `.length()` refinements). Cache boards
      to `data/boards/`, keep a used-category ledger, accept optional topic seeds.
      Generate both round boards and the Final Jeopardy clue in one pass, with
      round 2 pitched harder than round 1.
      ~4k output tokens ≈ **$0.10–0.15 per board**.
- [ ] **3 — TV visual pass.** Proper board typography, reveal animation, category
      intro, better cursor motion, 4K check.
- [ ] **4 — Host polish.** PIN gate flow, add-to-home-screen PWA, undo affordance,
      roster persistence.
- [ ] **5 — Android TV WebView APK.** ~100 lines of Kotlin, sideloaded.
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

## Deferred

- Countdown timer, Daily Double / wagering.
- Buzzers (would need a third screen per player).
- Cloud deploy — everything is env-var driven, so it stays possible.
