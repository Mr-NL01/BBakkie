import {
  ROUND_TOTAL,
  PIT_BONUS,
  ROEM_VALUES,
  TRUMPS,
  BID_OPTIONS,
  TEAMS,
  TARGET,
  ROUND_UP_FROM,
} from "./config.js";

// Jas-boek scoring + state machine. NO DOM ACCESS, no storage — testable in
// plain Node. Same subscribe/emit snapshot pattern as the other BBakkie
// engines.
//
// Screens: OVERVIEW -> NEW_GAME -> SHEET <-> ROUND_INPUT. The overview is
// Jas-boek's home; back from SHEET returns there.
//
// A round has three moments, matching the table: START (who plays, trumps,
// bid — a panel over the sheet), DURING (klopjes, on the sheet) and END
// (card points, nat/pit — ROUND_INPUT). Between START and END the round is
// game.current.
//
// Rules: Amsterdams, student rules, no contree. See SPEC-jas-boek.md.

// ---- scoring (pure) ----

export function otherTeam(team) {
  return team === "wij" ? "zij" : "wij";
}

export function roundTotal(trump) {
  return trump === "sans" ? ROUND_TOTAL.sans : ROUND_TOTAL.normal;
}

// A bid above the round total (140+ in Sans) can never be made.
export function bidPossible(bid, trump) {
  return bid <= roundTotal(trump);
}

function sum(values) {
  return values.reduce((a, b) => a + b, 0);
}

// Throws on input the UI should never produce, so a caller bug surfaces
// instead of silently writing a wrong score into someone's game.
function validateRound(round) {
  const { playing, trump, bid, entered, roem, nat, pit } = round;
  if (!TEAMS.includes(playing)) throw new Error(`round: unknown playing team ${playing}`);
  if (!TRUMPS.includes(trump)) throw new Error(`round: unknown trump ${trump}`);
  if (!BID_OPTIONS.includes(bid)) throw new Error(`round: missing or unknown bid ${bid}`);
  if (!bidPossible(bid, trump)) throw new Error(`round: bid ${bid} is above the ${trump} total`);
  TEAMS.forEach((t) => {
    (roem[t] || []).forEach((r) => {
      if (!ROEM_VALUES.includes(r)) throw new Error(`round: unknown klopje ${r}`);
    });
  });
  if (pit != null) {
    if (!TEAMS.includes(pit)) throw new Error(`round: unknown pit team ${pit}`);
    // Klopjes are knocked on won tricks — a team that took none has none.
    if ((roem[otherTeam(pit)] || []).length > 0) throw new Error("round: klopjes for a team that took no tricks");
    if (nat && pit === playing) throw new Error("round: the playing team can't be both pit and nat");
    return;
  }
  // Nat by the button needs no card points: they don't change the score.
  if (!entered && nat) return;
  if (!entered || !TEAMS.includes(entered.team)) throw new Error("round: card points missing");
  const p = entered.points;
  if (!Number.isInteger(p) || p < 0 || p > roundTotal(trump)) {
    throw new Error(`round: card points ${p} out of range 0..${roundTotal(trump)}`);
  }
}

