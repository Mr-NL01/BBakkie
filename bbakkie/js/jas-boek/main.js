import { createEngine } from "./engine.js";
import * as storage from "./storage.js";
import * as ui from "./ui.js";

// Saved games and settings; a game that was open when the app closed opens
// again on its sheet.
const settings = storage.loadSettings();
const engine = createEngine({
  games: storage.loadGames(),
  openId: settings.openId,
  rounded: settings.rounded,
  light: settings.light,
});

// Last JSON written, so unchanged state isn't written again on every tap.
let savedGames = null;
let savedSettings = null;

// Saved after every change: a locked phone or closed app loses nothing.
function persist(state) {
  const games = JSON.stringify(state.games);
  if (games !== savedGames) savedGames = storage.saveGames(state.games);
  const next = { rounded: state.rounded, openId: state.openId, light: state.light };
  const json = JSON.stringify(next);
  if (json !== savedSettings) savedSettings = storage.saveSettings(next);
}

// NEW GAME form: who deals first (a seat), kept while the form is open.
let firstDealer = 0;
let lastScreen = null;

// Screen Wake Lock: the screen stays on while Jas-boek is open (the score
// sheet lies on the table for a whole game). Best-effort — unsupported or
// refused never breaks anything. iOS drops the lock when the app goes to
// the background, so it is asked for again on return and on a tap.
let wakeLock = null;
let asking = false;

async function keepAwake() {
  if (wakeLock || asking || document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
  asking = true;
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    wakeLock.addEventListener("release", () => {
      wakeLock = null;
    });
  } catch {
    wakeLock = null;
  }
  asking = false;
}

document.addEventListener("visibilitychange", keepAwake);

// iOS Safari only shows :active (the press feedback) when a touch listener
// exists.
document.addEventListener("touchstart", () => {}, { passive: true });
document.addEventListener("pointerdown", keepAwake, { capture: true, passive: true });

document.addEventListener("DOMContentLoaded", () => {
  keepAwake();
  const els = ui.init();
  engine.subscribe((state) => {
    if (state.screen === "NEW_GAME" && lastScreen !== "NEW_GAME") {
      firstDealer = 0;
      ui.resetNewGame(dateName(new Date()));
      renderNewGame();
    }
    lastScreen = state.screen;
    ui.render(state);
    persist(state);
  });
  wireEvents(els);
});

function renderNewGame() {
  const { seats } = ui.readNewGame();
  ui.renderNewGame({ seats, dealer: firstDealer, filled: seats.filter(Boolean).length });
}

function startNewGame() {
  const { name, teams, seats } = ui.readNewGame();
  const filled = seats.filter(Boolean).length;
  if (filled > 0 && filled < 4) return; // the hint says why
  const now = new Date();
  const named = {};
  if (teams.wij) named.wij = teams.wij;
  if (teams.zij) named.zij = teams.zij;
  document.activeElement?.blur(); // close the iOS keyboard
  engine.startGame({
    id: String(now.getTime()),
    name: name || dateName(now),
    createdAt: now.toISOString(),
    teams: named,
    players: filled === 4 ? seats : null,
    firstDealer: filled === 4 ? firstDealer : 0,
  });
}

// Best-effort: offline caching is a nicety, never block the app on it.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("service-worker.js").catch(() => {});
  });
}

