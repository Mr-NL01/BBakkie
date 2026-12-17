# Jas-boek — Build Specification

Author: Bram Bredewold
Purpose: build contract for Claude Code. Build phase by phase, in order; each
phase ends with a test moment with Bram before the next one starts.
Reference: screen recording of the existing "Klaverjas score" app (12-08-2026).

## What this is

The fourth BBakkie app: a Klaverjas score sheet for when nobody has paper at
hand. Not a game the phone plays — the table plays real cards, the app only
keeps the score. Being quick and pleasant to use at the table matters more than
looking good.

Variant: Amsterdams, student rules, no contree. Every round has a bid; the
bid decides nat, but is never added to the score. Roem is "klopjes" (see
below).

Landing-page tile: 🃏 "Jas-boek".

## Hard constraints (same as the other BBakkie games)

- Vanilla HTML/CSS/JS, ES modules, no build step, no dependencies.
- Mobile-first, iPhone Safari installed PWA, portrait.
- Lives in the existing repo/PWA scope, relative paths only.
- Engine has NO DOM access and is unit-tested in plain Node.
- Pointer-event handlers and the mobile hardening from core.css, like the
  other games.
- Screen stays on while Jas-boek is open (Wake Lock, same pattern as
  Mexen/Dertigen; silently does nothing on iOS < 16.4).

## Files

```
bbakkie/
  jas-boek.html
  css/jas-boek.css
  js/jas-boek/config.js     constants (totals, roem values, round count...)
  js/jas-boek/engine.js     scoring + game state. NO DOM, NO storage.
  js/jas-boek/storage.js    localStorage save/load of games and settings
  js/jas-boek/ui.js         all DOM rendering
  js/jas-boek/main.js       wiring, events, wake lock, service worker
  tests/jas-boek-engine.test.js
```

## Scoring rules (engine)

A round has two moments, entered separately:

1. Start of round (after the bidding): playing team, trumps (♣ ♥ ♠ ♦ Sans)
   and bid (70..160) — all three required. In Sans a bid above 130 can't be
   made, so it can't be chosen.
2. During the round: klopjes per team, added the moment they are knocked.
3. End of round: card points of ONE team (whichever is easier to count; the
   other team gets round total − entered), nat / pit flags, klopjes can
   still be corrected.

Klopjes (student rules): a run of 9, 10, J in one trick lets the team that
wins it knock for roem: 20, 40, 50 or 70, any number per team per round.
Entered with two buttons, +20 and +50 (40 = 20+20, 70 = 20+50).

Round total: 162 normally, 130 with Sans.

Outcomes:

- Normal (bid made): each team scores its card points + its own klopjes —
  the defending team keeps its klopjes too.