// round = {
//   playing: "wij" | "zij",            team that plays (won the bidding)
//   trump: "clubs" | ... | "sans",
//   bid: 70..160,                      decides nat, never added to the score
//   entered: { team, points } | null,  card points of ONE team (either);
//                                      ignored when pit is set, optional
//                                      with the Nat button
//   roem: { wij: [20, 70], zij: [] },  klopjes, both teams
//   nat: boolean,                      manual Nat button
//   pit: null | "wij" | "zij",         team that took every trick
// }
//
// Returns the round's scores plus the breakdown the sheet needs.
export function scoreRound(round) {
  validateRound(round);
  const { playing, trump, bid, pit } = round;
  const defending = otherTeam(playing);
  const total = roundTotal(trump);
  const roem = { wij: sum(round.roem.wij || []), zij: sum(round.roem.zij || []) };

  // null: not counted (Nat button without card points).
  let cards = {};
  if (pit) {
    cards[pit] = total;
    cards[otherTeam(pit)] = 0;
  } else if (!round.entered) {
    cards = null;
  } else {
    cards[round.entered.team] = round.entered.points;
    cards[otherTeam(round.entered.team)] = total - round.entered.points;
  }

  // Nat = CARD points below the bid; klopjes don't count, exactly the bid
  // is made. A defenders' pit leaves 0 cards, so that's always nat too.
  const natAuto = cards !== null && cards[playing] < bid;
  const isNat = round.nat || natAuto;

  const score = {};
  if (isNat) {
    // The playing team's klopjes go to the defenders as well.
    score[playing] = 0;
    score[defending] = total + roem.wij + roem.zij + (pit === defending ? PIT_BONUS : 0);
  } else {
    // Bid made: everyone keeps their own klopjes.
    TEAMS.forEach((t) => {
      score[t] = cards[t] + roem[t] + (pit === t ? PIT_BONUS : 0);
    });
  }

  return { wij: score.wij, zij: score.zij, nat: isNat, natAuto, pit: pit || null, total, cards, roem };
}

// The sheet in tens (162 -> 16): what the game is played to (TARGET).
// Games are always stored in full points.
export function roundScore(points) {
  return Math.floor(points / 10) + (points % 10 >= ROUND_UP_FROM ? 1 : 0);
}

// ---- games (pure: every change returns a new game object) ----
//
// A game is plain JSON so storage.js can save it as-is:
// { id, name, createdAt, teams: { wij, zij }, players: null | [4 names in
//   seating order], firstDealer, rounds: [round, ...],
//   current: null | { playing, trump, bid, roem } — the round being played,
//   keepPlaying: true once the table chose to play on after a winner }

// players: null, or 4 names in seating order (clockwise): Wij, Zij, Wij,
// Zij — so the deal passes from team to team. firstDealer is a seat index.
export function newGame({ id, name, createdAt, teams, players = null, firstDealer = 0 }) {
  if (players !== null) {
    if (!Array.isArray(players) || players.length !== 4 || players.some((p) => typeof p !== "string" || !p.trim())) {
      throw new Error("newGame: players must be null or 4 names");
    }
    if (!Number.isInteger(firstDealer) || firstDealer < 0 || firstDealer > 3) throw new Error(`newGame: bad dealer ${firstDealer}`);
  }
  return {
    id,
    name,
    createdAt,
    teams: { wij: "Wij", zij: "Zij", ...teams },
    players: players ? [...players] : null,
    firstDealer,
    rounds: [],
    current: null,
    keepPlaying: false,
  };
}

// After any change to the rounds: "keep playing" only means something while
// the game has a winner (an edit can take that away again).
function settle(game) {
  return game.keepPlaying && !gameResult(game) ? { ...game, keepPlaying: false } : game;
}

export function addRound(game, round) {
  scoreRound(round); // validates
  return settle({ ...game, rounds: [...game.rounds, structuredClone(round)] });
}

// Any round can be corrected afterwards, not just the last one.
export function replaceRound(game, index, round) {
  if (index < 0 || index >= game.rounds.length) throw new Error(`replaceRound: no round ${index}`);
  scoreRound(round);
  const rounds = [...game.rounds];
  rounds[index] = structuredClone(round);
  return settle({ ...game, rounds });
}


// Rounded totals add up the ROUNDED rows, so the sheet always adds up to
// what is on screen (like the old app, and like paper).
export function gameTotals(game, rounded = false) {
  const totals = { wij: 0, zij: 0 };
  game.rounds.forEach((r) => {
    const s = scoreRound(r);
    TEAMS.forEach((t) => {
      totals[t] += rounded ? roundScore(s[t]) : s[t];
    });
  });
  return totals;
}

