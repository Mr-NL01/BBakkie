import assert from "node:assert/strict";
import * as storage from "../js/jas-boek/storage.js";
import {
  scoreRound,
  roundScore,
  newGame,
  addRound,
  replaceRound,
  gameTotals,
  isFinished,
  winner,
  gameResult,
  dealerIndex,
  teamPlayers,
  createEngine,
} from "../js/jas-boek/engine.js";

// Plain Node test runner: node bbakkie/tests/jas-boek-engine.test.js
// Pass --table to also print the example rounds as a table to check against
// paper.

let assertionCount = 0;
let passed = 0;
let failed = 0;

function eq(actual, expected, msg) {
  assertionCount += 1;
  assert.deepStrictEqual(actual, expected, msg);
}
function throws(fn, msg) {
  assertionCount += 1;
  assert.throws(fn, undefined, msg);
}

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok - ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL - ${name}`);
    console.error(err && err.stack ? err.stack : err);
  }
}

// Round builder with sensible defaults: Wij play hearts, bid 100, count 100.
function round(overrides = {}) {
  return {
    playing: "wij",
    trump: "hearts",
    bid: 100,
    entered: { team: "wij", points: 100 },
    roem: { wij: [], zij: [] },
    nat: false,
    pit: null,
    ...overrides,
  };
}

// The example table: each row is [description, round, expected wij, expected zij, nat].
const EXAMPLES = [
  ["Wij bid 100 ♥, count exactly 100: made", round(), 100, 62, false],
  ["Same, but Zij's 62 typed in", round({ entered: { team: "zij", points: 62 } }), 100, 62, false],
  ["Wij bid 70, count 75: made (the bid decides, not half)", round({ bid: 70, entered: { team: "wij", points: 75 } }), 75, 87, false],
  ["Wij bid 100, count 99: nat", round({ entered: { team: "wij", points: 99 } }), 0, 162, true],
  [
    "Wij bid 100, 90 cards + 20 klopjes: nat (klopjes don't count for the bid); Zij get Wij's klopjes",
    round({ entered: { team: "wij", points: 90 }, roem: { wij: [20], zij: [] } }),
    0,
    182,
    true,
  ],
  [
    "Wij bid 80, 90 + 20 klopjes, Zij 72 + 50 klopjes: made, Zij keep theirs",
    round({ bid: 80, entered: { team: "wij", points: 90 }, roem: { wij: [20], zij: [50] } }),
    110,
    122,
    false,
  ],
  [
    "Wij bid 100, 90 + 20, Zij 72 + 50: nat, Zij get all klopjes",
    round({ entered: { team: "wij", points: 90 }, roem: { wij: [20], zij: [50] } }),
    0,
    232,
    true,
  ],
  [
    "Klopjes 40 (20+20) and 70 (20+50): Zij bid 90 ♠, count 120 + 70, Wij 42 + 40",
    round({ playing: "zij", trump: "spades", bid: 90, entered: { team: "zij", points: 120 }, roem: { wij: [20, 20], zij: [20, 50] } }),
    82,
    190,
    false,
  ],
  [
    "Nat button: Zij bid 90 ♦, count 95 + 20, table rules nat",
    round({ playing: "zij", trump: "diamonds", bid: 90, entered: { team: "zij", points: 95 }, roem: { wij: [], zij: [20] }, nat: true }),
    182,
    0,
    true,
  ],
  [
    "Pit: Zij bid 120 ♣, take every trick, 50 klopjes",
    round({ playing: "zij", trump: "clubs", bid: 120, pit: "zij", entered: null, roem: { wij: [], zij: [50] } }),
    0,
    312,
    false,
  ],
  [
    "Defenders' pit: Wij bid 100 ♥, Zij take every trick, Zij 20 klopjes",
    round({ pit: "zij", entered: null, roem: { wij: [], zij: [20] } }),
    0,
    282,
    true,
  ],
  ["Sans: Wij bid 70, count 70 (total 130)", round({ trump: "sans", bid: 70, entered: { team: "wij", points: 70 } }), 70, 60, false],
  ["Sans nat: Wij bid 80, count 75", round({ trump: "sans", bid: 80, entered: { team: "wij", points: 75 } }), 0, 130, true],
  ["Sans pit: Wij bid 130, take every trick", round({ trump: "sans", bid: 130, pit: "wij", entered: null }), 230, 0, false],
];

console.log("jas-boek-engine tests");

test("1. example rounds score as on paper", () => {
  EXAMPLES.forEach(([desc, r, wij, zij, nat]) => {
    const s = scoreRound(r);
    eq([s.wij, s.zij, s.nat], [wij, zij, nat], desc);
  });
});

test("2. nat compares CARD points with the bid; exactly the bid is made", () => {
  eq(scoreRound(round({ bid: 120, entered: { team: "wij", points: 120 } })).natAuto, false, "120 on 120");
  eq(scoreRound(round({ bid: 120, entered: { team: "wij", points: 119 } })).natAuto, true, "119 on 120");
  const s = scoreRound(round({ bid: 110, entered: { team: "wij", points: 100 }, roem: { wij: [20, 50], zij: [] } }));
  eq(s.natAuto, true, "100 + 70 klopjes still misses a 110 bid");
  eq(s.roem, { wij: 70, zij: 0 }, "klopjes breakdown kept for the sheet");
  eq(s.cards, { wij: 100, zij: 62 }, "card breakdown kept for the sheet");
});

test("3. the Nat button works even when the bid was made", () => {
  const s = scoreRound(round({ nat: true }));
  eq([s.wij, s.zij, s.nat, s.natAuto], [0, 162, true, false]);
});

test("4. invalid rounds are rejected", () => {
  throws(() => scoreRound(round({ bid: null })), "every round has a bid");
  throws(() => scoreRound(round({ bid: 75 })), "unknown bid");
  throws(() => scoreRound(round({ trump: "sans", bid: 140, entered: { team: "wij", points: 100 } })), "140 can't be made in Sans");
  throws(() => scoreRound(round({ entered: { team: "wij", points: 163 } })), "over 162");
  throws(() => scoreRound(round({ entered: { team: "wij", points: -1 } })), "negative");
  throws(() => scoreRound(round({ entered: { team: "wij", points: 80.5 } })), "not whole");
  throws(() => scoreRound(round({ trump: "sans", entered: { team: "wij", points: 131 } })), "over 130 in sans");
  throws(() => scoreRound(round({ trump: "joker" })), "unknown trump");
  throws(() => scoreRound(round({ playing: "them" })), "unknown team");
  throws(() => scoreRound(round({ roem: { wij: [30], zij: [] } })), "unknown klopje");
  throws(() => scoreRound(round({ roem: { wij: [40], zij: [] } })), "40 is entered as 20 + 20");
  throws(() => scoreRound(round({ entered: null })), "no card points");
  throws(() => scoreRound(round({ pit: "wij", nat: true })), "pit and nat for the same team");
  throws(() => scoreRound(round({ pit: "wij", roem: { wij: [], zij: [20] } })), "klopjes without tricks");
});

test("5. rounded display: per row, to the nearest ten", () => {
  eq([162, 100, 62, 81, 85, 0, 262].map(roundScore), [16, 10, 6, 8, 9, 0, 26]);
});

function playGame(rounds) {
  let g = newGame({ id: "g1", name: "Test", createdAt: "2026-12-16T20:00:00Z" });
  rounds.forEach((r) => {
    g = addRound(g, r);
  });
  return g;
}

test("6. game totals add up every round, full and rounded", () => {
  const g = playGame([
    round(), // 100 / 62
    round({ playing: "zij", bid: 80, entered: { team: "zij", points: 85 } }), // 77 / 85
    round({ entered: { team: "wij", points: 81 } }), // nat: 0 / 162
  ]);
  eq(gameTotals(g), { wij: 177, zij: 309 });
  // rounded rows: 10+8+0 = 18, 6+9+16 = 31
  eq(gameTotals(g, true), { wij: 18, zij: 31 }, "the rounded sheet adds up its own rows");
});

test("7. any round can be corrected, and the game is never changed in place", () => {
  const g = playGame([round(), round(), round()]);
  const fixed = replaceRound(g, 0, round({ entered: { team: "wij", points: 120 } }));
  eq(gameTotals(fixed), { wij: 320, zij: 166 }, "120/42 + 100/62 + 100/62");
  eq(gameTotals(g), { wij: 300, zij: 186 }, "the original game is untouched");
  throws(() => replaceRound(g, 3, round()), "no round 4 yet");
  throws(() => addRound(g, round({ trump: "joker" })), "invalid rounds never enter a game");
  eq(g.rounds.length, 3);
});

test("8. won by the first team past 150 (rounded), level totals play on", () => {
  // Wij make 100 every round: 10 / 6 rounded. 15 rounds = 150, not enough.
  const fifteen = playGame(Array.from({ length: 15 }, () => round()));
  eq(gameTotals(fifteen, true), { wij: 150, zij: 90 });
  eq([isFinished(fifteen), winner(fifteen)], [false, null], "150 is not more than 150");
  const sixteen = addRound(fifteen, round());
  eq([isFinished(sixteen), winner(sixteen)], [true, "wij"], "151+ wins");
  eq(gameResult(sixteen), { winner: "wij", round: 15, totals: { wij: 160, zij: 96 } });
  const more = addRound({ ...sixteen, keepPlaying: true }, round({ playing: "zij", pit: "zij", entered: null }));
  eq([more.rounds.length, winner(more), more.keepPlaying], [17, "wij", true], "keep playing: the winner stays");

  // Both past 150 in the same round, level: nobody has won yet.
  const even = round({ bid: 80, entered: { team: "wij", points: 81 } }); // 81 / 81 -> 8 / 8
  const level = playGame(Array.from({ length: 19 }, () => even));
  eq([gameTotals(level, true), winner(level)], [{ wij: 152, zij: 152 }, null], "152 - 152: play on");
  const decided = addRound(level, round());
  eq(gameResult(decided), { winner: "wij", round: 19, totals: { wij: 162, zij: 158 } });

  // An edit can take the win away again; "keep playing" goes with it.
  const unwon = replaceRound({ ...sixteen, keepPlaying: true }, 15, round({ entered: { team: "wij", points: 90 } })); // nat
  eq([winner(unwon), unwon.keepPlaying], [null, false]);
});

test("9. dealer rotates one seat per round, only with player names", () => {
  const anon = newGame({ id: "a", name: "A", createdAt: "x" });
  eq(dealerIndex(anon, 0), null);
  const named = newGame({ id: "b", name: "B", createdAt: "x", players: ["Ann", "Bas", "Cor", "Dirk"], firstDealer: 2 });
  eq([0, 1, 2, 3, 4].map((i) => dealerIndex(named, i)), [2, 3, 0, 1, 2]);
  eq(named.teams, { wij: "Wij", zij: "Zij" }, "team names default to Wij / Zij");
});

// ---- the app flow ----

const GAME = { id: "g", name: "16-12-2026 20:15", createdAt: "2026-12-16T19:15:00Z" };

// The flow tests check totals in full points; the sheet starts rounded.
function onSheet() {
  const eng = createEngine();
  eng.openNewGame();
  eng.startGame(GAME);
  eng.toggleRounded();
  return eng;
}

// Starts a round through the panel.
function startRound(eng, playing = "wij", trump = "hearts", bid = 100) {
  eng.openStartPanel();
  eng.panelSetPlaying(playing);
  eng.panelSetTrump(trump);
  eng.panelSetBid(bid);
  eng.confirmStartPanel();
}

function typeDigits(eng, digits) {
  String(digits).split("").forEach((d) => eng.pressDigit(Number(d)));
}

test("10. screens: overview -> new game -> sheet <-> score", () => {
  const eng = createEngine();
  eq(eng.getState().screen, "OVERVIEW");
  eng.startGame(GAME);
  eq(eng.getState().screen, "OVERVIEW", "can't skip the new-game screen");
  eng.openNewGame();
  eng.startGame(GAME);
  eq([eng.getState().screen, eng.getState().game.name], ["SHEET", GAME.name]);
  eng.openScore();
  eq(eng.getState().screen, "SHEET", "no score entry before the round is started");
  startRound(eng);
  eng.openScore();
  eq(eng.getState().screen, "ROUND_INPUT");
  eng.back();
  eq(eng.getState().screen, "ROUND_INPUT", "back is the Cancel button's job here");
  eng.cancelScore();
  eq([eng.getState().screen, eng.getState().game.rounds.length], ["SHEET", 0], "Cancel saves nothing");
  eq(eng.getState().game.current.bid, 100, "...and the round stays open");
  eng.back();
  let st = eng.getState();
  eq([st.screen, st.confirmLeave], ["SHEET", true], "‹ asks first");
  eng.cancelLeave();
  eq([eng.getState().screen, eng.getState().confirmLeave], ["SHEET", false], "Cancel stays");
  eng.back();
  eng.leaveGame();
  eq(eng.getState().screen, "OVERVIEW");
});

test("11. start of round: playing team, trumps and bid are all required", () => {
  const eng = onSheet();
  eng.openStartPanel();
  eng.panelSetPlaying("zij");
  eng.panelSetTrump("spades");
  eng.confirmStartPanel();
  eq([eng.getState().panel !== null, eng.getState().game.current], [true, null], "no bid yet: the panel stays open");
  eng.panelSetBid(120);
  eng.confirmStartPanel();
  eq(eng.getState().panel, null);
  eq(eng.getState().game.current, { playing: "zij", trump: "spades", bid: 120, roem: { wij: [], zij: [] } });

  // Reopen to correct: Sans can't carry a 140 bid.
  eng.openStartPanel();
  eq(eng.getState().panel, { playing: "zij", trump: "spades", bid: 120 }, "prefilled with the round");
  eng.panelSetBid(140);
  eng.panelSetTrump("sans");
  eq(eng.getState().panel.bid, null, "140 dropped when switching to Sans");
  eng.panelSetBid(150);
  eq(eng.getState().panel.bid, null, "150 can't be picked in Sans");
  eng.panelSetBid(130);
  eng.closeStartPanel();
  eq(eng.getState().game.current.trump, "spades", "closing the panel changes nothing");
});

test("12. klopjes during the round, kept through the score screen", () => {
  const eng = onSheet();
  eng.addKlopje("wij", 20);
  eq(eng.getState().game.current, null, "no klopjes before the round starts");
  startRound(eng, "wij", "hearts", 100);
  eng.addKlopje("wij", 20);
  eng.addKlopje("zij", 20);
  eng.addKlopje("zij", 50);
  eng.addKlopje("zij", 20);
  eng.removeKlopje("zij");
  eq(eng.getState().game.current.roem, { wij: [20], zij: [20, 50] }, "Zij knocked 70 as 20 + 50");
  eng.openScore();
  eng.addKlopje("wij", 50);
  typeDigits(eng, "90");
  const s = eng.getState();
  eq([s.preview.wij, s.preview.zij, s.preview.natAuto], [0, 302, true], "90 < 100: nat, Zij get 162 + all klopjes (70 + 70)");
  eng.cancelScore();
  eq(eng.getState().game.current.roem, { wij: [20, 50], zij: [20, 50] }, "klopjes survive Cancel");
});

test("13. score screen: pad capped at the total, boxes, live preview, save", () => {
  const eng = onSheet();
  startRound(eng, "zij", "spades", 100);
  eng.openScore();
  eng.saveRound();
  eq(eng.getState().screen, "ROUND_INPUT", "nothing to save without points");
  eq(eng.getState().draft.entryTeam, "wij", "the pad types the team that didn't bid (the smaller stack)");
  typeDigits(eng, "17");
  eng.pressDigit(0);
  eq(eng.getState().draft.digits, "17", "170 > 162 is refused");
  eng.backspace();
  eng.backspace();
  eng.pressDigit(0);
  typeDigits(eng, "62");
  eq(eng.getState().draft.digits, "62", "no leading zero");
  let s = eng.getState();
  eq([s.preview.wij, s.preview.zij, s.preview.nat], [62, 100, false], "Zij exactly 100: made");
  eng.setEntryTeam("zij");
  s = eng.getState();
  eq([s.draft.entryTeam, s.draft.digits], ["zij", "100"], "switching boxes keeps both numbers");
  eng.backspace();
  eng.backspace();
  eng.backspace();
  typeDigits(eng, "120");
  s = eng.getState();
  eq([s.preview.wij, s.preview.zij, s.preview.nat], [42, 120, false]);

  eng.saveRound();
  s = eng.getState();
  eq([s.screen, s.game.rounds.length, s.game.current], ["SHEET", 1, null]);
  eq(s.totals, { wij: 42, zij: 120 });
});

test("14. nat, pit and correcting the start from the score screen", () => {
  const eng = onSheet();
  startRound(eng, "wij", "hearts", 100);
  eng.addKlopje("zij", 20);
  eng.openScore();
  typeDigits(eng, "32"); // Zij 32, so Wij 130
  eng.toggleNat();
  let s = eng.getState();
  eq([s.preview.wij, s.preview.zij, s.preview.natAuto], [0, 182, false], "manual nat");
  eng.toggleNat();

  eng.togglePit("wij");
  s = eng.getState();
  eq(s.game.current.roem.zij, [], "the pitted team's klopjes go (they took no tricks)");
  eq([s.preview.wij, s.preview.zij], [262, 0], "162 + 100");
  eng.addKlopje("zij", 50);
  eq(eng.getState().game.current.roem.zij, [], "no klopjes for a team without tricks");
  typeDigits(eng, "5");
  eq(eng.getState().draft.digits, "32", "the pad is off during pit");
  eng.toggleNat();
  eq([eng.getState().draft.nat, eng.getState().draft.pit], [true, null], "nat cancels the playing team's pit");
  eng.toggleNat();

  // Wrong trumps entered at the start: fix it from here.
  eng.openStartPanel();
  eng.panelSetTrump("sans");
  eng.panelSetBid(80);
  eng.confirmStartPanel();
  s = eng.getState();
  eq([s.screen, s.game.current.trump, s.draft.digits], ["ROUND_INPUT", "sans", "32"], "typed 32 still fits Sans");
  eq([s.preview.wij, s.preview.zij], [98, 32], "130 - 32");

  eng.togglePit("zij");
  eng.saveRound();
  eq(eng.getState().totals, { wij: 0, zij: 230 }, "defenders' pit in Sans: 130 + 100");
});

test("15. correcting an earlier round: score screen filled in, Save replaces it", () => {
  const eng = onSheet();
  startRound(eng); // wij 100 hearts
  eng.addKlopje("zij", 20);
  eng.openScore();
  typeDigits(eng, "42"); // Zij 42, so Wij 120
  eng.saveRound();
  startRound(eng, "zij", "spades", 80);
  eng.addKlopje("wij", 50); // round 2 is being played

  eng.openEdit(5);
  eq(eng.getState().screen, "SHEET", "no round 6");
  eng.openEdit(0);
  let s = eng.getState();
  eq([s.screen, s.editIndex, s.draft.digits, s.draft.entryTeam], ["ROUND_INPUT", 0, "42", "zij"], "the box typed in then");
  eq([s.active.bid, s.active.roem.zij, s.preview.wij, s.preview.zij], [100, [20], 120, 62]);

  // Fix: Wij had 90 (Zij 72), so nat; and the bid was 110. Typing replaces the 42.
  typeDigits(eng, "72");
  eq(eng.getState().draft.digits, "72");
  eng.openStartPanel();
  eng.panelSetBid(110);
  eng.confirmStartPanel();
  eng.addKlopje("zij", 50);
  s = eng.getState();
  eq([s.active.bid, s.preview.nat, s.preview.zij], [110, true, 232], "162 + 20 + 50");
  eq(s.game.current, { playing: "zij", trump: "spades", bid: 80, roem: { wij: [50], zij: [] } }, "the open round is untouched");
  eng.saveRound();
  s = eng.getState();
  eq([s.screen, s.editIndex, s.game.rounds.length], ["SHEET", null, 1]);
  eq(s.totals, { wij: 0, zij: 232 });
  eq(s.game.current.bid, 80, "the open round carries on");

  // Cancel throws a correction away.
  eng.openEdit(0);
  eng.togglePit("wij");
  eng.addKlopje("wij", 20);
  eng.cancelScore();
  s = eng.getState();
  eq([s.totals, s.game.rounds[0].roem.zij, s.editIndex], [{ wij: 0, zij: 232 }, [20, 50], null]);
});

test("16. 151 wins: result on the sheet, keep playing, rounded/full sheet", () => {
  const eng = createEngine();
  eng.openNewGame();
  eng.startGame(GAME);
  eq(eng.getState().rounded, true, "the sheet starts in tens");
  // Wij pit every round: 26 rounded. Six rounds = 156.
  for (let i = 0; i < 6; i++) {
    startRound(eng, "wij", "hearts", 160);
    eng.openScore();
    eng.togglePit("wij");
    eng.saveRound();
  }
  let s = eng.getState();
  eq([s.totals, s.showResult, s.result.winner], [{ wij: 156, zij: 0 }, true, "wij"]);
  eng.openStartPanel();
  eq(eng.getState().panel, null, "no new round after the winner");
  eng.toggleRounded();
  eq(eng.getState().totals, { wij: 1572, zij: 0 });
  eng.toggleRounded();

  eng.keepPlaying();
  s = eng.getState();
  eq([s.showResult, s.game.keepPlaying, s.result.winner], [false, true, "wij"]);
  startRound(eng, "zij");
  eq(eng.getState().game.current.playing, "zij", "playing on");
});

test("17. Nat button: Save works without card points", () => {
  const eng = onSheet();
  startRound(eng, "zij", "spades", 120);
  eng.addKlopje("zij", 20);
  eng.addKlopje("wij", 50);
  eng.openScore();
  eq(eng.getState().preview, null, "nothing to save yet");
  eng.toggleNat();
  let s = eng.getState();
  eq([s.preview.wij, s.preview.zij, s.preview.nat, s.preview.cards], [232, 0, true, null], "162 + 50 + 20 to Wij");
  eng.saveRound();
  s = eng.getState();
  eq([s.screen, s.totals, s.game.rounds[0].entered], ["SHEET", { wij: 232, zij: 0 }, null]);
  // Correcting it later: still nat, no points in the boxes.
  eng.openEdit(0);
  s = eng.getState();
  eq([s.draft.nat, s.draft.digits, s.draft.entryTeam, s.preview.wij], [true, "", "wij", 232]);
  eng.toggleNat();
  eq(eng.getState().preview, null, "without Nat the points are needed again");
  throws(() => scoreRound(round({ entered: null, nat: false })), "no points and no nat");
});

test("18. games list: new games saved, close, continue, delete after asking", () => {
  const eng = onSheet(); // game "g"
  startRound(eng);
  eng.addKlopje("wij", 20);
  let s = eng.getState();
  eq([s.games.length, s.openId, s.games[0].current.roem.wij], [1, "g", [20]], "the open game is in the list, klopjes too");
  eng.leaveGame();
  s = eng.getState();
  eq([s.screen, s.openId, s.games[0].current.bid], ["OVERVIEW", null, 100], "closed with its open round");
  eng.openNewGame();
  eng.startGame({ id: "h", name: "Second", createdAt: "2026-12-17T10:00:00Z", teams: { wij: "Ons" } });
  s = eng.getState();
  eq([s.game.teams, s.dealer], [{ wij: "Ons", zij: "Zij" }, null]);
  eng.leaveGame();
  eq(eng.getState().games.map((g) => g.id), ["h", "g"], "newest first");

  eng.openGame("g");
  s = eng.getState();
  eq([s.screen, s.game.id, s.game.current.roem.wij], ["SHEET", "g", [20]], "continue where it was");
  eng.leaveGame();

  eng.askDelete("nope");
  eq(eng.getState().confirmDelete, null);
  eng.askDelete("g");
  eq(eng.getState().confirmDelete, "g");
  eng.openGame("h");
  eq(eng.getState().screen, "OVERVIEW", "the question has to be answered first");
  eng.cancelDelete();
  eq(eng.getState().games.length, 2, "Cancel keeps it");
  eng.askDelete("g");
  eng.confirmDelete();
  eq(eng.getState().games.map((g) => g.id), ["h"]);

  // Reopening the app: the game that was open comes straight back.
  const saved = eng.getState().games;
  const again = createEngine({ games: saved, openId: "h", rounded: false });
  eq([again.getState().screen, again.getState().game.name, again.getState().rounded], ["SHEET", "Second", false]);
  eq(createEngine({ games: saved, openId: "gone" }).getState().screen, "OVERVIEW");
});

test("19. players: seating order, teams, dealer rotation", () => {
  const players = ["Ann", "Bas", "Cor", "Dirk"]; // clockwise: Wij, Zij, Wij, Zij
  const eng = createEngine();
  eng.openNewGame();
  eng.startGame({ ...GAME, players, firstDealer: 3 });
  let s = eng.getState();
  eq([teamPlayers(s.game, "wij"), teamPlayers(s.game, "zij")], [["Ann", "Cor"], ["Bas", "Dirk"]]);
  eq(s.dealer, "Dirk", "first dealer");
  startRound(eng);
  eq(eng.getState().dealer, "Dirk", "still Dirk while the round is played");
  eng.openScore();
  eng.toggleNat();
  eng.saveRound();
  eq(eng.getState().dealer, "Ann", "then clockwise");
  throws(() => newGame({ ...GAME, players: ["Ann", "Bas", ""] }), "all 4 or none");
  throws(() => newGame({ ...GAME, players, firstDealer: 4 }), "dealer is a seat 0..3");
});

test("20. storage: round trip, and broken data never breaks the app", () => {
  const mem = {};
  globalThis.localStorage = {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => {
      mem[k] = String(v);
    },
  };
  eq([storage.loadGames(), storage.loadSettings()], [[], { rounded: true, openId: null, light: false }], "nothing saved yet");
  const g = newGame(GAME);
  storage.saveGames([g]);
  storage.saveSettings({ rounded: false, openId: "g", light: true });
  eq([storage.loadGames(), storage.loadSettings()], [[g], { rounded: false, openId: "g", light: true }]);
  mem["bbakkie.jasboek.games.v1"] = "{not json";
  eq(storage.loadGames(), []);
  mem["bbakkie.jasboek.games.v1"] = JSON.stringify([g, { id: 5 }, null]);
  eq(storage.loadGames(), [g], "bad entries are skipped");
  globalThis.localStorage.setItem = () => {
    throw new Error("QuotaExceededError");
  };
  storage.saveGames([g]); // must not throw
  delete globalThis.localStorage;
});

test("21. settings: panel from overview and sheet, rounded/full, light mode", () => {
  const eng = createEngine({ light: true, rounded: false });
  let s = eng.getState();
  eq([s.light, s.rounded, s.settingsOpen], [true, false, false], "from storage");
  eng.openSettings();
  eng.setLight(false);
  eng.setRounded(true);
  s = eng.getState();
  eq([s.settingsOpen, s.light, s.rounded], [true, false, true]);
  eng.closeSettings();
  eq(eng.getState().settingsOpen, false);
  eng.openNewGame();
  eng.openSettings();
  eq(eng.getState().settingsOpen, false, "not on the new-game form");
  eng.startGame(GAME);
  startRound(eng);
  eng.openStartPanel();
  eng.openSettings();
  eq(eng.getState().settingsOpen, false, "not over the start panel");
  eng.closeStartPanel();
  eng.openSettings();
  eq(eng.getState().settingsOpen, true, "on the sheet");
});

console.log("");
console.log(`${passed} passed, ${failed} failed, ${assertionCount} assertions`);

if (process.argv.includes("--table")) {
  console.log("");
  console.log("| Round | Wij | Zij | Nat |");
  console.log("|---|---:|---:|:---:|");
  EXAMPLES.forEach(([desc, r]) => {
    const s = scoreRound(r);
    console.log(`| ${desc} | ${s.wij} | ${s.zij} | ${s.nat ? "nat" : ""} |`);
  });
}

if (failed > 0) process.exitCode = 1;
