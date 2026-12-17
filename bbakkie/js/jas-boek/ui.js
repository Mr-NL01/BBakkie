import { BID_OPTIONS, ROUNDS_PER_CYCLE, TEAMS } from "./config.js";
import {
  scoreRound,
  roundScore,
  roundTotal,
  otherTeam,
  bidPossible,
  gameTotals,
  gameResult,
  teamPlayers,
} from "./engine.js";

// All DOM reads/writes for Jas-boek. No rules — only rendering a given
// engine snapshot and exposing element references for main.js. The engine
// helpers used here (scoreRound, roundTotal, bidPossible) are pure lookups.

let els = null;
let renderedRowCount = null; // to scroll the sheet down when a row is added

// U+FE0E keeps iOS from drawing the suits as colour emoji.
const TRUMP_LABEL = {
  clubs: "♣︎",
  hearts: "♥︎",
  spades: "♠︎",
  diamonds: "♦︎",
  sans: "Sans",
};
const RED_TRUMPS = ["hearts", "diamonds"];

function sum(values) {
  return values.reduce((a, b) => a + b, 0);
}

export function init() {
  const teamEls = (team) => {
    const root = document.querySelector(`.ri-team[data-team="${team}"]`);
    return {
      root,
      name: root.querySelector(".ri-team-name"),
      score: root.querySelector(".ri-score"),
      points: root.querySelector(".ri-points"),
      klopButtons: Array.from(root.querySelectorAll("[data-roem]")),
      klopUndo: root.querySelector("[data-roem-undo]"),
      nat: root.querySelector('[data-flag="nat"]'),
      pit: root.querySelector('[data-flag="pit"]'),
    };
  };

  els = {
    screens: {
      OVERVIEW: document.getElementById("screen-overview"),
      NEW_GAME: document.getElementById("screen-new-game"),
      SHEET: document.getElementById("screen-sheet"),
      ROUND_INPUT: document.getElementById("screen-round"),
    },
    backButtons: Array.from(document.querySelectorAll('[data-action="back"]')),
    overview: {
      list: document.getElementById("overview-list"),
      empty: document.getElementById("overview-empty"),
      newButton: document.getElementById("overview-new"),
    },
    confirm: {
      overlay: document.getElementById("confirm-delete"),
      text: document.getElementById("confirm-delete-text"),
      cancelButton: document.getElementById("confirm-delete-cancel"),
      okButton: document.getElementById("confirm-delete-ok"),
    },
    settings: {
      overlay: document.getElementById("settings-panel"),
      rounded: Array.from(document.querySelectorAll("#set-rounded [data-rounded]")),
      look: Array.from(document.querySelectorAll("#set-look [data-light]")),
      doneButton: document.getElementById("settings-done"),
    },
    gearButtons: Array.from(document.querySelectorAll('[data-action="settings"]')),
    themeMeta: Array.from(document.querySelectorAll('meta[name="theme-color"]')),
    leave: {
      overlay: document.getElementById("confirm-leave"),
      cancelButton: document.getElementById("confirm-leave-cancel"),
      okButton: document.getElementById("confirm-leave-ok"),
    },
    newGame: {
      form: document.getElementById("new-game-form"),
      name: document.getElementById("ng-name"),
      teamWij: document.getElementById("ng-team-wij"),
      teamZij: document.getElementById("ng-team-zij"),
      seats: Array.from(document.querySelectorAll("#new-game-form [data-seat]")).sort(
        (a, b) => Number(a.dataset.seat) - Number(b.dataset.seat),
      ),
      hint: document.getElementById("ng-hint"),
      dealerBlock: document.getElementById("ng-dealer-block"),
      dealer: document.getElementById("ng-dealer"),
      startButton: document.getElementById("new-game-start"),
    },
    sheet: {
      title: document.getElementById("sheet-title"),
      teamWij: document.getElementById("sheet-team-wij"),
      teamZij: document.getElementById("sheet-team-zij"),
      playersWij: document.getElementById("sheet-players-wij"),
      playersZij: document.getElementById("sheet-players-zij"),
      rows: document.getElementById("sheet-rows"),
      totalWij: document.getElementById("sheet-total-wij"),
      totalZij: document.getElementById("sheet-total-zij"),
      klopjes: document.getElementById("sheet-klopjes"),
      mainButton: document.getElementById("sheet-main"),
      result: document.getElementById("sheet-result"),
      resultTitle: document.getElementById("result-title"),
      resultScore: document.getElementById("result-score"),
      keepButton: document.getElementById("result-keep"),
      doneButton: document.getElementById("result-done"),
    },
    round: {
      title: document.getElementById("round-title"),
      cancelButton: document.getElementById("round-cancel"),
      summary: document.getElementById("round-summary"),
      question: document.getElementById("round-question"),
      teams: { wij: teamEls("wij"), zij: teamEls("zij") },
      pad: document.getElementById("ri-pad"),
      saveButton: document.getElementById("round-save"),
    },
    panel: {
      overlay: document.getElementById("start-panel"),
      title: document.getElementById("panel-title"),
      cancelButton: document.getElementById("panel-cancel"),
      playing: Array.from(document.querySelectorAll("#panel-playing [data-team]")),
      trumps: Array.from(document.querySelectorAll("#panel-trumps [data-trump]")),
      bids: document.getElementById("panel-bids"),
      confirmButton: document.getElementById("panel-confirm"),
    },
  };

  for (let seat = 0; seat < 4; seat++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.dealer = String(seat);
    els.newGame.dealer.appendChild(btn);
  }

  BID_OPTIONS.forEach((bid) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.bid = String(bid);
    btn.textContent = String(bid);
    els.panel.bids.appendChild(btn);
  });

  return els;
}