// The first round after which a team has TARGET+ rounded points and is
// ahead: { winner, round (0-based), totals (rounded, at that moment) }.
// null while nobody has won. Rounds played on afterwards don't change it.
export function gameResult(game) {
  const totals = { wij: 0, zij: 0 };
  for (let i = 0; i < game.rounds.length; i++) {
    const s = scoreRound(game.rounds[i]);
    TEAMS.forEach((t) => {
      totals[t] += roundScore(s[t]);
    });
    if (Math.max(totals.wij, totals.zij) >= TARGET && totals.wij !== totals.zij) {
      return { winner: totals.wij > totals.zij ? "wij" : "zij", round: i, totals: { ...totals } };
    }
  }
  return null;
}

export function isFinished(game) {
  return gameResult(game) !== null;
}

export function winner(game) {
  const r = gameResult(game);
  return r ? r.winner : null;
}

// Seat index (into game.players) of whoever deals round `roundIndex`
// (0-based); rotates one seat per round. null without player names.
export function dealerIndex(game, roundIndex) {
  if (!game.players) return null;
  return (game.firstDealer + roundIndex) % game.players.length;
}

// ---- the end-of-round entry (ROUND_INPUT) ----

// The table counts the smaller stack, usually the team that didn't bid, so
// the pad types theirs unless another box is tapped.
function emptyDraft(playing) {
  return {
    entryTeam: otherTeam(playing), // whose card points the number pad types
    entryChosen: false, // false: entryTeam follows the non-playing team; true: a box was tapped
    digits: "",
    replace: false, // true: the next digit starts a new number (a correction)
    nat: false,
    pit: null,
  };
}

// game.current + the draft as a scoreRound() round, or null while the card
// points are still missing (not needed for pit or the Nat button).
function buildRound(current, draft) {
  if (!draft.pit && !draft.nat && draft.digits === "") return null;
  return {
    playing: current.playing,
    trump: current.trump,
    bid: current.bid,
    entered: draft.pit || draft.digits === "" ? null : { team: draft.entryTeam, points: Number(draft.digits) },
    roem: structuredClone(current.roem),
    nat: draft.nat,
    pit: draft.pit,
  };
}

// Players of one team, from game.players (seating order Wij, Zij, Wij, Zij).
export function teamPlayers(game, team) {
  if (!game.players) return null;
  const first = team === "wij" ? 0 : 1;
  return [game.players[first], game.players[first + 2]];
}

