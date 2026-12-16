import { BID_OPTIONS, ROUNDS_PER_CYCLE, TEAMS } from "./config.js";
import { scoreRound, roundScore, roundTotal, otherTeam, bidPossible } from "./engine.js";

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
      newButton: document.getElementById("overview-new"),
    },
    newGame: {
      startButton: document.getElementById("new-game-start"),
    },
    sheet: {
      title: document.getElementById("sheet-title"),
      display: document.getElementById("sheet-display"),
      teamWij: document.getElementById("sheet-team-wij"),
      teamZij: document.getElementById("sheet-team-zij"),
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
      undoBar: document.getElementById("undo-bar"),
      undoText: document.getElementById("undo-text"),
      undoButton: document.getElementById("undo-button"),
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

  BID_OPTIONS.forEach((bid) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.bid = String(bid);
    btn.textContent = String(bid);
    els.panel.bids.appendChild(btn);
  });

  return els;
}

function showScreen(name) {
  Object.entries(els.screens).forEach(([key, el]) => {
    el.classList.toggle("active", key === name);
  });
}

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
  // Says what a tap switches to.
  els.sheet.display.textContent = rounded ? "Full" : "Rounded";
  els.sheet.teamWij.textContent = game.teams.wij;
  els.sheet.teamZij.textContent = game.teams.zij;
  els.sheet.totalWij.textContent = String(totals.wij);
  els.sheet.totalZij.textContent = String(totals.zij);

  els.sheet.rows.innerHTML = "";
  game.rounds.forEach((round, i) => {
    const s = scoreRound(round);
    const row = document.createElement("div");
    row.className = "sheet-row";
    row.dataset.index = String(i); // tap to correct
    if (result && result.round === i) row.classList.add("winning");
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
        cell.appendChild(chip);
      }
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
  els.sheet.mainButton.classList.toggle("hidden", showResult);
  els.sheet.result.classList.toggle("hidden", !showResult);
  if (showResult) {
    els.sheet.resultTitle.textContent = `🏆 ${game.teams[result.winner]} win!`;
    els.sheet.resultScore.textContent = `${result.totals.wij} – ${result.totals.zij}`;
  }

  els.sheet.undoBar.classList.toggle("active", state.canUndo);
  els.sheet.undoText.textContent = `Round ${n} saved`;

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

// ---- START ROUND panel ----

function renderPanel(state) {
  const p = state.panel;
  const pe = els.panel;
  pe.overlay.classList.toggle("active", Boolean(p));
  if (!p) return;
  const { game } = state;
  pe.title.textContent = roundTitle(state);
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
    t.score.textContent = score;
    t.score.classList.toggle("flag", score === "nat");
  });

  r.pad.classList.toggle("disabled", Boolean(d.pit));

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
  showScreen(state.screen);
  if (state.screen === "SHEET") renderSheet(state);
  if (state.screen === "ROUND_INPUT") renderRound(state);
  renderPanel(state);
}