// ---- motion ----
// Short and subtle; everything is skipped with iOS "Reduce Motion" (the CSS
// does the same for its transitions and animations).

function reduceMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const EASE_IN = "cubic-bezier(0.2, 0.9, 0.3, 1)"; // fast start, soft landing
const EASE_OUT = "cubic-bezier(0.4, 0, 0.7, 1)";

// Screen changes that slide. "in": the new screen slides over the old one;
// "out": the old screen slides away and uncovers the new one.
const SLIDES = {
  "SHEET>ROUND_INPUT": { mode: "in", transform: "translateY(100%)" }, // score screen up
  "ROUND_INPUT>SHEET": { mode: "out", transform: "translateY(100%)" }, // and back down
  "OVERVIEW>SHEET": { mode: "in", transform: "translateX(100%)" }, // open a game
  "NEW_GAME>SHEET": { mode: "in", transform: "translateX(100%)" },
  "OVERVIEW>NEW_GAME": { mode: "in", transform: "translateX(100%)" },
  "SHEET>OVERVIEW": { mode: "out", transform: "translateX(100%)" }, // leave
  "NEW_GAME>OVERVIEW": { mode: "out", transform: "translateX(100%)" },
};

let shownScreen = null;
let screenSlide = null; // { anim, done } while a slide runs

function showScreen(name) {
  if (name === shownScreen) return;
  const prev = shownScreen;
  shownScreen = name;
  if (screenSlide) {
    screenSlide.anim.cancel();
    screenSlide.done();
  }
  Object.entries(els.screens).forEach(([key, el]) => {
    el.classList.toggle("active", key === name);
  });

  const slide = prev && !reduceMotion() ? SLIDES[`${prev}>${name}`] : null;
  if (!slide || !els.screens[prev].animate) return;
  const prevEl = els.screens[prev];
  const moving = slide.mode === "in" ? els.screens[name] : prevEl;
  prevEl.classList.add("leaving"); // stays visible underneath / while sliding out
  moving.classList.add("moving"); // on top
  const frames = [{ transform: "none" }, { transform: slide.transform }];
  const anim = moving.animate(slide.mode === "in" ? frames.reverse() : frames, {
    duration: slide.mode === "in" ? 340 : 280,
    easing: slide.mode === "in" ? EASE_IN : EASE_OUT,
  });
  const done = () => {
    prevEl.classList.remove("leaving");
    moving.classList.remove("moving");
    if (screenSlide && screenSlide.anim === anim) screenSlide = null;
  };
  screenSlide = { anim, done };
  anim.onfinish = done;
}