- Nat: playing team scores 0. The other team scores the round total + ALL
  klopjes of both teams (the playing team's klopjes go to them).
- Pit (one team takes every trick): that team scores round total + 100 + its
  own roem; the other team scores 0. If the defenders take every trick, the
  playing team is nat as well.
- Nat is decided automatically: the playing team is nat when its CARD
  points are below its bid (klopjes don't count; exactly the bid is made).
  There is also a manual Nat button for the cases the table rules nat
  itself.

Game:

- Played until a team has more than 150 points (151+) on the rounded sheet
  (each row in tens: 162 -> 16). If both pass 150 in the same round, the
  higher total wins; level totals play on. A separator line after every 4
  rounds (everyone has dealt once).
- The winner appears on the sheet in place of the main button, with "Keep
  playing" (more rounds, the winner stays) and "Done". An edit or undo that
  takes the win away brings the game back.
- Any round can be edited afterwards (tap the row), not only the last one:
  the score screen opens filled in; typing replaces the saved number; Cancel
  changes nothing.
- The sheet shows tens by default; a header button switches to full points.
  Games are stored in full points.

## Screens

- OVERVIEW (start screen of Jas-boek): saved games, newest first — name
  (defaults to date/time), team names, score, "round 7" or the winner.
  Tap to continue/view; delete with confirmation. Big "New game" button.
  Home icon back to the BBakkie landing page.
- NEW GAME: name (default date/time), team names (default Wij / Zij),
  optional 4 player names, two per team, numbered 1-4 clockwise (Wij, Zij,
  Wij, Zij). All 4 or none; with all 4, "Who deals first?" and the sheet
  shows "Ann deals" under "Start round N", rotating clockwise. Start.
- The game that was open when the app closed opens again on its sheet.
- SCORE SHEET — what the table looks at during the game: two columns, one
  row per round (bid note like "100♥" small next to the row, "nat"/"pit"
  written in place of 0), totals in big numbers, dealer shown when names are
  known. Between rounds the big button is "Start round N"; during a round
  the current round is a highlighted row, klopjes buttons (+20 +50)
  sit under each team's column, and the big button is "Enter score".
  ⚙︎ (overview and sheet): points rounded (16) or full (162), dark or light.
- START ROUND (panel over the sheet, no number pad): Who plays? Trumps? Bid
  (2×5 grid)? "Start round" only once all three are chosen. Tapping the
  highlighted row reopens it to correct.
- ENTER SCORE (full screen, no iOS keyboard): summary "Wij play 100♥" (tap
  to change), the question "How many card points did Wij get?", the two
  card-point boxes (tap the other box to type that team's points), klopjes
  per team, Nat and Pit, a large number pad, and Save. The live score shows
  in each team's box. Cancel keeps the round open.
  No undo bar after Save: tap the round's row to correct it.
  With the Nat button, Save works without card points.

## Look

Motion (subtle, off with iOS Reduce Motion): button press squeeze, dark/light
crossfade, panels slide up and pop-ups zoom in over a blurred scrim, high
bids fade when Sans is picked, totals count up, klopje chips bounce, a
corrected round lights up, winner box springs up (trophy bounce, total
pulse), score screen slides up from the sheet and back down, score numbers
bump and "nat" shakes, Save pops when usable, games slide in and out from
the right.

Dark BBakkie style by default (core.css variables). Light mode toggle: white
background, black numbers, for daylight/terrace use. Large numbers, high
contrast, big tap targets.

## Storage

localStorage on the device, saved after every change, so a locked phone or a
closed app never loses a game. Lives only on that phone; removing the home
screen icon deletes it. No cloud, no sync.

## Phases (each ends with a test moment)

1. Skeleton: 🃏 tile on the landing page, jas-boek.html with empty screens
   that can be switched, service worker precache + version bump.
   Test: tile opens Jas-boek, back home works, works offline.
2. Scoring engine + unit tests, no UI. Includes a table of example rounds
   (normal, roem for both teams, nat, pit, Sans, defenders' pit).
   Test: Bram checks the example table against how the table counts on paper.
3. Score sheet + round input: play a full game in the browser.
   Test: Bram plays a few rounds on the phone (served locally).
4. Edit any round, end at 151+ with winner + keep playing, rounded display.
   Test: fix a "mistake" from 5 rounds ago, finish a game.
5. New game (names, dealer rotation) + overview/history (auto-save, continue,
   delete).
   Test: start a game, lock the phone / close the app, reopen, continue.
6. Light mode, wake lock, polish, deploy to GitHub Pages.
   Test: installed PWA on iPhone, screen stays on, play a real game.

## Out of scope for now

3- and 2-player games, card ranking / telhulp / rules pages, other roem,
export/backup of history, syncing between phones.

## Decisions log

- No contree; student rules don't change the counting (Bram, 16-12-2026).
- Nat: automatic AND a manual button (Bram, 16-12-2026).
- Every round has a bid; nat = card points below the bid, exactly the bid
  is made; klopjes 20/40/50/70 during the round, entered as +20/+50
  (Bram, 16-12-2026).
- Round entry split into start / during / end, sheet visible during the
  round (Bram, 16-12-2026, after testing step 3).
- Game to 151+ (more than 150) on the rounded sheet, not 16 rounds
  (Bram, 16-12-2026).
- No undo bar; Save allowed after Nat without card points; lower sheet
  rows (Bram, 16-12-2026, after testing on iPhone).
- Defenders taking every trick = playing team nat, defenders get round
  total + 100 + all klopjes.