// "16-12-2026 20:15" — the old app's default game name.
function dateName(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// Delegated pointerdown: fires fn(matchingElement) for taps on `selector`
// inside root, skipping disabled buttons.
function onTap(root, selector, fn) {
  root.addEventListener("pointerdown", (e) => {
    const el = e.target.closest(selector);
    if (!el || !root.contains(el) || el.disabled) return;
    fn(el);
  });
}

function wireEvents(els) {
  els.backButtons.forEach((btn) => btn.addEventListener("pointerdown", () => engine.back()));

  // SETTINGS
  const st = els.settings;
  els.gearButtons.forEach((btn) => btn.addEventListener("pointerdown", () => engine.openSettings()));
  onTap(document.getElementById("set-rounded"), "[data-rounded]", (b) => engine.setRounded(b.dataset.rounded === "1"));
  onTap(document.getElementById("set-look"), "[data-light]", (b) => engine.setLight(b.dataset.light === "1"));
  st.doneButton.addEventListener("click", () => engine.closeSettings());

  // OVERVIEW — "click", not pointerdown: a swipe to scroll the list must
  // not open or delete a game.
  const o = els.overview;
  o.newButton.addEventListener("pointerdown", () => engine.openNewGame());
  o.list.addEventListener("click", (e) => {
    const del = e.target.closest("[data-delete]");
    if (del) {
      engine.askDelete(del.dataset.delete);
      return;
    }
    const open = e.target.closest("[data-open]");
    if (open) engine.openGame(open.dataset.open);
  });
  els.confirm.cancelButton.addEventListener("click", () => engine.cancelDelete());
  els.confirm.okButton.addEventListener("click", () => engine.confirmDelete());

  // NEW GAME
  const n = els.newGame;
  n.form.addEventListener("input", renderNewGame);
  // Return on the iOS keyboard closes it instead of submitting.
  n.form.addEventListener("submit", (e) => {
    e.preventDefault();
    document.activeElement?.blur();
  });
  onTap(n.dealer, "[data-dealer]", (b) => {
    firstDealer = Number(b.dataset.dealer);
    renderNewGame();
  });
  n.startButton.addEventListener("click", () => {
    if (!n.startButton.disabled) startNewGame();
  });

  // SHEET — the main button starts a round, or enters its score.
  const sh = els.sheet;
  sh.mainButton.addEventListener("pointerdown", () => {
    if (engine.getState().game.current) engine.openScore();
    else engine.openStartPanel();
  });
  // Klopje chip first: it sits inside the tappable current row.
  // "click": scrolling the sheet must not open a round.
  sh.rows.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-klop-undo]");
    if (chip) {
      engine.removeKlopje(chip.dataset.klopUndo);
      return;
    }
    if (e.target.closest('[data-action="edit-start"]')) {
      engine.openStartPanel();
      return;
    }
    const row = e.target.closest("[data-index]");
    if (row) engine.openEdit(Number(row.dataset.index));
  });
  sh.keepButton.addEventListener("pointerdown", () => engine.keepPlaying());
  sh.doneButton.addEventListener("pointerdown", () => engine.leaveGame());
  els.leave.cancelButton.addEventListener("click", () => engine.cancelLeave());
  els.leave.okButton.addEventListener("click", () => engine.leaveGame());
  onTap(sh.klopjes, "[data-roem]", (b) => engine.addKlopje(b.closest("[data-team]").dataset.team, Number(b.dataset.roem)));

  // START ROUND panel
  const p = els.panel;
  p.cancelButton.addEventListener("pointerdown", () => engine.closeStartPanel());
  p.confirmButton.addEventListener("pointerdown", () => {
    if (!p.confirmButton.disabled) engine.confirmStartPanel();
  });
  onTap(document.getElementById("panel-playing"), "[data-team]", (b) => engine.panelSetPlaying(b.dataset.team));
  onTap(document.getElementById("panel-trumps"), "[data-trump]", (b) => engine.panelSetTrump(b.dataset.trump));
  onTap(p.bids, "[data-bid]", (b) => engine.panelSetBid(Number(b.dataset.bid)));
  // Tapping the dimmed backdrop does nothing on purpose: Cancel is explicit.

  // ENTER SCORE
  const r = els.round;
  r.cancelButton.addEventListener("pointerdown", () => engine.cancelScore());
  r.summary.addEventListener("pointerdown", () => engine.openStartPanel());
  r.saveButton.addEventListener("pointerdown", () => {
    if (!r.saveButton.disabled) engine.saveRound();
  });
  onTap(r.pad, "[data-digit]", (b) => engine.pressDigit(Number(b.dataset.digit)));
  onTap(r.pad, "[data-backspace]", () => engine.backspace());
  Object.entries(r.teams).forEach(([team, t]) => {
    onTap(t.root, ".ri-points", () => engine.setEntryTeam(team));
    onTap(t.root, "[data-roem]", (b) => engine.addKlopje(team, Number(b.dataset.roem)));
    onTap(t.root, "[data-roem-undo]", () => engine.removeKlopje(team));
    onTap(t.root, '[data-flag="nat"]', () => engine.toggleNat());
    onTap(t.root, '[data-flag="pit"]', () => engine.togglePit(team));
  });
}