// Restart a one-shot CSS animation class on an element.
function replay(el, cls) {
  el.classList.remove("bump", "shake", "pop");
  void el.offsetWidth; // reflow, so the animation starts again
  el.classList.add(cls);
}

// Totals roll from the shown number to the new one.
function countTo(el, to, delay = 0) {
  if (el._target === to) return;
  el._target = to;
  const token = (el._count = (el._count || 0) + 1);
  const from = Number(el.textContent) || 0;
  if (from === to || reduceMotion() || delay < 0) {
    el.textContent = String(to);
    return;
  }
  const start = performance.now() + delay;
  const duration = 650;
  const step = (now) => {
    if (token !== el._count) return;
    const p = Math.min(1, Math.max(0, (now - start) / duration));
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = String(Math.round(from + (to - from) * eased));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// What the previous render showed, to animate only real changes.
let lastScreen = null;
let totalsKey = null; // game id + rounded setting the totals belong to
let klopSeen = { key: null, wij: 0, zij: 0 }; // klopjes of the current round
let editWatch = null; // { gameId, index, json } while an old round is corrected
let flashIndex = null; // row to light up once (a corrected round)

// "100♥" — the small note of what was played.
function noteText(bid, trump) {
  return `${bid}${trump === "sans" ? " S" : TRUMP_LABEL[trump]}`;
}

function noteEl(bid, trump) {
  const note = document.createElement("span");
  note.className = "sheet-note";
  if (RED_TRUMPS.includes(trump)) note.classList.add("red");
  note.textContent = noteText(bid, trump);
  return note;
}

// ---- SETTINGS + light mode ----

function renderSettings(state) {
  const st = els.settings;
  st.overlay.classList.toggle("active", state.settingsOpen);
  st.rounded.forEach((b) => b.classList.toggle("on", (b.dataset.rounded === "1") === state.rounded));
  st.look.forEach((b) => b.classList.toggle("on", (b.dataset.light === "1") === state.light));
  const root = document.documentElement;
  if (root.classList.contains("light") !== state.light) {
    // Colours crossfade instead of flipping (CSS: html.theme-fade).
    if (!reduceMotion()) {
      root.classList.add("theme-fade");
      clearTimeout(renderSettings.fadeTimer);
      renderSettings.fadeTimer = setTimeout(() => root.classList.remove("theme-fade"), 450);
    }
    root.classList.toggle("light", state.light);
    // iOS status bar / browser chrome colour follows the page.
    els.themeMeta.forEach((m) => m.setAttribute("content", state.light ? "#ffffff" : "#111318"));
  }
}

// ---- OVERVIEW ----

function renderOverview(state) {
  const { games, rounded } = state;
  const o = els.overview;
  o.list.innerHTML = "";
  o.empty.classList.toggle("hidden", games.length > 0);
  games.forEach((g) => {
    const totals = gameTotals(g, rounded);
    const result = gameResult(g);
    const card = document.createElement("div");
    card.className = "game-card";
    if (result) card.classList.add("won");

    const open = document.createElement("button");
    open.type = "button";
    open.className = "game-open";
    open.dataset.open = g.id;
    const line1 = document.createElement("span");
    line1.className = "game-line";
    const name = document.createElement("span");
    name.className = "game-name";
    name.textContent = g.name;
    const status = document.createElement("span");
    status.className = "game-status";
    // The round being played, or the next one to start.
    status.textContent = result ? `🏆 ${g.teams[result.winner]} won` : g.rounds.length === 0 && !g.current ? "Not started" : `Round ${g.rounds.length + 1}`;
    line1.append(name, status);
    const score = document.createElement("span");
    score.className = "game-score";
    score.textContent = `${g.teams.wij} ${totals.wij} – ${totals.zij} ${g.teams.zij}`;
    open.append(line1, score);

    const del = document.createElement("button");
    del.type = "button";
    del.className = "game-delete";
    del.dataset.delete = g.id;
    del.setAttribute("aria-label", `Delete ${g.name}`);
    del.textContent = "🗑";

    card.append(open, del);
    o.list.appendChild(card);
  });
}

function renderConfirm(state) {
  const c = els.confirm;
  const g = state.confirmDelete ? state.games.find((x) => x.id === state.confirmDelete) : null;
  c.overlay.classList.toggle("active", Boolean(g));
  if (g) c.text.textContent = `Delete game "${g.name}"?`;
}

// ---- NEW GAME (a plain form: main.js reads it and starts the game) ----

export function resetNewGame(defaultName) {
  const n = els.newGame;
  n.form.reset();
  n.name.placeholder = defaultName;
}

export function readNewGame() {
  const n = els.newGame;
  return {
    name: n.name.value.trim(),
    teams: { wij: n.teamWij.value.trim(), zij: n.teamZij.value.trim() },
    seats: n.seats.map((input) => input.value.trim()),
  };
}

// form = { seats, dealer, filled } from main.js.
export function renderNewGame({ seats, dealer, filled }) {
  const n = els.newGame;
  const partly = filled > 0 && filled < 4;
  n.hint.textContent = partly
    ? "Fill in all 4 players, or none"
    : filled === 4
      ? "Players 1, 2, 3, 4 sit clockwise"
      : "Players are optional: with all 4, the app shows who deals";
  n.hint.classList.toggle("warn", partly);
  n.dealerBlock.classList.toggle("hidden", filled !== 4);
  n.dealer.querySelectorAll("[data-dealer]").forEach((btn) => {
    const seat = Number(btn.dataset.dealer);
    btn.textContent = seats[seat];
    btn.classList.toggle("on", seat === dealer);
  });
  n.startButton.disabled = partly;
}

// ---- SHEET ----

// What a team's cell says: the score, or "nat" / "pit" in place of a 0.
function cellText(round, s, team, rounded) {
  if (s[team] !== 0) return String(rounded ? roundScore(s[team]) : s[team]);
  if (s.pit === otherTeam(team)) return "pit";
  if (s.nat && round.playing === team) return "nat";
  return "0";
}

function renderSheet(state) {
  const { game, totals, rounded, result, showResult } = state;
  const n = game.rounds.length;
  const c = game.current;
  els.sheet.title.textContent = game.name;
  els.sheet.teamWij.textContent = game.teams.wij;
  els.sheet.teamZij.textContent = game.teams.zij;
  els.sheet.playersWij.textContent = game.players ? teamPlayers(game, "wij").join(" & ") : "";
  els.sheet.playersZij.textContent = game.players ? teamPlayers(game, "zij").join(" & ") : "";
  // Count up after a round is saved; a different game or the rounded/full
  // switch just shows the numbers.
  const key = `${game.id}|${rounded}`;
  const roll = totalsKey === key;
  totalsKey = key;
  const delay = lastScreen === "ROUND_INPUT" ? 220 : 0; // after the score screen slid away
  countTo(els.sheet.totalWij, totals.wij, roll ? delay : -1);
  countTo(els.sheet.totalZij, totals.zij, roll ? delay : -1);

  els.sheet.rows.innerHTML = "";
  game.rounds.forEach((round, i) => {
    const s = scoreRound(round);
    const row = document.createElement("div");
    row.className = "sheet-row";
    row.dataset.index = String(i); // tap to correct
    if (result && result.round === i) row.classList.add("winning");
    if (flashIndex === i) row.classList.add("flash");
    // A line once everyone has dealt (every 4 rounds), like on paper.
    if ((i + 1) % ROUNDS_PER_CYCLE === 0) row.classList.add("cycle-end");
    TEAMS.forEach((team) => {
      const cell = document.createElement("div");
      cell.className = "sheet-cell";
      if (round.playing === team) cell.appendChild(noteEl(round.bid, round.trump));
      const value = document.createElement("span");
      value.className = "sheet-value";
      value.textContent = cellText(round, s, team, rounded);
      if (value.textContent === "nat" || value.textContent === "pit") value.classList.add("flag");
      cell.appendChild(value);
      row.appendChild(cell);
    });
    els.sheet.rows.appendChild(row);
  });

  // The round being played: highlighted, tap to correct the start; each
  // team's klopjes so far, tap to take the last one back.
  flashIndex = null;

  // A klopje just added: its chip bounces once.
  const roundKey = c ? `${game.id}|${n}` : null;
  if (klopSeen.key !== roundKey) klopSeen = { key: roundKey, wij: 0, zij: 0 };

  if (c) {
    const row = document.createElement("div");
    row.className = "sheet-row current";
    row.dataset.action = "edit-start";
    TEAMS.forEach((team) => {
      const cell = document.createElement("div");
      cell.className = "sheet-cell";
      if (c.playing === team) cell.appendChild(noteEl(c.bid, c.trump));
      const klop = sum(c.roem[team]);
      if (klop > 0) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "klop-chip";
        chip.dataset.klopUndo = team;
        chip.textContent = `+${klop} ↶`;
        if (klop > klopSeen[team]) chip.classList.add("pop");
        cell.appendChild(chip);
      }
      klopSeen[team] = klop;
      row.appendChild(cell);
    });
    els.sheet.rows.appendChild(row);
  }

  TEAMS.forEach((team) => {
    const el = team === "wij" ? els.sheet.totalWij : els.sheet.totalZij;
    el.classList.toggle("win", Boolean(result && result.winner === team));
  });

  els.sheet.klopjes.classList.toggle("hidden", !c);
  els.sheet.mainButton.textContent = c ? "Enter score" : `Start round ${n + 1}`;
  if (!c && state.dealer) {
    const sub = document.createElement("span");
    sub.className = "main-sub";
    sub.textContent = `${state.dealer} deals`;
    els.sheet.mainButton.appendChild(sub);
  }
  els.sheet.mainButton.classList.toggle("hidden", showResult);
  els.sheet.result.classList.toggle("hidden", !showResult);
  if (showResult) {
    // Rebuilt only when it changes, so the trophy bounces once.
    const title = `${game.teams[result.winner]} win!`;
    if (els.sheet.resultTitle.dataset.title !== title) {
      els.sheet.resultTitle.dataset.title = title;
      els.sheet.resultTitle.innerHTML = "";
      const trophy = document.createElement("span");
      trophy.className = "trophy";
      trophy.textContent = "🏆";
      els.sheet.resultTitle.append(trophy, ` ${title}`);
    }
    els.sheet.resultScore.textContent = `${result.totals.wij} – ${result.totals.zij}`;
  }


  const rowCount = n + (c ? 1 : 0);
  if (rowCount !== renderedRowCount) {
    renderedRowCount = rowCount;
    els.sheet.rows.scrollTop = els.sheet.rows.scrollHeight;
  }
}

// "Round 5", or "Change round 2" while correcting an earlier one.
function roundTitle({ game, editIndex }) {
  if (editIndex !== null) return `Change round ${editIndex + 1}`;
  return `Round ${game.rounds.length + 1}`;
}

// Start panel title: with player names, who deals this round.
function panelTitle(state) {
  const title = roundTitle(state);
  return state.dealer && state.editIndex === null ? `${title} · ${state.dealer} deals` : title;
}

// ---- START ROUND panel ----

function renderPanel(state) {
  const p = state.panel;
  const pe = els.panel;
  pe.overlay.classList.toggle("active", Boolean(p));
  if (!p) return;
  const { game } = state;
  pe.title.textContent = panelTitle(state);
  pe.playing.forEach((btn) => {
    btn.textContent = game.teams[btn.dataset.team];
    btn.classList.toggle("on", p.playing === btn.dataset.team);
  });
  pe.trumps.forEach((btn) => btn.classList.toggle("on", p.trump === btn.dataset.trump));
  pe.bids.querySelectorAll("[data-bid]").forEach((btn) => {
    const bid = Number(btn.dataset.bid);
    btn.classList.toggle("on", p.bid === bid);
    btn.disabled = Boolean(p.trump) && !bidPossible(bid, p.trump);
  });
  pe.confirmButton.disabled = !p.playing || !p.trump || p.bid === null;
  pe.confirmButton.textContent = state.active ? "Done" : "Start round";
}

// ---- ENTER SCORE ----

function renderRound(state) {
  const { game, draft: d, preview } = state;
  const c = state.active;
  const r = els.round;
  const total = roundTotal(c.trump);
  const name = (team) => game.teams[team];

  r.title.textContent = roundTitle(state);
  // Only animate changes made on this screen, not what it opens with.
  const live = lastScreen === "ROUND_INPUT";
  r.summary.innerHTML = "";
  const what = document.createElement("span");
  what.textContent = `${name(c.playing)} play `;
  what.appendChild(noteEl(c.bid, c.trump)).classList.add("summary-note");
  const change = document.createElement("span");
  change.className = "summary-change";
  change.textContent = "change";
  r.summary.append(what, change);

  r.question.textContent = questionText(state);
  r.question.classList.toggle("warn", Boolean(preview && preview.nat));

  TEAMS.forEach((team) => {
    const t = r.teams[team];
    t.name.textContent = name(team);
    t.root.classList.toggle("playing", c.playing === team);

    // Card points: typed for one team, the rest of the total for the other.
    let points = "";
    if (d.pit) points = String(d.pit === team ? total : 0);
    else if (d.digits !== "") points = String(d.entryTeam === team ? Number(d.digits) : total - Number(d.digits));
    if (live && points !== t.points.textContent && points !== "") replay(t.points, "bump");
    t.points.textContent = points;
    t.points.classList.toggle("active", !d.pit && d.entryTeam === team);
    t.points.disabled = Boolean(d.pit);

    const klop = sum(c.roem[team]);
    const noTricks = Boolean(d.pit) && d.pit !== team;
    t.klopButtons.forEach((btn) => {
      btn.disabled = noTricks;
    });
    t.klopUndo.textContent = klop > 0 ? `${klop} ↶` : "";
    t.klopUndo.classList.toggle("hidden", klop === 0);

    t.nat.disabled = c.playing !== team;
    t.nat.classList.toggle("on", d.nat && c.playing === team);
    t.pit.classList.toggle("on", d.pit === team);

    let score = "";
    if (preview) score = preview.nat && c.playing === team ? "nat" : String(preview[team]);
    if (live && score !== t.score.textContent && score !== "") {
      replay(t.score, score === "nat" ? "shake" : "bump");
    }
    t.score.textContent = score;
    t.score.classList.toggle("flag", score === "nat");
  });

  r.pad.classList.toggle("disabled", Boolean(d.pit));

  // Save lights up (and pops) the moment it can be used.
  if (live && r.saveButton.disabled && preview) replay(r.saveButton, "pop");
  r.saveButton.disabled = !preview;
}

// One line: what to do next, or why the round scores as it does.
function questionText({ game, active: c, draft: d, preview }) {
  const name = (team) => game.teams[team];
  const play = c.playing;
  const def = otherTeam(play);
  if (!preview) return `How many card points did ${name(d.entryTeam)} get?`;
  if (d.pit === def) return `${name(def)} pit, so ${name(play)} nat`;
  if (d.pit) return `Pit: +100 for ${name(play)}`;
  if (preview.nat && !preview.natAuto) return `${name(play)} nat`;
  if (preview.nat) return `Nat: ${name(play)} bid ${c.bid}, got ${preview.cards[play]}`;
  return `${name(play)} made it: ${preview.cards[play]} on a bid of ${c.bid}`;
}

export function render(state) {
  // A corrected round lights up on the sheet after Save (not after Cancel).
  if (state.screen === "ROUND_INPUT" && state.editIndex !== null && !editWatch) {
    editWatch = {
      gameId: state.game.id,
      index: state.editIndex,
      json: JSON.stringify(state.game.rounds[state.editIndex]),
    };
  }
  if (state.screen === "SHEET" && editWatch) {
    const now = state.game && state.game.id === editWatch.gameId ? state.game.rounds[editWatch.index] : null;
    if (now && JSON.stringify(now) !== editWatch.json && !reduceMotion()) flashIndex = editWatch.index;
    editWatch = null;
  }
  if (state.screen !== "ROUND_INPUT" && state.screen !== "SHEET") editWatch = null;

  showScreen(state.screen);
  renderSettings(state);
  if (state.screen === "OVERVIEW") renderOverview(state);
  renderConfirm(state);
  els.leave.overlay.classList.toggle("active", state.screen === "SHEET" && state.confirmLeave);
  if (state.screen === "SHEET") renderSheet(state);
  if (state.screen === "ROUND_INPUT") renderRound(state);
  renderPanel(state);
  lastScreen = state.screen;
}
