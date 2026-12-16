import { createEngine } from "./engine.js";
import * as ui from "./ui.js";

const engine = createEngine();

// How long "Undo" stays on the sheet after saving a round.
const UNDO_MS = 6000;
let undoToken = 0;
let undoShown = false;

document.addEventListener("DOMContentLoaded", () => {
  const els = ui.init();
  engine.subscribe((state) => {
    ui.render(state);
    scheduleUndoTimeout(state);
  });
  wireEvents(els);
});

// Best-effort: offline caching is a nicety, never block the app on it.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("service-worker.js").catch(() => {});
  });
}

// Starts the countdown once, when the Undo offer appears.
function scheduleUndoTimeout(state) {
  if (state.canUndo && !undoShown) {
    const token = ++undoToken;
    window.setTimeout(() => {
      if (token === undoToken) engine.dismissUndo();
    }, UNDO_MS);
  }
  undoShown = state.canUndo;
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

  els.overview.newButton.addEventListener("pointerdown", () => engine.openNewGame());
  els.newGame.startButton.addEventListener("pointerdown", () => {
    const now = new Date();
    engine.startGame({ id: String(now.getTime()), name: dateName(now), createdAt: now.toISOString() });
  });

  // SHEET — the main button starts a round, or enters its score.
  const sh = els.sheet;
  sh.mainButton.addEventListener("pointerdown", () => {
    if (engine.getState().game.current) engine.openScore();
    else engine.openStartPanel();
  });
  // Klopje chip first: it sits inside the tappable current row.
  sh.rows.addEventListener("pointerdown", (e) => {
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
  sh.display.addEventListener("pointerdown", () => engine.toggleRounded());
  sh.keepButton.addEventListener("pointerdown", () => engine.keepPlaying());
  sh.doneButton.addEventListener("pointerdown", () => engine.back());
  onTap(sh.klopjes, "[data-roem]", (b) => engine.addKlopje(b.closest("[data-team]").dataset.team, Number(b.dataset.roem)));
  sh.undoButton.addEventListener("pointerdown", () => engine.undoSave());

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