// init (from storage.js via main.js): saved games, the game that was open
// when the app was closed (reopened straight onto its sheet), and the
// rounded/full sheet setting.
export function createEngine({ games = [], openId = null, rounded = true, light = false } = {}) {
  const reopen = games.find((g) => g.id === openId) || null;
  let state = {
    screen: reopen ? "SHEET" : "OVERVIEW",
    games: structuredClone(games), // every saved game; the open one may be newer in `game`
    game: reopen ? structuredClone(reopen) : null, // the open game
    confirmDelete: null, // id of the game the "Delete?" question is about
    confirmLeave: false, // "Leave this game?" asked after ‹ on the sheet
    panel: null, // START ROUND panel: { playing, trump, bid } while open
    draft: null, // ROUND_INPUT only
    edit: null, // { index, current } while an earlier round is being corrected
    rounded: Boolean(rounded), // sheet in tens (162 -> 16), or full points
    light: Boolean(light), // light mode: white background, black numbers
    settingsOpen: false,
  };

  // All games with the open one up to date, newest first.
  function allGames() {
    const list = state.game ? state.games.map((g) => (g.id === state.game.id ? state.game : g)) : state.games;
    return [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  }

  // The round the start panel, klopjes and score screen work on: the one
  // being played, or a copy of an earlier one while it is corrected.
  function active() {
    if (state.edit) return state.edit.current;
    return state.game ? state.game.current : null;
  }

  const listeners = [];

  function snapshot() {
    const a = active();
    const round = state.draft && a ? buildRound(a, state.draft) : null;
    const result = state.game ? gameResult(state.game) : null;
    return {
      screen: state.screen,
      // Everything storage.js needs to save; the overview lists them.
      games: structuredClone(allGames()),
      openId: state.game ? state.game.id : null,
      confirmDelete: state.confirmDelete,
      confirmLeave: state.confirmLeave,
      game: state.game ? structuredClone(state.game) : null,
      // Who deals the next round (or the one being played), or null.
      dealer: state.game && state.game.players ? state.game.players[dealerIndex(state.game, state.game.rounds.length)] : null,
      // The round on the score screen / start panel (see active()).
      active: a ? structuredClone(a) : null,
      // 0-based index of the earlier round being corrected, or null.
      editIndex: state.edit ? state.edit.index : null,
      panel: state.panel ? { ...state.panel } : null,
      draft: state.draft ? { ...state.draft } : null,
      // Live score of the end-of-round entry — what Save would write — or null.
      preview: round ? scoreRound(round) : null,
      rounded: state.rounded,
      light: state.light,
      settingsOpen: state.settingsOpen,
      totals: state.game ? gameTotals(state.game, state.rounded) : null,
      result,
      // Winner reached and not played on: the sheet shows the result.
      showResult: Boolean(result && !state.game.keepPlaying),
    };
  }

  function emit() {
    const snap = snapshot();
    listeners.forEach((fn) => fn(snap));
  }

  function subscribe(fn) {
    listeners.push(fn);
    fn(snapshot());
    return () => {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    };
  }

  function getState() {
    return snapshot();
  }

  function go(screen) {
    state.screen = screen;
    emit();
  }

  // ---- navigation ----

  function openNewGame() {
    if (state.screen !== "OVERVIEW") return;
    go("NEW_GAME");
  }

  // id/name/createdAt come from main.js — the engine has no clock.
  // teams / players / firstDealer as in newGame().
  function startGame(options) {
    if (state.screen !== "NEW_GAME") return;
    state.game = newGame(options);
    state.games = [...state.games, state.game];
    go("SHEET");
  }

  // Continue (or look at) a saved game.
  function openGame(id) {
    if (state.screen !== "OVERVIEW" || state.confirmDelete) return;
    const g = state.games.find((x) => x.id === id);
    if (!g) return;
    state.game = structuredClone(g);
    go("SHEET");
  }

  // Close the open game: it goes back into the list as it is now.
  function closeGame() {
    if (!state.game) return;
    state.games = allGames();
    state.game = null;
  }

  // ‹ in the header. On the sheet it first asks "Leave this game?".
  function back() {
    if (state.panel) return;
    if (state.screen === "NEW_GAME") go("OVERVIEW");
    if (state.screen === "SHEET" && !state.confirmLeave) {
      state.confirmLeave = true;
      emit();
    }
  }

  function cancelLeave() {
    if (!state.confirmLeave) return;
    state.confirmLeave = false;
    emit();
  }

  // To the games list; the game is saved as it is. Also "Done" after a win.
  function leaveGame() {
    if (state.screen !== "SHEET" || state.panel) return;
    state.confirmLeave = false;
    closeGame();
    go("OVERVIEW");
  }

  // Delete from the overview, always after "Delete?" — there is no undo.
  function askDelete(id) {
    if (state.screen !== "OVERVIEW" || !state.games.some((g) => g.id === id)) return;
    state.confirmDelete = id;
    emit();
  }

  function cancelDelete() {
    if (!state.confirmDelete) return;
    state.confirmDelete = null;
    emit();
  }

  function confirmDelete() {
    if (!state.confirmDelete) return;
    state.games = state.games.filter((g) => g.id !== state.confirmDelete);
    state.confirmDelete = null;
    emit();
  }

  // ---- settings (panel from the overview or the sheet) ----

  function openSettings() {
    if ((state.screen !== "OVERVIEW" && state.screen !== "SHEET") || state.panel || state.confirmLeave || state.confirmDelete) return;
    state.settingsOpen = true;
    emit();
  }

  function closeSettings() {
    if (!state.settingsOpen) return;
    state.settingsOpen = false;
    emit();
  }

  // Sheet in tens or in full points.
  function setRounded(on) {
    state.rounded = Boolean(on);
    emit();
  }

  function toggleRounded() {
    setRounded(!state.rounded);
  }

  function setLight(on) {
    state.light = Boolean(on);
    emit();
  }

  // After a winner: play more rounds anyway.
  function keepPlaying() {
    if (state.screen !== "SHEET" || state.panel || !state.game || !isFinished(state.game)) return;
    state.game = { ...state.game, keepPlaying: true };
    emit();
  }

  // ---- START ROUND panel (over SHEET, or over ROUND_INPUT to correct) ----

  function openStartPanel() {
    if ((state.screen !== "SHEET" && state.screen !== "ROUND_INPUT") || state.panel) return;
    const c = active();
    // A won game only takes new rounds after "Keep playing".
    if (!c && isFinished(state.game) && !state.game.keepPlaying) return;
    state.panel = c ? { playing: c.playing, trump: c.trump, bid: c.bid } : { playing: null, trump: null, bid: null };
    emit();
  }

  function editPanel(fn) {
    if (!state.panel) return;
    fn(state.panel);
    emit();
  }

  function panelSetPlaying(team) {
    if (!TEAMS.includes(team)) return;
    editPanel((p) => {
      p.playing = team;
    });
  }

  function panelSetTrump(trump) {
    if (!TRUMPS.includes(trump)) return;
    editPanel((p) => {
      p.trump = trump;
      // A bid that can't be made in Sans is dropped; pick again.
      if (p.bid !== null && !bidPossible(p.bid, trump)) p.bid = null;
    });
  }

  function panelSetBid(bid) {
    if (!BID_OPTIONS.includes(bid)) return;
    editPanel((p) => {
      if (p.trump && !bidPossible(bid, p.trump)) return;
      p.bid = bid;
    });
  }

  // All three are required — the button stays off until then.
  function confirmStartPanel() {
    const p = state.panel;
    if (!p || !p.playing || !p.trump || p.bid === null) return;
    const c = active();
    const next = { playing: p.playing, trump: p.trump, bid: p.bid, roem: c ? c.roem : { wij: [], zij: [] } };
    if (state.edit) state.edit = { ...state.edit, current: next };
    else state.game = { ...state.game, current: next };
    const d = state.draft;
    if (d) {
      // Corrected from the score screen: keep what was typed sensible.
      if (!d.entryChosen && d.digits === "") d.entryTeam = otherTeam(p.playing);
      if (d.digits !== "" && Number(d.digits) > roundTotal(p.trump)) d.digits = String(roundTotal(p.trump));
      if (d.nat && d.pit === p.playing) d.nat = false;
    }
    state.panel = null;
    emit();
  }

  function closeStartPanel() {
    if (!state.panel) return;
    state.panel = null;
    emit();
  }

  // ---- DURING the round: klopjes (on the sheet, or corrected at the end) ----

  function addKlopje(team, value) {
    if (!TEAMS.includes(team) || !ROEM_VALUES.includes(value)) return;
    const c = active();
    if (!c || state.panel || (state.screen !== "SHEET" && state.screen !== "ROUND_INPUT")) return;
    if (state.draft && state.draft.pit && state.draft.pit !== team) return; // took no tricks
    c.roem[team].push(value);
    emit();
  }

  // Removes the most recent klopje of that team.
  function removeKlopje(team) {
    const c = active();
    if (!TEAMS.includes(team) || !c || state.panel || c.roem[team].length === 0) return;
    c.roem[team].pop();
    emit();
  }

  // ---- END of the round: ROUND_INPUT ----

  function openScore() {
    if (state.screen !== "SHEET" || state.panel || !state.game.current) return;
    state.draft = emptyDraft(state.game.current.playing);
    go("ROUND_INPUT");
  }

  // Correct an earlier round: the score screen, filled in as it was saved.
  // Nothing changes until Save.
  function openEdit(index) {
    if (state.screen !== "SHEET" || state.panel || !state.game.rounds[index]) return;
    const r = state.game.rounds[index];
    state.edit = {
      index,
      current: { playing: r.playing, trump: r.trump, bid: r.bid, roem: structuredClone(r.roem) },
    };
    state.draft = {
      entryTeam: r.entered ? r.entered.team : otherTeam(r.playing),
      entryChosen: Boolean(r.entered),
      digits: r.entered ? String(r.entered.points) : "",
      // Typing a number replaces the saved one instead of adding digits.
      replace: true,
      nat: r.nat,
      pit: r.pit,
    };
    go("ROUND_INPUT");
  }

  // Back to the sheet; a round being played stays open (klopjes included),
  // a correction is thrown away.
  function cancelScore() {
    if (state.screen !== "ROUND_INPUT" || state.panel) return;
    state.draft = null;
    state.edit = null;
    go("SHEET");
  }

  function saveRound() {
    if (state.screen !== "ROUND_INPUT" || state.panel) return;
    const round = buildRound(active(), state.draft);
    if (!round) return;
    if (state.edit) {
      state.game = replaceRound(state.game, state.edit.index, round);
      state.edit = null;
      state.draft = null;
      go("SHEET");
      return;
    }
    state.game = { ...addRound(state.game, round), current: null };
    state.draft = null;
    go("SHEET");
  }

  function editDraft(fn) {
    if (state.screen !== "ROUND_INPUT" || !state.draft || state.panel) return;
    fn(state.draft);
    emit();
  }

  function currentTotal() {
    return roundTotal(active().trump);
  }

  // Switch whose points the pad types. A value already typed is converted
  // to that team's side, so the two boxes on screen never change meaning.
  function setEntryTeam(team) {
    if (!TEAMS.includes(team)) return;
    editDraft((d) => {
      if (d.pit) return;
      d.entryChosen = true;
      if (d.entryTeam === team) return;
      if (d.digits !== "") d.digits = String(currentTotal() - Number(d.digits));
      d.entryTeam = team;
    });
  }

  function pressDigit(digit) {
    if (!/^[0-9]$/.test(String(digit))) return;
    editDraft((d) => {
      if (d.pit) return;
      const next = d.digits === "0" || d.replace ? String(digit) : d.digits + digit;
      d.replace = false;
      // Never more than the round total (162, or 130 in Sans).
      if (Number(next) > currentTotal()) return;
      d.digits = next;
    });
  }

  function backspace() {
    editDraft((d) => {
      d.replace = false;
      d.digits = d.digits.slice(0, -1);
    });
  }

  // Manual nat — for when the table rules nat itself.
  function toggleNat() {
    editDraft((d) => {
      d.nat = !d.nat;
      if (d.nat && d.pit === active().playing) d.pit = null;
    });
  }

  // Tap again to undo. A pit team's opponents took no tricks, so their
  // klopjes go. Pit by the playing team rules out nat.
  function togglePit(team) {
    if (!TEAMS.includes(team)) return;
    editDraft((d) => {
      if (d.pit === team) {
        d.pit = null;
        return;
      }
      d.pit = team;
      active().roem[otherTeam(team)] = [];
      if (team === active().playing) d.nat = false;
    });
  }

  return {
    subscribe,
    getState,
    openNewGame,
    startGame,
    openGame,
    back,
    cancelLeave,
    leaveGame,
    askDelete,
    cancelDelete,
    confirmDelete,
    toggleRounded,
    setRounded,
    setLight,
    openSettings,
    closeSettings,
    keepPlaying,
    openStartPanel,
    panelSetPlaying,
    panelSetTrump,
    panelSetBid,
    confirmStartPanel,
    closeStartPanel,
    addKlopje,
    removeKlopje,
    openScore,
    openEdit,
    cancelScore,
    saveRound,
    setEntryTeam,
    pressDigit,
    backspace,
    toggleNat,
    togglePit,
  };
}
