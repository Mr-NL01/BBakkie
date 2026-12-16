# BBakkie

A collection of single-device, pass-and-play party games: Inner Clock (time
estimation), Mexen (dice) and Dertigen being a dice party game, plus Jas-boek,
a Klaverjas score sheet. Vanilla HTML/CSS/JS,
no build step.

## Running locally

The JS files use ES modules (`import`/`export`), which browsers refuse to load
from `file://`. Do not open `index.html` directly — serve the folder over a
local HTTP server instead:

```
python -m http.server 8000
```

or

```
npx serve .
```

Then open `http://localhost:8000` in your browser.

or 

http://192.168.1.30:8000/bbakkie/

## Testing

- All input handlers use pointer events (`pointerdown`), so mouse clicks on a
  desktop browser behave the same as taps on a phone. The full game loop
  (Start, the red Stop screen, the 250ms stop-guard) is testable with a mouse.
- Use the browser DevTools device toolbar (mobile emulation, e.g. iPhone
  viewport) to check the mobile layout. Design is portrait-first.
- Engine tests (plain Node, no dependencies):
  `node bbakkie/tests/jas-boek-engine.test.js` and
  `node bbakkie/tests/dertigen-engine.test.js`.

## Jas-boek

Klaverjas score sheet (Amsterdams, student rules, no contree), for when
nobody has paper. The full rules and screens are in `SPEC-jas-boek.md` at the
repo root.

- Games and settings are saved in `localStorage` on the phone after every
  tap; the game that was open reopens when the app starts. Removing the home
  screen icon deletes them.
- Played to 151+ on the rounded sheet. The rounding rule lives in one place:
  `ROUND_UP_FROM` in `js/jas-boek/config.js`.
- Light mode and rounded/full points: the ⚙︎ button on the overview and the
  sheet. The screen stays on while Jas-boek is open (Wake Lock, iOS 16.4+).
